const { ComponentType } = require("discord-api-types/v10");
const { extractCustomEmojis, buildCustomEmojiUrl } = require("./emojiUtils");

function buildCustomEmojiPreviewComponent(content) {
  const emojis = extractCustomEmojis(content);
  if (!emojis.length) return null;

  const firstEmoji = emojis[0];
  const previewUrl = buildCustomEmojiUrl(firstEmoji);
  const extraCount = emojis.length - 1;
  const summary =
    emojis.length === 1
      ? `> ${firstEmoji.raw} -> ${firstEmoji.name} (${firstEmoji.animated ? "animated" : "static"})`
      : `> ${firstEmoji.raw} -> ${firstEmoji.name} (${firstEmoji.animated ? "animated" : "static"})\n> 외 ${extraCount}개`;

  return {
    type: ComponentType.Section,
    components: [
      { type: ComponentType.TextDisplay, content: `**커스텀 이모지 ${emojis.length}개**` },
      { type: ComponentType.TextDisplay, content: summary },
    ],
    accessory: {
      type: ComponentType.Thumbnail,
      media: { url: previewUrl },
      description: firstEmoji.name ?? "커스텀 이모지",
    },
  };
}

module.exports = {
  buildCustomEmojiPreviewComponent,
};
