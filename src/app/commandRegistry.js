const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { commandData: logSettingCommandData } = require("../commands/logsettingCommand");
const { commandData: voiceTempCommandData } = require("../commands/voiceTempSettingCommand");
const { commandData: systemLogSettingCommandData } = require("../commands/systemLogSettingCommand");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DATA_DIR = path.join(RAILRA_ROOT_DIR, "data", "cache");
const SNAPSHOT_FILE = path.join(DATA_DIR, "slash-command-snapshot.json");

const commandData = [logSettingCommandData, voiceTempCommandData, systemLogSettingCommandData];

function getCommandPayload() {
  return commandData.map((command) => command.toJSON());
}

function serializeForHash(value) {
  return JSON.stringify(value, (_key, currentValue) =>
    typeof currentValue === "bigint" ? currentValue.toString() : currentValue,
  );
}

function getCommandHash(payload) {
  return crypto.createHash("sha256").update(serializeForHash(payload)).digest("hex");
}

async function readSnapshot() {
  try {
    const raw = await fs.readFile(SNAPSHOT_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed ? parsed : null;
  } catch {
    return null;
  }
}

async function writeSnapshot(snapshot) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(SNAPSHOT_FILE, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
}

function normalizeCommandPayload(command) {
  const normalized = { ...command };
  delete normalized.id;
  delete normalized.version;
  delete normalized.application_id;
  delete normalized.guild_id;
  delete normalized.permissions;
  delete normalized.default_member_permissions;
  delete normalized.dm_permission;
  delete normalized.nsfw;
  delete normalized.integration_types;
  delete normalized.contexts;
  return normalized;
}

function getRemoteCommandHash(commands) {
  const payload = [...commands]
    .map((command) => normalizeCommandPayload(command.toJSON ? command.toJSON() : command))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return getCommandHash(payload);
}

function getLocalCommandHash(payload) {
  return getCommandHash(
    payload
      .map((command) => normalizeCommandPayload(command))
      .sort((a, b) => String(a.name).localeCompare(String(b.name))),
  );
}

function shouldAutoSync() {
  return process.env.NODE_ENV !== "production" || process.env.SYNC_SLASH_COMMANDS === "1";
}

async function syncSlashCommands(client, options = {}) {
  if (!client.application) return { synced: false, reason: "missing_application" };

  const payload = getCommandPayload();
  const hash = getLocalCommandHash(payload);
  const force = Boolean(options.force);
  const autoSync = options.autoSync ?? shouldAutoSync();

  if (!force && !autoSync) {
    return { synced: false, reason: "auto_sync_disabled", names: commandData.map((command) => command.name) };
  }

  if (!force) {
    const remoteCommands = await client.application.commands.fetch();
    const remoteHash = getRemoteCommandHash(remoteCommands.values());
    if (remoteHash === hash) {
      await writeSnapshot({ hash, updatedAt: new Date().toISOString(), commands: payload });
      return { synced: false, reason: "unchanged_remote", names: commandData.map((command) => command.name) };
    }
  }

  await client.application.commands.set(payload);
  await writeSnapshot({ hash, updatedAt: new Date().toISOString(), commands: payload });

  return { synced: true, reason: force ? "forced" : "changed", names: commandData.map((command) => command.name) };
}

async function registerSlashCommands(client) {
  return syncSlashCommands(client);
}

module.exports = { registerSlashCommands, syncSlashCommands };
