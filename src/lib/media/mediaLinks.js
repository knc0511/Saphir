const { buildCustomEmojiUrl, extractCustomEmojis } = require("./emojiUtils");
const { extractAttachments, formatAttachmentSection } = require("./fileUtils");
const { extractStickers, resolveStickerDetails, formatStickerSection } = require("./stickerUtils");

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
    return `:${emoji.name}: -> [${emoji.name} - ${stateLabel}](${url})`;
  });

  return formatLinkedListSection("커스텀 이모지", links);
}

function formatAttachmentLinks(message) {
  const attachments = extractAttachments(message);
  if (!attachments.length) return null;

  const links = attachments.map((attachment) => {
    const label = attachment.name ?? "이름 없음";
    return attachment.url ? `[${label}](${attachment.url})` : label;
  });

  return formatLinkedListSection("첨부 파일", links);
}

async function formatStickerLinks(message, guild) {
  const stickers = await resolveStickerDetails(guild, extractStickers(message));
  if (!stickers.length) return null;

  const links = stickers.map((sticker) => {
    const label = sticker.name ?? "이름 없음";
    return sticker.url ? `[${label}](${sticker.url})` : label;
  });

  return formatLinkedListSection("스티커", links);
}

module.exports = { formatCustomEmojiLinks, formatAttachmentLinks, formatStickerLinks };
