const {
  getVoiceTempSettings,
  getPendingTempCleanupChannels,
  getTrackedTempChannels,
  removeCreatedTempChannel,
  setTempCleanupState,
  withChannelLock,
} = require("../commands/voiceTempSettingHandler");
const { dumpTempChannel } = require("./TempDumpService");
const { withRetry } = require("../utils/retryOperation");

function isMissingChannelError(error) {
  return error?.code === 10003 || error?.rawError?.code === 10003;
}

function buildInitialTempChannelName(meta) {
  return meta?.number ? `${meta.number} 임시 통화방` : "대칭 없음";
}

function buildDumpDependencies(dependencies) {
  return {
    attachmentSizeLimit: dependencies.attachmentSizeLimit ?? null,
    createSplitZip: dependencies.createSplitZip,
    fs: dependencies.fs,
    downloadAttachment: dependencies.downloadAttachment,
    downloadRetryAttempts: dependencies.downloadRetryAttempts,
    downloadRetryCooldownMs: dependencies.downloadRetryCooldownMs,
    restRetryAttempts: dependencies.restRetryAttempts,
    restRetryCooldownMs: dependencies.restRetryCooldownMs,
    sleep: dependencies.sleep,
    restSleep: dependencies.restSleep,
  };
}

async function cleanupEmptyTrackedChannel(client, item, dependencies = {}) {
  const dumpChannel = dependencies.dumpTempChannel ?? dumpTempChannel;
  const removeChannel = dependencies.removeCreatedTempChannel ?? removeCreatedTempChannel;
  const setCleanupState = dependencies.setTempCleanupState ?? setTempCleanupState;
  const getSettings = dependencies.getVoiceTempSettings ?? getVoiceTempSettings;
  const { guildId, channelId, channel, discordChannel } = item;

  await setCleanupState(guildId, channelId, {
    cleanupPending: true,
    cleanupState: "pending",
    cleanupRetryCount: (channel.cleanupRetryCount ?? 0) + 1,
    cleanupLastError: null,
  }).catch(() => {});

  try {
    const currentSettings = await getSettings(guildId);
    const currentMeta = currentSettings.tempChannels?.[channelId] ?? channel;
    if (currentMeta?.dump?.state !== "completed") {
      await dumpChannel(client, guildId, channelId, {
        deletedAt: Math.floor(Date.now() / 1000),
        initialName: buildInitialTempChannelName(currentMeta),
        finalName: discordChannel.name ?? "대칭 없음",
        ownerId: currentMeta?.ownerId ?? null,
      }, buildDumpDependencies(dependencies));
    }

    const latestChannel = await client.channels.fetch(channelId, { force: true }).catch(() => null);
    if (latestChannel?.members?.size > 0) {
      await setCleanupState(guildId, channelId, { cleanupPending: false, cleanupState: "none", cleanupLastError: null }).catch(() => {});
      return "retained";
    }

    await (latestChannel ?? discordChannel).delete("임시 통화방 정리");
    await removeChannel(guildId, channelId);
    return "deleted";
  } catch (error) {
    await setCleanupState(guildId, channelId, {
      cleanupPending: true,
      cleanupState: "failed",
      cleanupLastFailedAt: Date.now(),
      cleanupLastError: String(error?.message ?? error),
    }).catch(() => {});
    return "failed";
  }
}

async function sweepTrackedTempChannels(client, dependencies = {}) {
  const getTracked = dependencies.getTrackedTempChannels ?? getTrackedTempChannels;
  const removeChannel = dependencies.removeCreatedTempChannel ?? removeCreatedTempChannel;
  const lockChannel = dependencies.withChannelLock ?? withChannelLock;
  const tracked = await getTracked();
  const results = { checked: tracked.length, removed: 0, deleted: 0, retained: 0, failed: 0 };

  for (const item of tracked) {
    const lockKey = `${item.guildId}:${item.channelId}`;
    await lockChannel(lockKey, async () => {
      let channel;
      try {
        channel = await client.channels.fetch(item.channelId, { force: true });
      } catch (error) {
        if (isMissingChannelError(error)) {
          await removeChannel(item.guildId, item.channelId).catch(() => {});
          results.removed += 1;
        } else {
          results.failed += 1;
          await (dependencies.setTempCleanupState ?? setTempCleanupState)(item.guildId, item.channelId, {
            cleanupPending: true,
            cleanupState: "failed",
            cleanupLastFailedAt: Date.now(),
            cleanupLastError: String(error?.message ?? error),
          }).catch(() => {});
        }
        return;
      }

      if (!channel || (channel.guild?.id && channel.guild.id !== item.guildId)) {
        await removeChannel(item.guildId, item.channelId).catch(() => {});
        results.removed += 1;
        return;
      }

      if (channel.members?.size > 0) {
        results.retained += 1;
        return;
      }

      if (channel.members?.size !== 0) {
        results.retained += 1;
        return;
      }

      const outcome = await cleanupEmptyTrackedChannel(client, { ...item, discordChannel: channel }, dependencies);
      if (outcome === "deleted") results.deleted += 1;
      else if (outcome === "retained") results.retained += 1;
      else results.failed += 1;
    });
  }

  return results;
}

function startTempOrphanChannelMonitor(client, options = {}) {
  const logger = options.logger ?? null;
  let running = false;

  const runSweep = async () => {
    if (running) return;
    running = true;
    try {
      const results = await sweepTrackedTempChannels(client, options.dependencies ?? {});
      if (typeof logger === "function") {
        logger(`temp orphan sweep checked=${results.checked} removed=${results.removed} deleted=${results.deleted} retained=${results.retained} failed=${results.failed}`);
      }
    } catch (error) {
      if (typeof logger === "function") logger("temp orphan sweep failed", error);
      else console.error("temp orphan sweep failed:", error);
    } finally {
      running = false;
    }
  };

  void runSweep();
  return null;
}

function stopTempOrphanChannelMonitor(client) {
  return false;
}

async function reprocessPendingTempCleanups(client, dependencies = {}) {
  const pending = await getPendingTempCleanupChannels();
  const results = { checked: pending.length, removed: 0, retained: 0, retried: 0 };

  for (const item of pending) {
    const { guildId, channelId, channel: meta } = item;
    try {
      const channel = await withRetry(() => client.channels.fetch(channelId, { force: true })).catch((error) => {
        if (isMissingChannelError(error)) return null;
        throw error;
      });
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
            initialName: buildInitialTempChannelName(currentMeta),
            finalName: channel.name ?? "대칭 없음",
            ownerId: currentMeta.ownerId ?? null,
          }, buildDumpDependencies(dependencies));
        }

        const latestChannel = await withRetry(() => client.channels.fetch(channelId, { force: true })).catch((error) => {
          if (isMissingChannelError(error)) return null;
          throw error;
        });
        if (latestChannel?.members?.size > 0) {
          await setTempCleanupState(guildId, channelId, { cleanupPending: false, cleanupState: "none", cleanupLastError: null }).catch(() => {});
          results.retained += 1;
          continue;
        }

        if (latestChannel) {
          await withRetry(() => latestChannel.delete("임시 통화방 재정리"));
        }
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

module.exports = {
  reprocessPendingTempCleanups,
  sweepTrackedTempChannels,
  startTempOrphanChannelMonitor,
  stopTempOrphanChannelMonitor,
  __test__: {
    buildInitialTempChannelName,
    cleanupEmptyTrackedChannel,
    isMissingChannelError,
  },
};
