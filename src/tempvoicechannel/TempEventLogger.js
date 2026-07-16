const { getVoiceTempSettings, isCreatedTempChannel } = require("../commands/voiceTempSettingHandler");
const { logDevelopmentInfo } = require("../console/consoleOutput");
const { isAutomationVoiceState } = require("../utils/eventGuards");

module.exports = function registerTempEventLogger(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    try {
      if (!newState.channelId || oldState.channelId === newState.channelId || isAutomationVoiceState(newState.member)) return;
      const settings = await getVoiceTempSettings(newState.guild.id);
      if (!isCreatedTempChannel(settings, newState.channelId)) return;
      logDevelopmentInfo(`[TEMP-VOICE] ${newState.member?.user?.tag ?? newState.member?.id ?? "unknown"} -> ${newState.channel.name}`);
    } catch (error) {
      console.error("임시 통화방 이벤트 로그 처리 실패:", error);
    }
  });
};
