const { commandData: logSettingCommandData } = require("../commands/logsettingCommand");
const { commandData: voiceTempCommandData } = require("../commands/voiceTempSettingCommand");

const commandData = [logSettingCommandData, voiceTempCommandData];

async function registerSlashCommands(client) {
  if (!client.application) return;

  await client.application.commands.set(commandData.map((command) => command.toJSON()));
  console.log("◇ logsetting 명령어를 등록했습니다.");
  console.log("◇ voicetemp 명령어를 등록했습니다.");
}

module.exports = { registerSlashCommands };
