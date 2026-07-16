const {
  handleLogSetting,
  handleLogSettingComponent,
} = require("../commands/logsettingHandler");
const {
  handleVoiceTempSetting,
  handleVoiceTempSettingComponent,
} = require("../commands/voiceTempSettingHandler");
const {
  isDevelopmentMode,
  logDevelopmentInteractionStart,
  logDevelopmentInteractionFinish,
  logDevelopmentInteractionError,
} = require("../console/developmentConsole");

const commandHandlers = new Map([
  ["로그설정", handleLogSetting],
  ["임시통화방설정", handleVoiceTempSetting],
]);

const componentHandlers = [
  ["logsetting_", handleLogSettingComponent],
  ["voicetemp_", handleVoiceTempSettingComponent],
];

async function replyUnhandledInteraction(interaction) {
  if (interaction.replied || interaction.deferred) return;

  try {
    await interaction.reply({
      content: "처리되지 않은 상호작용입니다. 다시 시도해 주세요.",
      ephemeral: true,
    });
  } catch (error) {
    if (error?.code !== 10062) throw error;
  }
}

function createInteractionRouter() {
  return async function routeInteraction(interaction) {
    const devMode = isDevelopmentMode();

    if (devMode) {
      logDevelopmentInteractionStart(interaction);
    }

    try {
      if (interaction.isChatInputCommand()) {
        const handler = commandHandlers.get(interaction.commandName);
        if (!handler) {
          await replyUnhandledInteraction(interaction);
          if (devMode) logDevelopmentInteractionFinish(interaction, "unhandled-command");
          return;
        }

        const result = await handler(interaction);
        if (devMode) logDevelopmentInteractionFinish(interaction, `command:${interaction.commandName}`);
        return result;
      }

      if (interaction.isStringSelectMenu() || interaction.isButton()) {
        const handlerEntry = componentHandlers.find(([prefix]) =>
          interaction.customId.startsWith(prefix),
        );
        if (!handlerEntry) {
          await replyUnhandledInteraction(interaction);
          if (devMode) logDevelopmentInteractionFinish(interaction, "unhandled-component");
          return;
        }

        const result = await handlerEntry[1](interaction);
        if (devMode) {
          logDevelopmentInteractionFinish(interaction, `component:${handlerEntry[0]}`);
        }
        return result;
      }

      await replyUnhandledInteraction(interaction);
      if (devMode) logDevelopmentInteractionFinish(interaction, "unhandled-interaction");
    } catch (error) {
      if (devMode) logDevelopmentInteractionError(interaction, error);
      throw error;
    }
  };
}

module.exports = { createInteractionRouter };
