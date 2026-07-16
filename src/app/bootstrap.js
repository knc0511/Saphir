const { Events, MessageFlags } = require("discord.js");
const { registerEventHandlers } = require("./registerEvents");
const { registerSlashCommands } = require("./commandRegistry");
const { createInteractionRouter } = require("./interactionRouter");
const { applyIdlePresence, createRailRaClient } = require("./createClient");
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
const { cleanupMissingTempChannels, initializeVoiceTempSettings } = require("../commands/voiceTempSettingHandler");
const { initializeStorage } = require("../infrastructure/storage");
const { reprocessPendingTempCleanups, startTempOrphanChannelMonitor } = require("../tempvoicechannel/TempCleanupService");
const { startDiscordRestWarmup } = require("./restConnection");

async function startRailRa() {
  const bootStartedAt = Date.now();
  if (isDevelopmentMode()) {
    logDevelopmentInfo(`bootstrap start t=${bootStartedAt}`);
  }

  await Promise.all([initializeStorage(), initializeVoiceTempSettings()]);

  const client = createRailRaClient();
  if (isDevelopmentMode()) {
    logDevelopmentInfo(`client created +${Date.now() - bootStartedAt}ms`);
  }

  registerEventHandlers(client);
  if (isDevelopmentMode()) {
    logDevelopmentInfo(`event handlers registered +${Date.now() - bootStartedAt}ms`);
  }

  const routeInteraction = createInteractionRouter();

  client.once(Events.ClientReady, async (readyClient) => {
    applyIdlePresence(readyClient);
    startDiscordRestWarmup(readyClient, {
      logger: (...args) => {
        if (isDevelopmentMode()) console.warn(...args);
      },
    });
    startTempOrphanChannelMonitor(readyClient, {
      logger: (...args) => {
        if (isDevelopmentMode()) logDevelopmentInfo(args.map((arg) => String(arg?.message ?? arg)).join(" "));
      },
    });
    const activity = readyClient.presence?.activities?.[0] || null;

    try {
      try {
        const pendingCleanup = await reprocessPendingTempCleanups(readyClient);
        if (isDevelopmentMode()) {
          logDevelopmentInfo(
            `temp cleanup reprocess checked=${pendingCleanup.checked} removed=${pendingCleanup.removed} retained=${pendingCleanup.retained} retried=${pendingCleanup.retried}`,
          );
        }
      } catch (error) {
        console.error("임시 통화방 재처리 실패:", error);
      }

      try {
        const cleanup = await cleanupMissingTempChannels(readyClient);
        if (isDevelopmentMode()) {
          logDevelopmentInfo(`temp channel cleanup checked=${cleanup.checked} removed=${cleanup.removed} retained=${cleanup.retained}`);
        }
      } catch (error) {
        console.error("임시 통화방 상태 정리 실패:", error);
      }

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

module.exports = { startRailRa };
