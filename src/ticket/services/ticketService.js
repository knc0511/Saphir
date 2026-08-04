const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionsBitField } = require("discord.js");
const { getGuildTicketConfig, setGuildTicketConfig, getTicketMessageAdminRoleIds, setTicketMessageAdminRoleIds, getTicketMessageUseRoleIds, setTicketMessageUseRoleIds, getTicketPanelText, setTicketMessageChoices } = require("../repositories/ticketStore");
const { getPendingRoleIds, getPendingUseRoleIds } = require("./ticketRoleState");
const { buildTicketCreationPanel, buildTicketPanel, getTicketTypeMeta } = require("../presenters/ticketView");
const { ChannelType: DiscordChannelType } = require("discord.js");
const { MessageFlags } = require("discord-api-types/v10");

const TICKET_ROLE_PERMISSIONS = [
  PermissionsBitField.Flags.ViewChannel,
  PermissionsBitField.Flags.SendMessages,
  PermissionsBitField.Flags.AddReactions,
  PermissionsBitField.Flags.UseExternalEmojis,
  PermissionsBitField.Flags.AttachFiles,
  PermissionsBitField.Flags.ReadMessageHistory,
];

async function respondToInteraction(interaction, payload) {
  if (interaction.deferred || interaction.replied) {
    return interaction.followUp(payload);
  }
  return interaction.reply(payload);
}

function buildBaseTicketOverwrites(guild, userId) {
  return [
    { id: guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
    {
      id: userId,
      allow: [
        ...TICKET_ROLE_PERMISSIONS,
      ],
    },
  ];
}

function appendPrivateRoleOverwrites(overwrites, roleIds = []) {
  for (const roleId of roleIds) {
    if (roleId === overwrites[0]?.id) {
      overwrites[0].deny = [];
      overwrites[0].allow = [
        ...TICKET_ROLE_PERMISSIONS,
      ];
      continue;
    }
    overwrites.push({
      id: roleId,
      allow: TICKET_ROLE_PERMISSIONS,
    });
  }
  return overwrites;
}

async function openTicket(interaction, ticketType = "admin", sourceMessageId = interaction.message?.id) {
  const guild = interaction.guild;
  if (!guild) {
    await respondToInteraction(interaction, { content: "길드에서만 사용할 수 있습니다.", ephemeral: true });
    return;
  }

  const config = await getGuildTicketConfig(guild.id);
  const roleIds = await getTicketMessageAdminRoleIds(guild.id, sourceMessageId);
  if (!config?.categoryId) {
    await respondToInteraction(interaction, {
      content: "티켓 설정이 아직 없습니다. 먼저 `/티켓활성화`로 카테고리와 채널을 지정해 주세요.",
      ephemeral: true,
    });
    return;
  }

  const meta = getTicketTypeMeta(ticketType);
  const existing = guild.channels.cache.find((channel) => channel?.topic?.startsWith(`ticket:${meta.value}:${interaction.user.id}:`));
  if (existing) {
    await respondToInteraction(interaction, { content: `이미 열려 있는 ${meta.label}이 있습니다: ${existing}`, ephemeral: true });
    return;
  }

  const nextCount = (config.openCount ?? 0) + 1;
  const channelName = `${meta.channelPrefix}-${String(nextCount).padStart(4, "0")}`;
  const overwrites =
    ticketType === "admin"
      ? appendPrivateRoleOverwrites(buildBaseTicketOverwrites(guild, interaction.user.id), roleIds)
      : buildBaseTicketOverwrites(guild, interaction.user.id);

  const channel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: config.categoryId,
    topic: `ticket:${meta.value}:${interaction.user.id}:${sourceMessageId}`,
    permissionOverwrites: overwrites,
  });

  const panelText = await getTicketPanelText(guild.id, sourceMessageId);
  await channel.send({
    flags: MessageFlags.IsComponentsV2,
    components: [{
      type: 17,
      accent_color: 0xe74c3c,
      components: [
        { type: 10, content: "## 티켓 안내" },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: panelText.openMessage || "티켓이 생성되었습니다." },
        { type: 14, divider: true, spacing: 1 },
        {
          type: 1,
          components: [new ButtonBuilder().setCustomId(`ticket_close:${channel.id}`).setLabel("닫기").setStyle(ButtonStyle.Danger).toJSON()],
        },
      ],
    }],
  });

  await interaction.deleteReply().catch(() => {});

  await setGuildTicketConfig(guild.id, { openCount: nextCount });
  // The ticket channel contains its own Components V2 안내 message.

}

async function publishTicketPanel(interaction) {
  const guild = interaction.guild;
  const config = await getGuildTicketConfig(interaction.guildId);
  const targetChannel = guild?.channels?.cache?.get(config?.channelId);

  if (!targetChannel || !targetChannel.isTextBased()) {
    await respondToInteraction(interaction, { content: "티켓 안내를 게시할 채널이 지정되지 않았습니다.", ephemeral: true });
    return;
  }

  const defaultChoices = [{ id: 1, label: "일반문의", description: "일반적인 문의를 접수합니다.", enabled: true }];
  const panelText = await getTicketPanelText(guild.id, "default");
  const ticketMessage = await targetChannel.send({
    content: `${targetChannel.name} 티켓`,
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("ticket_open")
          .setLabel("티켓 생성")
          .setStyle(ButtonStyle.Primary),
      ),
    ],
    content: undefined,
    ...buildTicketCreationPanel(targetChannel.name, defaultChoices, null, panelText.title, panelText.description, panelText.footer, panelText.thumbnailUrl, panelText.titleIcon, panelText.footerIconUrl),
  });
  await setTicketMessageAdminRoleIds(guild.id, ticketMessage.id, getPendingRoleIds(guild.id));
  await setTicketMessageUseRoleIds(guild.id, ticketMessage.id, getPendingUseRoleIds(guild.id));
  await setTicketMessageChoices(guild.id, ticketMessage.id, defaultChoices);

  await respondToInteraction(interaction, { content: `티켓 안내를 ${targetChannel}에 게시했습니다.`, ephemeral: true });
}

async function createTicketWithName(interaction, ticketType = "admin", channelName) {
  const guild = interaction.guild;
  if (!guild) {
    await respondToInteraction(interaction, { content: "길드에서만 사용할 수 있습니다.", ephemeral: true });
    return;
  }

  const config = await getGuildTicketConfig(guild.id);
  if (!config?.categoryId) {
    await respondToInteraction(interaction, { content: "티켓 카테고리가 설정되지 않았습니다.", ephemeral: true });
    return;
  }

  const meta = getTicketTypeMeta(ticketType);
  const existing = guild.channels.cache.find((channel) => channel?.topic === `ticket:${meta.value}:${interaction.user.id}`);
  if (existing) {
    await respondToInteraction(interaction, { content: `이미 열려 있는 ${meta.label}이 있습니다: ${existing}`, ephemeral: true });
    return;
  }

  const nextCount = (config.openCount ?? 0) + 1;
  const safeName = String(channelName || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}_-]/gu, "");
  const finalName = safeName || `${meta.channelPrefix}-${String(nextCount).padStart(4, "0")}`;

  const channel = await guild.channels.create({
    name: finalName.slice(0, 100),
    type: ChannelType.GuildText,
    parent: config.categoryId,
  });

  await setGuildTicketConfig(guild.id, { channelId: channel.id, openCount: nextCount });
  await respondToInteraction(interaction, { content: `티켓이 생성되었습니다: ${channel}`, ephemeral: true });

  const pendingRoleIds = getPendingRoleIds(guild.id);
  const panel = buildTicketPanel(
    guild,
    4,
    "admin",
    "admin",
    "existing_channel",
    config.categoryId,
    channel.id,
    pendingRoleIds,
  );

  await interaction.editReply(panel);
}

async function setExistingTicketChannelConfig(guildId, categoryId, channelId) {
  const { setGuildTicketCategoryId, setGuildTicketChannelId } = require("../repositories/ticketStore");
  await setGuildTicketCategoryId(guildId, categoryId);
  await setGuildTicketChannelId(guildId, channelId);
}

async function closeTicket(interaction) {
  const channel = interaction.channel;
  if (!channel || channel.type !== DiscordChannelType.GuildText) return;
  if (!channel.topic?.startsWith("ticket:")) {
    await respondToInteraction(interaction, { content: "티켓 채널에서만 사용할 수 있습니다.", ephemeral: true });
    return;
  }

  const [, , , sourceMessageId] = String(channel.topic).split(":");
  const adminRoleIds = sourceMessageId ? await getTicketMessageAdminRoleIds(interaction.guildId, sourceMessageId) : [];
  for (const overwrite of [...channel.permissionOverwrites.cache.values()]) {
    if (overwrite.id === interaction.guild.id || adminRoleIds.includes(overwrite.id)) continue;
    await channel.permissionOverwrites.delete(overwrite.id, "ticket closed");
  }
  if (!channel.name.endsWith("-닫힘")) {
    await channel.setName(`${channel.name}-닫힘`.slice(0, 100), "ticket closed");
  }
  await interaction.message.edit({
    flags: MessageFlags.IsComponentsV2,
    components: [{ type: 17, accent_color: 0x5865f2, components: [
      { type: 10, content: "## 티켓 안내" },
      { type: 14, divider: true, spacing: 1 },
      { type: 10, content: "이 티켓은 닫혔습니다." },
      { type: 14, divider: true, spacing: 1 },
      { type: 1, components: [new ButtonBuilder().setCustomId(`ticket_reopen:${channel.id}`).setLabel("재개").setStyle(ButtonStyle.Success).toJSON()] },
    ] }],
  });
  await respondToInteraction(interaction, { content: "티켓을 닫았습니다. 관리 역할만 채널을 볼 수 있습니다.", ephemeral: true });
}

async function reopenTicket(interaction) {
  const channel = interaction.channel;
  if (!channel || channel.type !== DiscordChannelType.GuildText || !channel.topic?.startsWith("ticket:")) return;
  const [, , userId, sourceMessageId] = String(channel.topic).split(":");
  const adminRoleIds = await getTicketMessageAdminRoleIds(interaction.guildId, sourceMessageId);
  const overwrites = appendPrivateRoleOverwrites(buildBaseTicketOverwrites(interaction.guild, userId), adminRoleIds);
  await channel.permissionOverwrites.set(overwrites, "ticket reopened");
  if (channel.name.endsWith("-닫힘")) await channel.setName(channel.name.slice(0, -3), "ticket reopened");
  await interaction.message.edit({
    flags: MessageFlags.IsComponentsV2,
    components: [{ type: 17, accent_color: 0xe74c3c, components: [
      { type: 10, content: "## 티켓 안내" },
      { type: 14, divider: true, spacing: 1 },
      { type: 10, content: "티켓이 다시 열렸습니다." },
      { type: 14, divider: true, spacing: 1 },
      { type: 1, components: [new ButtonBuilder().setCustomId(`ticket_close:${channel.id}`).setLabel("닫기").setStyle(ButtonStyle.Danger).toJSON()] },
    ] }],
  });
  await respondToInteraction(interaction, { content: "티켓을 다시 열었습니다.", ephemeral: true });
}

module.exports = {
  openTicket,
  publishTicketPanel,
  createTicketWithName,
  closeTicket,
  reopenTicket,
  setExistingTicketChannelConfig,
};
