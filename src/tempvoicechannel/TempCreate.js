const { ChannelType } = require("discord.js");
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
