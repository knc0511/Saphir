const { Events } = require("discord.js");
const { registerEventHandlers } = require("./registerEvents");
const { registerSlashCommands } = require("./commandRegistry");
const { createInteractionRouter } = require("./interactionRouter");
const { applyIdlePresence, createRailRaClient } = require("./createClient");

function startRailRa() {
  const client = createRailRaClient();
  registerEventHandlers(client);
  const routeInteraction = createInteractionRouter();

  client.once(Events.ClientReady, async (readyClient) => {
    const botName = readyClient.user.tag.split("#")[0];
    console.log(`◇ ${botName}에 로그인했습니다.`);
    console.log("────────── ◆ ──────────");
    applyIdlePresence(readyClient);

    try {
      await registerSlashCommands(readyClient);
    } catch (error) {
      console.error("설정 명령어 등록 실패:", error);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      await routeInteraction(interaction);
    } catch (error) {
      console.error("설정 처리 실패:", error);
      if (interaction.replied || interaction.deferred) return;
      await interaction.reply({ content: "설정 처리에 실패했어요.", ephemeral: true });
    }
  });

  client.login(process.env.TOKEN);
}

module.exports = { startRailRa };
