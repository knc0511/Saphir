const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { getGuildSettings } = require("../infrastructure/storage");
const { isAutomationVoiceState } = require("../utils/logGuards");

module.exports = function registerVoiceMoveLog(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    if (!oldState.channelId || !newState.channelId) return;
    if (oldState.channelId === newState.channelId) return;
    if (isAutomationVoiceState(oldState.member) || isAutomationVoiceState(newState.member)) return;

    const guildSettings = await getGuildSettings(newState.guild.id);
    if (!guildSettings?.VOICE_LOG_ENABLED) return;

    const logChannelId = guildSettings.VOICE_LOG_CHANNEL_ID;
    if (!logChannelId) return;

    try {
      const logChannel = await client.channels.fetch(logChannelId);

      if (!logChannel || !logChannel.isTextBased() || typeof logChannel.send !== "function") {
        console.error("VOICE_LOG_CHANNEL_ID가 메시지를 보낼 수 있는 채널이 아닙니다.");
        return;
      }

      const user = newState.member?.user;
      if (!user) return;

      const fromChannelName = (oldState.channel?.name ?? "알 수 없음").replace(/`/g, "ˋ");
      const toChannelName = (newState.channel?.name ?? "알 수 없음").replace(/`/g, "ˋ");
      const movedAt = Math.floor(Date.now() / 1000);

      await logChannel.send({
        allowedMentions: { parse: [] },
        flags: MessageFlags.IsComponentsV2,
        components: [
          {
            type: ComponentType.Container,
            accentColor: 0xf1c40f,
            components: [
              { type: ComponentType.TextDisplay, content: "## 통화방을 이동하신분이 있어요" },
              { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
              { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
              { type: ComponentType.TextDisplay, content: [`**통화방을 이동한 유저**`, `> <@${user.id}> **(ID: ${user.id})**`].join("\n") },
              { type: ComponentType.TextDisplay, content: [`**이동 전 통화방**`, `> <#${oldState.channelId}> **(ID: ${oldState.channelId})**`, '> 채널 명칭 - `' + fromChannelName + '`'].join("\n") },
              { type: ComponentType.TextDisplay, content: [`**이동 후 통화방**`, `> <#${newState.channelId}> **(ID: ${newState.channelId})**`, '> 채널 명칭 - `' + toChannelName + '`'].join("\n") },
              { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
              { type: ComponentType.TextDisplay, content: [`-# 이동한 시각 - <t:${movedAt}:F> | <t:${movedAt}:T>`].join("\n") },
            ],
          },
        ],
      });
    } catch (error) {
      console.error("음성 채널 이동 로그 전송 실패:", error);
    }
  });
};
