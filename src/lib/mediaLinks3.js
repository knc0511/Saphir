const { buildCustomEmojiUrl, extractCustomEmojis } = require("./emojiUtils");
const { extractAttachments } = require("./fileUtils");
const { extractStickers, resolveStickerDetails } = require("./stickerUtils");

function formatLinkedListSection(title, items) {
  if (!items.length) return null;
  return [`**${title} ${items.length}개**`, ...items.map((item) => `- ${item}`)];
}

function formatCustomEmojiLinks(content) {
  const emojis = extractCustomEmojis(content);
  if (!emojis.length) return null;

  const links = emojis.map((emoji) => {
    const url = buildCustomEmojiUrl(emoji);
    const stateLabel = emoji.animated ? "동적" : "정적";
    const label = `:${emoji.name}:`;
    const linkText = `${emoji.name} - ${stateLabel}`;
    return url ? `${label} -> [${linkText}](${url})` : `${label} -> ${linkText}`;
  });

  return formatLinkedListSection("커스텀 이모지", links);
}

function formatAttachmentLinks(message) {
  const attachments = extractAttachments(message);
  if (!attachments.length) return null;

  const links = attachments.map((attachment) => {
    const label = attachment.name ?? "알 수 없음";
    return attachment.url ? `[${label}](${attachment.url})` : label;
  });

  return formatLinkedListSection("첨부파일", links);
}

async function formatStickerLinks(message, guild) {
  const stickers = await resolveStickerDetails(guild, extractStickers(message));
  if (!stickers.length) return null;

  const links = stickers.map((sticker) => {
    const label = sticker.name ?? "알 수 없음";
    const description = sticker.description ? ` - ${sticker.description}` : "";
    const text = `${label}${description}`;
    return sticker.url ? `[${text}](${sticker.url})` : text;
  });

  return formatLinkedListSection("스티커", links);
}

module.exports = {
  formatCustomEmojiLinks,
  formatAttachmentLinks,
  formatStickerLinks,
};
