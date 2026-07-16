const fs = require("node:fs/promises");
const {
  getVoiceTempSettings,
  isTempChannelDisabled,
  isTempDumpCompletedChannel,
  setTempChannelDisabled,
  removeCreatedTempChannel,
} = require("../commands/voiceTempSettingHandler");
const { dumpTempChannel, dumpPath } = require("./TempLog");
const { isAutomationVoiceState } = require("../utils/logGuards");

module.exports = function registerVoiceTempDelete(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    if (!oldState.channelId || newState.channelId || isAutomationVoiceState(oldState.member)) return;

    const settings = await getVoiceTempSettings(oldState.guild.id);
    const tempMeta = settings.tempChannels?.[oldState.channelId] ?? null;
    if (!tempMeta) return;

    const channel = oldState.guild.channels.cache.get(oldState.channelId) ?? oldState.channel;
    if (!channel || channel.members?.size > 0) return;

    try {
      if (!isTempChannelDisabled(settings, oldState.channelId)) {
        await channel.permissionOverwrites.edit(
          oldState.guild.roles.everyone.id,
          { ViewChannel: false, Connect: false },
          { reason: "임시 통화방 비공개화" },
        );
        await setTempChannelDisabled(oldState.guild.id, oldState.channelId, true);
      }

      const current = await getVoiceTempSettings(oldState.guild.id);
      if (!isTempDumpCompletedChannel(current, oldState.channelId)) {
        await dumpTempChannel(client, oldState.guild.id, oldState.channelId);
      }

      const completed = await getVoiceTempSettings(oldState.guild.id);
      const completedMeta = completed.tempChannels?.[oldState.channelId] ?? null;
      if (completedMeta?.dump?.state !== "completed") {
        throw new Error("덤프 완료 상태가 확인되지 않았습니다.");
      }

      const outputPath = dumpPath(oldState.channelId);
      const savedFile = await fs.stat(outputPath).catch((error) => {
        if (error?.code === "ENOENT" && completedMeta?.dump?.state === "completed") return null;
        throw error;
      });
      if (savedFile && (!savedFile.isFile() || savedFile.size === 0)) {
        throw new Error("덤프 파일이 비어 있습니다.");
      }
      if (channel.members?.size > 0) return;

      await channel.delete("임시 통화방 정리");
      await removeCreatedTempChannel(oldState.guild.id, oldState.channelId);
    } catch (error) {
      console.error("임시 통화방 비공개화 또는 기록 추출 실패:", error);
    }
  });
};
