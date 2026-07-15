const { ChannelType, Events } = require("discord.js");
const {
  getVoiceTempSettings,
  isCreatedTempChannel,
  removeCreatedTempChannel,
} = require("../settings/voiceTempSetting");

module.exports = function registerVoiceTempDelete(client) {
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    try {
      if (oldState.channelId === newState.channelId) return;
      if (!oldState.guild) return;

      const settings = await getVoiceTempSettings(oldState.guild.id);
      if (!isCreatedTempChannel(settings, oldState.channelId)) return;

      const channel = oldState.channel;
      if (!channel) return;
      if (channel.members.size > 0) return;

      await removeCreatedTempChannel(oldState.guild.id, oldState.channelId);
      await channel.delete("임시통화방이 비어 자동 삭제");
    } catch (error) {
      console.error("voice temp delete error:", error);
    }
  });
};

