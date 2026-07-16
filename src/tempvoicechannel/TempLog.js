const fs = require("node:fs/promises");
const path = require("node:path");
const { getVoiceTempSettings, isCreatedTempChannel, setTempDumpState } = require("../commands/voiceTempSettingHandler");
const { logDevelopmentInfo } = require("../console/developmentConsole");
const { isAutomationVoiceState } = require("../utils/logGuards");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..", "..");
const DUMP_DIR = path.join(RAILRA_ROOT_DIR, "data");
const runningDumps = new Map();

function dumpPath(channelId) {
  return path.join(DUMP_DIR, `${channelId}.txt`);
}

function formatMessage(message) {
  const timestamp = new Date(message.createdTimestamp).toISOString();
  const author = message.author ? `${message.author.tag ?? message.author.username} (${message.author.id})` : "Unknown";
  const content = message.content?.trim() || "(no content)";
  const attachments = [...(message.attachments?.values?.() ?? [])].map((attachment) => attachment.url);
  const embeds = message.embeds?.length ?? 0;
  return [`[${timestamp}] ${author}`, content, attachments.length ? `attachments: ${attachments.join(", ")}` : null, `embeds: ${embeds}`].filter(Boolean).join("\n");
}

function getAuthorKey(message) {
  return message.author?.id ?? "unknown";
}

function formatSpeakerBlock(messages) {
  const firstMessage = messages[0];
  const author = firstMessage.author
    ? `${firstMessage.author.tag ?? firstMessage.author.username} (${firstMessage.author.id})`
    : "Unknown";
  return [
    `===== ${author} =====`,
    "",
    ...messages.flatMap((message) => [
      `[${new Date(message.createdTimestamp).toISOString()}]`,
      formatMessage(message).split("\n").slice(1).join("\n"),
      "",
    ]),
  ].join("\n").trimEnd();
}

function formatGroupedMessages(messages) {
  const grouped = new Map();
  for (const message of messages) {
    const key = getAuthorKey(message);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(message);
  }
  return [...grouped.values()].map((group) => formatSpeakerBlock(group)).join("\n\n");
}

async function fetchAllMessages(channel) {
  if (!channel?.isTextBased?.() || typeof channel.messages?.fetch !== "function") return [];
  const messages = [];
  let before;
  while (true) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch?.size) break;
    messages.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.last()?.id;
    if (!before) break;
  }
  return messages.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

async function dumpTempChannel(client, guildId, channelId) {
  const key = `${guildId}:${channelId}`;
  if (runningDumps.has(key)) return runningDumps.get(key);

  const task = (async () => {
    await setTempDumpState(guildId, channelId, "pending");
    try {
      const channel = await client.channels.fetch(channelId);
      const tempSettings = await getVoiceTempSettings(guildId);
      const ownerId = tempSettings.tempChannels?.[channelId]?.ownerId ?? null;
      const owner = ownerId && channel?.guild?.members?.fetch
        ? await channel.guild.members.fetch(ownerId).catch(() => null)
        : null;
      const ownerName = owner?.user?.tag ?? owner?.user?.username ?? "unknown";
      const messages = await fetchAllMessages(channel);
      const body = messages.length ? formatGroupedMessages(messages) : "(no message history)";

      await fs.mkdir(DUMP_DIR, { recursive: true });
      const outputPath = dumpPath(channelId);
      const temporaryPath = `${outputPath}.tmp`;

      await fs.writeFile(
        temporaryPath,
        [
          `Guild ID: ${guildId}`,
          `Channel ID: ${channelId}`,
          `Channel Name: ${channel?.name ?? "unknown"}`,
          `Owner: ${ownerName} (${ownerId ?? "unknown"})`,
          `Generated At: ${new Date().toISOString()}`,
          "",
          body,
          "",
        ].join("\n"),
        "utf8",
      );

      const file = await fs.stat(temporaryPath);
      if (!file.isFile() || file.size === 0) throw new Error("temp channel dump file validation failed");

      await fs.rename(temporaryPath, outputPath);
      const savedFile = await fs.stat(outputPath);
      if (!savedFile.isFile() || savedFile.size === 0) throw new Error("temp channel dump save validation failed");

      await setTempDumpState(guildId, channelId, "completed");
      return outputPath;
    } catch (error) {
      await fs.rm(dumpPath(channelId) + ".tmp", { force: true }).catch(() => {});
      await setTempDumpState(guildId, channelId, "failed").catch(() => {});
      throw error;
    } finally {
      runningDumps.delete(key);
    }
  })();

  runningDumps.set(key, task);
  return task;
}

module.exports = function registerVoiceTempLog(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    if (!newState.channelId || oldState.channelId === newState.channelId || isAutomationVoiceState(newState.member)) return;
    const settings = await getVoiceTempSettings(newState.guild.id);
    if (!isCreatedTempChannel(settings, newState.channelId)) return;
    logDevelopmentInfo(`[TEMP-VOICE] ${newState.member?.user?.tag ?? newState.member?.id ?? "unknown"} -> ${newState.channel.name}`);
  });
};

module.exports.dumpTempChannel = dumpTempChannel;
module.exports.dumpPath = dumpPath;
