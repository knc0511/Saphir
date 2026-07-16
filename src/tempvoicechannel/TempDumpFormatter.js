function formatMessage(message) {
  const timestamp = new Date(message.createdTimestamp).toISOString();
  const author = message.author ? `${message.author.tag ?? message.author.username} (${message.author.id})` : "Unknown";
  const content = message.content?.trim() || "(no content)";
  const attachments = [...(message.attachments?.values?.() ?? [])].map((attachment) => attachment.url);
  const embeds = message.embeds?.length ?? 0;
  return [`[${timestamp}] ${author}`, content, attachments.length ? `attachments: ${attachments.join(", ")}` : null, `embeds: ${embeds}`].filter(Boolean).join("\n");
}

function formatGroupedMessages(messages) {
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
        formatMessage(message).split("\n").slice(1).join("\n"),
        "",
      ]),
    ].join("\n").trimEnd();
  }).join("\n\n");
}

module.exports = { formatGroupedMessages };
