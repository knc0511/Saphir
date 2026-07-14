const { Events } = require("discord.js");
const { getVoiceTempSettings } = require("../settings/voiceTempSetting");

function isEnabledTempChannel(settings, channelId) {
  return Boolean(channelId && settings.VOICE_TEMP_CHANNELS?.[channelId]);
}

module.exports = function registerVoiceTempCreate(client) {
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    try {
      if (oldState.channelId === newState.channelId) return;
      if (!newState.guild) return;

      const settings = await getVoiceTempSettings(newState.guild.id);
      if (!isEnabledTempChannel(settings, newState.channelId)) return;

      const user = newState.member?.user ?? newState.user;
      if (!user || user.bot) return;

      // 임시통화방 생성 기능은 여기서 이어서 구현한다.
    } catch (error) {
      console.error("voice temp create error:", error);
    }
  });
};
