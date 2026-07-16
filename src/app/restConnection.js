const { Routes } = require("discord-api-types/v10");
const { Agent } = require("undici");

const warmupTimers = new WeakMap();

function createDiscordRestAgent() {
  return new Agent({
    connections: 4,
    keepAliveTimeout: 60_000,
    keepAliveMaxTimeout: 120_000,
    connect: {
      timeout: 5_000,
      autoSelectFamily: true,
      autoSelectFamilyAttemptTimeout: 250,
    },
  });
}

async function warmDiscordRestConnection(client) {
  await client.rest.get(Routes.gateway(), { auth: false });
}

function startDiscordRestWarmup(client, options = {}) {
  if (warmupTimers.has(client)) return warmupTimers.get(client);

  const intervalMs = options.intervalMs ?? 45_000;
  const logger = options.logger ?? console.warn;

  const runWarmup = () => {
    warmDiscordRestConnection(client).catch((error) => {
      logger("discord REST warmup failed:", error);
    });
  };

  runWarmup();
  const timer = setInterval(runWarmup, intervalMs);
  timer.unref?.();
  warmupTimers.set(client, timer);
  return timer;
}

function stopDiscordRestWarmup(client) {
  const timer = warmupTimers.get(client);
  if (!timer) return false;

  clearInterval(timer);
  warmupTimers.delete(client);
  return true;
}

module.exports = {
  createDiscordRestAgent,
  startDiscordRestWarmup,
  stopDiscordRestWarmup,
  warmDiscordRestConnection,
};
