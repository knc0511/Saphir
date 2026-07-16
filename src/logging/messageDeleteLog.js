const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { getGuildSettings } = require("../infrastructure/storage");
const { isAutomationMessage } = require("../utils/eventGuards");
const { formatCustomEmojiLinks, formatAttachmentLinks, formatStickerLinks } = require("../lib/media/mediaLinks");

const MAX_MESSAGE_CONTENT_LENGTH = 500;

function escapeMarkdownText(text) {
  return String(text)
    .replace(/`/g, "ˋ")
    .replace(/~/g, "〜")
    .replace(/\|/g, "｜")
    .replace(/\r\n|\r|\n/g, " ");
}

function formatMessageContent(content) {
  const normalized = escapeMarkdownText(content).trim();
  if (!normalized) return null;
  return normalized.length <= MAX_MESSAGE_CONTENT_LENGTH
    ? normalized
    : `${normalized.slice(0, MAX_MESSAGE_CONTENT_LENGTH - 1)}…`;
}

function buildUserLine(userId) {
  return ["**삭제된 메시지 작성자**", `> <@${userId}> **(ID: ${userId})**`].join("\n");
}

function buildChannelLine(channelId, channelName) {
  return ["**삭제된 메시지 채널**", `> <#${channelId}> **(ID: ${channelId})**`, `> 채널 명칭 - \`${channelName}\``].join("\n");
}

module.exports = function registerMessageDeleteLog(client) {
  client.on("messageDelete", async (message) => {
    try {
      if (!message?.guild || isAutomationMessage(message)) return;

      const settings = await getGuildSettings(message.guild.id);
      if (!settings?.MESSAGE_DELETE_LOG_ENABLED || !settings.MESSAGE_DELETE_LOG_CHANNEL_ID) return;

      const logChannel = await client.channels.fetch(settings.MESSAGE_DELETE_LOG_CHANNEL_ID);
      if (!logChannel?.isTextBased?.() || typeof logChannel.send !== "function") return;

      const postedAt = message.createdTimestamp ? Math.floor(message.createdTimestamp / 1000) : null;
      const deletedAt = Math.floor(Date.now() / 1000);
      const channelName = escapeMarkdownText(message.channel?.name ?? "알 수 없음");
      const components = [
        { type: ComponentType.TextDisplay, content: "## 메시지가 삭제되었어요" },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.TextDisplay, content: buildUserLine(message.author?.id ?? "알 수 없음") },
      ];

      const content = formatMessageContent(message.content);
      if (content) components.push({ type: ComponentType.TextDisplay, content: [`**삭제된 메시지 내용**`, `> ${content}`].join("\n") });

      const customEmojiSection = formatCustomEmojiLinks(message.content);
      if (customEmojiSection) components.push({ type: ComponentType.TextDisplay, content: customEmojiSection.join("\n") });

      const stickerSection = await formatStickerLinks(message, message.guild);
      if (stickerSection) components.push({ type: ComponentType.TextDisplay, content: stickerSection.join("\n") });

      const attachmentSection = formatAttachmentLinks(message);
      if (attachmentSection) components.push({ type: ComponentType.TextDisplay, content: attachmentSection.join("\n") });

      components.push({ type: ComponentType.TextDisplay, content: buildChannelLine(message.channelId, channelName) });
      components.push({ type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small });
      components.push({
        type: ComponentType.TextDisplay,
        content: [
          postedAt ? `-# 메시지 전송 시각 - <t:${postedAt}:F> | <t:${postedAt}:T>` : null,
          `-# 메시지 삭제 시각 - <t:${deletedAt}:F> | <t:${deletedAt}:T>`,
        ].filter(Boolean).join("\n"),
      });

      await logChannel.send({
        allowedMentions: { parse: [] },
        flags: MessageFlags.IsComponentsV2,
        components: [{ type: ComponentType.Container, accentColor: 0xed4245, components }],
      });
    } catch (error) {
      console.error("메시지 삭제 로그 전송 실패:", error);
    }
  });
};

