const { ComponentType } = require("discord-api-types/v10");

const CUSTOM_EMOJI_REGEX = /<(?<animated>a?):(?<name>[a-zA-Z0-9_]{2,32}):(?<id>\d{17,20})>/g;

function buildCustomEmojiUrl({ id, animated }) {
  return `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "png"}?size=128&quality=lossless`;
}

function extractCustomEmojis(content) {
  if (!content) return [];

  const emojis = [];
  let match;

  while ((match = CUSTOM_EMOJI_REGEX.exec(content)) !== null) {
    emojis.push({
      raw: match[0],
      name: match.groups?.name ?? "unknown",
      id: match.groups?.id ?? null,
      animated: match.groups?.animated === "a",
    });
  }

  CUSTOM_EMOJI_REGEX.lastIndex = 0;
  return emojis;
}

function formatEmojiStateLabel(emoji) {
  return emoji.animated ? "동적" : "정적";
}

function formatCustomEmojiSection(content) {
  const emojis = extractCustomEmojis(content);
  if (!emojis.length) return null;

  const lines = emojis.slice(0, 10).map((emoji) => {
    const url = buildCustomEmojiUrl(emoji);
    return `${emoji.raw} -> ${emoji.name} (${emoji.animated ? "animated" : "static"})\n${url}`;
  });

  return ["**커스텀 이모지 " + emojis.length + "개**", "> " + lines.join("\n\n")];
}

function buildCustomEmojiPreviewComponent(content) {
  const emojis = extractCustomEmojis(content);
  if (!emojis.length) return null;

  const firstEmoji = emojis[0];
  const previewUrl = buildCustomEmojiUrl(firstEmoji);
  const summary =
    emojis.length === 1
      ? `> ${firstEmoji.raw} -> ${firstEmoji.name} (${formatEmojiStateLabel(firstEmoji)})`
      : `> ${firstEmoji.raw} -> ${firstEmoji.name} (${formatEmojiStateLabel(firstEmoji)})\n> 외 ${emojis.length - 1}개`;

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
  buildCustomEmojiUrl,
  extractCustomEmojis,
  formatCustomEmojiSection,
  buildCustomEmojiPreviewComponent,
};
