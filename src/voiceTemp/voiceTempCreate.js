const { ChannelType, Events, PermissionsBitField } = require("discord.js");
const {
  getVoiceTempSettings,
  isTempTriggerChannel,
  addCreatedTempChannel,
} = require("../settings/voiceTempSetting");

function createTempRoomName() {
  const roomNumber = Math.floor(Math.random() * 1000);
  return `${roomNumber}호실 통화방`;
}

async function createTempVoiceChannel(guild, sourceChannel, member) {
  return guild.channels.create({
    name: createTempRoomName(),
    type: ChannelType.GuildVoice,
    parent: sourceChannel?.parentId ?? null,
    bitrate: sourceChannel?.bitrate ?? undefined,
    userLimit: sourceChannel?.userLimit ?? 0,
    rtcRegion: sourceChannel?.rtcRegion ?? undefined,
    permissionOverwrites: [
      {
        id: guild.roles.everyone.id,
        allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect],
      },
      {
        id: member.id,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.Connect,
          PermissionsBitField.Flags.Speak,
          PermissionsBitField.Flags.Stream,
          PermissionsBitField.Flags.UseVAD,
          PermissionsBitField.Flags.MoveMembers,
          PermissionsBitField.Flags.ManageChannels,
        ],
      },
    ],
    reason: "임시통화방 자동 생성",
  });
}

module.exports = function registerVoiceTempCreate(client) {
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    try {
      if (oldState.channelId === newState.channelId) return;
      if (!newState.guild) return;

      const settings = await getVoiceTempSettings(newState.guild.id);
      if (!isTempTriggerChannel(settings, newState.channelId)) return;

      const member = newState.member;
      if (!member || member.user.bot) return;
      if (!newState.channel) return;

      const tempChannel = await createTempVoiceChannel(newState.guild, newState.channel, member);
      await addCreatedTempChannel(newState.guild.id, tempChannel.id);
      await member.voice.setChannel(tempChannel.id, "임시통화방으로 이동");
    } catch (error) {
      console.error("voice temp create error:", error);
    }
  });
};
