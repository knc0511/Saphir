const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { getGuildSettings } = require("../infrastructure/storage");
const { isAutomationMessage } = require("../utils/eventGuards");

const { buildCustomEmojiPreviewComponent } = require("../lib/media/emojiUtils");
const { extractAttachments, formatAttachmentSection } = require("../lib/media/fileUtils");
const { extractStickers, resolveStickerDetails, formatStickerSection } = require("../lib/media/stickerUtils");

const MAX_MESSAGE_CONTENT_LENGTH = 500;

function buildUserLine(userId) {
  return [`**수정된 메시지 작성자**`, `> <@${userId}> **(ID: ${userId})**`].join("\n");
}

function buildChannelLine(channelId, channelName) {
  return [`**수정된 메시지 채널**`, `> <#${channelId}> **(ID: ${channelId})**`, `> 채널 명칭 - \`${channelName}\``].join("\n");
}

function escapeMarkdownText(text) {
  return String(text)
    .replace(/`/g, "ˋ")
    .replace(/~/g, "〜")
    .replace(/\|/g, "｜")
    .replace(/\r\n|\r|\n/g, " ");
}

function formatMessageContent(content) {
  const normalized = escapeMarkdownText(content).trim();
  if (!normalized) return "";

  if (normalized.length <= MAX_MESSAGE_CONTENT_LENGTH) {
    return normalized;
  }

  return `${normalized.slice(0, MAX_MESSAGE_CONTENT_LENGTH - 1)}…`;
}

async function resolveMessageData(message) {
  if (!message) return null;
  if (!message.partial) return message;

  try {
    return await message.fetch();
  } catch {
    return message;
  }
}

function isAutomationMessageKnown(message) {
  return Boolean(message?.author?.bot || message?.webhookId || message?.system);
}

function getMessageChangeFingerprint(message) {
  if (!message) {
    return {
      content: null,
      attachmentIds: "",
      stickerIds: "",
      partial: false,
    };
  }

  const attachmentIds = [...(message.attachments?.values?.() ?? [])]
    .map((attachment) => attachment?.id ?? attachment?.url ?? attachment?.name ?? "")
    .join("|");
  const stickerIds = [...(message.stickers?.values?.() ?? [])]
    .map((sticker) => sticker?.id ?? "")
    .join("|");

  return {
    content: message.content ?? null,
    attachmentIds,
    stickerIds,
    partial: Boolean(message.partial),
  };
}

module.exports = function registerMessageEditLog(client) {
  client.on("messageUpdate", async (oldMessage, newMessage) => {
    try {
      const guildId = newMessage.guildId ?? oldMessage.guildId ?? newMessage.guild?.id ?? oldMessage.guild?.id;
      if (!guildId) return;

    const guildSettings = await getGuildSettings(guildId);
    if (!guildSettings?.MESSAGE_EDIT_LOG_ENABLED) return;

    const logChannelId = guildSettings.MESSAGE_EDIT_LOG_CHANNEL_ID;
    if (!logChannelId) return;

    if (isAutomationMessageKnown(oldMessage) || isAutomationMessageKnown(newMessage)) return;

    const beforeSnapshot = getMessageChangeFingerprint(oldMessage);
    const afterSnapshot = getMessageChangeFingerprint(newMessage);
    if (
      !beforeSnapshot.partial &&
      !afterSnapshot.partial &&
      beforeSnapshot.content === afterSnapshot.content &&
      beforeSnapshot.attachmentIds === afterSnapshot.attachmentIds &&
      beforeSnapshot.stickerIds === afterSnapshot.stickerIds
    ) {
      return;
    }

    const before = await resolveMessageData(oldMessage);
    const after = await resolveMessageData(newMessage);
    if (isAutomationMessage(before) || isAutomationMessage(after)) return;

      const logChannel = await client.channels.fetch(logChannelId);
      if (!logChannel?.isTextBased() || typeof logChannel.send !== "function") {
        console.error("MESSAGE_EDIT_LOG_CHANNEL_ID가 메시지를 보낼 수 있는 채널이 아닙니다.");
        return;
      }

      const beforeContent = formatMessageContent(before?.content);
      const afterContent = formatMessageContent(after?.content);
      const contentChanged = beforeContent !== afterContent;

      const beforeCustomEmojiSection = buildCustomEmojiPreviewComponent(before?.content);
      const afterCustomEmojiSection = buildCustomEmojiPreviewComponent(after?.content);
      const beforeCustomEmojiSectionKey = beforeCustomEmojiSection
        ? `${beforeCustomEmojiSection.type}:${beforeCustomEmojiSection.components?.length ?? 0}:${beforeCustomEmojiSection.accessory?.media?.url ?? ""}`
        : null;
      const afterCustomEmojiSectionKey = afterCustomEmojiSection
        ? `${afterCustomEmojiSection.type}:${afterCustomEmojiSection.components?.length ?? 0}:${afterCustomEmojiSection.accessory?.media?.url ?? ""}`
        : null;

      const beforeStickersRaw = extractStickers(before);
      const afterStickersRaw = extractStickers(after);
      const stickersChanged =
        beforeStickersRaw.length !== afterStickersRaw.length ||
        beforeStickersRaw.some((sticker, index) => {
          const other = afterStickersRaw[index];
          return !other || sticker.id !== other.id || sticker.name !== other.name || sticker.url !== other.url;
        });

      const shouldResolveStickerDetails = stickersChanged && newMessage.guild;
      const beforeStickers = shouldResolveStickerDetails
        ? await resolveStickerDetails(newMessage.guild, beforeStickersRaw)
        : beforeStickersRaw;
      const afterStickers = shouldResolveStickerDetails
        ? await resolveStickerDetails(newMessage.guild, afterStickersRaw)
        : afterStickersRaw;
      const beforeMedia = [
        ...(formatStickerSection(beforeStickers) ?? []),
        ...(formatAttachmentSection(extractAttachments(before)) ?? []),
      ];
      const afterMedia = [
        ...(formatStickerSection(afterStickers) ?? []),
        ...(formatAttachmentSection(extractAttachments(after)) ?? []),
      ];
      const mediaChanged = beforeMedia.join("|") !== afterMedia.join("|");

      if (!contentChanged && !mediaChanged) {
        return;
      }

      const components = [
        { type: ComponentType.TextDisplay, content: "## 메시지가 수정되었어요" },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.TextDisplay, content: buildUserLine(before?.author?.id ?? after?.author?.id ?? "알 수 없음") },
      ];

      if (contentChanged) {
        if (beforeContent) {
          components.push({
            type: ComponentType.TextDisplay,
            content: [`**수정 전 내용**`, `> ${beforeContent}`].join("\n"),
          });
        }

        if (afterContent) {
          components.push({
            type: ComponentType.TextDisplay,
            content: [`**수정 후 내용**`, `> ${afterContent}`].join("\n"),
          });
        }
      }

      if (beforeCustomEmojiSection) {
        components.push(beforeCustomEmojiSection);
      }

      if (afterCustomEmojiSection && afterCustomEmojiSectionKey !== beforeCustomEmojiSectionKey) {
        components.push(afterCustomEmojiSection);
      }

      if (mediaChanged) {
        if (beforeMedia.length) {
          components.push({ type: ComponentType.TextDisplay, content: [`**수정 전 미디어**`, `> ${beforeMedia.join("\n> ")}`].join("\n") });
        }

        if (afterMedia.length) {
          components.push({ type: ComponentType.TextDisplay, content: [`**수정 후 미디어**`, `> ${afterMedia.join("\n> ")}`].join("\n") });
        }
      }

      const channelId = after?.channelId ?? before?.channelId;
      const channelName = (after?.channel?.name ?? before?.channel?.name ?? "알 수 없음").replace(/`/g, "ˋ");
      components.push({ type: ComponentType.TextDisplay, content: buildChannelLine(channelId, channelName) });
      components.push({ type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small });
      components.push({ type: ComponentType.TextDisplay, content: [`-# 수정된 시각 - <t:${Math.floor(Date.now() / 1000)}:F> | <t:${Math.floor(Date.now() / 1000)}:T>`].join("\n") });

      await logChannel.send({
        allowedMentions: { parse: [] },
        flags: MessageFlags.IsComponentsV2,
        components: [
          {
            type: ComponentType.Container,
            accentColor: 0xf1c40f,
            components,
          },
        ],
      });
    } catch (error) {
      console.error("메시지 수정 로그 전송 실패:", error);
    }
  });
};

module.exports.escapeMarkdownText = escapeMarkdownText;
module.exports.formatMessageContent = formatMessageContent;
module.exports.getMessageChangeFingerprint = getMessageChangeFingerprint;
