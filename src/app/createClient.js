const { ActivityType, Client, GatewayIntentBits, Partials } = require("discord.js");

function createRailRaClient() {
  return new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMessageReactions,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Message, Partials.Channel, Partials.GuildMember, Partials.Reaction],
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
  createRailRaClient,
  applyIdlePresence,
};
