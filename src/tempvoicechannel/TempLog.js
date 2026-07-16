const fs = require("node:fs/promises");
const path = require("node:path");
const { AttachmentBuilder } = require("discord.js");
const {
  getVoiceTempSettings,
  isCreatedTempChannel,
  setTempDumpState,
  setTempCleanupState,
  getPendingTempCleanupChannels,
  removeCreatedTempChannel,
} = require("../commands/voiceTempSettingHandler");
const { getGuildSettings } = require("../infrastructure/storage");
const { logDevelopmentInfo } = require("../console/developmentConsole");
const { isAutomationVoiceState } = require("../utils/eventGuards");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DUMP_DIR = path.join(RAILRA_ROOT_DIR, "data");
const runningDumps = new Map();
const MAX_DUMP_MESSAGES = 1000;

function escapeMentions(text) {
  return String(text).replace(/@/g, "@\u200b");
}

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
    if (messages.length >= MAX_DUMP_MESSAGES) break;
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch?.size) break;
    messages.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.last()?.id;
    if (!before) break;
  }
  return messages.slice(0, MAX_DUMP_MESSAGES).sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

async function dumpTempChannel(client, guildId, channelId, dumpMeta = {}) {
  const key = `${guildId}:${channelId}`;
  if (runningDumps.has(key)) return runningDumps.get(key);

  const task = (async () => {
    await setTempDumpState(guildId, channelId, "pending");
    try {
      const channel = await client.channels.fetch(channelId);
      const tempSettings = await getVoiceTempSettings(guildId);
      const ownerId = dumpMeta.ownerId ?? tempSettings.tempChannels?.[channelId]?.ownerId ?? null;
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

      const uploaded = await uploadDump(client, guildId, channelId, outputPath, dumpMeta, ownerId);
      if (uploaded) {
        await fs.rm(outputPath, { force: true });
      }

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

async function uploadDump(client, guildId, channelId, filePath, dumpMeta = {}, ownerId = null) {
  const settings = await getGuildSettings(guildId);
  if (!settings?.TEMP_CHANNEL_DUMP_ENABLED || !settings.TEMP_CHANNEL_DUMP_CHANNEL_ID) return false;

  const logChannel = await client.channels.fetch(settings.TEMP_CHANNEL_DUMP_CHANNEL_ID).catch(() => null);
  if (!logChannel?.isTextBased?.() || typeof logChannel.send !== "function") {
    throw new Error("temp dump upload channel must be a text channel");
  }

  const uploadedAt = Math.floor(Date.now() / 1000);
  const ownerMention = ownerId ? escapeMentions(`<@${ownerId}>`) : "이름 없음";
  const initialName = dumpMeta.initialName ?? "이름 없음";
  const finalName = dumpMeta.finalName ?? "이름 없음";
  const deletedAt = Number.isFinite(dumpMeta.deletedAt) ? dumpMeta.deletedAt : uploadedAt;

  await logChannel.send({
    allowedMentions: { parse: [] },
    flags: 32768,
    components: [
      {
        type: 17,
        accent_color: 0x7c5cff,
        components: [
          { type: 10, content: "## 임시 통화방 기록 내용" },
          { type: 14, divider: true, spacing: 1 },
          {
            type: 10,
            content: [
              `**대상 통화방**\n> <#${channelId}> **(ID: ${channelId})**`,
              `**생성자**\n> ${ownerMention} **(ID: ${ownerId ?? "이름 없음"})**`,
              `**초기 통화방 이름**\n> \`${initialName}\``,
              `**마지막 통화방 이름**\n> \`${finalName}\``,
            ].join("\n"),
          },
          { type: 14, divider: true, spacing: 1 },
          {
            type: 10,
            content: [
              `-# 삭제 시각 - <t:${deletedAt}:F>`,
              `-# 업로드 시각 - <t:${uploadedAt}:F>`,
              `-# 파일명 - ${channelId}.txt`,
            ].join("\n"),
          },
        ],
      },
    ],
  });

  await logChannel.send({
    allowedMentions: { parse: [] },
    files: [new AttachmentBuilder(filePath, { name: `${channelId}.txt` })],
  });

  return true;
}

module.exports = function registerVoiceTempLog(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    try {
      if (!newState.channelId || oldState.channelId === newState.channelId || isAutomationVoiceState(newState.member)) return;
      const settings = await getVoiceTempSettings(newState.guild.id);
      if (!isCreatedTempChannel(settings, newState.channelId)) return;
      logDevelopmentInfo(`[TEMP-VOICE] ${newState.member?.user?.tag ?? newState.member?.id ?? "unknown"} -> ${newState.channel.name}`);
    } catch (error) {
      console.error("임시 통화방 이벤트 로그 처리 실패:", error);
    }
  });
};

module.exports.dumpTempChannel = dumpTempChannel;
module.exports.dumpPath = dumpPath;

async function reprocessPendingTempCleanups(client) {
  const pending = await getPendingTempCleanupChannels();
  const results = { checked: pending.length, removed: 0, retained: 0, retried: 0 };

  for (const item of pending) {
    const { guildId, channelId, channel: meta } = item;

    try {
      const channel = await client.channels.fetch(channelId, { force: true }).catch(() => null);
      if (!channel) {
        await removeCreatedTempChannel(guildId, channelId).catch(() => {});
        await setTempCleanupState(guildId, channelId, {
          cleanupPending: false,
          cleanupState: "completed",
          cleanupLastError: "channel_missing",
        }).catch(() => {});
        results.removed += 1;
        continue;
      }

      if (channel.members?.size > 0) {
        await setTempCleanupState(guildId, channelId, {
          cleanupPending: false,
          cleanupState: "none",
          cleanupLastError: null,
        }).catch(() => {});
        results.retained += 1;
        continue;
      }

      const settings = await getVoiceTempSettings(guildId);
      const currentMeta = settings.tempChannels?.[channelId] ?? meta;
      if (!currentMeta) {
        results.retained += 1;
        continue;
      }

      if (!currentMeta.cleanupPending && currentMeta.cleanupState !== "failed") {
        results.retained += 1;
        continue;
      }

      const dumpState = currentMeta.dump?.state === "completed" ? "completed" : "failed";
      await setTempCleanupState(guildId, channelId, {
        cleanupPending: true,
        cleanupState: "pending",
        cleanupRetryCount: (currentMeta.cleanupRetryCount ?? 0) + 1,
        cleanupLastError: null,
      }).catch(() => {});

      try {
        if (dumpState !== "completed") {
          await dumpTempChannel(client, guildId, channelId, {
            deletedAt: currentMeta.cleanupLastFailedAt ? Math.floor(currentMeta.cleanupLastFailedAt / 1000) : Math.floor(Date.now() / 1000),
            initialName: currentMeta.number ? `${currentMeta.number} 임시 통화방` : "이름 없음",
            finalName: channel.name ?? "이름 없음",
            ownerId: currentMeta.ownerId ?? null,
          });
        }

        const latestChannel = await client.channels.fetch(channelId, { force: true }).catch(() => null);
        if (latestChannel?.members?.size > 0) {
          await setTempCleanupState(guildId, channelId, {
            cleanupPending: false,
            cleanupState: "none",
            cleanupLastError: null,
          }).catch(() => {});
          results.retained += 1;
          continue;
        }

        await latestChannel?.delete("임시 통화방 재처리 정리").catch(() => {});
        await removeCreatedTempChannel(guildId, channelId).catch(() => {});
        await setTempCleanupState(guildId, channelId, {
          cleanupPending: false,
          cleanupState: "completed",
          cleanupLastError: null,
        }).catch(() => {});
        results.retried += 1;
      } catch (error) {
        await setTempCleanupState(guildId, channelId, {
          cleanupPending: true,
          cleanupState: "failed",
          cleanupLastFailedAt: Date.now(),
          cleanupLastError: String(error?.message ?? error),
        }).catch(() => {});
        results.retained += 1;
      }
    } catch (error) {
      results.retained += 1;
      console.error("임시 통화방 재처리 실패:", error);
    }
  }

  return results;
}

module.exports.reprocessPendingTempCleanups = reprocessPendingTempCleanups;
