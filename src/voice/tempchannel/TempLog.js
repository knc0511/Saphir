const fs = require("node:fs/promises");
const path = require("node:path");
const { AttachmentBuilder } = require("discord.js");
const { getGuildSettings } = require("../../infrastructure/storage");
const {
  removeCreatedTempChannel,
  removeTempDumpPendingChannel,
  markTempDumpCompletedChannel,
} = require("../../commands/voiceTempSettingHandler");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..", "..");
const DUMP_DIR = path.join(RAILRA_ROOT_DIR, "data", "tempchannel-dumps");

const runningDumps = new Map();

function getDumpKey(guildId, channelId) {
  return `${guildId}:${channelId}`;
}

function formatLine(message) {
  const timestamp = new Date(message.createdTimestamp).toISOString();
  const author = message.author ? `${message.author.tag} (${message.author.id})` : `Unknown (${message.author?.id ?? "unknown"})`;
  const content = message.content?.trim() ? message.content.trim() : "(no content)";
  const attachments = [...message.attachments.values()].map((attachment) => attachment.url);
  const embedCount = message.embeds.length;

  const parts = [`[${timestamp}] ${author}`, content];
  if (attachments.length) parts.push(`attachments: ${attachments.join(", ")}`);
  if (embedCount) parts.push(`embeds: ${embedCount}`);
  return parts.join("\n");
}

async function fetchAllMessages(channel) {
  if (!channel?.isTextBased?.() || typeof channel.messages?.fetch !== "function") {
    return [];
  }

  const allMessages = [];
  let before;

  while (true) {
    const batch = await channel.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch || batch.size === 0) break;

    const messages = [...batch.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    allMessages.unshift(...messages);

    if (batch.size < 100) break;
    before = batch.last()?.id;
    if (!before) break;
  }

  return allMessages;
}

async function ensureDumpPath(guildId) {
  const dir = path.join(DUMP_DIR, guildId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

async function writeTranscript(guildId, channelId, content) {
  const dir = await ensureDumpPath(guildId);
  const filePath = path.join(dir, `${channelId}.txt`);
  await fs.writeFile(filePath, content, "utf8");
  return filePath;
}

async function sendTranscript(client, guildId, channelName, filePath) {
  const settings = await getGuildSettings(guildId);
  if (!settings?.VOICE_LOG_ENABLED) {
    throw new Error("VOICE_LOG_ENABLED is disabled");
  }

  const logChannelId = settings.VOICE_LOG_CHANNEL_ID;
  if (!logChannelId) {
    throw new Error("VOICE_LOG_CHANNEL_ID is missing");
  }

  const logChannel = await client.channels.fetch(logChannelId);
  if (!logChannel || !logChannel.isTextBased() || typeof logChannel.send !== "function") {
    throw new Error("Log channel is not text-based");
  }

  await logChannel.send({
    content: `임시통화방 채팅 로그: ${channelName ?? "알 수 없음"}`,
    files: [new AttachmentBuilder(filePath, { name: path.basename(filePath) })],
  });
}

async function finalizeDump(client, guildId, channelId) {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) {
    throw new Error("Temp channel no longer exists");
  }

  const messages = await fetchAllMessages(channel);
  const transcriptLines = [
    `Guild ID: ${guildId}`,
    `Channel ID: ${channelId}`,
    `Channel Name: ${channel.name ?? "알 수 없음"}`,
    `Generated At: ${new Date().toISOString()}`,
    "",
    messages.length ? messages.map(formatLine).join("\n\n---\n\n") : "(수집 가능한 메시지가 없습니다.)",
    "",
  ];

  const filePath = await writeTranscript(guildId, channelId, transcriptLines.join("\n"));
  await sendTranscript(client, guildId, channel.name ?? "알 수 없음", filePath);

  await markTempDumpCompletedChannel(guildId, channelId).catch(() => {});
  await removeTempDumpPendingChannel(guildId, channelId).catch(() => {});
  await removeCreatedTempChannel(guildId, channelId).catch(() => {});

  await channel.delete("임시통화방 로그 덤프 완료").catch(() => {});
}

async function queueTempChannelDump(client, guildId, channelId) {
  const key = getDumpKey(guildId, channelId);
  if (runningDumps.has(key)) {
    return runningDumps.get(key);
  }

  const task = (async () => {
    try {
      await finalizeDump(client, guildId, channelId);
    } finally {
      runningDumps.delete(key);
    }
  })();

  runningDumps.set(key, task);
  return task;
}

module.exports = function registerVoiceTempLog() {
  // Dump jobs are triggered from TempDelete after deactivation.
};

module.exports.queueTempChannelDump = queueTempChannelDump;
