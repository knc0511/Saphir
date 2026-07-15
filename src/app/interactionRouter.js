const {
  handleLogSetting,
  handleLogSettingComponent,
} = require("../commands/logsettingHandler");
const {
  handleVoiceTempSetting,
  handleVoiceTempSettingComponent,
} = require("../commands/voiceTempSettingHandler");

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

  await interaction.reply({
    content: "처리할 수 없는 상호작용이에요. 새로고침 후 다시 시도해 주세요.",
    ephemeral: true,
  });
}

function createInteractionRouter() {
  return async function routeInteraction(interaction) {
    if (interaction.isChatInputCommand()) {
      const handler = commandHandlers.get(interaction.commandName);
      if (!handler) {
        await replyUnhandledInteraction(interaction);
        return;
      }

      return handler(interaction);
    }

    if (interaction.isStringSelectMenu() || interaction.isButton()) {
      const handlerEntry = componentHandlers.find(([prefix]) =>
        interaction.customId.startsWith(prefix),
      );
      if (!handlerEntry) {
        await replyUnhandledInteraction(interaction);
        return;
      }

      return handlerEntry[1](interaction);
    }

    await replyUnhandledInteraction(interaction);
  };
}

module.exports = { createInteractionRouter };
