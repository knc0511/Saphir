const { ActivityType, Client, GatewayIntentBits, Partials } = require("discord.js");
const { createDiscordRestAgent } = require("./restConnection");

const DISCORD_REST_TIMEOUT_MS = 120_000;

function createRailRaClient() {
  return new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildInvites,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMessageReactions,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Message, Partials.Channel, Partials.GuildMember, Partials.Reaction],
    rest: {
      agent: createDiscordRestAgent(),
      timeout: DISCORD_REST_TIMEOUT_MS,
    },
  });
}

function applyIdlePresence(client) {
  client.user.setPresence({
    status: "idle",
    activities: [
      {
        name: "아무생각이 없는듯 하다",
        type: ActivityType.Watching,
      },
    ],
  });
}

module.exports = {
  DISCORD_REST_TIMEOUT_MS,
  createRailRaClient,
  applyIdlePresence,
};
