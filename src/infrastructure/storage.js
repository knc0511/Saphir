const fs = require("node:fs/promises");
const path = require("node:path");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DATA_DIR = path.join(RAILRA_ROOT_DIR, "data");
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

const LOG_TYPE_CHANNEL_KEYS = {
  join: "VOICE_LOG_CHANNEL_ID",
  leave: "VOICE_LOG_CHANNEL_ID",
  message_delete: "MESSAGE_DELETE_LOG_CHANNEL_ID",
  message_edit: "MESSAGE_EDIT_LOG_CHANNEL_ID",
  voice_rename: "VOICE_RENAME_LOG_CHANNEL_ID",
  reaction: "REACTION_LOG_CHANNEL_ID",
  temp_dump: "TEMP_CHANNEL_DUMP_CHANNEL_ID",
  temp_voice: "TEMP_CHANNEL_DUMP_CHANNEL_ID",
};

const LOG_TYPE_ENABLED_KEYS = {
  join: "VOICE_LOG_ENABLED",
  leave: "VOICE_LOG_ENABLED",
  message_delete: "MESSAGE_DELETE_LOG_ENABLED",
  message_edit: "MESSAGE_EDIT_LOG_ENABLED",
  voice_rename: "VOICE_RENAME_LOG_ENABLED",
  reaction: "REACTION_LOG_ENABLED",
  temp_dump: "TEMP_CHANNEL_DUMP_ENABLED",
  temp_voice: "TEMP_CHANNEL_DUMP_ENABLED",
};

let writeQueue = Promise.resolve();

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
    await fs.writeFile(DATA_FILE, JSON.stringify({ guilds: {} }, null, 2), "utf8");
  }
}

function normalizeSelectedLogType(value) {
  return VALID_SELECTED_LOG_TYPES.has(value) ? value : "join";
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
    SELECTED_LOG_TYPE: normalizeSelectedLogType(
      rawSettings.SELECTED_LOG_TYPE === "temp_dump" ? "temp_voice" : rawSettings.SELECTED_LOG_TYPE,
    ),
  };
}

async function readAllSettings() {
  await ensureDataFile();

  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);

    if (!parsed.guilds || typeof parsed.guilds !== "object") {
      return { guilds: {} };
    }

    const normalizedGuilds = {};
    for (const [guildId, guildSettings] of Object.entries(parsed.guilds)) {
      normalizedGuilds[guildId] = normalizeGuildSettings(guildSettings);
    }

    return { guilds: normalizedGuilds };
  } catch {
    return { guilds: {} };
  }
}

async function writeAllSettings(data) {
  await ensureDataFile();
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

async function getGuildSettings(guildId) {
  const data = await readAllSettings();
  return data.guilds[guildId] ?? null;
}

async function setGuildSettings(guildId, patch) {
  return withWriteLock(async () => {
    const data = await readAllSettings();
    const current = data.guilds[guildId] ?? {
      VOICE_LOG_CHANNEL_ID: null,
      MESSAGE_DELETE_LOG_CHANNEL_ID: null,
      MESSAGE_EDIT_LOG_CHANNEL_ID: null,
      VOICE_RENAME_LOG_CHANNEL_ID: null,
      REACTION_LOG_CHANNEL_ID: null,
      TEMP_CHANNEL_DUMP_CHANNEL_ID: null,
      VOICE_LOG_ENABLED: false,
      MESSAGE_DELETE_LOG_ENABLED: false,
      MESSAGE_EDIT_LOG_ENABLED: false,
      VOICE_RENAME_LOG_ENABLED: false,
      REACTION_LOG_ENABLED: false,
      TEMP_CHANNEL_DUMP_ENABLED: false,
      SELECTED_LOG_TYPE: "join",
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

function getLogChannelIdForType(settings, logType) {
  const key = LOG_TYPE_CHANNEL_KEYS[logType];
  if (!key) return null;
  return settings?.[key] ?? null;
}

module.exports = {
  getGuildSettings,
  setGuildSettings,
  setSelectedLogType,
  getLogChannelIdForType,
};
