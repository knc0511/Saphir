const {
  handleLogSetting,
  handleLogSettingComponent,
} = require("../commands/logsettingHandler");
const {
  handleVoiceTempSetting,
  handleVoiceTempSettingComponent,
} = require("../commands/voiceTempSettingHandler");
const {
  handleSystemLogSetting,
  handleSystemLogSettingComponent,
} = require("../commands/systemLogSettingHandler");
const {
  isDevelopmentMode,
  logDevelopmentInteractionStart,
  logDevelopmentInteractionFinish,
  logDevelopmentInteractionError,
} = require("../console/consoleOutput");
const { MessageFlags } = require("discord-api-types/v10");
const { getInteractionDiagnostics } = require("./runtimeDiagnostics");

const commandHandlers = new Map([
  ["로그설정", handleLogSetting],
  ["임시통화방설정", handleVoiceTempSetting],
  ["시스템로그설정", handleSystemLogSetting],
]);

const componentHandlers = [
  ["logsetting_", handleLogSettingComponent],
  ["voicetemp_", handleVoiceTempSettingComponent],
  ["systemlogsetting_", handleSystemLogSettingComponent],
];

async function replyUnhandledInteraction(interaction) {
  if (interaction.replied || interaction.deferred) return;

  try {
    await interaction.reply({
      content: "처리되지 않은 상호작용입니다. 다시 시도해 주세요.",
      flags: MessageFlags.Ephemeral,
    });
  } catch (error) {
    if (error?.code !== 10062 && error?.code !== 40060) throw error;
  }
}

function isUnknownInteractionError(error) {
  return error?.code === 10062 || error?.rawError?.code === 10062;
}

async function acknowledgeInteraction(interaction) {
  if (interaction.replied || interaction.deferred) return true;

  const acknowledgementStartedAt = Date.now();
  const receivedAge = Number.isFinite(interaction.createdTimestamp)
    ? acknowledgementStartedAt - interaction.createdTimestamp
    : null;

  try {
    if (interaction.isChatInputCommand()) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    } else {
      await interaction.deferUpdate();
    }
    return true;
  } catch (error) {
    if (!isUnknownInteractionError(error)) throw error;

    const requestDuration = Date.now() - acknowledgementStartedAt;
    const receivedAgeText = receivedAge == null ? "unknown" : `${receivedAge}ms`;
    const diagnostics = getInteractionDiagnostics(interaction);
    const gatewayPing = diagnostics.gatewayPing == null ? "unknown" : `${diagnostics.gatewayPing}ms`;
    const eventLoopMax = diagnostics.eventLoopMax == null ? "unknown" : `${diagnostics.eventLoopMax}ms`;
    const eventLoopP99 = diagnostics.eventLoopP99 == null ? "unknown" : `${diagnostics.eventLoopP99}ms`;
    console.warn(
      `interaction expired before acknowledgement (id=${interaction.id}, receivedAge=${receivedAgeText}, callbackDuration=${requestDuration}ms, gatewayPing=${gatewayPing}, eventLoopMax=${eventLoopMax}, eventLoopP99=${eventLoopP99})`,
    );
    return false;
  }
}

function createInteractionRouter() {
  return async function routeInteraction(interaction) {
    const devMode = isDevelopmentMode();

    try {
      if (interaction.isChatInputCommand()) {
        const handler = commandHandlers.get(interaction.commandName);
        if (!handler) {
          await replyUnhandledInteraction(interaction);
          if (devMode) logDevelopmentInteractionFinish(interaction, "unhandled-command");
          return;
        }

        if (!(await acknowledgeInteraction(interaction))) return;
        if (devMode) logDevelopmentInteractionStart(interaction);
        const result = await handler(interaction);
        if (devMode) logDevelopmentInteractionFinish(interaction, `command:${interaction.commandName}`);
        return result;
      }

      if (interaction.isStringSelectMenu() || interaction.isButton()) {
        const handlerEntry = componentHandlers.find(([prefix]) => interaction.customId.startsWith(prefix));
        if (!handlerEntry) {
          await replyUnhandledInteraction(interaction);
          if (devMode) logDevelopmentInteractionFinish(interaction, "unhandled-component");
          return;
        }

        if (!(await acknowledgeInteraction(interaction))) return;
        if (devMode) logDevelopmentInteractionStart(interaction);
        const result = await handlerEntry[1](interaction);
        if (devMode) logDevelopmentInteractionFinish(interaction, `component:${handlerEntry[0]}`);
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

module.exports = { acknowledgeInteraction, createInteractionRouter, isUnknownInteractionError };
