const fs = require("node:fs/promises");
const path = require("node:path");
const { AttachmentBuilder } = require("discord.js");
const { getVoiceTempSettings, setTempDumpState } = require("../commands/voiceTempSettingHandler");
const { getGuildSettings } = require("../infrastructure/storage");
const { formatGroupedMessages } = require("./TempDumpFormatter");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DUMP_DIR = path.join(RAILRA_ROOT_DIR, "data", "dumps");
const runningDumps = new Map();
const MAX_DUMP_MESSAGES = 1000;

function dumpPath(channelId) {
  return path.join(DUMP_DIR, `${channelId}.txt`);
}

function escapeMentions(text) {
  return String(text).replace(/@/g, "@\u200b");
}

async function fetchAllMessages(channel) {
  if (!channel?.isTextBased?.() || typeof channel.messages?.fetch !== "function") return [];
  const messages = [];
  let before;
  while (messages.length < MAX_DUMP_MESSAGES) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch?.size) break;
    messages.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.last()?.id;
    if (!before) break;
  }
  return messages.slice(0, MAX_DUMP_MESSAGES).sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

async function uploadDump(client, guildId, channelId, filePath, dumpMeta = {}, ownerId = null) {
  const settings = await getGuildSettings(guildId);
  if (!settings?.TEMP_CHANNEL_DUMP_ENABLED || !settings.TEMP_CHANNEL_DUMP_CHANNEL_ID) return false;

  const logChannel = await client.channels.fetch(settings.TEMP_CHANNEL_DUMP_CHANNEL_ID).catch(() => null);
  if (!logChannel?.isTextBased?.() || typeof logChannel.send !== "function") {
    throw new Error("임시통화방 덤프 업로드 채널은 텍스트 채널이어야 합니다.");
  }

  const uploadedAt = Math.floor(Date.now() / 1000);
  const deletedAt = Number.isFinite(dumpMeta.deletedAt) ? dumpMeta.deletedAt : uploadedAt;
  const ownerMention = ownerId ? escapeMentions(`<@${ownerId}>`) : "알 수 없음";
  const initialName = dumpMeta.initialName ?? "알 수 없음";
  const finalName = dumpMeta.finalName ?? "알 수 없음";

  await logChannel.send({
    allowedMentions: { parse: [] },
    flags: 32768,
    components: [{
      type: 17,
      accent_color: 0x7c5cff,
      components: [
        { type: 10, content: "## 임시통화방 채팅 기록" },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: [
          `**대상 통화방**\n> <#${channelId}> **(ID: ${channelId})**`,
          `**생성자**\n> ${ownerMention} **(ID: ${ownerId ?? "알 수 없음"})**`,
          `**초기 통화방 이름**\n> \`${initialName}\``,
          `**마지막 통화방 이름**\n> \`${finalName}\``,
        ].join("\n") },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: [
          `-# 삭제된 시각 - <t:${deletedAt}:F>`,
          `-# 업로드된 시각 - <t:${uploadedAt}:F>`,
          `-# 파일명 - ${channelId}.txt`,
        ].join("\n") },
      ],
    }],
  });

  await logChannel.send({
    allowedMentions: { parse: [] },
    files: [new AttachmentBuilder(filePath, { name: `${channelId}.txt` })],
  });
  return true;
}

async function dumpTempChannel(client, guildId, channelId, dumpMeta = {}) {
  const key = `${guildId}:${channelId}`;
  if (runningDumps.has(key)) return runningDumps.get(key);

  const task = (async () => {
    await setTempDumpState(guildId, channelId, "pending");
    try {
      const channel = await client.channels.fetch(channelId);
      const settings = await getVoiceTempSettings(guildId);
      const ownerId = dumpMeta.ownerId ?? settings.tempChannels?.[channelId]?.ownerId ?? null;
      const owner = ownerId && channel?.guild?.members?.fetch
        ? await channel.guild.members.fetch(ownerId).catch(() => null)
        : null;
      const ownerName = owner?.user?.tag ?? owner?.user?.username ?? "알 수 없음";
      const messages = await fetchAllMessages(channel);
      const body = messages.length ? formatGroupedMessages(messages) : "(메시지 기록 없음)";

      await fs.mkdir(DUMP_DIR, { recursive: true });
      const outputPath = dumpPath(channelId);
      const temporaryPath = `${outputPath}.tmp`;
      await fs.writeFile(temporaryPath, [
        `Guild ID: ${guildId}`,
        `Channel ID: ${channelId}`,
        `Channel Name: ${channel?.name ?? "알 수 없음"}`,
        `Owner: ${ownerName} (${ownerId ?? "알 수 없음"})`,
        `Generated At: ${new Date().toISOString()}`,
        "",
        body,
        "",
      ].join("\n"), "utf8");

      const file = await fs.stat(temporaryPath);
      if (!file.isFile() || file.size === 0) throw new Error("임시통화방 덤프 파일 검증에 실패했습니다.");
      await fs.rename(temporaryPath, outputPath);
      const savedFile = await fs.stat(outputPath);
      if (!savedFile.isFile() || savedFile.size === 0) throw new Error("임시통화방 덤프 저장 검증에 실패했습니다.");

      if (await uploadDump(client, guildId, channelId, outputPath, dumpMeta, ownerId)) {
        await fs.rm(outputPath, { force: true });
      }
      await setTempDumpState(guildId, channelId, "completed");
      return outputPath;
    } catch (error) {
      await fs.rm(`${dumpPath(channelId)}.tmp`, { force: true }).catch(() => {});
      await setTempDumpState(guildId, channelId, "failed").catch(() => {});
      throw error;
    } finally {
      runningDumps.delete(key);
    }
  })();

  runningDumps.set(key, task);
  return task;
}

module.exports = { dumpTempChannel, dumpPath };
