const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord.js");
const { getGuildSettings } = require("../infrastructure/storage");
const { isAutomationMessage } = require("../utils/eventGuards");
const { formatCustomEmojiLinks, formatAttachmentLinks, formatStickerLinks } = require("../lib/media/mediaLinks");

const MAX_MESSAGE_CONTENT_LENGTH = 500;

function buildUserLine(userId, label) {
  return [`**${label}**`, `> <@${userId}> **(ID: ${userId})**`].join("\n");
}

function buildChannelLine(channelId, channelName, label) {
  return [`**${label}**`, `> <#${channelId}> **(ID: ${channelId})**`, `> 채널 명칭 - \`${channelName}\``].join("\n");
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
  if (!normalized) return null;

  if (normalized.length <= MAX_MESSAGE_CONTENT_LENGTH) {
    return normalized;
  }

  return `${normalized.slice(0, MAX_MESSAGE_CONTENT_LENGTH - 1)}…`;
}

module.exports = function registerMessageDeleteLog(client) {
  client.on("messageDelete", async (message) => {
    if (!message.guild) return;
    if (isAutomationMessage(message)) return;

    const guildSettings = await getGuildSettings(message.guild.id);
    if (!guildSettings?.MESSAGE_DELETE_LOG_ENABLED) return;

    const logChannelId = guildSettings.MESSAGE_DELETE_LOG_CHANNEL_ID;
    if (!logChannelId) return;

    try {
      const logChannel = await client.channels.fetch(logChannelId);
      if (!logChannel || !logChannel.isTextBased() || typeof logChannel.send !== "function") {
        console.error("MESSAGE_DELETE_LOG_CHANNEL_ID가 메시지를 보낼 수 있는 채널이 아닙니다.");
        return;
      }

      const author = message.author;
      const channelName = (message.channel?.name ?? "알 수 없음").replace(/`/g, "ˋ");
      const postedAt = message.createdTimestamp ? Math.floor(message.createdTimestamp / 1000) : null;
      const deletedAt = Math.floor(Date.now() / 1000);
      const content = formatMessageContent(message.content);
      const customEmojiSection = formatCustomEmojiLinks(message.content);
      const stickerSection = await formatStickerLinks(message, message.guild);
      const attachmentSection = formatAttachmentLinks(message);

      const timeLines = [
        postedAt ? `-# 메시지 전송 시각 - <t:${postedAt}:F> | <t:${postedAt}:T>` : null,
        `-# 메시지 삭제 시각 - <t:${deletedAt}:F> | <t:${deletedAt}:T>`,
      ].filter(Boolean).join("\n");

      const components = [
        { type: ComponentType.TextDisplay, content: "## 메시지가 삭제되었어요" },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.TextDisplay, content: buildUserLine(author?.id ?? "알 수 없음", "삭제된 메시지 작성자") },
      ];

      if (content) {
        components.push({
          type: ComponentType.TextDisplay,
          content: [`**삭제된 메시지 내용**`, `> ${content}`].join("\n"),
        });
      }

      if (customEmojiSection) {
        components.push({ type: ComponentType.TextDisplay, content: customEmojiSection.join("\n") });
      }

      if (stickerSection) {
        components.push({ type: ComponentType.TextDisplay, content: stickerSection.join("\n") });
      }

      if (attachmentSection) {
        components.push({ type: ComponentType.TextDisplay, content: attachmentSection.join("\n") });
      }

      components.push({ type: ComponentType.TextDisplay, content: buildChannelLine(message.channelId, channelName, "삭제된 메시지 채널") });
      components.push({ type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small });
      components.push({ type: ComponentType.TextDisplay, content: timeLines });

      await logChannel.send({
        allowedMentions: { parse: [] },
        flags: MessageFlags.IsComponentsV2,
        components: [
          {
            type: ComponentType.Container,
            accentColor: 0xed4245,
            components,
          },
        ],
      });
    } catch (error) {
      console.error("메시지 삭제 로그 전송 실패:", error);
    }
  });
};
