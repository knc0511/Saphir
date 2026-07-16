const { commandData: logSettingCommandData } = require("../commands/logsettingCommand");
const { commandData: voiceTempCommandData } = require("../commands/voiceTempSettingCommand");

const commandData = [logSettingCommandData, voiceTempCommandData];

async function registerSlashCommands(client) {
  if (!client.application) return [];

  await client.application.commands.set(commandData.map((command) => command.toJSON()));

  return commandData.map((command) => command.name);
}

module.exports = { registerSlashCommands };
