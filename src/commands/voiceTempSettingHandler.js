const fs = require("fs/promises");
const path = require("path");
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { withRetry } = require("../utils/retryOperation");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DATA_FILE = path.join(RAILRA_ROOT_DIR, "data", "settings", "voiceTempSettings.json");
const LEGACY_DATA_FILE = path.join(RAILRA_ROOT_DIR, "data", "voiceTempSettings.json");
const DEFAULT_DATA = { guilds: {} };
let writeQueue = Promise.resolve();
let voiceTempCache = null;
let voiceTempLoadPromise = null;
const channelLocks = new Map();

function normalizeGuildState(raw = {}) {
  return {
    triggers:
      raw.triggers && typeof raw.triggers === "object" && !Array.isArray(raw.triggers) ? raw.triggers : {},
    tempChannels:
      raw.tempChannels && typeof raw.tempChannels === "object" && !Array.isArray(raw.tempChannels)
        ? raw.tempChannels
        : {},
    numberReservations:
      raw.numberReservations && typeof raw.numberReservations === "object" && !Array.isArray(raw.numberReservations)
        ? raw.numberReservations
        : {},
  };
}

function normalizeTempChannelState(raw = {}) {
  const cleanupRetryCount = Number.isInteger(raw.cleanupRetryCount) && raw.cleanupRetryCount >= 0 ? raw.cleanupRetryCount : 0;
  return {
    number: raw.number ?? null,
    parentId: raw.parentId ?? null,
    ownerId: raw.ownerId ?? null,
    disabled: Boolean(raw.disabled),
    dump:
      raw.dump && typeof raw.dump === "object" && !Array.isArray(raw.dump)
        ? { state: raw.dump.state === "pending" || raw.dump.state === "completed" || raw.dump.state === "failed" ? raw.dump.state : "none" }
        : { state: "none" },
    cleanupPending: Boolean(raw.cleanupPending),
    cleanupRetryCount,
    cleanupLastFailedAt: Number.isFinite(raw.cleanupLastFailedAt) ? raw.cleanupLastFailedAt : null,
    cleanupLastError: typeof raw.cleanupLastError === "string" ? raw.cleanupLastError : null,
    cleanupState:
      raw.cleanupState === "pending" || raw.cleanupState === "completed" || raw.cleanupState === "failed"
        ? raw.cleanupState
        : "none",
  };
}

async function atomicWriteData(data, filePath = DATA_FILE) {
  const dir = path.dirname(filePath);
  const tempPath = path.join(dir, `${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);

  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");

    const file = await fs.stat(tempPath);
    if (!file.isFile() || file.size === 0) {
      throw new Error("voice temp settings atomic write validation failed");
    }

    await fs.rename(tempPath, filePath);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}

async function loadDataFile(dataFile = DATA_FILE, legacyDataFile = LEGACY_DATA_FILE) {
  let dataContent;
  try {
    dataContent = await fs.readFile(dataFile, "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  if (dataContent !== undefined) return JSON.parse(dataContent);

  let legacyContent;
  try {
    legacyContent = await fs.readFile(legacyDataFile, "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  if (legacyContent === undefined) return { ...DEFAULT_DATA };

  const legacyData = JSON.parse(legacyContent);
  await atomicWriteData(legacyData, dataFile);
  return legacyData;
}

async function readData() {
  if (voiceTempCache) return voiceTempCache;
  if (!voiceTempLoadPromise) {
    voiceTempLoadPromise = (async () => {
      const parsed = await loadDataFile();
      const guilds = parsed.guilds && typeof parsed.guilds === "object" ? parsed.guilds : {};
      voiceTempCache = {
        guilds: Object.fromEntries(Object.entries(guilds).map(([id, state]) => [id, normalizeGuildState(state)])),
      };

      return voiceTempCache;
    })();
  }

  return voiceTempLoadPromise;
}

async function initializeVoiceTempSettings() {
  await readData();
  return voiceTempCache;
}

async function reloadVoiceTempSettings() {
  voiceTempCache = null;
  voiceTempLoadPromise = null;
  return initializeVoiceTempSettings();
}

function withWriteLock(operation) {
  const next = writeQueue.then(operation, operation);
  writeQueue = next.catch(() => {});
  return next;
}

async function withChannelLock(lockKey, operation) {
  const previous = channelLocks.get(lockKey) ?? Promise.resolve();
  let releaseCurrent;
  const current = new Promise((resolve) => {
    releaseCurrent = resolve;
  });
  const next = previous.then(() => current);
  channelLocks.set(lockKey, next);

  await previous;
  try {
    return await operation();
  } finally {
    releaseCurrent();
    if (channelLocks.get(lockKey) === next) {
      channelLocks.delete(lockKey);
    }
  }
}

async function getVoiceTempSettings(guildId) {
  const data = await readData();
  const state = normalizeGuildState(data.guilds[guildId]);
  return {
    ...state,
    tempChannels: Object.fromEntries(
      Object.entries(state.tempChannels).map(([channelId, channelState]) => [channelId, normalizeTempChannelState(channelState)]),
    ),
  };
}

async function updateGuildState(guildId, updater) {
  return withWriteLock(async () => {
    const data = await readData();
    const state = normalizeGuildState(data.guilds[guildId]);
    data.guilds[guildId] = normalizeGuildState(await updater(state) || state);
    await atomicWriteData(data);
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
      cleanupPending: false,
      cleanupRetryCount: 0,
      cleanupLastFailedAt: null,
      cleanupLastError: null,
      cleanupState: "none",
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

async function setTempCleanupState(guildId, channelId, patch = {}) {
  return updateGuildState(guildId, (state) => {
    if (!state.tempChannels[channelId]) return state;
    const current = normalizeTempChannelState(state.tempChannels[channelId]);
    state.tempChannels[channelId] = {
      ...current,
      cleanupPending: typeof patch.cleanupPending === "boolean" ? patch.cleanupPending : current.cleanupPending,
      cleanupRetryCount:
        Number.isInteger(patch.cleanupRetryCount) && patch.cleanupRetryCount >= 0
          ? patch.cleanupRetryCount
          : current.cleanupRetryCount,
      cleanupLastFailedAt: Number.isFinite(patch.cleanupLastFailedAt) ? patch.cleanupLastFailedAt : current.cleanupLastFailedAt,
      cleanupLastError: typeof patch.cleanupLastError === "string" ? patch.cleanupLastError : current.cleanupLastError,
      cleanupState:
        patch.cleanupState === "pending" || patch.cleanupState === "completed" || patch.cleanupState === "failed"
          ? patch.cleanupState
          : current.cleanupState,
    };
    return state;
  });
}

async function getPendingTempCleanupChannels() {
  const data = await readData();
  const pending = [];
  for (const [guildId, rawState] of Object.entries(data.guilds)) {
    const state = normalizeGuildState(rawState);
    for (const [channelId, rawChannel] of Object.entries(state.tempChannels)) {
      const channel = normalizeTempChannelState(rawChannel);
      if (channel.cleanupPending || channel.cleanupState === "failed") {
        pending.push({ guildId, channelId, channel });
      }
    }
  }
  return pending;
}

async function getTrackedTempChannels() {
  const data = await readData();
  const tracked = [];
  for (const [guildId, rawState] of Object.entries(data.guilds)) {
    const state = normalizeGuildState(rawState);
    for (const [channelId, rawChannel] of Object.entries(state.tempChannels)) {
      tracked.push({ guildId, channelId, channel: normalizeTempChannelState(rawChannel) });
    }
  }
  return tracked;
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
        const channel = await withRetry(() => client.channels.fetch(channelId, { force: true }));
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

function isTriggerStateEnabled(triggerState) {
  return Boolean(triggerState?.enabled);
}

const isTempTriggerChannel = (settings, id) => Boolean(id && isTriggerStateEnabled(settings.triggers?.[id]));
const isCreatedTempChannel = (settings, id) => Boolean(id && settings.tempChannels?.[id]);
const isTempChannelDisabled = (settings, id) => Boolean(id && settings.tempChannels?.[id]?.disabled);
const isTempDumpCompletedChannel = (settings, id) => settings.tempChannels?.[id]?.dump?.state === "completed";

function formatChannelMention(id) { return id ? `<#${id}>` : "(지정되지 않음)"; }
function getEnabledTriggerEntries(settings) {
  return Object.entries(settings.triggers ?? {}).filter(([, triggerState]) => isTriggerStateEnabled(triggerState));
}

function formatEnabledTriggerList(settings) {
  const enabledTriggers = getEnabledTriggerEntries(settings);
  if (!enabledTriggers.length) return "활성화된 트리거 채널이 없습니다.";
  return enabledTriggers.map(([channelId]) => `• ${formatChannelMention(channelId)}`).join("\n");
}

function getContextChannelId(interaction, fallback = null) { const [, id] = String(interaction.customId ?? "").split(":"); return id || fallback || interaction.channelId; }

function buildPanel(settings, channelId) {
  const enabled = isTempTriggerChannel(settings, channelId);
  const enabledTriggerEntries = getEnabledTriggerEntries(settings);
  const triggerCount = enabledTriggerEntries.length;
  const tempCount = Object.keys(settings.tempChannels ?? {}).length;
  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`voicetemp_true:${channelId}`).setLabel("활성화").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`voicetemp_false:${channelId}`).setLabel("비활성화").setStyle(ButtonStyle.Danger),
  );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [
      {
        type: ComponentType.Container,
        accentColor: 0x5cff9d,
        components: [
          { type: ComponentType.TextDisplay, content: "## 임시통화방설정" },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          {
            type: ComponentType.TextDisplay,
            content: [
              `현재 설정 채널: ${formatChannelMention(channelId)}`,
              `상태: ${enabled ? "활성화" : "비활성화"}`,
              `활성 트리거 수: ${triggerCount}개`,
              `생성 채널 수: ${tempCount}개`,
            ].join("\n"),
          },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          {
            type: ComponentType.TextDisplay,
            content: [
              "### 활성 트리거 채널 목록",
              formatEnabledTriggerList(settings),
            ].join("\n"),
          },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          {
            type: ComponentType.TextDisplay,
            content: [
              "이건 리스트 입니다. 활성화된 트리거 채널만 표시합니다.",
              "활성화 버튼은 현재 채널을 트리거로 등록합니다.",
              "비활성화 버튼은 등록을 해제합니다.",
            ].join("\n"),
          },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          buttonRow.toJSON(),
        ],
      },
    ],
  };
}

async function handleVoiceTempSetting(interaction) {
  const channelId = interaction.options.getChannel("채널")?.id ?? interaction.channelId;
  if (!interaction.replied && !interaction.deferred) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }
  await interaction.editReply(buildPanel(await getVoiceTempSettings(interaction.guildId), channelId));
}
async function handleVoiceTempSettingComponent(interaction) {
  if (!/^voicetemp_(true|false)/.test(interaction.customId)) return;
  if (!interaction.replied && !interaction.deferred) {
    await interaction.deferUpdate();
  }
  const channelId = getContextChannelId(interaction);
  const updated = await setVoiceTempChannel(interaction.guildId, channelId, interaction.customId.startsWith("voicetemp_true"));
  await interaction.editReply(buildPanel(updated, channelId));
}

module.exports = {
  initializeVoiceTempSettings,
  reloadVoiceTempSettings,
  handleVoiceTempSetting,
  handleVoiceTempSettingComponent,
  normalizeGuildState,
  getVoiceTempSettings,
  setVoiceTempChannel,
  reserveTempChannelNumber,
  releaseTempChannelNumber,
  addCreatedTempChannel,
  removeCreatedTempChannel,
  cleanupMissingTempChannels,
  setTempChannelDisabled,
  setTempDumpState,
  isTempTriggerChannel,
  isCreatedTempChannel,
  isTempChannelDisabled,
  isTempDumpCompletedChannel,
  withChannelLock,
  setTempCleanupState,
  getPendingTempCleanupChannels,
  getTrackedTempChannels,
  __test__: {
    atomicWriteData,
    loadDataFile,
  },
};
