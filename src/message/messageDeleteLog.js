const { AuditLogEvent, ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord.js");
const { getGuildSettings } = require("../storage");
const { isAutomationMessage } = require("../utils/logGuards");
const { buildCustomEmojiPreviewComponent } = require("../lib/emojiPreview2");
const { extractAttachments, formatAttachmentSection } = require("../lib/fileUtils");
const { extractStickers, resolveStickerDetails, formatStickerSection } = require("../lib/stickerUtils");

function buildUserLine(userId, label, deleteExecutor) {
  return [
    `**${label}**`,
    `> <@${userId}> **(ID: ${userId})**`,
    ...(deleteExecutor ? [`-# 삭제한 관리자 - <@${deleteExecutor.id}>`] : []),
  ].join("\n");
}

function buildChannelLine(channelId, channelName, label) {
  return [`**${label}**`, `> <#${channelId}> **(ID: ${channelId})**`, `> 채널 명칭 - \`${channelName}\``].join("\n");
}

async function resolveDeleteExecutor(message) {
  try {
    const auditLogs = await message.guild.fetchAuditLogs({ type: AuditLogEvent.MessageDelete, limit: 5 });
    const entry = auditLogs.entries.find((log) => {
      const targetChannelId = log.extra?.channel?.id ?? log.target?.id;
      return targetChannelId === message.channelId && Date.now() - log.createdTimestamp < 15000;
    });

    return entry?.executor ?? null;
  } catch {
    return null;
  }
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
      const deleteExecutor = await resolveDeleteExecutor(message);
      const channelName = (message.channel?.name ?? "알 수 없음").replace(/`/g, "ˋ");
      const postedAt = message.createdTimestamp ? Math.floor(message.createdTimestamp / 1000) : null;
      const deletedAt = Math.floor(Date.now() / 1000);
      const content = message.content?.trim();
      const customEmojiSection = buildCustomEmojiPreviewComponent(content);
      const stickerSection = formatStickerSection(await resolveStickerDetails(message.guild, extractStickers(message)));
      const attachmentSection = formatAttachmentSection(extractAttachments(message));

      const timeLines = [
        postedAt ? `-# 메시지 전송 시각 - <t:${postedAt}:F> | <t:${postedAt}:T>` : null,
        `-# 메시지 삭제 시각 - <t:${deletedAt}:F> | <t:${deletedAt}:T>`,
      ].filter(Boolean).join("\n");

      const components = [
        { type: ComponentType.TextDisplay, content: "## 메시지가 삭제되었어요" },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.TextDisplay, content: buildUserLine(author?.id ?? "알 수 없음", "삭제된 메시지 작성자", deleteExecutor) },
      ];

      if (content) {
        components.push({
          type: ComponentType.TextDisplay,
          content: [`**삭제된 메시지 내용**`, `> ${content}`].join("\n"),
        });
      }

      if (customEmojiSection) {
        components.push(customEmojiSection);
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
