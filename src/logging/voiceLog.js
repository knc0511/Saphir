const { getGuildSettings } = require("../infrastructure/storage");
const { getVoiceTempSettings, isCreatedTempChannel } = require("../commands/voiceTempSettingHandler");
const { isAutomationVoiceState } = require("../utils/eventGuards");
const { withGuildVoiceStateLock } = require("../utils/voiceStateLock");
const { buildJoinLog, buildLeaveLog, buildMoveLog, buildRenameLog } = require("./voiceLogBuilders");

async function sendLog(client, channelId, payload) {
  if (!channelId || !payload) return;
  const logChannel = await client.channels.fetch(channelId);
  if (!logChannel?.isTextBased?.() || typeof logChannel.send !== "function") {
    console.error("음성 로그 채널이 메시지를 보낼 수 있는 채널이 아닙니다.");
    return;
  }
  await logChannel.send(payload);
}

async function handleVoiceStateUpdate(client, oldState, newState, dependencies = {}) {
  const getSettings = dependencies.getGuildSettings ?? getGuildSettings;
  const sendVoiceLog = dependencies.sendLog ?? sendLog;
  const guildId = newState.guild?.id ?? oldState.guild?.id;
  if (!guildId || isAutomationVoiceState(oldState.member) || isAutomationVoiceState(newState.member)) return;

  await withGuildVoiceStateLock(guildId, async () => {
    const settings = await getSettings(guildId);
    if (!settings?.VOICE_LOG_ENABLED) return;

    let payload = null;
    if (!oldState.channelId && newState.channelId) payload = buildJoinLog(oldState, newState);
    else if (oldState.channelId && !newState.channelId) payload = buildLeaveLog(oldState, newState);
    else if (oldState.channelId && newState.channelId && oldState.channelId !== newState.channelId) payload = buildMoveLog(oldState, newState);

    if (payload) {
      await sendVoiceLog(client, settings.VOICE_LOG_CHANNEL_ID, payload);
    }
  });
}

async function handleChannelUpdate(client, oldChannel, newChannel) {
  try {
    if (!oldChannel?.guildId || oldChannel.guildId !== newChannel?.guildId) return;
    if (oldChannel.name === newChannel.name || !newChannel.isVoiceBased?.()) return;

    const tempSettings = await getVoiceTempSettings(newChannel.guildId);
    if (!isCreatedTempChannel(tempSettings, newChannel.id)) return;

    const settings = await getGuildSettings(newChannel.guildId);
    if (!settings?.VOICE_RENAME_LOG_ENABLED) return;
    await sendLog(client, settings.VOICE_RENAME_LOG_CHANNEL_ID, buildRenameLog(oldChannel, newChannel));
  } catch (error) {
    console.error("음성 채널 이름 변경 로그 전송 실패:", error);
  }
}

function registerVoiceLog(client) {
  client.on("voiceStateUpdate", (oldState, newState) => {
    handleVoiceStateUpdate(client, oldState, newState).catch((error) => console.error("음성 상태 로그 처리 실패:", error));
  });
  client.on("channelUpdate", (oldChannel, newChannel) => {
    handleChannelUpdate(client, oldChannel, newChannel);
  });
}

registerVoiceLog.__test__ = { handleVoiceStateUpdate };

module.exports = registerVoiceLog;
