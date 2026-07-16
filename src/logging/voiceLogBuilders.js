const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");

function formatChannelName(name) {
  return String(name ?? "알 수 없음").replace(/`/g, "ˋ");
}

function buildVoiceMessage({ title, userLabel, userId, channelLines, timestampLabel, timestamp, accentColor }) {
  return {
    allowedMentions: { parse: [] },
    flags: MessageFlags.IsComponentsV2,
    components: [{
      type: ComponentType.Container,
      accentColor,
      components: [
        { type: ComponentType.TextDisplay, content: title },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.TextDisplay, content: [`**${userLabel}**`, `> <@${userId}> **(ID: ${userId})**`].join("\n") },
        { type: ComponentType.TextDisplay, content: channelLines.join("\n") },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.TextDisplay, content: `-# ${timestampLabel} - <t:${timestamp}:F> | <t:${timestamp}:T>` },
      ],
    }],
  };
}

function buildJoinLog(_oldState, newState) {
  const user = newState.member?.user;
  if (!user) return null;

  return buildVoiceMessage({
    title: "## 통화방에 입장한 분이 있어요",
    userLabel: "통화방에 입장한 유저",
    userId: user.id,
    channelLines: [
      "**입장한 통화방**",
      `> <#${newState.channelId}> **(ID: ${newState.channelId})**`,
      `> 채널 명칭 - \`${formatChannelName(newState.channel?.name)}\``,
    ],
    timestampLabel: "입장한 시각",
    timestamp: Math.floor(Date.now() / 1000),
    accentColor: 0x9fe7b5,
  });
}

function buildLeaveLog(oldState, _newState) {
  const user = oldState.member?.user;
  if (!user) return null;

  return buildVoiceMessage({
    title: "## 통화방을 떠난 분이 있어요",
    userLabel: "통화방을 떠난 유저",
    userId: user.id,
    channelLines: [
      "**떠난 통화방**",
      `> <#${oldState.channelId}> **(ID: ${oldState.channelId})**`,
      `> 채널 명칭 - \`${formatChannelName(oldState.channel?.name)}\``,
    ],
    timestampLabel: "떠난 시각",
    timestamp: Math.floor(Date.now() / 1000),
    accentColor: 0xff8d99,
  });
}

function buildMoveLog(oldState, newState) {
  const user = newState.member?.user;
  if (!user) return null;

  return buildVoiceMessage({
    title: "## 통화방을 이동한 분이 있어요",
    userLabel: "통화방을 이동한 유저",
    userId: user.id,
    channelLines: [
      "**이동 전 통화방**",
      `> <#${oldState.channelId}> **(ID: ${oldState.channelId})**`,
      `> 채널 명칭 - \`${formatChannelName(oldState.channel?.name)}\``,
      "**이동 후 통화방**",
      `> <#${newState.channelId}> **(ID: ${newState.channelId})**`,
      `> 채널 명칭 - \`${formatChannelName(newState.channel?.name)}\``,
    ],
    timestampLabel: "이동한 시각",
    timestamp: Math.floor(Date.now() / 1000),
    accentColor: 0xf1c40f,
  });
}

function buildRenameLog(oldChannel, newChannel) {
  const timestamp = Math.floor(Date.now() / 1000);

  return {
    allowedMentions: { parse: [] },
    flags: MessageFlags.IsComponentsV2,
    components: [{
      type: ComponentType.Container,
      accentColor: 0x4c8bf5,
      components: [
        { type: ComponentType.TextDisplay, content: "## 통화방 이름이 변경되었어요" },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.TextDisplay, content: [`**변경된 통화방**`, `> <#${newChannel.id}> **(ID: ${newChannel.id})**`].join("\n") },
        { type: ComponentType.TextDisplay, content: [`**변경 전 이름**`, `> \`${formatChannelName(oldChannel.name)}\``].join("\n") },
        { type: ComponentType.TextDisplay, content: [`**변경 후 이름**`, `> \`${formatChannelName(newChannel.name)}\``].join("\n") },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.TextDisplay, content: `-# 변경된 시각 - <t:${timestamp}:F> | <t:${timestamp}:T>` },
      ],
    }],
  };
}

module.exports = { buildJoinLog, buildLeaveLog, buildMoveLog, buildRenameLog };
