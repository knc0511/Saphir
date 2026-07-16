const fs = require("node:fs/promises");
const path = require("node:path");
const { AttachmentBuilder } = require("discord.js");
const { getVoiceTempSettings, setTempDumpState } = require("../commands/voiceTempSettingHandler");
const { getGuildSettings } = require("../infrastructure/storage");
const { formatGroupedMessages } = require("./TempDumpFormatter");
const { withRetry } = require("../utils/retryOperation");
const {
  buildAttachmentUploadBatches,
  prepareAttachmentUpload,
  resolveAttachmentSizeLimit,
} = require("../utils/attachmentUpload");
const { sendMessageWithStableNonce } = require("../utils/discordMessage");
const { WorkQueue } = require("../utils/workQueue");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DUMP_DIR = path.join(RAILRA_ROOT_DIR, "data", "dumps");
const runningDumps = new Map();
const dumpUploadQueue = new WorkQueue();
const MAX_DUMP_MESSAGES = 1000;
const MAX_ATTACHMENTS_PER_MESSAGE = 10;
const ATTACHMENT_DOWNLOAD_ATTEMPTS = 3;
const ATTACHMENT_DOWNLOAD_COOLDOWN_MS = 1000;
const DUMP_SKIP_REASON_NOT_CONFIGURED = "dump_log_channel_not_configured";

function formatKoreanDateTime(timestamp = Date.now()) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(timestamp));
}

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

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeDownloadRetryOptions(options = {}) {
  return {
    attempts: Number.isInteger(options.attempts) && options.attempts > 0 ? options.attempts : ATTACHMENT_DOWNLOAD_ATTEMPTS,
    cooldownMs: Number.isFinite(options.cooldownMs) && options.cooldownMs >= 0 ? options.cooldownMs : ATTACHMENT_DOWNLOAD_COOLDOWN_MS,
    sleep: typeof options.sleep === "function" ? options.sleep : delay,
  };
}

async function defaultDownloadAttachment(url) {
  const response = await fetch(url);
  if (!response?.ok) {
    throw new Error(`attachment download failed (${response?.status ?? "unknown"}): ${url}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function downloadAttachmentWithRetry(url, attachment, downloadAttachment, retryOptions = {}) {
  const { attempts, cooldownMs, sleep } = normalizeDownloadRetryOptions(retryOptions);
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const content = await downloadAttachment(url, attachment, { attempt, attempts });
      const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content ?? []);
      if (buffer.length === 0) {
        throw new Error(`attachment download returned empty content: ${url}`);
      }
      return buffer;
    } catch (error) {
      lastError = error;
      if (attempt >= attempts) break;
      await sleep(cooldownMs, { attempt, attempts, url, attachment, error });
    }
  }

  throw new Error(
    `attachment download failed after ${attempts} attempts (${attachment?.name ?? attachment?.id ?? url}): ${lastError?.message ?? lastError}`,
    { cause: lastError },
  );
}

async function fetchAllMessages(channel, retryOptions = {}) {
  if (!channel?.isTextBased?.() || typeof channel.messages?.fetch !== "function") return [];

  const messages = [];
  let before;
  while (messages.length < MAX_DUMP_MESSAGES) {
    const batch = await withRetry(
      () => channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) }),
      retryOptions,
    );
    if (!batch?.size) break;
    messages.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.last()?.id;
    if (!before) break;
  }

  return messages.slice(0, MAX_DUMP_MESSAGES).sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

async function cleanupDumpFiles(channelId, dumpDir = DUMP_DIR, fileSystem = fs) {
  const outputPath = dumpPath(channelId, dumpDir);
  await Promise.all([
    fileSystem.rm(outputPath, { force: true }),
    fileSystem.rm(`${outputPath}.tmp`, { force: true }),
    fileSystem.rm(attachmentRootPath(channelId, dumpDir), { recursive: true, force: true }),
  ]);
}

async function downloadMessageAttachments(
  messages,
  channelId,
  dumpDir = DUMP_DIR,
  fileSystem = fs,
  downloadAttachment = defaultDownloadAttachment,
  retryOptions = {},
) {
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
      const content = await downloadAttachmentWithRetry(attachment.url, attachment, downloadAttachment, retryOptions);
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

async function uploadDump(
  client,
  guildId,
  channelId,
  filePath,
  dumpMeta = {},
  ownerId = null,
  attachmentFiles = [],
  dependencies = {},
) {
  const getSettings = dependencies.getGuildSettings ?? getGuildSettings;
  const settings = await getSettings(guildId);
  if (!isDumpLogConfigured(settings)) return false;

  const retryOptions = dependencies.retryOptions ?? {};
  const attachmentSizeLimit = resolveAttachmentSizeLimit({
    attachmentSizeLimit: dependencies.attachmentSizeLimit,
    interaction: dependencies.interaction,
  });
  const logChannel = await withRetry(
    () => client.channels.fetch(settings.TEMP_CHANNEL_DUMP_CHANNEL_ID),
    retryOptions,
  ).catch(() => null);

  if (!logChannel?.isTextBased?.() || typeof logChannel.send !== "function") {
    throw new Error("임시방 덤프 로그 채널이 텍스트 채널이 아닙니다.");
  }

  const noncePrefix = [
    "railra-temp-dump",
    guildId,
    channelId,
    settings.TEMP_CHANNEL_DUMP_CHANNEL_ID,
  ];
  const sendLog = (payload, segment) => sendMessageWithStableNonce(
    logChannel,
    payload,
    [...noncePrefix, ...segment],
    retryOptions,
    { createNonce: dependencies.createMessageNonce },
  );
  const uploadedAt = Math.floor(Date.now() / 1000);
  const deletedAt = Number.isFinite(dumpMeta.deletedAt) ? dumpMeta.deletedAt : uploadedAt;
  const ownerMention = ownerId ? `<@${ownerId}>` : "알 수 없음";
  const initialName = dumpMeta.initialName ?? "알 수 없음";
  const finalName = dumpMeta.finalName ?? "알 수 없음";

  await sendLog({
    allowedMentions: ownerId ? { users: [ownerId] } : { parse: [] },
    flags: 32768,
    components: [{
      type: 17,
      accent_color: 0x7c5cff,
      components: [
        { type: 10, content: "## 임시통화방 기록" },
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
  }, ["header"]);

  await sendLog({
    allowedMentions: { parse: [] },
    files: [new AttachmentBuilder(filePath, { name: `${channelId}.txt` })],
  }, ["transcript"]);

  const fileSystem = dependencies.fs ?? fs;
  const preparedAttachments = await prepareAttachmentUpload(attachmentFiles, {
    attachmentSizeLimit,
    fs: fileSystem,
    createSplitZip: dependencies.createSplitZip,
    splitZipMarginBytes: dependencies.splitZipMarginBytes,
  });

  try {
    const uploadBatches = await buildAttachmentUploadBatches(preparedAttachments.uploadFiles, {
      attachmentSizeLimit,
      fs: fileSystem,
      maxFilesPerMessage: MAX_ATTACHMENTS_PER_MESSAGE,
    });

    for (const chunk of uploadBatches) {
      await sendLog({
        allowedMentions: { parse: [] },
        files: chunk.map((attachment) => new AttachmentBuilder(attachment.uploadPath, { name: attachment.uploadName })),
      }, ["attachments", ...chunk.map((attachment) => attachment.uploadName)]);
    }
  } finally {
    await Promise.allSettled(preparedAttachments.cleanupPaths.map((cleanupPath) => fileSystem.rm(cleanupPath, { force: true })));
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
  const downloadRetryOptions = {
    attempts: dependencies.downloadRetryAttempts,
    cooldownMs: dependencies.downloadRetryCooldownMs,
    sleep: dependencies.sleep,
  };
  const restRetryOptions = {
    attempts: dependencies.restRetryAttempts,
    cooldownMs: dependencies.restRetryCooldownMs,
    sleep: dependencies.restSleep ?? dependencies.sleep,
  };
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
      const channel = await withRetry(() => client.channels.fetch(channelId), restRetryOptions);
      const settings = await getTempSettings(guildId);
      const ownerId = dumpMeta.ownerId ?? settings.tempChannels?.[channelId]?.ownerId ?? null;
      const owner = ownerId && channel?.guild?.members?.fetch
        ? await channel.guild.members.fetch(ownerId).catch(() => null)
        : null;
      const ownerName = owner?.user?.tag ?? owner?.user?.username ?? "알 수 없음";
      const messages = await fetchAllMessages(channel, restRetryOptions);
      const attachmentDump = await downloadMessageAttachments(
        messages,
        channelId,
        dumpDir,
        fileSystem,
        downloadAttachment,
        downloadRetryOptions,
      );
      const body = messages.length ? formatGroupedMessages(messages, attachmentDump.attachmentDumpMap) : "(메시지 기록 없음)";

      await fileSystem.mkdir(dumpDir, { recursive: true });
      const outputPath = dumpPath(channelId, dumpDir);
      const temporaryPath = `${outputPath}.tmp`;
      await fileSystem.writeFile(temporaryPath, [
        `Guild ID: ${guildId}`,
        `Channel ID: ${channelId}`,
        `Channel Name: ${channel?.name ?? "알 수 없음"}`,
        `Owner: ${ownerName} (${ownerId ?? "알 수 없음"})`,
        `Generated At: ${formatKoreanDateTime()}`,
        "",
        body,
        "",
      ].join("\n"), "utf8");

      const file = await fileSystem.stat(temporaryPath);
      if (!file.isFile() || file.size === 0) throw new Error("임시방 덤프 파일 검증에 실패했습니다.");
      await fileSystem.rename(temporaryPath, outputPath);
      const savedFile = await fileSystem.stat(outputPath);
      if (!savedFile.isFile() || savedFile.size === 0) throw new Error("임시방 덤프 저장 검증에 실패했습니다.");

      if (await dumpUploadQueue.enqueue(key, () => uploadDump(client, guildId, channelId, outputPath, dumpMeta, ownerId, attachmentDump.files, {
        getGuildSettings: async () => logSettings,
        retryOptions: restRetryOptions,
        attachmentSizeLimit: dependencies.attachmentSizeLimit,
        createSplitZip: dependencies.createSplitZip,
        fs: fileSystem,
        splitZipMarginBytes: dependencies.splitZipMarginBytes,
      }))) {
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
    uploadDump,
  },
};


