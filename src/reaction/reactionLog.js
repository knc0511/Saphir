const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { getGuildSettings } = require("../infrastructure/storage");

function buildUserLine(userId, label) {
  return [`**${label}**`, `> <@${userId}> **(ID: ${userId})**`].join("\n");
}

function getReactionActorLabel(action) {
  return action === "추가된" ? "반응을 단 유저" : "반응을 뺀 유저";
}

function buildMessageBlock(message) {
  const lines = ["**반응이 달린 메시지**"];
  const content = message?.content?.trim() ?? "";
  if (content && content.length <= 100) lines.push(`> ${content}`);
  if (message?.url) lines.push(`-# [메시지로 바로가기](${message.url})`);
  return lines.join("\n");
}

function getEmojiData(reaction) {
  const emoji = reaction?.emoji;
  const isCustom = Boolean(emoji?.id);
  return {
    display: isCustom ? `<:${emoji.name}:${emoji.id}>` : (emoji?.name ?? "알 수 없음"),
    url: isCustom
      ? `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? "gif" : "png"}?size=128&quality=lossless`
      : null,
    name: emoji?.name ?? "반응 이모지",
  };
}

async function resolveMessage(reaction) {
  const message = reaction?.message;
  if (!message) return null;
  if (message.partial && typeof message.fetch === "function") {
    try { return await message.fetch(); } catch { return message; }
  }
  return message;
}

function buildReactionContent(reaction, message, action) {
  const emoji = getEmojiData(reaction);
  const reactionText = [`**${action} 반응**`, `> ${emoji.display}`].join("\n");
  const messageText = buildMessageBlock(message);

  if (emoji.url) {
    return [{
      type: ComponentType.Section,
      components: [
        { type: ComponentType.TextDisplay, content: reactionText },
        { type: ComponentType.TextDisplay, content: messageText },
      ],
      accessory: { type: ComponentType.Thumbnail, media: { url: emoji.url }, description: emoji.name },
    }];
  }

  return [
    { type: ComponentType.TextDisplay, content: reactionText },
    { type: ComponentType.TextDisplay, content: messageText },
  ];
}

async function handleReaction(client, reaction, user, action) {
  try {
    if (user?.bot) return;
    const message = await resolveMessage(reaction);
    if (!message || message.author?.bot) return;

    const guildId = message.guildId ?? message.guild?.id;
    if (!guildId) return;
    const settings = await getGuildSettings(guildId);
    if (!settings?.REACTION_LOG_ENABLED || !settings.REACTION_LOG_CHANNEL_ID) return;

    const logChannel = await client.channels.fetch(settings.REACTION_LOG_CHANNEL_ID);
    if (!logChannel?.isTextBased?.() || typeof logChannel.send !== "function") return;

    const accentColor = action === "추가된" ? 0x2ecc71 : 0xe67e22;
    const timestamp = Math.floor(Date.now() / 1000);
    await logChannel.send({
      allowedMentions: { parse: [] },
      flags: MessageFlags.IsComponentsV2,
      components: [{
        type: ComponentType.Container,
        accentColor,
        components: [
          { type: ComponentType.TextDisplay, content: `## 반응이 ${action === "추가된" ? "추가" : "제거"}되었어요` },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          { type: ComponentType.TextDisplay, content: buildUserLine(user.id, getReactionActorLabel(action)) },
          ...buildReactionContent(reaction, message, action),
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          { type: ComponentType.TextDisplay, content: `-# 반응 시각 - <t:${timestamp}:F> | <t:${timestamp}:T>` },
        ],
      }],
    });
  } catch (error) {
    console.error(`반응 ${action} 로그 전송 실패:`, error);
  }
}

function registerReactionLog(client) {
  client.on("messageReactionAdd", (reaction, user) => handleReaction(client, reaction, user, "추가된"));
  client.on("messageReactionRemove", (reaction, user) => handleReaction(client, reaction, user, "제거된"));
}

registerReactionLog.__test__ = { getReactionActorLabel };

module.exports = registerReactionLog;
