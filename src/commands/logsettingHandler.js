const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} = require("discord.js");
const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { getGuildSettings, setGuildSettings, setSelectedLogType } = require("../infrastructure/storage");

const DEFAULT_SETTINGS = {
  VOICE_LOG_CHANNEL_ID: null,
  MESSAGE_DELETE_LOG_CHANNEL_ID: null,
  MESSAGE_EDIT_LOG_CHANNEL_ID: null,
  VOICE_RENAME_LOG_CHANNEL_ID: null,
  REACTION_LOG_CHANNEL_ID: null,
  VOICE_LOG_ENABLED: false,
  MESSAGE_DELETE_LOG_ENABLED: false,
  MESSAGE_EDIT_LOG_ENABLED: false,
  VOICE_RENAME_LOG_ENABLED: false,
  REACTION_LOG_ENABLED: false,
  TEMP_CHANNEL_DUMP_CHANNEL_ID: null,
  TEMP_CHANNEL_DUMP_ENABLED: false,
  SELECTED_LOG_TYPE: "join",
};

function getDefaultSettings() {
  return { ...DEFAULT_SETTINGS };
}

function getSelectedLabel(selectedLogType) {
  if (selectedLogType === "message_delete") return "메시지 삭제 로그";
  if (selectedLogType === "message_edit") return "메시지 수정 로그";
  if (selectedLogType === "voice_rename") return "통화방 이름변경 로그";
  if (selectedLogType === "reaction") return "반응 추가/제거 로그";
  if (selectedLogType === "temp_voice" || selectedLogType === "temp_dump") return "파일전용";
  return "통화방 입퇴장 로그";
}

function getEnabledState(settings) {
  if (settings.SELECTED_LOG_TYPE === "message_delete") return settings.MESSAGE_DELETE_LOG_ENABLED;
  if (settings.SELECTED_LOG_TYPE === "message_edit") return settings.MESSAGE_EDIT_LOG_ENABLED;
  if (settings.SELECTED_LOG_TYPE === "voice_rename") return settings.VOICE_RENAME_LOG_ENABLED;
  if (settings.SELECTED_LOG_TYPE === "reaction") return settings.REACTION_LOG_ENABLED;
  if (settings.SELECTED_LOG_TYPE === "temp_voice" || settings.SELECTED_LOG_TYPE === "temp_dump") return settings.TEMP_CHANNEL_DUMP_ENABLED;
  return settings.VOICE_LOG_ENABLED;
}

function formatChannelMention(channelId) {
  return channelId ? `(<#${channelId}>)` : "(지정되지않음)";
}

function formatStatus(label, enabled, channelId) {
  return `${label}: ${enabled ? "활성화" : "비활성화"} ${formatChannelMention(channelId)}`;
}

function getContextChannelId(interaction, fallback = null) {
  const [, channelId] = String(interaction.customId ?? "").split(":");
  return channelId || fallback || interaction.channelId;
}

function buildPanel(settings, contextChannelId) {
  const selectedType = settings.SELECTED_LOG_TYPE;
  const selectedLabel = getSelectedLabel(selectedType);
  const selectedEnabled = getEnabledState(settings);
  const commandChannelMention = formatChannelMention(contextChannelId);

  const selectRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`logsetting_select:${contextChannelId}`)
      .setPlaceholder("로그 종류를 선택하세요")
      .addOptions(
        {
          label: "통화방 입퇴장",
          value: "voice",
          description: "통화방 입장/퇴장 로그를 설정합니다.",
          default: selectedType === "join" || selectedType === "leave",
        },
        {
          label: "메시지 삭제",
          value: "message_delete",
          description: "메시지 삭제 로그를 설정합니다.",
          default: selectedType === "message_delete",
        },
        {
          label: "메시지 수정",
          value: "message_edit",
          description: "메시지 수정 로그를 설정합니다.",
          default: selectedType === "message_edit",
        },
        {
          label: "통화방 이름변경",
          value: "voice_rename",
          description: "통화방 이름변경 로그를 설정합니다.",
          default: selectedType === "voice_rename",
        },
        {
          label: "반응 추가/제거",
          value: "reaction",
          description: "반응 추가/제거 로그를 설정합니다.",
          default: selectedType === "reaction",
        },
        {
          label: "파일전용",
          value: "temp_voice",
          description: "임시통화방 추출 파일 업로드만 설정합니다.",
          default: selectedType === "temp_voice" || selectedType === "temp_dump",
        },
      ),
  );

  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`logsetting_true:${contextChannelId}`).setLabel("활성화").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`logsetting_false:${contextChannelId}`).setLabel("비활성화").setStyle(ButtonStyle.Danger),
  );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [
      {
        type: ComponentType.Container,
        accentColor: 0x7c5cff,
        components: [
          { type: ComponentType.TextDisplay, content: "## 로그채널지정" },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          {
            type: ComponentType.TextDisplay,
            content: [
              `현재 설정된 채널: ${commandChannelMention}`,
              `선택된 로그: ${selectedLabel}`,
              `상태: ${selectedEnabled ? "활성화" : "비활성화"}`,
              "",
              formatStatus("통화방 입퇴장", settings.VOICE_LOG_ENABLED, settings.VOICE_LOG_CHANNEL_ID),
              formatStatus("메시지 삭제", settings.MESSAGE_DELETE_LOG_ENABLED, settings.MESSAGE_DELETE_LOG_CHANNEL_ID),
              formatStatus("메시지 수정", settings.MESSAGE_EDIT_LOG_ENABLED, settings.MESSAGE_EDIT_LOG_CHANNEL_ID),
              formatStatus("통화방 이름변경", settings.VOICE_RENAME_LOG_ENABLED, settings.VOICE_RENAME_LOG_CHANNEL_ID),
              formatStatus("반응 추가/제거", settings.REACTION_LOG_ENABLED, settings.REACTION_LOG_CHANNEL_ID),
              formatStatus("파일전용", settings.TEMP_CHANNEL_DUMP_ENABLED, settings.TEMP_CHANNEL_DUMP_CHANNEL_ID),
            ].join("\n"),
          },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          selectRow.toJSON(),
          buttonRow.toJSON(),
        ],
      },
    ],
  };
}

async function handleLogSetting(interaction) {
  if (!interaction.replied && !interaction.deferred) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }
  const current = (await getGuildSettings(interaction.guildId)) ?? getDefaultSettings();
  const channelId = interaction.options.getChannel("채널")?.id ?? interaction.channelId;
  await interaction.editReply(await buildPanel(current, channelId));
}

async function handleLogSettingComponent(interaction) {
  if (!interaction.replied && !interaction.deferred) {
    await interaction.deferUpdate();
  }
  const current = (await getGuildSettings(interaction.guildId)) ?? getDefaultSettings();
  const contextChannelId = getContextChannelId(interaction);

  if (interaction.customId.startsWith("logsetting_select")) {
    const selected = interaction.values[0];
    const nextSelected = selected === "voice" ? "join" : selected;
    const updated = await setSelectedLogType(interaction.guildId, nextSelected);
    await interaction.editReply(await buildPanel(updated, contextChannelId));
    return;
  }

  const enabled = interaction.customId.startsWith("logsetting_true");
  const logType = current.SELECTED_LOG_TYPE;
  const channelKey =
    logType === "message_delete"
      ? "MESSAGE_DELETE_LOG_CHANNEL_ID"
      : logType === "message_edit"
        ? "MESSAGE_EDIT_LOG_CHANNEL_ID"
        : logType === "voice_rename"
          ? "VOICE_RENAME_LOG_CHANNEL_ID"
          : logType === "reaction"
            ? "REACTION_LOG_CHANNEL_ID"
        : logType === "temp_voice" || logType === "temp_dump"
              ? "TEMP_CHANNEL_DUMP_CHANNEL_ID"
            : "VOICE_LOG_CHANNEL_ID";

  const enabledKey =
    logType === "message_delete"
      ? "MESSAGE_DELETE_LOG_ENABLED"
      : logType === "message_edit"
        ? "MESSAGE_EDIT_LOG_ENABLED"
        : logType === "voice_rename"
          ? "VOICE_RENAME_LOG_ENABLED"
          : logType === "reaction"
            ? "REACTION_LOG_ENABLED"
            : logType === "temp_voice" || logType === "temp_dump"
              ? "TEMP_CHANNEL_DUMP_ENABLED"
            : "VOICE_LOG_ENABLED";

  const patch = enabled
    ? {
        [enabledKey]: true,
        ...(contextChannelId ? { [channelKey]: contextChannelId } : {}),
      }
    : {
        [enabledKey]: false,
        [channelKey]: null,
      };

  const updated = await setGuildSettings(interaction.guildId, patch);
  await interaction.editReply(await buildPanel(updated, contextChannelId));
}

module.exports = {
  commandData: require("./logsettingCommand").commandData,
  handleLogSetting,
  handleLogSettingComponent,
};

