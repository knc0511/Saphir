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
const MAX_ATTACHMENTS_PER_MESSAGE = 10;
const DUMP_SKIP_REASON_NOT_CONFIGURED = "dump_log_channel_not_configured";

function dumpPath(channelId, dumpDir = DUMP_DIR) {
  return path.join(dumpDir, `${channelId}.txt`);
}

function attachmentRootPath(channelId, dumpDir = DUMP_DIR) {
  return path.join(dumpDir, channelId);
}

function attachmentDirPath(channelId, dumpDir = DUMP_DIR) {
  return path.join(attachmentRootPath(channelId, dumpDir), "attachments");
}

function isDumpLogConfigured(settings) {
  return Boolean(settings?.TEMP_CHANNEL_DUMP_ENABLED && settings.TEMP_CHANNEL_DUMP_CHANNEL_ID);
}

async function cleanupDumpFiles(channelId, dumpDir = DUMP_DIR, fileSystem = fs) {
  const outputPath = dumpPath(channelId, dumpDir);
  await Promise.all([
    fileSystem.rm(outputPath, { force: true }),
    fileSystem.rm(`${outputPath}.tmp`, { force: true }),
    fileSystem.rm(attachmentRootPath(channelId, dumpDir), { recursive: true, force: true }),
  ]);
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

function sanitizeFileName(fileName) {
  const sanitized = String(fileName ?? "attachment")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/^\.+$/, "_")
    .slice(0, 120);
  return sanitized || "attachment";
}

function buildAttachmentFileName(message, index, attachment) {
  const messageId = sanitizeFileName(message.id ?? "message");
  const attachmentName = sanitizeFileName(attachment.name ?? attachment.id ?? `attachment-${index + 1}`);
  return `${messageId}_${index + 1}_${attachmentName}`;
}

async function defaultDownloadAttachment(url) {
  const response = await fetch(url);
  if (!response?.ok) {
    throw new Error(`attachment download failed (${response?.status ?? "unknown"}): ${url}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function downloadMessageAttachments(messages, channelId, dumpDir = DUMP_DIR, fileSystem = fs, downloadAttachment = defaultDownloadAttachment) {
  const attachmentDir = attachmentDirPath(channelId, dumpDir);
  const attachmentDumpMap = new Map();
  const files = [];

  for (const message of messages) {
    const attachments = [...(message.attachments?.values?.() ?? [])];
    if (!attachments.length) continue;

    await fileSystem.mkdir(attachmentDir, { recursive: true });
    const downloaded = [];

    for (const [index, attachment] of attachments.entries()) {
      if (!attachment.url) throw new Error(`attachment URL missing for message ${message.id ?? "unknown"}`);

      const storedName = buildAttachmentFileName(message, index, attachment);
      const filePath = path.join(attachmentDir, storedName);
      const temporaryPath = `${filePath}.tmp`;
      const content = await downloadAttachment(attachment.url, attachment);
      await fileSystem.writeFile(temporaryPath, content);

      const file = await fileSystem.stat(temporaryPath);
      if (!file.isFile() || file.size === 0) throw new Error(`attachment download validation failed for ${storedName}`);
      await fileSystem.rename(temporaryPath, filePath);

      const record = {
        originalName: attachment.name ?? "unknown",
        storedName,
        path: filePath,
        url: attachment.url,
        contentType: attachment.contentType ?? null,
        size: attachment.size ?? file.size,
        status: "downloaded",
      };
      downloaded.push(record);
      files.push(record);
    }

    attachmentDumpMap.set(message.id, downloaded);
  }

  return { attachmentDumpMap, files };
}

function chunkArray(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

async function uploadDump(client, guildId, channelId, filePath, dumpMeta = {}, ownerId = null, attachmentFiles = [], dependencies = {}) {
  const getSettings = dependencies.getGuildSettings ?? getGuildSettings;
  const settings = await getSettings(guildId);
  if (!isDumpLogConfigured(settings)) return false;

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

  for (const chunk of chunkArray(attachmentFiles, MAX_ATTACHMENTS_PER_MESSAGE)) {
    await logChannel.send({
      allowedMentions: { parse: [] },
      files: chunk.map((attachment) => new AttachmentBuilder(attachment.path, { name: attachment.storedName })),
    });
  }
  return true;
}

async function dumpTempChannel(client, guildId, channelId, dumpMeta = {}, dependencies = {}) {
  const fileSystem = dependencies.fs ?? fs;
  const dumpDir = dependencies.dumpDir ?? DUMP_DIR;
  const getSettings = dependencies.getGuildSettings ?? getGuildSettings;
  const getTempSettings = dependencies.getVoiceTempSettings ?? getVoiceTempSettings;
  const setDumpState = dependencies.setTempDumpState ?? setTempDumpState;
  const downloadAttachment = dependencies.downloadAttachment ?? defaultDownloadAttachment;
  const key = `${guildId}:${channelId}`;
  if (runningDumps.has(key)) return runningDumps.get(key);

  const task = (async () => {
    try {
      const logSettings = await getSettings(guildId);
      if (!isDumpLogConfigured(logSettings)) {
        await cleanupDumpFiles(channelId, dumpDir, fileSystem);
        return { skipped: true, reason: DUMP_SKIP_REASON_NOT_CONFIGURED };
      }

      await setDumpState(guildId, channelId, "pending");
      const channel = await client.channels.fetch(channelId);
      const settings = await getTempSettings(guildId);
      const ownerId = dumpMeta.ownerId ?? settings.tempChannels?.[channelId]?.ownerId ?? null;
      const owner = ownerId && channel?.guild?.members?.fetch
        ? await channel.guild.members.fetch(ownerId).catch(() => null)
        : null;
      const ownerName = owner?.user?.tag ?? owner?.user?.username ?? "알 수 없음";
      const messages = await fetchAllMessages(channel);
      const attachmentDump = await downloadMessageAttachments(messages, channelId, dumpDir, fileSystem, downloadAttachment);
      const body = messages.length ? formatGroupedMessages(messages, attachmentDump.attachmentDumpMap) : "(메시지 기록 없음)";

      await fileSystem.mkdir(dumpDir, { recursive: true });
      const outputPath = dumpPath(channelId, dumpDir);
      const temporaryPath = `${outputPath}.tmp`;
      await fileSystem.writeFile(temporaryPath, [
        `Guild ID: ${guildId}`,
        `Channel ID: ${channelId}`,
        `Channel Name: ${channel?.name ?? "알 수 없음"}`,
        `Owner: ${ownerName} (${ownerId ?? "알 수 없음"})`,
        `Generated At: ${new Date().toISOString()}`,
        "",
        body,
        "",
      ].join("\n"), "utf8");

      const file = await fileSystem.stat(temporaryPath);
      if (!file.isFile() || file.size === 0) throw new Error("임시통화방 덤프 파일 검증에 실패했습니다.");
      await fileSystem.rename(temporaryPath, outputPath);
      const savedFile = await fileSystem.stat(outputPath);
      if (!savedFile.isFile() || savedFile.size === 0) throw new Error("임시통화방 덤프 저장 검증에 실패했습니다.");

      if (await uploadDump(client, guildId, channelId, outputPath, dumpMeta, ownerId, attachmentDump.files, { getGuildSettings: async () => logSettings })) {
        await fileSystem.rm(outputPath, { force: true });
        await fileSystem.rm(attachmentRootPath(channelId, dumpDir), { recursive: true, force: true });
      }
      await setDumpState(guildId, channelId, "completed");
      return { skipped: false, path: outputPath };
    } catch (error) {
      await fileSystem.rm(`${dumpPath(channelId, dumpDir)}.tmp`, { force: true }).catch(() => {});
      await fileSystem.rm(attachmentRootPath(channelId, dumpDir), { recursive: true, force: true }).catch(() => {});
      await setDumpState(guildId, channelId, "failed").catch(() => {});
      throw error;
    } finally {
      runningDumps.delete(key);
    }
  })();

  runningDumps.set(key, task);
  return task;
}

module.exports = {
  dumpTempChannel,
  dumpPath,
  __test__: {
    DUMP_SKIP_REASON_NOT_CONFIGURED,
    cleanupDumpFiles,
    downloadMessageAttachments,
    isDumpLogConfigured,
  },
};
