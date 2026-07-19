const fs = require("node:fs/promises");
const path = require("node:path");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DATA_DIR = path.join(RAILRA_ROOT_DIR, "data", "settings");
const DATA_FILE = path.join(DATA_DIR, "logsettings.json");

const VALID_SELECTED_LOG_TYPES = new Set([
  "join",
  "leave",
  "message_delete",
  "message_edit",
  "voice_rename",
  "reaction",
  "temp_dump",
  "temp_voice",
]);

const VALID_SELECTED_SYSTEM_LOG_TYPES = new Set([
  "member",
  "role",
  "punishment",
]);

let writeQueue = Promise.resolve();
let settingsCache = null;
let settingsLoadPromise = null;

async function atomicWriteFile(filePath, content) {
  const dir = path.dirname(filePath);
  const tempPath = path.join(dir, `${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);

  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(tempPath, content, "utf8");

  const file = await fs.stat(tempPath);
  if (!file.isFile() || file.size === 0) {
    await fs.rm(tempPath, { force: true }).catch(() => {});
    throw new Error(`atomic write validation failed for ${filePath}`);
  }

  await fs.rename(tempPath, filePath);
}

function withWriteLock(operation) {
  const next = writeQueue.then(operation, operation);
  writeQueue = next.catch(() => {});
  return next;
}

async function ensureDataFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  try {
    await fs.access(DATA_FILE);
  } catch {
    await atomicWriteFile(DATA_FILE, `${JSON.stringify({ guilds: {} }, null, 2)}\n`);
  }
}

function createDefaultSettingsData() {
  return { guilds: {} };
}

function normalizeSelectedLogType(value) {
  return VALID_SELECTED_LOG_TYPES.has(value) ? value : "join";
}

function normalizeSelectedSystemLogType(value) {
  return VALID_SELECTED_SYSTEM_LOG_TYPES.has(value) ? value : "member";
}

function normalizeGuildSettings(rawSettings = {}) {
  const voiceChannelId = rawSettings.VOICE_LOG_CHANNEL_ID ?? rawSettings.LOG_CHANNEL_ID ?? null;
  const messageDeleteChannelId = rawSettings.MESSAGE_DELETE_LOG_CHANNEL_ID ?? rawSettings.LOG_CHANNEL_ID ?? null;
  const messageEditChannelId = rawSettings.MESSAGE_EDIT_LOG_CHANNEL_ID ?? rawSettings.LOG_CHANNEL_ID ?? null;
  const voiceRenameChannelId = rawSettings.VOICE_RENAME_LOG_CHANNEL_ID ?? rawSettings.LOG_CHANNEL_ID ?? null;
  const reactionChannelId = rawSettings.REACTION_LOG_CHANNEL_ID ?? rawSettings.LOG_CHANNEL_ID ?? null;

  const voiceLogEnabled =
    typeof rawSettings.VOICE_LOG_ENABLED === "boolean"
      ? rawSettings.VOICE_LOG_ENABLED
      : Boolean(rawSettings.VOICE_JOIN_ENABLED || rawSettings.VOICE_LEAVE_ENABLED);
  const messageDeleteEnabled =
    typeof rawSettings.MESSAGE_DELETE_LOG_ENABLED === "boolean"
      ? rawSettings.MESSAGE_DELETE_LOG_ENABLED
      : typeof rawSettings.MESSAGE_LOG_ENABLED === "boolean"
        ? rawSettings.MESSAGE_LOG_ENABLED
        : false;
  const messageEditEnabled =
    typeof rawSettings.MESSAGE_EDIT_LOG_ENABLED === "boolean"
      ? rawSettings.MESSAGE_EDIT_LOG_ENABLED
      : false;

  return {
    VOICE_LOG_CHANNEL_ID: voiceChannelId,
    MESSAGE_DELETE_LOG_CHANNEL_ID: messageDeleteChannelId,
    MESSAGE_EDIT_LOG_CHANNEL_ID: messageEditChannelId,
    VOICE_RENAME_LOG_CHANNEL_ID: voiceRenameChannelId,
    REACTION_LOG_CHANNEL_ID: reactionChannelId,
    TEMP_CHANNEL_DUMP_CHANNEL_ID: rawSettings.TEMP_CHANNEL_DUMP_CHANNEL_ID ?? null,
    SYSTEM_MEMBER_LOG_CHANNEL_ID: rawSettings.SYSTEM_MEMBER_LOG_CHANNEL_ID ?? null,
    SYSTEM_ROLE_LOG_CHANNEL_ID: rawSettings.SYSTEM_ROLE_LOG_CHANNEL_ID ?? null,
    SYSTEM_PUNISHMENT_LOG_CHANNEL_ID: rawSettings.SYSTEM_PUNISHMENT_LOG_CHANNEL_ID ?? null,
    VOICE_LOG_ENABLED: voiceLogEnabled,
    MESSAGE_DELETE_LOG_ENABLED: messageDeleteEnabled,
    MESSAGE_EDIT_LOG_ENABLED: messageEditEnabled,
    VOICE_RENAME_LOG_ENABLED:
      typeof rawSettings.VOICE_RENAME_LOG_ENABLED === "boolean"
        ? rawSettings.VOICE_RENAME_LOG_ENABLED
        : false,
    REACTION_LOG_ENABLED:
      typeof rawSettings.REACTION_LOG_ENABLED === "boolean"
        ? rawSettings.REACTION_LOG_ENABLED
        : false,
    TEMP_CHANNEL_DUMP_ENABLED:
      typeof rawSettings.TEMP_CHANNEL_DUMP_ENABLED === "boolean"
        ? rawSettings.TEMP_CHANNEL_DUMP_ENABLED
        : false,
    SYSTEM_MEMBER_LOG_ENABLED:
      typeof rawSettings.SYSTEM_MEMBER_LOG_ENABLED === "boolean"
        ? rawSettings.SYSTEM_MEMBER_LOG_ENABLED
        : false,
    SYSTEM_ROLE_LOG_ENABLED:
      typeof rawSettings.SYSTEM_ROLE_LOG_ENABLED === "boolean"
        ? rawSettings.SYSTEM_ROLE_LOG_ENABLED
        : false,
    SYSTEM_PUNISHMENT_LOG_ENABLED:
      typeof rawSettings.SYSTEM_PUNISHMENT_LOG_ENABLED === "boolean"
        ? rawSettings.SYSTEM_PUNISHMENT_LOG_ENABLED
        : false,
    SELECTED_LOG_TYPE: normalizeSelectedLogType(
      rawSettings.SELECTED_LOG_TYPE === "temp_dump" ? "temp_voice" : rawSettings.SELECTED_LOG_TYPE,
    ),
    SELECTED_SYSTEM_LOG_TYPE: normalizeSelectedSystemLogType(rawSettings.SELECTED_SYSTEM_LOG_TYPE),
  };
}

async function loadAllSettings() {
  if (settingsCache) return settingsCache;
  if (!settingsLoadPromise) {
    settingsLoadPromise = (async () => {
      await ensureDataFile();

      try {
        const raw = await fs.readFile(DATA_FILE, "utf8");
        const parsed = JSON.parse(raw);
        const guilds = parsed.guilds && typeof parsed.guilds === "object" ? parsed.guilds : {};
        const normalizedGuilds = {};
        for (const [guildId, guildSettings] of Object.entries(guilds)) {
          normalizedGuilds[guildId] = normalizeGuildSettings(guildSettings);
        }
        settingsCache = { guilds: normalizedGuilds };
      } catch {
        settingsCache = createDefaultSettingsData();
      }

      return settingsCache;
    })();
  }

  return settingsLoadPromise;
}

async function writeAllSettings(data) {
  await ensureDataFile();
  await atomicWriteFile(DATA_FILE, `${JSON.stringify(data, null, 2)}\n`);
}

async function initializeStorage() {
  await loadAllSettings();
  return settingsCache;
}

async function reloadStorage() {
  settingsCache = null;
  settingsLoadPromise = null;
  return initializeStorage();
}

async function getGuildSettings(guildId) {
  const data = await loadAllSettings();
  return data.guilds[guildId] ?? null;
}

async function setGuildSettings(guildId, patch) {
  return withWriteLock(async () => {
    const data = await loadAllSettings();
    const current = data.guilds[guildId] ?? {
      VOICE_LOG_CHANNEL_ID: null,
      MESSAGE_DELETE_LOG_CHANNEL_ID: null,
      MESSAGE_EDIT_LOG_CHANNEL_ID: null,
      VOICE_RENAME_LOG_CHANNEL_ID: null,
      REACTION_LOG_CHANNEL_ID: null,
      TEMP_CHANNEL_DUMP_CHANNEL_ID: null,
      SYSTEM_MEMBER_LOG_CHANNEL_ID: null,
      SYSTEM_ROLE_LOG_CHANNEL_ID: null,
      SYSTEM_PUNISHMENT_LOG_CHANNEL_ID: null,
      VOICE_LOG_ENABLED: false,
      MESSAGE_DELETE_LOG_ENABLED: false,
      MESSAGE_EDIT_LOG_ENABLED: false,
      VOICE_RENAME_LOG_ENABLED: false,
      REACTION_LOG_ENABLED: false,
      TEMP_CHANNEL_DUMP_ENABLED: false,
      SYSTEM_MEMBER_LOG_ENABLED: false,
      SYSTEM_ROLE_LOG_ENABLED: false,
      SYSTEM_PUNISHMENT_LOG_ENABLED: false,
      SELECTED_LOG_TYPE: "join",
      SELECTED_SYSTEM_LOG_TYPE: "member",
    };

    data.guilds[guildId] = normalizeGuildSettings({
      ...current,
      ...patch,
    });

    await writeAllSettings(data);
    return data.guilds[guildId];
  });
}

async function setSelectedLogType(guildId, selectedLogType) {
  return setGuildSettings(guildId, { SELECTED_LOG_TYPE: selectedLogType });
}

async function setSelectedSystemLogType(guildId, selectedLogType) {
  return setGuildSettings(guildId, { SELECTED_SYSTEM_LOG_TYPE: selectedLogType });
}

module.exports = {
  initializeStorage,
  reloadStorage,
  getGuildSettings,
  setGuildSettings,
  setSelectedLogType,
  setSelectedSystemLogType,
  normalizeGuildSettings,
  normalizeSelectedLogType,
  normalizeSelectedSystemLogType,
  __test__: {
    atomicWriteFile,
  },
};

