const { Events, MessageFlags } = require("discord.js");
const { registerEventHandlers } = require("./registerEvents");
const { registerSlashCommands } = require("./commandRegistry");
const { createInteractionRouter } = require("./interactionRouter");
const { applyIdlePresence, createSaphirClient } = require("./createClient");
const {
  isDevelopmentMode,
  logDevelopmentBoot,
  logDevelopmentInfo,
  logDevelopmentError,
  logDevelopmentBootstrap,
  logDevelopmentSlashCommands,
  renderDashboard,
} = require("../console/consoleOutput");
const { version } = require("../../package.json");
const { initializeStorage } = require("../infrastructure/storage");
const { startDiscordRestWarmup } = require("./restConnection");
const { removeTicketMessageData } = require("../ticket/repositories/ticketStore");

async function startSaphir() {
  const bootStartedAt = Date.now();
  if (isDevelopmentMode()) {
    logDevelopmentInfo(`bootstrap start t=${bootStartedAt}`);
  }

  await initializeStorage();

  const client = createSaphirClient();
  if (isDevelopmentMode()) {
    logDevelopmentInfo(`client created +${Date.now() - bootStartedAt}ms`);
  }

  registerEventHandlers(client);
  if (isDevelopmentMode()) {
    logDevelopmentInfo(`event handlers registered +${Date.now() - bootStartedAt}ms`);
  }

  const routeInteraction = createInteractionRouter();

  client.on(Events.MessageDelete, async (message) => {
    if (!message.guildId || !message.id) return;
    try {
      await removeTicketMessageData(message.guildId, message.id);
    } catch (error) {
      logDevelopmentError(`ticket message cleanup failed message=${message.id}`, error);
    }
  });

  client.once(Events.ClientReady, async (readyClient) => {
    applyIdlePresence(readyClient);
    startDiscordRestWarmup(readyClient, {
      logger: (...args) => {
        if (isDevelopmentMode()) console.warn(...args);
      },
    });
    const activity = readyClient.presence?.activities?.[0] || null;

    try {
      if (isDevelopmentMode()) {
        logDevelopmentBoot(`client ready user=${readyClient.user.tag} guilds=${readyClient.guilds.cache.size}`);
        logDevelopmentInfo(`presence status=${readyClient.presence?.status || "idle"}`);
        logDevelopmentInfo(`presence activity=${activity?.name || "-"} type=${activity?.type || "-"}`);
      }

      const commandResult = await registerSlashCommands(readyClient);
      const commands = commandResult.names ?? [];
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
        if (commandResult?.synced) {
          logDevelopmentSlashCommands(commands, readyClient.application?.id || null);
        }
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
      await interaction.reply({ content: "interaction handling failed.", flags: MessageFlags.Ephemeral }).catch((replyError) => {
        if (replyError?.code !== 10062 && replyError?.code !== 40060) {
          console.error("interaction error reply failed:", replyError);
        }
      });
    }
  });

  await client.login(process.env.TOKEN);

  if (isDevelopmentMode()) {
    logDevelopmentInfo(`login completed +${Date.now() - bootStartedAt}ms`);
  }
}

module.exports = { startSaphir };
