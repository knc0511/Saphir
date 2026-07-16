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

<<<<<<< HEAD
  return [...(message.attachments?.values?.() ?? [])].map((attachment, index) => [
    `attachment ${index + 1}:`,
    `  original: ${attachment.name ?? "unknown"}`,
    "  saved: (not downloaded)",
    `  contentType: ${attachment.contentType ?? "unknown"}`,
    `  size: ${attachment.size ?? "unknown"}`,
    `  url: ${attachment.url ?? "(no url)"}`,
    "  status: metadata_only",
  ].join("\n"));
=======
  return [...(message.attachments?.values?.() ?? [])]
    .map((attachment, index) => [
      `attachment ${index + 1}:`,
      `  original: ${attachment.name ?? "unknown"}`,
      `  saved: (not downloaded)`,
      `  contentType: ${attachment.contentType ?? "unknown"}`,
      `  size: ${attachment.size ?? "unknown"}`,
      `  url: ${attachment.url ?? "(no url)"}`,
      `  status: metadata_only`,
    ].join("\n"));
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
}

function formatMessage(message, attachmentDumpMap = new Map()) {
  const timestamp = new Date(message.createdTimestamp).toISOString();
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
        `[${new Date(message.createdTimestamp).toISOString()}]`,
        formatMessage(message, attachmentDumpMap).split("\n").slice(1).join("\n"),
        "",
      ]),
    ].join("\n").trimEnd();
  }).join("\n\n");
}

module.exports = { formatGroupedMessages };
