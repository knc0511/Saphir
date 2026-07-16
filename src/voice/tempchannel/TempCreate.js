const { ChannelType } = require("discord.js");
const { getVoiceTempSettings, isTempTriggerChannel, addCreatedTempChannel } = require("../../commands/voiceTempSettingHandler");
const { isAutomationVoiceState } = require("../../utils/logGuards");

module.exports = function registerVoiceTempCreate(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    if (oldState.channelId || !newState.channelId || isAutomationVoiceState(newState.member)) return;
    const settings = await getVoiceTempSettings(newState.guild.id);
    if (!isTempTriggerChannel(settings, newState.channelId)) return;
    try {
      const trigger = newState.channel;
      const channel = await newState.guild.channels.create({ name: `${newState.member?.displayName ?? "사용자"}의 임시방`, type: ChannelType.GuildVoice, parent: trigger.parentId ?? undefined, reason: "임시통화방 생성" });
      await addCreatedTempChannel(newState.guild.id, channel.id, { parentId: trigger.parentId, ownerId: newState.member?.id });
      await newState.setChannel(channel);
    } catch (error) { console.error("임시통화방 생성 실패:", error); }
  });
};
