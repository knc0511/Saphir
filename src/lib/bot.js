const { ActivityType, Client, Events, GatewayIntentBits, Partials } = require("discord.js");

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

function bindReady(client, onReady) {
  client.once(Events.ClientReady, async (readyClient) => {
    onReady?.(readyClient);
  });
}

module.exports = {
  createRailRaClient,
  applyIdlePresence,
  bindReady,
};
