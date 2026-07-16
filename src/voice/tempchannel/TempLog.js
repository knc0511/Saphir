const { getVoiceTempSettings, isCreatedTempChannel } = require("../../commands/voiceTempSettingHandler");
const { isAutomationVoiceState } = require("../../utils/logGuards");

module.exports = function registerVoiceTempLog(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    if (!newState.channelId || oldState.channelId === newState.channelId || isAutomationVoiceState(newState.member)) return;
    const settings = await getVoiceTempSettings(newState.guild.id);
    if (!isCreatedTempChannel(settings, newState.channelId)) return;
    console.log(`[임시통화방] ${newState.member?.user?.tag ?? newState.member?.id ?? "unknown"} -> ${newState.channel.name}`);
  });
};
