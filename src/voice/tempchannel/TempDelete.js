const { getVoiceTempSettings, isCreatedTempChannel, removeCreatedTempChannel } = require("../../commands/voiceTempSettingHandler");
const { isAutomationVoiceState } = require("../../utils/logGuards");

module.exports = function registerVoiceTempDelete(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    if (!oldState.channelId || newState.channelId || isAutomationVoiceState(oldState.member)) return;
    const settings = await getVoiceTempSettings(oldState.guild.id);
    if (!isCreatedTempChannel(settings, oldState.channelId)) return;
    const channel = oldState.guild.channels.cache.get(oldState.channelId) ?? oldState.channel;
    if (!channel || channel.members?.size > 0) return;
    try { await channel.delete("빈 임시통화방 자동 삭제"); await removeCreatedTempChannel(oldState.guild.id, oldState.channelId); }
    catch (error) { console.error("임시통화방 삭제 실패:", error); }
  });
};
