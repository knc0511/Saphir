const fs = require("fs/promises");
const path = require("path");
const { ButtonBuilder, ButtonStyle } = require("discord.js");
const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DATA_FILE = path.join(RAILRA_ROOT_DIR, "data", "voiceTempSettings.json");
const DEFAULT_DATA = { guilds: {} };
let writeQueue = Promise.resolve();

const createDefaultGuildState = () => ({ triggers: {}, tempChannels: {} });

function normalizeGuildState(raw = {}) {
  return {
    triggers: raw.triggers && typeof raw.triggers === "object" ? raw.triggers : {},
    tempChannels: raw.tempChannels && typeof raw.tempChannels === "object" ? raw.tempChannels : {},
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
      parentId: metadata.parentId ?? null,
      ownerId: metadata.ownerId ?? null,
      disabled: Boolean(metadata.disabled),
      dump: { state: metadata.dumpState ?? "none" },
    };
    return state;
  });
}

async function removeCreatedTempChannel(guildId, channelId) {
  return updateGuildState(guildId, (state) => { delete state.tempChannels[channelId]; return state; });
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

module.exports = { registerVoiceTempSettingCommand, handleVoiceTempSetting, handleVoiceTempSettingComponent, getVoiceTempSettings, setVoiceTempChannel, addCreatedTempChannel, removeCreatedTempChannel, setTempChannelDisabled, setTempDumpState, isTempTriggerChannel, isCreatedTempChannel, isTempChannelDisabled, isTempDumpPendingChannel, isTempDumpCompletedChannel };
