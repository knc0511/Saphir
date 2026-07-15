const { commandData: logSettingCommandData, registerLogSettingCommand, handleLogSetting, handleLogSettingComponent } = require("../settings/logsetting");
const { commandData: voiceTempCommandData, registerVoiceTempSettingCommand, handleVoiceTempSetting, handleVoiceTempSettingComponent } = require("../settings/voiceTempSetting");
const commands = [logSettingCommandData, voiceTempCommandData];

async function registerSlashCommands(client) {
  if (!client.application) return;
  await client.application.commands.set(commands.map((command) => command.toJSON()));
  console.log("◇ logsetting 명령어를 등록했습니다.");
  console.log("◇ voicetemp 명령어를 등록했습니다.");
}

function createInteractionRouter() {
  return async function routeInteraction(interaction) {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "로그설정") return handleLogSetting(interaction);
      if (interaction.commandName === "임시통화방설정") return handleVoiceTempSetting(interaction);
    }

    if (interaction.isStringSelectMenu() || interaction.isButton()) {
      if (interaction.customId.startsWith("logsetting_")) return handleLogSettingComponent(interaction);
      if (interaction.customId.startsWith("voicetemp_")) return handleVoiceTempSettingComponent(interaction);
    }
  };
}

module.exports = {
  registerSlashCommands,
  createInteractionRouter,
  // keep these exports available if other modules want them later
  registerLogSettingCommand,
  registerVoiceTempSettingCommand,
};
