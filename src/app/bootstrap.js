const { Events } = require("discord.js");
const { registerEventHandlers } = require("./registerEvents");
const { registerSlashCommands } = require("./commandRegistry");
const { createInteractionRouter } = require("./interactionRouter");
const { applyIdlePresence, createRailRaClient } = require("./createClient");
const { renderDashboard } = require("../utils/logGuards");
const {
  isDevelopmentMode,
  logDevelopmentBoot,
  logDevelopmentInfo,
  logDevelopmentDebug,
  logDevelopmentError,
  logDevelopmentBootstrap,
  logDevelopmentSlashCommands,
} = require("../console/developmentConsole");
const { version } = require("../../package.json");
const { cleanupMissingTempChannels } = require("../commands/voiceTempSettingHandler");

function startRailRa() {
  const client = createRailRaClient();
  registerEventHandlers(client);
  const routeInteraction = createInteractionRouter();

  client.once(Events.ClientReady, async (readyClient) => {
    applyIdlePresence(readyClient);
    const activity = readyClient.presence?.activities?.[0] || null;

    try {
      try {
        const cleanup = await cleanupMissingTempChannels(readyClient);
        if (isDevelopmentMode()) {
          logDevelopmentInfo(`temp channel cleanup checked=${cleanup.checked} removed=${cleanup.removed} retained=${cleanup.retained}`);
        }
      } catch (error) {
        console.error("임시통화방 재시작 상태 정리 실패:", error);
      }

      if (isDevelopmentMode()) {
        logDevelopmentBoot(`client ready user=${readyClient.user.tag} guilds=${readyClient.guilds.cache.size}`);
        logDevelopmentInfo(`presence status=${readyClient.presence?.status || "idle"}`);
        logDevelopmentInfo(`presence activity=${activity?.name || "-"} type=${activity?.type || "-"}`);
      }

      const commands = await registerSlashCommands(readyClient);
      if (isDevelopmentMode()) {
        logDevelopmentBootstrap({
          botName: readyClient.user.username,
          botTag: readyClient.user.tag,
          botId: readyClient.user.id,
          guildCount: readyClient.guilds.cache.size,
          presenceStatus: readyClient.presence?.status || "idle",
          presenceActivityName: activity?.name || null,
          presenceActivityType: activity?.type || null,
          environment: process.env.NODE_ENV || "development",
          version,
        });
        logDevelopmentSlashCommands(commands, readyClient.application?.id || null);
        return;
      }

      renderDashboard({
        botName: readyClient.user.username,
        botTag: readyClient.user.tag,
        presenceStatus: readyClient.presence?.status || "idle",
        presenceActivityName: activity?.name || null,
        presenceActivityType: activity?.type || null,
        commands,
        environment: process.env.NODE_ENV || "production",
        version,
      });
    } catch (error) {
      if (isDevelopmentMode()) {
        logDevelopmentError("slash command registration failed", error);
      }
      console.error("slash command registration failed:", error);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      await routeInteraction(interaction);
    } catch (error) {
      console.error("interaction handling failed:", error);
      if (interaction.replied || interaction.deferred) return;
      await interaction.reply({ content: "interaction handling failed.", ephemeral: true });
    }
  });

  client.login(process.env.TOKEN);
}

module.exports = { startRailRa };
