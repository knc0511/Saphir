function extractStickers(message) {
  if (!message?.stickers) return [];

  return [...message.stickers.values()].map((sticker) => ({
    id: sticker.id,
    name: sticker.name ?? "unknown",
    description: sticker.description ?? null,
    url: sticker.url ?? null,
    format: sticker.format ?? null,
    partial: Boolean(sticker.partial),
  }));
}

function resolveStickerDetails(guild, stickers) {
  if (!guild || !Array.isArray(stickers) || stickers.length === 0) return [];

  return Promise.all(
    stickers.map(async (sticker) => {
      if (sticker?.url && !sticker.partial) {
        return sticker;
      }

      if (!sticker?.id) {
        return sticker;
      }

      const fetched = await guild.stickers.fetch(sticker.id).catch(() => null);
      if (!fetched) {
        return sticker;
      }

      return {
        id: fetched.id,
        name: fetched.name ?? sticker.name ?? "unknown",
        description: fetched.description ?? sticker.description ?? null,
        url: fetched.url ?? sticker.url ?? null,
        format: fetched.format ?? sticker.format ?? null,
        partial: Boolean(fetched.partial),
      };
    }),
  );
}

function formatStickerSection(stickers) {
  if (!Array.isArray(stickers) || stickers.length === 0) return null;

  const items = stickers.slice(0, 10).map((sticker) => {
    const stickerName = "sticker-" + (sticker?.name ?? "알 수 없음");
    const stickerUrl = sticker?.url ?? "";
    return stickerUrl ? `[${stickerName}](<${stickerUrl}>)` : stickerName;
  });

  return ["**스티커 " + stickers.length + "개**", "> " + items.join(" / ")];
}

module.exports = {
  extractStickers,
  resolveStickerDetails,
  formatStickerSection,
};
