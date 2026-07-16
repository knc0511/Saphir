const guildLocks = new Map();

async function withGuildVoiceStateLock(guildId, operation) {
  const lockKey = guildId ?? "unknown";
  const previous = guildLocks.get(lockKey) ?? Promise.resolve();
  let releaseCurrent;
  const current = new Promise((resolve) => {
    releaseCurrent = resolve;
  });
  const next = previous.then(() => current);
  guildLocks.set(lockKey, next);

  await previous;
  try {
    return await operation();
  } finally {
    releaseCurrent();
    if (guildLocks.get(lockKey) === next) {
      guildLocks.delete(lockKey);
    }
  }
}

module.exports = {
  withGuildVoiceStateLock,
};
