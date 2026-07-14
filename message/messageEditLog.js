const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { getGuildSettings } = require("../storage");
const { isAutomationMessage } = require("../utils/logGuards");

function formatItems(attachments, stickers) {
  const items = [];

  if (stickers?.size) {
    items.push(...stickers.map((sticker) => {
      const name = "sticker-" + (sticker?.name ?? "알 수 없음");
      return sticker?.url ? `[${name}](<${sticker.url}>)` : name;
    }));
  }

  if (attachments?.size) {
    items.push(...attachments.map((attachment) => `[${attachment.name}](<${attachment.url}>)`));
  }

  return items;
}

function buildUserLine(userId) {
  return [`**수정된 메시지 작성자**`, `> <@${userId}> **(ID: ${userId})**`].join("\n");
}

function buildChannelLine(channelId, channelName) {
  return [`**수정된 메시지 채널**`, `> <#${channelId}> **(ID: ${channelId})**`, `> 채널 명칭 - \`${channelName}\``].join("\n");
}

function buildMediaLine(title, items) {
  if (!items.length) return null;
  return [`**${title}**`, `> ${items.join(" / ")}`].join("\n");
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

module.exports = function registerMessageEditLog(client) {
  client.on("messageUpdate", async (oldMessage, newMessage) => {
    const guildId = newMessage.guildId ?? oldMessage.guildId ?? newMessage.guild?.id ?? oldMessage.guild?.id;
    if (!guildId) return;

    const before = await resolveMessageData(oldMessage);
    const after = await resolveMessageData(newMessage);
    if (isAutomationMessage(before) || isAutomationMessage(after)) return;

    const guildSettings = await getGuildSettings(guildId);
    if (!guildSettings?.MESSAGE_EDIT_LOG_ENABLED) return;

    const logChannelId = guildSettings.MESSAGE_EDIT_LOG_CHANNEL_ID;
    if (!logChannelId) return;

    try {
      const logChannel = await client.channels.fetch(logChannelId);
      if (!logChannel?.isTextBased() || typeof logChannel.send !== "function") {
        console.error("MESSAGE_EDIT_LOG_CHANNEL_ID가 메시지를 보낼 수 있는 채널이 아닙니다.");
        return;
      }

      const beforeContent = before?.content?.trim() ?? "";
      const afterContent = after?.content?.trim() ?? "";
      const contentChanged = beforeContent !== afterContent;

      const beforeMedia = formatItems(before?.attachments, before?.stickers);
      const afterMedia = formatItems(after?.attachments, after?.stickers);
      const mediaChanged = beforeMedia.join("|") !== afterMedia.join("|");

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

      if (mediaChanged) {
        const beforeMediaLine = buildMediaLine("수정 전 첨부파일", beforeMedia);
        const afterMediaLine = buildMediaLine("수정 후 첨부파일", afterMedia);

        if (beforeMediaLine) {
          components.push({ type: ComponentType.TextDisplay, content: beforeMediaLine });
        }

        if (afterMediaLine) {
          components.push({ type: ComponentType.TextDisplay, content: afterMediaLine });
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
