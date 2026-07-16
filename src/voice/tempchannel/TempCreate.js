const { ChannelType, Events, PermissionsBitField } = require("discord.js");
const {
  getVoiceTempSettings,
  isTempTriggerChannel,
  addCreatedTempChannel,
  removeCreatedTempChannel,
  isCreatedTempChannel,
} = require("../../commands/voiceTempSettingHandler");

const guildLocks = new Map();

function withGuildLock(guildId, operation) {
  const previous = guildLocks.get(guildId) ?? Promise.resolve();
  const current = previous.then(operation, operation);
  const tracked = current.finally(() => {
    if (guildLocks.get(guildId) === tracked) {
      guildLocks.delete(guildId);
    }
  });
  guildLocks.set(guildId, tracked.catch(() => {}));
  return current;
}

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
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.Connect,
          PermissionsBitField.Flags.ManageChannels,
        ],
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

async function findReusableTempChannel(guild, settings, sourceChannel, guildId) {
  const candidateIds = settings.VOICE_TEMP_CREATED_CHANNEL_IDS ?? [];

  for (const channelId of candidateIds) {
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel) {
      await removeCreatedTempChannel(guildId, channelId).catch(() => {});
      continue;
    }
    if (channel.type !== ChannelType.GuildVoice) continue;
    if (channel.parentId !== (sourceChannel?.parentId ?? null)) continue;
    if (channel.members.size > 0) continue;
    if (!isCreatedTempChannel(settings, channelId)) continue;
    return channel;
  }

  return null;
}

module.exports = function registerVoiceTempCreate(client) {
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    if (oldState.channelId === newState.channelId) return;
    if (!newState.guild) return;

    try {
      await withGuildLock(newState.guild.id, async () => {
        const settings = await getVoiceTempSettings(newState.guild.id);
        if (!isTempTriggerChannel(settings, newState.channelId)) return;

        const member = newState.member;
        if (!member || member.user.bot) return;
        if (!newState.channel) return;

        const reusableChannel = await findReusableTempChannel(newState.guild, settings, newState.channel, newState.guild.id);
        const tempChannel = reusableChannel ?? (await createTempVoiceChannel(newState.guild, newState.channel, member));

        if (!reusableChannel) {
          try {
            await addCreatedTempChannel(newState.guild.id, tempChannel.id);
          } catch (storeError) {
            await tempChannel.delete("임시통화방 저장 실패로 인한 정리").catch(() => {});
            throw storeError;
          }
        }

        try {
          await member.voice.setChannel(tempChannel.id, "임시통화방으로 이동");
        } catch (moveError) {
          if (!reusableChannel) {
            await tempChannel.delete("임시통화방 이동 실패로 인한 정리").catch(() => {});
          }
          throw moveError;
        }
      });
    } catch (error) {
      console.error("voice temp create error:", error);
    }
  });
};
