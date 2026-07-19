const { ChannelType, PermissionsBitField } = require("discord.js");
const {
  getVoiceTempSettings,
  isTempTriggerChannel,
  reserveTempChannelNumber,
  releaseTempChannelNumber,
  addCreatedTempChannel,
  withChannelLock,
} = require("../commands/voiceTempSettingHandler");
const { isAutomationVoiceState } = require("../utils/eventGuards");

function isVoiceJoin(oldState, newState) {
  return !oldState.channelId && Boolean(newState.channelId);
}

function isVoiceMove(oldState, newState) {
  return Boolean(oldState.channelId) && Boolean(newState.channelId) && oldState.channelId !== newState.channelId;
}

function buildPermissionOverwrites(guild, triggerChannel, ownerId) {
  const sourceOverwrites = [...(triggerChannel?.permissionOverwrites?.cache?.values?.() ?? [])].map((overwrite) => ({
    id: overwrite.id,
    allow: new PermissionsBitField(overwrite.allow?.bitfield ?? 0n),
    deny: new PermissionsBitField(overwrite.deny?.bitfield ?? 0n),
    type: overwrite.type,
  }));

  const everyoneIndex = sourceOverwrites.findIndex((overwrite) => overwrite.id === guild.roles.everyone.id);
  const everyoneAllow = new PermissionsBitField(
    everyoneIndex >= 0 ? sourceOverwrites[everyoneIndex].allow.bitfield : 0n,
  );
  const everyoneDeny = new PermissionsBitField(
    everyoneIndex >= 0 ? sourceOverwrites[everyoneIndex].deny.bitfield : 0n,
  );

  everyoneAllow.add(
    PermissionsBitField.Flags.Connect,
    PermissionsBitField.Flags.Speak,
    PermissionsBitField.Flags.UseVAD,
    PermissionsBitField.Flags.Stream,
    PermissionsBitField.Flags.ReadMessageHistory,
    PermissionsBitField.Flags.SendMessages,
    PermissionsBitField.Flags.SendMessagesInThreads,
    PermissionsBitField.Flags.AttachFiles,
    PermissionsBitField.Flags.EmbedLinks,
    PermissionsBitField.Flags.AddReactions,
    PermissionsBitField.Flags.UseExternalEmojis,
    PermissionsBitField.Flags.UseExternalStickers,
    PermissionsBitField.Flags.UseApplicationCommands,
    PermissionsBitField.Flags.SetVoiceChannelStatus,
    PermissionsBitField.Flags.ManageChannels,
  );

  const everyoneOverwrite = {
    id: guild.roles.everyone.id,
    allow: everyoneAllow.toArray(),
    deny: everyoneDeny.toArray(),
  };

  if (everyoneIndex >= 0) {
    sourceOverwrites[everyoneIndex] = everyoneOverwrite;
  } else {
    sourceOverwrites.push(everyoneOverwrite);
  }

  if (ownerId) {
    const ownerIndex = sourceOverwrites.findIndex((overwrite) => overwrite.id === ownerId);
    const ownerAllow = new PermissionsBitField(
      ownerIndex >= 0 ? sourceOverwrites[ownerIndex].allow.bitfield : 0n,
    );
    const ownerDeny = new PermissionsBitField(
      ownerIndex >= 0 ? sourceOverwrites[ownerIndex].deny.bitfield : 0n,
    );

    ownerAllow.add(
      PermissionsBitField.Flags.ManageChannels,
    );

    const ownerOverwrite = {
      id: ownerId,
      allow: ownerAllow.toArray(),
      deny: ownerDeny.toArray(),
      type: 1,
    };

    if (ownerIndex >= 0) {
      sourceOverwrites[ownerIndex] = ownerOverwrite;
    } else {
      sourceOverwrites.push(ownerOverwrite);
    }
  }

  return sourceOverwrites.map((overwrite) => ({
    id: overwrite.id,
    allow: overwrite.allow instanceof PermissionsBitField ? overwrite.allow.toArray() : overwrite.allow,
    deny: overwrite.deny instanceof PermissionsBitField ? overwrite.deny.toArray() : overwrite.deny,
    ...(overwrite.type != null ? { type: overwrite.type } : {}),
  }));
}

module.exports = function registerVoiceTempCreate(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    try {
      if (isAutomationVoiceState(newState.member)) return;
      if (!newState.guild || !newState.channelId) return;

      const joinedTriggerByEnter = isVoiceJoin(oldState, newState);
      const joinedTriggerByMove = isVoiceMove(oldState, newState);

      if (!joinedTriggerByEnter && !joinedTriggerByMove) return;

      const lockKey = `${newState.guild.id}:${newState.channelId}`;
      await withChannelLock(lockKey, async () => {
        try {
          const settings = await getVoiceTempSettings(newState.guild.id);
          if (!isTempTriggerChannel(settings, newState.channelId)) return;

          const reservationId = `${newState.member?.id ?? "unknown"}:${Date.now()}:${Math.random()}`;
          let channel;

          try {
            const trigger = newState.channel;
            const number = await reserveTempChannelNumber(newState.guild.id, reservationId);
            channel = await newState.guild.channels.create({
              name: `${number}호실 통화방`,
              type: ChannelType.GuildVoice,
              parent: trigger.parentId ?? undefined,
              permissionOverwrites: buildPermissionOverwrites(newState.guild, trigger, newState.member?.id ?? null),
              reason: "임시 통화방 생성",
            });
            await addCreatedTempChannel(newState.guild.id, channel.id, {
              number,
              parentId: trigger.parentId,
              ownerId: newState.member?.id ?? null,
            });
            await releaseTempChannelNumber(newState.guild.id, reservationId);
            await newState.setChannel(channel);
          } catch (error) {
            await releaseTempChannelNumber(newState.guild.id, reservationId).catch(() => {});
            await channel?.delete("임시 통화방 생성 실패 정리").catch(() => {});
            console.error("임시 통화방 생성 실패:", error);
          }
        } catch (error) {
          console.error("임시 통화방 생성 처리 실패:", error);
        }
      });
    } catch (error) {
      console.error("임시 통화방 생성 핸들러 실패:", error);
    }
  });
};
