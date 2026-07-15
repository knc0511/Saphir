const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { getGuildSettings } = require("../infrastructure/storage");

function buildUserLine(userId, label) {
  return [`**${label}**`, `> <@${userId}> **(ID: ${userId})**`].join("\n");
}

function buildMessageContentLine(content) {
  const value = content?.trim() ?? "";
  if (value.length === 0 || value.length > 100) return null;
  return `> ${value}`;
}

function buildMessageBlock(messageUrl, contentLine) {
  const lines = ["**반응이 달린 메시지**"];
  if (contentLine) lines.push(contentLine);
  if (messageUrl) lines.push(`-# [메시지로 바로가기](${messageUrl})`);
  return lines.join("\n");
}

function getReactionEmojiData(reaction) {
  const emoji = reaction?.emoji;
  const emojiDisplay = emoji?.id ? `<:${emoji.name}:${emoji.id}>` : (emoji?.name ?? "알 수 없음");
  const emojiUrl = emoji?.id
    ? `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? "gif" : "png"}?size=128&quality=lossless`
    : null;

  return { emojiDisplay, emojiUrl, isCustom: Boolean(emoji?.id) };
}

async function resolveReactionMessage(reaction) {
  const message = reaction?.message;
  if (!message) return null;

  if (message.partial && typeof message.fetch === "function") {
    try {
      return await message.fetch();
    } catch {
      return message;
    }
  }

  return message;
}

module.exports = function registerReactionAddLog(client) {
  client.on("messageReactionAdd", async (reaction, user) => {
    if (user?.bot) return;

    const message = await resolveReactionMessage(reaction);
    if (message?.author?.bot) return;

    const guildId = message?.guildId ?? message?.guild?.id;
    if (!guildId) return;

    const guildSettings = await getGuildSettings(guildId);
    if (!guildSettings?.REACTION_LOG_ENABLED) return;

    const logChannelId = guildSettings.REACTION_LOG_CHANNEL_ID;
    if (!logChannelId) return;

    try {
      const logChannel = await client.channels.fetch(logChannelId);
      if (!logChannel || !logChannel.isTextBased() || typeof logChannel.send !== "function") return;

      const reactedAt = Math.floor(Date.now() / 1000);
      const messageContentLine = buildMessageContentLine(message?.content);
      const messageBlock = buildMessageBlock(message?.url, messageContentLine);
      const { emojiDisplay, emojiUrl, isCustom } = getReactionEmojiData(reaction);

      const reactionText = ["**추가된 반응**", `> ${emojiDisplay}`].join("\n");
      const reactionBlock = isCustom && emojiUrl
        ? {
            type: ComponentType.Section,
            components: [
              { type: ComponentType.TextDisplay, content: reactionText },
              { type: ComponentType.TextDisplay, content: messageBlock },
            ],
            accessory: {
              type: ComponentType.Thumbnail,
              media: { url: emojiUrl },
              description: reaction.emoji?.name ?? "반응 이모지",
            },
          }
        : [
            { type: ComponentType.TextDisplay, content: reactionText },
            { type: ComponentType.TextDisplay, content: messageBlock },
          ];

      await logChannel.send({
        allowedMentions: { parse: [] },
        flags: MessageFlags.IsComponentsV2,
        components: [
          {
            type: ComponentType.Container,
            accentColor: 0x2ecc71,
            components: [
              { type: ComponentType.TextDisplay, content: "## 반응이 추가되었어요" },
              { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
              { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
              { type: ComponentType.TextDisplay, content: buildUserLine(user.id, "반응을 단 유저") },
              ...(Array.isArray(reactionBlock) ? reactionBlock : [reactionBlock]),
              { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
              { type: ComponentType.TextDisplay, content: [`-# 반응 시각 - <t:${reactedAt}:F> | <t:${reactedAt}:T>`].join("\n") },
            ],
          },
        ],
      });
    } catch (error) {
      console.error("반응 추가 로그 전송 실패:", error);
    }
  });
};
