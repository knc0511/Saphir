const {
  getVoiceTempSettings,
  getPendingTempCleanupChannels,
  removeCreatedTempChannel,
  setTempCleanupState,
} = require("../commands/voiceTempSettingHandler");
const { dumpTempChannel } = require("./TempDumpService");

async function reprocessPendingTempCleanups(client) {
  const pending = await getPendingTempCleanupChannels();
  const results = { checked: pending.length, removed: 0, retained: 0, retried: 0 };

  for (const item of pending) {
    const { guildId, channelId, channel: meta } = item;
    try {
      const channel = await client.channels.fetch(channelId, { force: true }).catch(() => null);
      if (!channel) {
        await removeCreatedTempChannel(guildId, channelId).catch(() => {});
        results.removed += 1;
        continue;
      }
      if (channel.members?.size > 0) {
        await setTempCleanupState(guildId, channelId, { cleanupPending: false, cleanupState: "none", cleanupLastError: null }).catch(() => {});
        results.retained += 1;
        continue;
      }

      const settings = await getVoiceTempSettings(guildId);
      const currentMeta = settings.tempChannels?.[channelId] ?? meta;
      if (!currentMeta || (!currentMeta.cleanupPending && currentMeta.cleanupState !== "failed")) {
        results.retained += 1;
        continue;
      }

      await setTempCleanupState(guildId, channelId, {
        cleanupPending: true,
        cleanupState: "pending",
        cleanupRetryCount: (currentMeta.cleanupRetryCount ?? 0) + 1,
        cleanupLastError: null,
      }).catch(() => {});

      try {
        if (currentMeta.dump?.state !== "completed") {
          await dumpTempChannel(client, guildId, channelId, {
            deletedAt: currentMeta.cleanupLastFailedAt
              ? Math.floor(currentMeta.cleanupLastFailedAt / 1000)
              : Math.floor(Date.now() / 1000),
            initialName: currentMeta.number ? `${currentMeta.number} 임시 통화방` : "알 수 없음",
            finalName: channel.name ?? "알 수 없음",
            ownerId: currentMeta.ownerId ?? null,
          });
        }

        const latestChannel = await client.channels.fetch(channelId, { force: true }).catch(() => null);
        if (latestChannel?.members?.size > 0) {
          await setTempCleanupState(guildId, channelId, { cleanupPending: false, cleanupState: "none", cleanupLastError: null }).catch(() => {});
          results.retained += 1;
          continue;
        }

        await latestChannel?.delete("임시 통화방 재처리 정리").catch(() => {});
        await removeCreatedTempChannel(guildId, channelId).catch(() => {});
        results.retried += 1;
      } catch (error) {
        await setTempCleanupState(guildId, channelId, {
          cleanupPending: true,
          cleanupState: "failed",
          cleanupLastFailedAt: Date.now(),
          cleanupLastError: String(error?.message ?? error),
        }).catch(() => {});
        results.retained += 1;
      }
    } catch (error) {
      results.retained += 1;
      console.error("임시 통화방 재처리 실패:", error);
    }
  }
  return results;
}

module.exports = { reprocessPendingTempCleanups };
