const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require("discord.js");
const {
  buildTicketPanel,
  buildTicketPanelEditor,
  buildTicketChoiceManager,
  buildTicketChoiceConfirmation,
  buildTicketCreationPanel,
  buildTicketPanelRoleManager,
} = require("../presenters/ticketView");
const {
  getGuildTicketConfig,
  getTicketMessageChoices,
  setTicketMessageChoices,
  getTicketPanelText,
  getTicketMessageAdminRoleIds,
  setTicketMessageAdminRoleIds,
  getTicketMessageUseRoleIds,
  setTicketMessageUseRoleIds,
  setTicketPanelText,
  setGuildTicketConfig,
  setGuildTicketCategoryId,
  setGuildTicketStage2Choice,
} = require("../repositories/ticketStore");
const {
  openTicket,
  publishTicketPanel,
  createTicketWithName,
  setExistingTicketChannelConfig,
  closeTicket,
  reopenTicket,
} = require("../services/ticketService");
const { getPendingRoleIds, setPendingRoleIds, getPendingUseRoleIds, setPendingUseRoleIds, getRoleMode, setRoleMode } = require("../services/ticketRoleState");
const { TICKET_STAGE_IDS } = require("../domain/ticketDefinitions");

function buildInteractionNotice(content) {
  return {
    flags: 32768,
    components: [{ type: 17, accent_color: 0x5865f2, components: [{ type: 10, content }] }],
  };
}

async function refreshTicketPanelMessage(guild, guildId, messageId, choices) {
  const config = await getGuildTicketConfig(guildId);
  const channel = guild?.channels?.cache?.get(config?.channelId);
  const message = await channel?.messages.fetch(messageId).catch(() => null);
  if (!message || !channel) return false;

  const panelText = await getTicketPanelText(guildId, messageId);
  await message.edit(buildTicketCreationPanel(
    channel.name,
    choices,
    panelText.imageUrl,
    panelText.title,
    panelText.description,
    panelText.footer,
    panelText.thumbnailUrl,
    panelText.titleIcon,
    panelText.footerIconUrl,
  ));
  return true;
}

async function handleTicketPanel(interaction) {
  await interaction.editReply(buildTicketPanel(interaction.guild, 2, "admin", "admin"));
}

async function handleTicketPanelSettings(interaction) {
  const config = await getGuildTicketConfig(interaction.guildId);
  const channel = interaction.guild?.channels?.cache?.get(config?.channelId);
  const messages = [];

  for (const messageId of Object.keys(config?.ticketMessageAdminRoleIds ?? {})) {
    try {
      const message = await channel?.messages.fetch(messageId);
      if (message) {
        const panelText = await getTicketPanelText(interaction.guildId, message.id);
        messages.push({
          id: message.id,
          title: panelText.title || `티켓 패널 ${message.id.slice(-6)}`,
          channelName: channel.name,
        });
      }
    } catch {
      // Ignore deleted or inaccessible ticket panel messages.
    }
  }

  return interaction.editReply(buildTicketPanelEditor(messages));
}

async function handleTicketPanelEditSelect(interaction) {
  const messageId = interaction.values?.[0];
  if (!messageId || messageId === "none") {
    return interaction.editReply(buildInteractionNotice("수정할 티켓 패널이 없습니다."));
  }
  let choices = await getTicketMessageChoices(interaction.guildId, messageId);
  if (choices.length === 0) {
    choices = [{ id: 1, label: "일반문의", description: "일반적인 문의를 접수합니다.", enabled: true }];
    await setTicketMessageChoices(interaction.guildId, messageId, choices);
  }
  return interaction.editReply(buildTicketChoiceManager(messageId, choices));
}

async function handleTicketPanelEditorAction(interaction) {
  if (interaction.customId.startsWith("ticket_panel_text:")) {
    const messageId = interaction.customId.split(":")[1];
    const current = await getTicketPanelText(interaction.guildId, messageId);
    const modal = new ModalBuilder().setCustomId(`ticket_panel_text_modal:${messageId}`).setTitle("티켓 패널 제목·설명 수정");
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("panel_title").setLabel("패널 제목").setStyle(TextInputStyle.Short).setMaxLength(100).setValue(current.title).setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("panel_image_url").setLabel("이미지 링크").setStyle(TextInputStyle.Short).setMaxLength(1000).setValue(current.imageUrl ?? "").setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("panel_description").setLabel("패널 설명").setStyle(TextInputStyle.Paragraph).setMaxLength(4000).setValue(current.description).setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("panel_footer").setLabel("하단 Footer").setStyle(TextInputStyle.Paragraph).setMaxLength(2000).setValue(current.footer ?? "").setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("panel_open_message").setLabel("티켓 생성 후 안내 메시지").setStyle(TextInputStyle.Paragraph).setMaxLength(4000).setValue(current.openMessage ?? "").setRequired(false)),
    );
    return interaction.showModal(modal);
  }
  if (interaction.customId.startsWith("ticket_panel_internal:")) {
    const messageId = interaction.customId.split(":")[1];
    return interaction.editReply({ flags: 32768, components: [{ type: 17, accent_color: 0x5865f2, components: [
      { type: 10, content: "## 티켓 내부 메시지 설정" },
      { type: 14, divider: true, spacing: 1 },
      { type: 10, content: "티켓이 생성된 채널에 출력될 내부 안내 메시지를 설정합니다." },
      { type: 1, components: [
        new ButtonBuilder().setCustomId(`ticket_panel_internal_edit:${messageId}`).setLabel("내부 메시지 수정").setStyle(ButtonStyle.Primary).toJSON(),
        new ButtonBuilder().setCustomId(`ticket_panel_internal_back:${messageId}`).setLabel("티켓 생성 메시지 설정").setStyle(ButtonStyle.Secondary).toJSON(),
      ] },
    ] }] });
  }
  if (interaction.customId.startsWith("ticket_panel_internal_edit:")) {
    const messageId = interaction.customId.split(":")[1];
    const current = await getTicketPanelText(interaction.guildId, messageId);
    const modal = new ModalBuilder().setCustomId(`ticket_panel_internal_modal:${messageId}`).setTitle("티켓 내부 메시지 설정");
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId("panel_open_message").setLabel("티켓 내부 안내 메시지").setStyle(TextInputStyle.Paragraph).setMaxLength(4000).setValue(current.openMessage ?? "").setRequired(false),
    ));
    return interaction.showModal(modal);
  }
  if (interaction.customId.startsWith("ticket_panel_internal_back:")) {
    const messageId = interaction.customId.split(":")[1];
    const choices = await getTicketMessageChoices(interaction.guildId, messageId);
    return interaction.editReply(buildTicketChoiceManager(messageId, choices));
  }
  if (interaction.customId.startsWith("ticket_panel_roles:")) {
    const messageId = interaction.customId.split(":")[1];
    const roleIds = await getTicketMessageAdminRoleIds(interaction.guildId, messageId);
    return interaction.editReply(buildTicketPanelRoleManager(interaction.guild, messageId, roleIds));
  }
  if (interaction.customId.startsWith("ticket_panel_use_roles:")) {
    const messageId = interaction.customId.split(":")[1];
    const roleIds = await getTicketMessageUseRoleIds(interaction.guildId, messageId);
    return interaction.editReply(buildTicketPanelRoleManager(interaction.guild, messageId, roleIds, 0, "use"));
  }
  if (interaction.customId.startsWith("ticket_panel_choice_add:")) {
    const messageId = interaction.customId.split(":")[1];
    const modal = new ModalBuilder().setCustomId(`ticket_choice_add_modal:${messageId}`).setTitle("새 선택지 추가");
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("choice_label").setLabel("선택지 이름").setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("choice_description").setLabel("선택지 설명").setStyle(TextInputStyle.Paragraph).setMaxLength(100).setRequired(false)),
    );
    return interaction.showModal(modal);
  }
  if (interaction.customId.startsWith("ticket_panel_choice_edit:")) {
    const [, messageId, choiceId] = interaction.customId.split(":");
    const choices = await getTicketMessageChoices(interaction.guildId, messageId);
    const choice = choices.find((item) => String(item.id) === String(choiceId));
    if (!choice) return interaction.editReply(buildInteractionNotice("수정할 선택지를 찾을 수 없습니다."));

    const modal = new ModalBuilder()
      .setCustomId(`ticket_choice_edit_modal:${messageId}:${choiceId}`)
      .setTitle("선택지 수정");
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("choice_label").setLabel("선택지 이름").setStyle(TextInputStyle.Short).setMaxLength(100).setValue(String(choice.label ?? "")).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("choice_description").setLabel("선택지 설명").setStyle(TextInputStyle.Paragraph).setMaxLength(100).setValue(String(choice.description ?? "")).setRequired(false)),
    );
    return interaction.showModal(modal);
  }
  const notice = (text) => ({
    flags: 32768,
    components: [{
      type: 17,
      accent_color: 0x5865f2,
      components: [{ type: 10, content: text }],
    }],
  });
  if (interaction.customId.startsWith("ticket_panel_choice_delete:")) {
    const [, messageId, choiceId] = interaction.customId.split(":");
    const choices = (await getTicketMessageChoices(interaction.guildId, messageId))
      .filter((choice) => String(choice.id) !== String(choiceId));
    await setTicketMessageChoices(interaction.guildId, messageId, choices);
    await refreshTicketPanelMessage(interaction.guild, interaction.guildId, messageId, choices);
    return interaction.editReply(buildTicketChoiceManager(messageId, choices));
  }
  if (interaction.customId.startsWith("ticket_panel_choices:")) {
    const messageId = interaction.customId.split(":")[1];
    const choices = await getTicketMessageChoices(interaction.guildId, messageId);
    return interaction.editReply(buildTicketChoiceManager(messageId, choices));
  }
  return interaction.editReply(notice("역할 권한 및 제목·설명 수정 기능을 준비 중입니다."));
}

async function handleTicketChoiceManagerSelect(interaction) {
  const [, messageId] = interaction.customId.split(":");
  const selectedId = interaction.values?.[0];
  const choices = await getTicketMessageChoices(interaction.guildId, messageId);
  if (selectedId === "__add__") {
    return interaction.editReply(buildTicketChoiceManager(messageId, choices, selectedId));
  }
  return interaction.editReply(buildTicketChoiceManager(messageId, choices, selectedId));
}

async function handleTicketPanelRole(interaction) {
  const [, kind, messageId, roleId, pageText] = interaction.customId.split(":");
  const current = kind === "use" ? await getTicketMessageUseRoleIds(interaction.guildId, messageId) : await getTicketMessageAdminRoleIds(interaction.guildId, messageId);
  const next = roleId && roleId !== "none"
    ? (current.includes(roleId) ? current.filter((id) => id !== roleId) : [...current, roleId])
    : current;
  if (kind === "use") await setTicketMessageUseRoleIds(interaction.guildId, messageId, next);
  else await setTicketMessageAdminRoleIds(interaction.guildId, messageId, next);
  return interaction.editReply(buildTicketPanelRoleManager(interaction.guild, messageId, next, Number(pageText) || 0, kind));
}

async function handleTicketPanelRolePage(interaction) {
  const [, kind, messageId, direction, pageText] = interaction.customId.split(":");
  const current = kind === "use" ? await getTicketMessageUseRoleIds(interaction.guildId, messageId) : await getTicketMessageAdminRoleIds(interaction.guildId, messageId);
  const page = Math.max(0, (Number(pageText) || 0) + (direction === "next" ? 1 : -1));
  return interaction.editReply(buildTicketPanelRoleManager(interaction.guild, messageId, current, page, kind));
}

async function handleTicketPanelRoleSync(interaction) {
  const [, kind, messageId] = interaction.customId.split(":");
  const config = await getGuildTicketConfig(interaction.guildId);
  const channel = interaction.guild?.channels?.cache?.get(config?.channelId);
  if (!channel) return interaction.editReply(buildInteractionNotice("티켓 생성 채널을 찾을 수 없습니다."));

  const roleIds = [...channel.permissionOverwrites.cache.values()]
    .filter((overwrite) => overwrite.allow.has("ViewChannel"))
    .map((overwrite) => overwrite.id)
    .filter((roleId) => interaction.guild.roles.cache.has(roleId));
  if (kind === "use") await setTicketMessageUseRoleIds(interaction.guildId, messageId, roleIds);
  else await setTicketMessageAdminRoleIds(interaction.guildId, messageId, roleIds);
  return interaction.editReply(buildTicketPanelRoleManager(interaction.guild, messageId, roleIds, 0, kind));
}

async function handleTicketPanelRoleConfirm(interaction) {
  const messageId = interaction.customId.split(":")[1];
  const choices = await getTicketMessageChoices(interaction.guildId, messageId);
  return interaction.editReply(buildTicketChoiceManager(messageId, choices));
}

async function handleTicketChoiceAddModal(interaction) {
  const messageId = interaction.customId.split(":")[1];
  const choices = await getTicketMessageChoices(interaction.guildId, messageId);
  if (choices.length >= 25) return interaction.editReply(buildInteractionNotice("선택지는 최대 25개까지 등록할 수 있습니다."));
  const nextId = choices.reduce((max, choice) => Math.max(max, Number(choice.id) || 0), 0) + 1;
  choices.push({ id: nextId, label: interaction.fields.getTextInputValue("choice_label"), description: interaction.fields.getTextInputValue("choice_description"), enabled: true });
  await setTicketMessageChoices(interaction.guildId, messageId, choices);
  await refreshTicketPanelMessage(interaction.guild, interaction.guildId, messageId, choices);
  return interaction.editReply(buildTicketChoiceManager(messageId, choices));
}

async function handleTicketChoiceEditModal(interaction) {
  const [, messageId, choiceId] = interaction.customId.split(":");
  const choices = await getTicketMessageChoices(interaction.guildId, messageId);
  const choice = choices.find((item) => String(item.id) === String(choiceId));
  if (!choice) return interaction.editReply(buildInteractionNotice("수정할 선택지를 찾을 수 없습니다."));

  choice.label = interaction.fields.getTextInputValue("choice_label");
  choice.description = interaction.fields.getTextInputValue("choice_description");
  await setTicketMessageChoices(interaction.guildId, messageId, choices);
  await refreshTicketPanelMessage(interaction.guild, interaction.guildId, messageId, choices);
  return interaction.editReply(buildTicketChoiceManager(messageId, choices, choiceId));
}

async function handleTicketPanelTextModal(interaction) {
  const messageId = interaction.customId.split(":")[1];
  const currentText = await getTicketPanelText(interaction.guildId, messageId);
  await setTicketPanelText(interaction.guildId, messageId, interaction.fields.getTextInputValue("panel_title"), interaction.fields.getTextInputValue("panel_description"), interaction.fields.getTextInputValue("panel_image_url"), interaction.fields.getTextInputValue("panel_footer"), currentText.thumbnailUrl, currentText.titleIcon, currentText.footerIconUrl, interaction.fields.getTextInputValue("panel_open_message"));
  const config = await getGuildTicketConfig(interaction.guildId);
  const channel = interaction.guild?.channels?.cache?.get(config?.channelId);
  const message = await channel?.messages.fetch(messageId).catch(() => null);
  const choices = await getTicketMessageChoices(interaction.guildId, messageId);
  const panelText = await getTicketPanelText(interaction.guildId, messageId);
  if (message) {
    await message.edit(buildTicketCreationPanel(channel.name, choices, panelText.imageUrl, panelText.title, panelText.description, panelText.footer, panelText.thumbnailUrl, panelText.titleIcon, panelText.footerIconUrl));
  }
  const updatedChoices = await getTicketMessageChoices(interaction.guildId, messageId);
  return interaction.editReply(buildTicketChoiceManager(messageId, updatedChoices));
}

async function handleTicketPanelInternalModal(interaction) {
  const messageId = interaction.customId.split(":")[1];
  const current = await getTicketPanelText(interaction.guildId, messageId);
  await setTicketPanelText(interaction.guildId, messageId, current.title, current.description, current.imageUrl, current.footer, current.thumbnailUrl, current.titleIcon, current.footerIconUrl, interaction.fields.getTextInputValue("panel_open_message"));
  const choices = await getTicketMessageChoices(interaction.guildId, messageId);
  return interaction.editReply(buildTicketChoiceManager(messageId, choices));
}

async function handleTicketChoiceSelect(interaction) {
  const choiceId = interaction.values?.[0];
  if (!choiceId || choiceId === "none") return undefined;
  const messageId = interaction.message.id;
  const useRoleIds = await getTicketMessageUseRoleIds(interaction.guildId, messageId);
  const memberRoleIds = interaction.member?.roles?.cache
    ? [...interaction.member.roles.cache.keys()]
    : [];
  const canUseTicket = useRoleIds.includes(interaction.guildId)
    || useRoleIds.some((roleId) => memberRoleIds.includes(roleId));
  if (!canUseTicket) {
    return interaction.followUp(buildInteractionNotice("이 티켓 생성 메시지를 사용할 권한이 없습니다."));
  }

  const choices = await getTicketMessageChoices(interaction.guildId, messageId);
  const choice = choices.find((item) => String(item.id) === String(choiceId));
  if (!choice) return undefined;
  const result = await interaction.followUp({ ...buildTicketChoiceConfirmation(messageId, choice), ephemeral: true });
  await refreshTicketPanelMessage(interaction.guild, interaction.guildId, messageId, choices);
  return result;
}

async function handleTicketStage2(interaction) {
  const ticketType = "admin";
  const choice = interaction.values?.[0] ?? "existing_channel";
  await setGuildTicketStage2Choice(interaction.guildId, choice);
  if (choice === "existing_channel") {
    return interaction.editReply(buildTicketPanel(interaction.guild, 3, ticketType, ticketType, choice));
  }
  return interaction.editReply(buildTicketPanel(interaction.guild, 2, ticketType, ticketType, choice));
}

async function handleTicketStage2Category(interaction) {
  const ticketType = "admin";
  const categoryId = interaction.values?.[0] ?? null;
  const config = await getGuildTicketConfig(interaction.guildId);
  const selectedStage2Choice = config?.stage2Choice ?? "create_new";

  if (!categoryId || categoryId === "no_category") {
    return interaction.editReply(buildTicketPanel(interaction.guild, 2, ticketType, ticketType, selectedStage2Choice, config?.categoryId ?? null));
  }

  await setGuildTicketCategoryId(interaction.guildId, categoryId);
  return interaction.editReply(buildTicketPanel(interaction.guild, 2, ticketType, ticketType, selectedStage2Choice, categoryId));
}

async function handleTicketStage2Confirm(interaction) {
  const [, ticketType, decision] = String(interaction.customId ?? "").split(":");
  const config = await getGuildTicketConfig(interaction.guildId);
  const selectedCategoryId = config?.categoryId ?? null;

  if (!selectedCategoryId) {
    return interaction.editReply(buildTicketPanel(interaction.guild, 2, ticketType, ticketType, "create_new", null));
  }

  if (decision !== "yes") {
    return interaction.editReply(buildTicketPanel(interaction.guild, 2, ticketType, ticketType, "create_new", selectedCategoryId));
  }

  await interaction.message?.delete().catch(() => {});

  const modal = new ModalBuilder()
    .setCustomId(TICKET_STAGE_IDS.stage2NameModal(ticketType))
    .setTitle("티켓 채널 이름 입력");

  const nameInput = new TextInputBuilder()
    .setCustomId("ticket_channel_name")
    .setLabel("채널 이름")
    .setStyle(TextInputStyle.Short)
    .setMinLength(1)
    .setMaxLength(100)
    .setPlaceholder("문의-001")
    .setRequired(true);

  modal.addComponents(new ActionRowBuilder().addComponents(nameInput));
  await interaction.showModal(modal);
}

async function handleTicketStage2NameModal(interaction) {
  const channelName = interaction.fields.getTextInputValue("ticket_channel_name");
  await createTicketWithName(interaction, "admin", channelName);
}

async function handleTicketStage3(interaction) {
  const ticketType = "admin";
  const categoryId = interaction.values?.[0] ?? null;
  const config = await getGuildTicketConfig(interaction.guildId);
  const selectedStage2Choice = config?.stage2Choice ?? null;
  if (!categoryId || categoryId === "no_category") {
    return interaction.editReply(buildTicketPanel(interaction.guild, 3, ticketType, ticketType, selectedStage2Choice, config?.categoryId ?? null));
  }
  await setGuildTicketConfig(interaction.guildId, { categoryId });
  return interaction.editReply(buildTicketPanel(interaction.guild, 4, ticketType, ticketType, selectedStage2Choice, categoryId));
}

async function handleTicketStage4(interaction) {
  const [, ticketType, categoryId] = String(interaction.customId ?? "").split(":");
  const channelId = interaction.values?.[0] ?? null;
  const config = await getGuildTicketConfig(interaction.guildId);
  const selectedStage2Choice = config?.stage2Choice ?? null;
  const selectedCategoryId = categoryId || config?.categoryId || null;
  if (!selectedCategoryId || !channelId || channelId === "no_channel") {
    return interaction.editReply(buildTicketPanel(interaction.guild, 4, "admin", "admin", selectedStage2Choice, selectedCategoryId, config?.channelId ?? null, getPendingRoleIds(interaction.guildId)));
  }

  await setExistingTicketChannelConfig(interaction.guildId, selectedCategoryId, channelId);
  await setGuildTicketConfig(interaction.guildId, { openCount: 0 });
  const pendingRoleIds = getPendingRoleIds(interaction.guildId);
  await interaction.editReply(buildTicketPanel(
    interaction.guild,
    4,
    "admin",
    "admin",
    "existing_channel",
    selectedCategoryId,
    channelId,
    pendingRoleIds,
  ));
}

async function handleTicketStage5(interaction) {
  const [, roleId, pageText] = String(interaction.customId ?? "").split(":");
  const guild = interaction.guild;
  const page = Number(pageText ?? 0) || 0;
  const mode = getRoleMode(interaction.guildId);
  const currentRoleIds = mode === "use" ? getPendingUseRoleIds(interaction.guildId) : getPendingRoleIds(interaction.guildId);
  const config = await getGuildTicketConfig(interaction.guildId);
  const renderPanel = (roleIds, rolePage = page) => buildTicketPanel(
    interaction.guild,
    4,
    "admin",
    "admin",
    "existing_channel",
    config?.categoryId ?? null,
    config?.channelId ?? null,
    roleIds,
    rolePage,
    mode,
  );
  if (!guild || !roleId || roleId === "none") {
    return interaction.editReply(renderPanel(currentRoleIds));
  }

  const nextRoleIds = currentRoleIds.includes(roleId)
    ? currentRoleIds.filter((id) => id !== roleId)
    : [...currentRoleIds, roleId];

  if (mode === "use") setPendingUseRoleIds(interaction.guildId, nextRoleIds);
  else setPendingRoleIds(interaction.guildId, nextRoleIds);
  return interaction.editReply(renderPanel(nextRoleIds, page));
}

async function handleTicketRoleMode(interaction) {
  const mode = interaction.customId.endsWith("use") ? "use" : "admin";
  setRoleMode(interaction.guildId, mode);
  const config = await getGuildTicketConfig(interaction.guildId);
  const roleIds = mode === "use" ? getPendingUseRoleIds(interaction.guildId) : getPendingRoleIds(interaction.guildId);
  return interaction.editReply(buildTicketPanel(interaction.guild, 4, "admin", "admin", "existing_channel", config?.categoryId, config?.channelId, roleIds, 0, mode, getPendingUseRoleIds(interaction.guildId)));
}

async function handleTicketStage5Confirm(interaction) {
  const mode = getRoleMode(interaction.guildId);
  const pendingRoleIds = getPendingRoleIds(interaction.guildId);
  const config = await getGuildTicketConfig(interaction.guildId);
  return interaction.editReply(buildTicketPanel(
    interaction.guild,
    4,
    "admin",
    "admin",
    "existing_channel",
    config?.categoryId ?? null,
    config?.channelId ?? null,
    pendingRoleIds,
    0,
    null,
    getPendingUseRoleIds(interaction.guildId),
  ));
}

async function handleTicketCreate(interaction) {
  await publishTicketPanel(interaction);
}

async function handleTicketOpen(interaction) {
  const sourceMessageId = String(interaction.customId ?? "").split(":")[1] ?? interaction.message?.id;
  await openTicket(interaction, "admin", sourceMessageId);
}

async function handleTicketStage5Page(interaction) {
  const [, direction, pageText] = String(interaction.customId ?? "").split(":");
  const currentPage = Number(pageText ?? 0) || 0;
  const nextPage = direction === "next" ? currentPage + 1 : currentPage - 1;
  const clampedPage = Math.max(0, nextPage);
  const currentRoleIds = getPendingRoleIds(interaction.guildId);
  const config = await getGuildTicketConfig(interaction.guildId);
  return interaction.editReply(buildTicketPanel(
    interaction.guild,
    4,
    "admin",
    "admin",
    "existing_channel",
    config?.categoryId ?? null,
    config?.channelId ?? null,
    currentRoleIds,
    clampedPage,
  ));
}

async function handleTicketClose(interaction) {
  return closeTicket(interaction);
}

async function handleTicketReopen(interaction) {
  return reopenTicket(interaction);
}

module.exports = {
  handleTicketPanel,
  handleTicketPanelSettings,
  handleTicketPanelEditSelect,
  handleTicketChoiceSelect,
  handleTicketPanelEditorAction,
  handleTicketChoiceManagerSelect,
  handleTicketPanelRole,
  handleTicketPanelRolePage,
  handleTicketPanelRoleSync,
  handleTicketPanelRoleConfirm,
  handleTicketChoiceAddModal,
  handleTicketChoiceEditModal,
  handleTicketPanelTextModal,
  handleTicketPanelInternalModal,
  handleTicketStage2,
  handleTicketStage2Category,
  handleTicketStage2Confirm,
  handleTicketStage2NameModal,
  handleTicketStage3,
  handleTicketStage4,
  handleTicketStage5,
  handleTicketRoleMode,
  handleTicketStage5Confirm,
  handleTicketStage5Page,
  handleTicketCreate,
  handleTicketOpen,
  handleTicketClose,
  handleTicketReopen,
};
