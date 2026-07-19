const fs = require("node:fs/promises");
const {
  getVoiceTempSettings,
  isTempChannelDisabled,
  isTempDumpCompletedChannel,
  setTempChannelDisabled,
  removeCreatedTempChannel,
  setTempCleanupState,
  withChannelLock,
} = require("../commands/voiceTempSettingHandler");
const { dumpTempChannel, dumpPath } = require("./TempDumpService");
const { isAutomationVoiceState } = require("../utils/eventGuards");
const { withRetry } = require("../utils/retryOperation");

const TEMP_DELETE_DELAY_MS = 5_000;

function isMissingChannelError(error) {
  return error?.code === 10003 || error?.rawError?.code === 10003;
}

function isVoiceLeave(oldState, newState) {
  return Boolean(oldState.channelId) && !newState.channelId;
}

function isVoiceMove(oldState, newState) {
  return Boolean(oldState.channelId) && Boolean(newState.channelId) && oldState.channelId !== newState.channelId;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = function registerVoiceTempDelete(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    try {
      if (isAutomationVoiceState(oldState.member)) return;
      if (!oldState.guild || !oldState.channelId) return;

      const leftTempByExit = isVoiceLeave(oldState, newState);
      const leftTempByMove = isVoiceMove(oldState, newState);

      if (!leftTempByExit && !leftTempByMove) return;

      const lockKey = `${oldState.guild.id}:${oldState.channelId}`;
      await withChannelLock(lockKey, async () => {
        try {
          const settings = await getVoiceTempSettings(oldState.guild.id);
          const tempMeta = settings.tempChannels?.[oldState.channelId] ?? null;
          if (!tempMeta) return;

          const channel = oldState.guild.channels.cache.get(oldState.channelId) ?? oldState.channel;
          if (!channel || channel.members?.size > 0) return;

          await delay(TEMP_DELETE_DELAY_MS);

          const deletedAt = Math.floor(Date.now() / 1000);

          try {
            const currentChannel =
              oldState.guild.channels.cache.get(oldState.channelId) ??
              (await withRetry(() => oldState.guild.channels.fetch(oldState.channelId)).catch((error) => {
                if (isMissingChannelError(error)) return null;
                throw error;
              }));
            if (!currentChannel || currentChannel.members?.size > 0) return;

            const currentSettings = await getVoiceTempSettings(oldState.guild.id);
            const currentTempMeta = currentSettings.tempChannels?.[oldState.channelId] ?? null;
            if (!currentTempMeta) return;

            if (!isTempChannelDisabled(currentSettings, oldState.channelId)) {
              await withRetry(() => currentChannel.permissionOverwrites.edit(
                oldState.guild.roles.everyone.id,
                { ViewChannel: false, Connect: false },
                { reason: "임시 통화방 비공개화" },
              ));

              if (currentTempMeta.ownerId) {
                await withRetry(() => currentChannel.permissionOverwrites.edit(
                  currentTempMeta.ownerId,
                  { ViewChannel: false, Connect: false },
                  { reason: "임시 통화방 소유자 접근 비활성화" },
                )).catch(() => {});
              }

              await setTempChannelDisabled(oldState.guild.id, oldState.channelId, true);
            }

            const latestSettings = await getVoiceTempSettings(oldState.guild.id);
            let dumpPathResult = null;
            if (!isTempDumpCompletedChannel(latestSettings, oldState.channelId)) {
              dumpPathResult = await dumpTempChannel(client, oldState.guild.id, oldState.channelId, {
                deletedAt,
                initialName: currentTempMeta.number ? `${currentTempMeta.number} 임시 통화방` : "이름 없음",
                finalName: currentChannel.name ?? "이름 없음",
                ownerId: currentTempMeta.ownerId ?? null,
              });
            }

            const dumpSkipped = dumpPathResult?.skipped === true;
            const completed = await getVoiceTempSettings(oldState.guild.id);
            const completedMeta = completed.tempChannels?.[oldState.channelId] ?? null;
            if (!dumpSkipped && completedMeta?.dump?.state !== "completed") {
              throw new Error("덤프 완료 상태가 확인되지 않았습니다.");
            }

            const outputPath = dumpPath(oldState.channelId);
            const savedFile = await fs.stat(outputPath).catch((error) => {
              if (error?.code === "ENOENT" && (dumpSkipped || completedMeta?.dump?.state === "completed")) return null;
              throw error;
            });
            if (savedFile && (!savedFile.isFile() || savedFile.size === 0)) {
              throw new Error("덤프 파일이 비어 있습니다.");
            }

            const latestChannel = await withRetry(() => oldState.guild.channels.fetch(oldState.channelId)).catch((error) => {
              if (isMissingChannelError(error)) return null;
              throw error;
            });
            if (latestChannel?.members?.size > 0) return;

            await withRetry(() => currentChannel.delete("임시 통화방 정리"));
            await removeCreatedTempChannel(oldState.guild.id, oldState.channelId);
            return dumpPathResult;
          } catch (error) {
            const failedAt = Date.now();
            await setTempCleanupState(oldState.guild.id, oldState.channelId, {
              cleanupPending: true,
              cleanupState: "failed",
              cleanupRetryCount: tempMeta.cleanupRetryCount + 1,
              cleanupLastFailedAt: failedAt,
              cleanupLastError: String(error?.message ?? error),
            }).catch(() => {});
            console.error("임시 통화방 비공개화 또는 기록 추출 실패:", error);
          }
        } catch (error) {
          console.error("임시 통화방 삭제 처리 실패:", error);
        }
      });
    } catch (error) {
      console.error("임시 통화방 삭제 핸들러 실패:", error);
    }
  });
};

