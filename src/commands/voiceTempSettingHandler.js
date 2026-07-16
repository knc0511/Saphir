const fs = require("fs/promises");
const path = require("path");
const { ButtonBuilder, ButtonStyle } = require("discord.js");
const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DATA_FILE = path.join(RAILRA_ROOT_DIR, "data", "voiceTempSettings.json");
const DEFAULT_DATA = { guilds: {} };
let writeQueue = Promise.resolve();

const createDefaultGuildState = () => ({ triggers: {}, tempChannels: {}, numberReservations: {} });

function normalizeGuildState(raw = {}) {
  return {
    triggers: raw.triggers && typeof raw.triggers === "object" ? raw.triggers : {},
    tempChannels: raw.tempChannels && typeof raw.tempChannels === "object" ? raw.tempChannels : {},
    numberReservations: raw.numberReservations && typeof raw.numberReservations === "object" ? raw.numberReservations : {},
  };
}

async function readData() {
  try {
    const parsed = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
    const guilds = parsed.guilds && typeof parsed.guilds === "object" ? parsed.guilds : {};
    return { guilds: Object.fromEntries(Object.entries(guilds).map(([id, state]) => [id, normalizeGuildState(state)])) };
  } catch {
    return { ...DEFAULT_DATA };
  }
}

async function writeData(data) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  await fs.writeFile(DATA_FILE, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function withWriteLock(operation) {
  const next = writeQueue.then(operation, operation);
  writeQueue = next.catch(() => {});
  return next;
}

async function getVoiceTempSettings(guildId) {
  const data = await readData();
  return normalizeGuildState(data.guilds[guildId]);
}

async function updateGuildState(guildId, updater) {
  return withWriteLock(async () => {
    const data = await readData();
    const state = normalizeGuildState(data.guilds[guildId]);
    data.guilds[guildId] = normalizeGuildState(await updater(state) || state);
    await writeData(data);
    return data.guilds[guildId];
  });
}

async function setVoiceTempChannel(guildId, channelId, enabled) {
  return updateGuildState(guildId, (state) => {
    if (enabled) state.triggers[channelId] = { enabled: true };
    else delete state.triggers[channelId];
    return state;
  });
}

async function addCreatedTempChannel(guildId, channelId, metadata = {}) {
  return updateGuildState(guildId, (state) => {
    state.tempChannels[channelId] = {
      number: metadata.number ?? null,
      parentId: metadata.parentId ?? null,
      ownerId: metadata.ownerId ?? null,
      disabled: Boolean(metadata.disabled),
      dump: { state: metadata.dumpState ?? "none" },
    };
    return state;
  });
}

async function reserveTempChannelNumber(guildId, reservationId) {
  const state = await updateGuildState(guildId, (state) => {
    const used = new Set([
      ...Object.values(state.tempChannels).map((channel) => channel.number).filter(Boolean),
      ...Object.values(state.numberReservations),
    ]);
    if (used.size >= 1000) throw new Error("사용 가능한 임시통화방 번호가 없습니다.");
    let number;
    do { number = String(Math.floor(Math.random() * 1000)).padStart(3, "0"); } while (used.has(number));
    state.numberReservations[reservationId] = number;
    return state;
  });
  return state.numberReservations[reservationId];
}

async function releaseTempChannelNumber(guildId, reservationId) {
  return updateGuildState(guildId, (state) => {
    delete state.numberReservations[reservationId];
    return state;
  });
}

async function removeCreatedTempChannel(guildId, channelId) {
  return updateGuildState(guildId, (state) => { delete state.tempChannels[channelId]; return state; });
}

function isMissingChannelError(error) {
  return error?.code === 10003 || error?.rawError?.code === 10003;
}

async function cleanupMissingTempChannels(client) {
  const data = await readData();
  const results = { checked: 0, removed: 0, retained: 0 };

  for (const [guildId, rawState] of Object.entries(data.guilds)) {
    const state = normalizeGuildState(rawState);
    for (const channelId of Object.keys(state.tempChannels)) {
      results.checked += 1;
      try {
        const channel = await client.channels.fetch(channelId, { force: true });
        if (channel?.guild?.id === guildId || (!channel?.guild && channel)) {
          results.retained += 1;
          continue;
        }

        await removeCreatedTempChannel(guildId, channelId);
        results.removed += 1;
      } catch (error) {
        if (isMissingChannelError(error)) {
          await removeCreatedTempChannel(guildId, channelId);
          results.removed += 1;
        } else {
          results.retained += 1;
          console.error(`임시통화방 상태 확인 실패 (guild=${guildId}, channel=${channelId}):`, error);
        }
      }
    }
  }

  return results;
}

async function setTempChannelDisabled(guildId, channelId, disabled) {
  return updateGuildState(guildId, (state) => {
    if (state.tempChannels[channelId]) state.tempChannels[channelId].disabled = Boolean(disabled);
    return state;
  });
}

async function setTempDumpState(guildId, channelId, dumpState) {
  return updateGuildState(guildId, (state) => {
    if (state.tempChannels[channelId]) state.tempChannels[channelId].dump = { state: dumpState };
    return state;
  });
}

const isTempTriggerChannel = (settings, id) => Boolean(id && settings.triggers?.[id]?.enabled);
const isCreatedTempChannel = (settings, id) => Boolean(id && settings.tempChannels?.[id]);
const isTempChannelDisabled = (settings, id) => Boolean(id && settings.tempChannels?.[id]?.disabled);
const isTempDumpPendingChannel = (settings, id) => settings.tempChannels?.[id]?.dump?.state === "pending";
const isTempDumpCompletedChannel = (settings, id) => settings.tempChannels?.[id]?.dump?.state === "completed";

function formatChannelMention(id) { return id ? `<#${id}>` : "(지정되지 않음)"; }
function getContextChannelId(interaction, fallback = null) { const [, id] = String(interaction.customId ?? "").split(":"); return id || fallback || interaction.channelId; }

function buildPanel(settings, channelId) {
  const enabled = isTempTriggerChannel(settings, channelId);
  const triggerCount = Object.keys(settings.triggers).length;
  const tempCount = Object.keys(settings.tempChannels).length;
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [{ type: ComponentType.Container, accentColor: 0x5cff9d, components: [
      { type: ComponentType.TextDisplay, content: "## 임시통화방설정" },
      { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
      { type: ComponentType.TextDisplay, content: [`현재 설정 채널: ${formatChannelMention(channelId)}`, `상태: ${enabled ? "활성화" : "비활성화"}`, `트리거 ${triggerCount}개 | 생성 채널 ${tempCount}개`].join("\n") },
      { type: ComponentType.ActionRow, components: [
        new ButtonBuilder().setCustomId(`voicetemp_true:${channelId}`).setLabel("활성화").setStyle(ButtonStyle.Success).toJSON(),
        new ButtonBuilder().setCustomId(`voicetemp_false:${channelId}`).setLabel("비활성화").setStyle(ButtonStyle.Danger).toJSON(),
      ] },
    ] }],
  };
}

async function registerVoiceTempSettingCommand() {}
async function handleVoiceTempSetting(interaction) {
  const channelId = interaction.options.getChannel("채널")?.id ?? interaction.channelId;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.editReply(buildPanel(await getVoiceTempSettings(interaction.guildId), channelId));
}
async function handleVoiceTempSettingComponent(interaction) {
  if (!/^voicetemp_(true|false)/.test(interaction.customId)) return;
  const channelId = getContextChannelId(interaction);
  const updated = await setVoiceTempChannel(interaction.guildId, channelId, interaction.customId.startsWith("voicetemp_true"));
  await interaction.update(buildPanel(updated, channelId));
}

module.exports = { registerVoiceTempSettingCommand, handleVoiceTempSetting, handleVoiceTempSettingComponent, getVoiceTempSettings, setVoiceTempChannel, reserveTempChannelNumber, releaseTempChannelNumber, addCreatedTempChannel, removeCreatedTempChannel, cleanupMissingTempChannels, setTempChannelDisabled, setTempDumpState, isTempTriggerChannel, isCreatedTempChannel, isTempChannelDisabled, isTempDumpPendingChannel, isTempDumpCompletedChannel };
