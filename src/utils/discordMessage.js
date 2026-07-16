const { createHash } = require("node:crypto");
const { withRetry } = require("./retryOperation");

const DISCORD_MESSAGE_NONCE_LENGTH = 24;

function createStableMessageNonce(seed) {
  const parts = Array.isArray(seed) ? seed : [seed];
  return createHash("sha256")
    .update(parts.map((part) => String(part ?? "")).join("\u0000"), "utf8")
    .digest("hex")
    .slice(0, DISCORD_MESSAGE_NONCE_LENGTH);
}

function cloneMessagePayload(payload) {
  return {
    ...payload,
    ...(Array.isArray(payload.files) ? { files: [...payload.files] } : {}),
    ...(Array.isArray(payload.attachments) ? { attachments: [...payload.attachments] } : {}),
  };
}

async function sendMessageWithStableNonce(channel, payload, nonceSeed, retryOptions = {}, dependencies = {}) {
  if (typeof channel?.send !== "function") {
    throw new TypeError("sendMessageWithStableNonce requires a sendable channel");
  }

  const createNonce = dependencies.createNonce ?? createStableMessageNonce;
  const retry = dependencies.withRetry ?? withRetry;
  const nonce = String(createNonce(nonceSeed));
  if (!nonce || nonce.length > DISCORD_MESSAGE_NONCE_LENGTH) {
    throw new RangeError(`Discord message nonce must be 1-${DISCORD_MESSAGE_NONCE_LENGTH} characters`);
  }

  const idempotentPayload = {
    ...payload,
    nonce,
    enforceNonce: true,
  };

  return retry(
    () => channel.send(cloneMessagePayload(idempotentPayload)),
    retryOptions,
  );
}

module.exports = {
  DISCORD_MESSAGE_NONCE_LENGTH,
  createStableMessageNonce,
  sendMessageWithStableNonce,
};
