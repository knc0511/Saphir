const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} = require("discord.js");
const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { getGuildSettings, setGuildSettings, setSelectedSystemLogType } = require("../infrastructure/storage");

const DEFAULT_SETTINGS = {
  SYSTEM_MEMBER_LOG_CHANNEL_ID: null,
  SYSTEM_MEMBER_LOG_ENABLED: false,
  SELECTED_SYSTEM_LOG_TYPE: "member",
};

function getDefaultSettings() {
  return { ...DEFAULT_SETTINGS };
}

function formatChannelMention(channelId) {
  return channelId ? `(<#${channelId}>)` : "(지정되지않음)";
}

function getSelectedLabel() {
  return "멤버 입장/퇴장 로그";
}

function buildPanel(settings, contextChannelId) {
  const commandChannelMention = formatChannelMention(contextChannelId);

  const selectRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`systemlogsetting_select:${contextChannelId}`)
      .setPlaceholder("로그 종류를 선택하세요")
      .addOptions({
        label: "멤버 입장/퇴장",
        value: "member",
        description: "서버 입장 및 퇴장 로그를 설정합니다.",
        default: true,
      }),
  );

  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`systemlogsetting_true:${contextChannelId}`).setLabel("활성화").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`systemlogsetting_false:${contextChannelId}`).setLabel("비활성화").setStyle(ButtonStyle.Danger),
  );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [
      {
        type: ComponentType.Container,
        accentColor: 0x4ecdc4,
        components: [
          { type: ComponentType.TextDisplay, content: "## 시스템로그설정" },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          {
            type: ComponentType.TextDisplay,
            content: [
              `현재 설정된 채널: ${commandChannelMention}`,
              `선택된 로그: ${getSelectedLabel()}`,
              `상태: ${settings.SYSTEM_MEMBER_LOG_ENABLED ? "활성화" : "비활성화"}`,
              "",
              `멤버 입장/퇴장: ${settings.SYSTEM_MEMBER_LOG_ENABLED ? "활성화" : "비활성화"} ${formatChannelMention(settings.SYSTEM_MEMBER_LOG_CHANNEL_ID)}`,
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

function getContextChannelId(interaction, fallback = null) {
  const [, channelId] = String(interaction.customId ?? "").split(":");
  return channelId || fallback || interaction.channelId;
}

async function handleSystemLogSetting(interaction) {
  if (!interaction.replied && !interaction.deferred) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }
  const current = (await getGuildSettings(interaction.guildId)) ?? getDefaultSettings();
  const channelId = interaction.options.getChannel("채널")?.id ?? interaction.channelId;
  await interaction.editReply(await buildPanel(current, channelId));
}

async function handleSystemLogSettingComponent(interaction) {
  if (!interaction.replied && !interaction.deferred) {
    await interaction.deferUpdate();
  }

  const current = (await getGuildSettings(interaction.guildId)) ?? getDefaultSettings();
  const contextChannelId = getContextChannelId(interaction);

  if (interaction.customId.startsWith("systemlogsetting_select")) {
    const selected = interaction.values[0];
    const updated = await setSelectedSystemLogType(interaction.guildId, selected);
    await interaction.editReply(await buildPanel(updated, contextChannelId));
    return;
  }

  const enabled = interaction.customId.startsWith("systemlogsetting_true");

  const patch = enabled
    ? {
        SYSTEM_MEMBER_LOG_ENABLED: true,
        ...(contextChannelId ? { SYSTEM_MEMBER_LOG_CHANNEL_ID: contextChannelId } : {}),
      }
    : {
        SYSTEM_MEMBER_LOG_ENABLED: false,
        SYSTEM_MEMBER_LOG_CHANNEL_ID: null,
      };

  const updated = await setGuildSettings(interaction.guildId, patch);
  await interaction.editReply(await buildPanel(updated, contextChannelId));
}

module.exports = {
  commandData: require("./systemLogSettingCommand").commandData,
  handleSystemLogSetting,
  handleSystemLogSettingComponent,
};
