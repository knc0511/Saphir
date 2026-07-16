function formatKoreanDateTime(timestamp) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(timestamp));
}

function formatAttachmentMetadata(message, attachmentDumpMap = new Map()) {
  const downloaded = attachmentDumpMap.get(message.id) ?? [];
  if (downloaded.length) {
    return downloaded.map((attachment, index) => [
      `attachment ${index + 1}:`,
      `  original: ${attachment.originalName}`,
      `  saved: ${attachment.storedName}`,
      `  contentType: ${attachment.contentType ?? "unknown"}`,
      `  size: ${attachment.size ?? "unknown"}`,
      `  url: ${attachment.url}`,
      `  status: ${attachment.status}`,
    ].join("\n"));
  }

  return [...(message.attachments?.values?.() ?? [])].map((attachment, index) => [
    `attachment ${index + 1}:`,
    `  original: ${attachment.name ?? "unknown"}`,
    "  saved: (not downloaded)",
    `  contentType: ${attachment.contentType ?? "unknown"}`,
    `  size: ${attachment.size ?? "unknown"}`,
    `  url: ${attachment.url ?? "(no url)"}`,
    "  status: metadata_only",
  ].join("\n"));
}

function formatMessage(message, attachmentDumpMap = new Map()) {
  const timestamp = formatKoreanDateTime(message.createdTimestamp);
  const author = message.author ? `${message.author.tag ?? message.author.username} (${message.author.id})` : "Unknown";
  const content = message.content?.trim() || "(no content)";
  const attachments = formatAttachmentMetadata(message, attachmentDumpMap);
  const embeds = message.embeds?.length ?? 0;
  return [`[${timestamp}] ${author}`, content, ...attachments, `embeds: ${embeds}`].filter(Boolean).join("\n");
}

function formatGroupedMessages(messages, attachmentDumpMap = new Map()) {
  const grouped = new Map();
  for (const message of messages) {
    const key = message.author?.id ?? "unknown";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(message);
  }

  return [...grouped.values()].map((group) => {
    const firstMessage = group[0];
    const author = firstMessage.author
      ? `${firstMessage.author.tag ?? firstMessage.author.username} (${firstMessage.author.id})`
      : "Unknown";
    return [
      `===== ${author} =====`,
      "",
      ...group.flatMap((message) => [
        `[${formatKoreanDateTime(message.createdTimestamp)}]`,
        formatMessage(message, attachmentDumpMap).split("\n").slice(1).join("\n"),
        "",
      ]),
    ].join("\n").trimEnd();
  }).join("\n\n");
}

module.exports = { formatGroupedMessages };
