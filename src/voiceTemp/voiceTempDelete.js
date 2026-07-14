const { Events } = require("discord.js");
const { getVoiceTempSettings } = require("../settings/voiceTempSetting");

function isEnabledTempChannel(settings, channelId) {
  return Boolean(channelId && settings.VOICE_TEMP_CHANNELS?.[channelId]);
}

module.exports = function registerVoiceTempDelete(client) {
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    try {
      if (oldState.channelId === newState.channelId) return;
      if (!oldState.guild) return;

      const settings = await getVoiceTempSettings(oldState.guild.id);
      if (!isEnabledTempChannel(settings, oldState.channelId)) return;

      const user = oldState.member?.user ?? oldState.user;
      if (!user || user.bot) return;

      // 임시통화방 삭제 기능은 여기서 이어서 구현한다.
    } catch (error) {
      console.error("voice temp delete error:", error);
    }
  });
};
