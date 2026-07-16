const DEFAULT_RETRY_ATTEMPTS = 3;
const DEFAULT_RETRY_COOLDOWN_MS = 1000;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientError(error) {
  const code = error?.code ?? error?.rawError?.code;
  const status = error?.status ?? error?.rawError?.status;
  const name = error?.name;
  const message = String(error?.message ?? "").toLowerCase();

  return (
    name === "AbortError" ||
    code === "AbortError" ||
    code === "UND_ERR_ABORTED" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    code === "UND_ERR_HEADERS_TIMEOUT" ||
    code === "UND_ERR_BODY_TIMEOUT" ||
    code === "ETIMEDOUT" ||
    code === "ECONNRESET" ||
    code === "EAI_AGAIN" ||
    status >= 500 ||
    message.includes("aborted") ||
    message.includes("timeout")
  );
}

function normalizeRetryOptions(options = {}) {
  return {
    attempts:
      Number.isInteger(options.attempts) && options.attempts > 0
        ? options.attempts
        : DEFAULT_RETRY_ATTEMPTS,
    cooldownMs:
      Number.isFinite(options.cooldownMs) && options.cooldownMs >= 0
        ? options.cooldownMs
        : DEFAULT_RETRY_COOLDOWN_MS,
    sleep: typeof options.sleep === "function" ? options.sleep : delay,
    shouldRetry: typeof options.shouldRetry === "function" ? options.shouldRetry : isTransientError,
  };
}

async function withRetry(operation, options = {}) {
  const { attempts, cooldownMs, sleep, shouldRetry } = normalizeRetryOptions(options);
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation({ attempt, attempts });
    } catch (error) {
      lastError = error;
      if (attempt >= attempts || !shouldRetry(error)) break;
      await sleep(cooldownMs, { attempt, attempts, error });
    }
  }

  throw lastError;
}

module.exports = {
  DEFAULT_RETRY_ATTEMPTS,
  DEFAULT_RETRY_COOLDOWN_MS,
  delay,
  isTransientError,
  withRetry,
};
