function extractAttachments(message) {
  if (!message?.attachments) return [];

  return [...message.attachments.values()].map((attachment) => ({
    id: attachment.id ?? null,
    name: attachment.name ?? "unknown",
    url: attachment.url ?? null,
    contentType: attachment.contentType ?? null,
    size: attachment.size ?? null,
  }));
}

function formatAttachmentSection(attachments) {
  if (!Array.isArray(attachments) || attachments.length === 0) return null;

  const items = attachments.slice(0, 10).map((attachment) => {
    const name = attachment?.name ?? "알 수 없음";
    const url = attachment?.url ?? "";
    return url ? `[${name}](<${url}>)` : name;
  });

  return ["**첨부파일 " + attachments.length + "개**", "> " + items.join(" / ")];
}

module.exports = {
  extractAttachments,
  formatAttachmentSection,
};
