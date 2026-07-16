const { Events } = require("discord.js");
const {
  getVoiceTempSettings,
  isCreatedTempChannel,
  addTempDumpPendingChannel,
  isTempDumpPendingChannel,
  isTempDumpCompletedChannel,
} = require("../../commands/voiceTempSettingHandler");
const { queueTempChannelDump } = require("./TempLog");

const DISABLE_REASON = "임시통화방 덤프 대기 중 비활성화";

module.exports = function registerVoiceTempDelete(client) {
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    try {
      if (oldState.channelId === newState.channelId) return;
      if (!oldState.guild) return;

      const settings = await getVoiceTempSettings(oldState.guild.id);
      if (!isCreatedTempChannel(settings, oldState.channelId)) return;
      if (isTempDumpPendingChannel(settings, oldState.channelId)) return;
      if (isTempDumpCompletedChannel(settings, oldState.channelId)) return;

      const channel = oldState.channel;
      if (!channel) return;
      if (channel.members.size > 0) return;
      if (channel.isTextBased?.()) return;

      await channel.permissionOverwrites.edit(
        oldState.guild.roles.everyone.id,
        {
          ViewChannel: false,
          Connect: false,
          ManageChannels: false,
        },
        { reason: DISABLE_REASON },
      );

      await addTempDumpPendingChannel(oldState.guild.id, oldState.channelId).catch(() => {});
      queueTempChannelDump(client, oldState.guild.id, oldState.channelId).catch((error) => {
        console.error("voice temp dump queue error:", error);
      });
    } catch (error) {
      console.error("voice temp delete error:", error);
    }
  });
};
