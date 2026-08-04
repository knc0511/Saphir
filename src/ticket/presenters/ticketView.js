const { ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType, ComponentType } = require("discord.js");
const { MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");
const { TICKET_STAGE_IDS, TICKET_TYPES } = require("../domain/ticketDefinitions");

function normalizeTicketType(ticketType) {
  return ticketType === "admin" ? "admin" : "general";
}

function getTicketTypeMeta(ticketType) {
  return TICKET_TYPES[normalizeTicketType(ticketType)];
}

function addImageSize(url, size = 28) {
  const value = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(value)) return value;
  return `${value}${value.includes("?") ? "&" : "?"}size=${size}`;
}

function trimOptionsToLimit(options, selectedId, limit = 25) {
  if (!selectedId || options.length <= limit) return options.slice(0, limit);
  const selectedOption = options.find((option) => option.value === selectedId);
  const restOptions = options.filter((option) => option.value !== selectedId).slice(0, limit - 1);
  return [selectedOption, ...restOptions].filter(Boolean);
}

function getCategoryOptions(guild, selectedCategoryId = null) {
  if (!guild) return [];
  const options = [...guild.channels.cache.values()]
    .filter((channel) => channel?.type === ChannelType.GuildCategory)
    .map((channel) => ({
      label: channel.name.slice(0, 100),
      value: channel.id,
      description: channel.id === selectedCategoryId ? "현재 선택됨" : "카테고리 선택",
      default: channel.id === selectedCategoryId,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "ko"));
  return trimOptionsToLimit(options, selectedCategoryId);
}

function getChannelOptions(guild, categoryId, selectedChannelId = null) {
  if (!guild || !categoryId) return [];
  const allowedTypes = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement]);
  const options = [...guild.channels.cache.values()]
    .filter((channel) => channel?.parentId === categoryId && allowedTypes.has(channel.type))
    .map((channel) => ({
      label: channel.name.slice(0, 100),
      value: channel.id,
      description: channel.id === selectedChannelId ? "현재 선택됨" : "채널 선택",
      default: channel.id === selectedChannelId,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "ko"));
  return trimOptionsToLimit(options, selectedChannelId);
}

function getRoleButtonsPage(guild, page = 0, selectedRoleIds = []) {
  if (!guild) return { rows: [], pageCount: 1, currentPage: 0 };
  const selectedSet = new Set(selectedRoleIds);
  const roles = [...guild.roles.cache.values()]
    .filter((role) => role && role.id !== guild.id && !role.managed && !role.tags?.botId)
    .sort((a, b) => b.position - a.position);
  const everyoneRole = guild.roles.everyone;
  if (everyoneRole) roles.push(everyoneRole);
  const pageSize = 15;
  const pageCount = Math.max(1, Math.ceil(roles.length / pageSize));
  const currentPage = Math.min(Math.max(page, 0), pageCount - 1);
  const pageRoles = roles.slice(currentPage * pageSize, currentPage * pageSize + pageSize);

  const rows = [];
  for (let i = 0; i < pageRoles.length; i += 5) {
    const chunk = pageRoles.slice(i, i + 5);
    rows.push({
      type: ComponentType.ActionRow,
      components: chunk.map((role) =>
        new ButtonBuilder()
          .setCustomId(TICKET_STAGE_IDS.roleButton(role.id, currentPage))
          .setLabel(role.name.slice(0, 80))
          .setStyle(selectedSet.has(role.id) ? ButtonStyle.Success : ButtonStyle.Secondary)
          .toJSON(),
      ),
    });
  }

  rows.push({
    type: ComponentType.Separator,
    divider: true,
    spacing: SeparatorSpacingSize.Small,
  });

  rows.push({
    type: ComponentType.ActionRow,
    components: [
      new ButtonBuilder().setCustomId(TICKET_STAGE_IDS.rolePage("prev", currentPage)).setLabel("이전").setStyle(ButtonStyle.Primary).setDisabled(currentPage <= 0).toJSON(),
      new ButtonBuilder().setCustomId(TICKET_STAGE_IDS.rolePage("next", currentPage)).setLabel("다음").setStyle(ButtonStyle.Primary).setDisabled(currentPage >= pageCount - 1).toJSON(),
      new ButtonBuilder().setCustomId(TICKET_STAGE_IDS.roleConfirm).setLabel("완료").setStyle(ButtonStyle.Success).toJSON(),
    ],
  });

  if (pageRoles.length === 0) {
    rows.unshift({
      type: ComponentType.ActionRow,
      components: [
        new ButtonBuilder().setCustomId("ticket_stage5_role:none").setLabel("선택 가능한 역할 없음").setStyle(ButtonStyle.Secondary).setDisabled(true).toJSON(),
      ],
    });
  }

  return { rows, pageCount, currentPage };
}

function buildTicketPanelRoleManager(guild, messageId, selectedRoleIds = [], rolePage = 0, roleKind = "admin") {
  const { rows, currentPage } = getRoleButtonsPage(guild, rolePage, selectedRoleIds);
  const selectedRoleNames = selectedRoleIds.length
    ? selectedRoleIds.map((roleId) => guild?.roles?.cache?.get(roleId)?.name ?? roleId).join(", ")
    : "없음";
  const mappedRows = rows.map((row) => ({
    ...row,
    ...(row.components ? { components: row.components.map((component) => {
      const id = component.custom_id;
      if (id?.startsWith("ticket_stage5_role:")) {
        const [, roleId] = id.split(":");
        return { ...component, custom_id: `ticket_panel_role:${roleKind}:${messageId}:${roleId}:${currentPage}` };
      }
      if (id?.startsWith("ticket_stage5_page:")) {
        const [, direction, page] = id.split(":");
        return { ...component, custom_id: `ticket_panel_role_page:${roleKind}:${messageId}:${direction}:${page}` };
      }
      if (id === "ticket_stage5_confirm") {
        return {
          ...component,
          custom_id: `ticket_panel_role_done:${messageId}`,
          label: "완료",
        };
      }
      return component;
    }) } : {}),
  }));
  mappedRows.push({
    type: ComponentType.ActionRow,
    components: [
      new ButtonBuilder().setCustomId(`ticket_panel_role_sync:${roleKind}:${messageId}`).setLabel("채널 권한 동기화").setStyle(ButtonStyle.Success).toJSON(),
    ],
  });
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [{ type: ComponentType.Container, accentColor: 0x5865f2, components: [
      { type: ComponentType.TextDisplay, content: roleKind === "use" ? "## 사용 역할 수정" : "## 관리 역할 수정" },
      { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
      { type: ComponentType.TextDisplay, content: `지정 현황: ${selectedRoleNames}` },
      { type: ComponentType.TextDisplay, content: "역할 버튼을 눌러 권한을 추가하거나 제거할 수 있습니다." },
      ...mappedRows,
    ] }],
  };
}

function buildTicketPanel(
  guild,
  stage = 2,
  ticketType = "admin",
  selectedTicketType = null,
  selectedStage2Choice = null,
  selectedCategoryId = null,
  selectedChannelId = null,
  selectedRoleIds = [],
  rolePage = 0,
  roleMode = null,
  selectedUseRoleIds = [],
) {
  const normalizedStage = Math.min(Math.max(stage, 2), 5);
  const meta = getTicketTypeMeta("admin");
  const ticketKind = "admin";
  const stage2Choice = selectedStage2Choice ?? null;
  const categoryId = selectedCategoryId ?? null;
  const channelId = selectedChannelId ?? null;
  const roleIds = Array.isArray(selectedRoleIds) ? selectedRoleIds : [];

  const rows = [];
  let roleRows = [];
  let footer = null;

  if (normalizedStage >= 2) {
    rows.push({
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.StringSelect,
          custom_id: TICKET_STAGE_IDS.stage2Select(meta.value),
          placeholder: "티켓 채널 설정 방식을 선택하세요",
          placeholder: "채널 생성 방식 선택",
          options: [
            {
              label: "기존 채널 사용",
              value: "existing_channel",
              label: "기존 채널 사용",
              description: "이미 만들어진 채널을 티켓 채널로 사용합니다.",
              description: "기존 채널을 티켓 채널로 연결합니다.",
              default: stage2Choice === "existing_channel",
            },
            {
              label: "신규 채널 생성",
              value: "create_new",
              label: "신규 채널 생성",
              description: "카테고리와 채널 이름을 지정해 새 채널을 생성합니다.",
              description: "카테고리와 채널을 새로 만듭니다.",
              default: stage2Choice === "create_new",
            },
          ],
        },
      ],
    });

    if (stage2Choice === "create_new") {
      const categoryOptions = getCategoryOptions(guild, categoryId);
      rows.push({
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.StringSelect,
            custom_id: TICKET_STAGE_IDS.stage2Category(meta.value),
            placeholder: "생성할 카테고리 선택",
            options: categoryOptions.length
              ? categoryOptions
              : [{ label: "카테고리 없음", value: "no_category", description: "선택 가능한 카테고리가 없습니다.", default: true }],
          },
        ],
      });
      rows[rows.length - 1].components[0] = new ChannelSelectMenuBuilder()
        .setCustomId(TICKET_STAGE_IDS.stage2Category(meta.value))
        .setPlaceholder("생성할 카테고리를 선택하세요")
        .setChannelTypes(ChannelType.GuildCategory)
        .toJSON();
      rows.push({
        type: ComponentType.ActionRow,
        components: [
          new ButtonBuilder().setCustomId(`${TICKET_STAGE_IDS.stage2Confirm(meta.value)}:yes`).setLabel("만들기").setStyle(ButtonStyle.Success).setDisabled(!categoryId).toJSON(),
          new ButtonBuilder().setCustomId(`${TICKET_STAGE_IDS.stage2Confirm(meta.value)}:no`).setLabel("취소").setStyle(ButtonStyle.Danger).toJSON(),
        ],
      });
      footer = categoryId
        ? `선택 정보: ${guild?.channels?.cache?.get(categoryId)?.name ?? categoryId}`
        : "선택 정보: 카테고리를 선택하면 만들기 버튼이 활성화됩니다.";
    } else if (stage2Choice === "existing_channel") {
      footer = "선택 정보: 기존 채널을 연결하는 방식입니다.";
    } else {
      footer = "기본 설정: 비공개 티켓 / 채널 생성 방식을 선택하세요.";
    }
  }

  if (normalizedStage >= 3) {
    const categoryOptions = getCategoryOptions(guild, categoryId);
    rows.push({
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.StringSelect,
          custom_id: TICKET_STAGE_IDS.stage3Category(meta.value),
          placeholder: "카테고리를 선택하세요",
          options: categoryOptions.length
            ? categoryOptions
            : [{ label: "카테고리 없음", value: "no_category", description: "선택 가능한 카테고리가 없습니다.", default: true }],
        },
      ],
    });
    rows[rows.length - 1].components[0] = new ChannelSelectMenuBuilder()
      .setCustomId(TICKET_STAGE_IDS.stage3Category(meta.value))
      .setPlaceholder("카테고리를 선택하세요")
      .setChannelTypes(ChannelType.GuildCategory)
      .toJSON();
    footer = categoryId
      ? `선택 정보: ${guild?.channels?.cache?.get(categoryId)?.name ?? categoryId}`
      : "선택 정보: 아직 카테고리를 고르지 않았습니다.";
  }

  if (normalizedStage >= 4) {
    const channelOptions = getChannelOptions(guild, categoryId, channelId);
    rows.push({
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.StringSelect,
          custom_id: TICKET_STAGE_IDS.stage4Channel(meta.value, categoryId),
          placeholder: "채널을 선택하세요",
          options: channelOptions.length
            ? channelOptions
            : [{ label: "채널 없음", value: "no_channel", description: "선택 가능한 채널이 없습니다.", default: true }],
        },
      ],
    });
    footer = channelId
      ? `선택 정보: ${guild?.channels?.cache?.get(channelId)?.name ?? channelId}`
      : "선택 정보: 아직 채널을 고르지 않았습니다.";

    roleRows = channelId && roleMode ? getRoleButtonsPage(guild, rolePage, roleIds).rows : [];
    if (channelId && !roleMode) {
      const roleNames = (ids) => ids.length
        ? ids.map((roleId) => guild?.roles?.cache?.get(roleId)?.name ?? roleId).join(", ")
        : "없음";
      rows.push({
        type: ComponentType.TextDisplay,
        content: `관리 역할 선택 현황: ${roleNames(roleIds)}\n사용 역할 선택 현황: ${roleNames(selectedUseRoleIds)}`,
      });
      rows.push({
        type: ComponentType.ActionRow,
        components: [
          new ButtonBuilder().setCustomId("ticket_stage5_admin").setLabel("관리 역할 지정").setStyle(ButtonStyle.Primary).toJSON(),
          new ButtonBuilder().setCustomId("ticket_stage5_use").setLabel("사용 역할 지정").setStyle(ButtonStyle.Primary).toJSON(),
        ],
      });
    }
    if (!roleMode) {
      const canCreateTicket = roleIds.length > 0 && selectedUseRoleIds.length > 0;
      rows.push({
        type: ComponentType.Section,
        components: [{
          type: ComponentType.TextDisplay,
          content: canCreateTicket
            ? "티켓 생성 버튼을 눌러 티켓 생성 메시지를 업로드합니다."
            : "아직 역할 설정이 끝나지 않았습니다.",
        }],
        accessory: new ButtonBuilder()
          .setCustomId(TICKET_STAGE_IDS.createTicket)
          .setLabel("티켓 생성")
          .setStyle(canCreateTicket ? ButtonStyle.Success : ButtonStyle.Secondary)
          .setDisabled(!canCreateTicket)
          .toJSON(),
      });
    }
  }

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [
      {
        type: ComponentType.Container,
        accentColor: meta.accentColor,
        components: [
          {
            type: ComponentType.TextDisplay,
            content: "## 〈티켓 설정 | TICKET SETUP〉",
          },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          ...rows,
          ...(footer
            ? [
                { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
                { type: ComponentType.TextDisplay, content: footer },
              ]
            : []),
        ],
      },
      ...(normalizedStage >= 4 && channelId
        ? [{
            type: ComponentType.Container,
            accentColor: 0x5865f2,
            components: [
              {
                type: ComponentType.TextDisplay,
                content: roleMode === "use" ? "## 사용 역할 지정" : roleMode === "admin" ? "## 관리 역할 지정" : "## 역할 권한 설정",
              },
              { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
              ...(roleMode ? [{ type: ComponentType.TextDisplay, content: "역할 버튼을 눌러 지정하거나 해제하세요." }] : []),
              ...(roleMode ? [{
                type: ComponentType.TextDisplay,
                content: `지정 현황: ${roleIds.length ? roleIds.map((roleId) => guild?.roles?.cache?.get(roleId)?.name ?? roleId).join(", ") : "없음"}`,
              }] : []),
              ...roleRows,
            ],
          }]
        : []),
    ],
  };
}

function buildTicketCreationPanelBase(channelName, choices = [], imageUrl = null, title = null, description = null, footer = null, thumbnailUrl = null, titleIcon = "", footerIconUrl = "") {
  const panelImageUrl = imageUrl;
  const imageComponents = /^https?:\/\//i.test(String(panelImageUrl ?? ""))
    ? [
        {
          type: 12,
          items: [{ media: { url: String(panelImageUrl) } }],
        },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
      ]
    : [];

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [{
      type: ComponentType.Container,
      accentColor: 0x5865f2,
      components: [
        { type: ComponentType.TextDisplay, content: `## ${title || `${channelName} 티켓`}` },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        ...imageComponents,
        { type: ComponentType.TextDisplay, content: description || "아래 버튼을 눌러 티켓을 생성해주세요." },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        {
          type: ComponentType.ActionRow,
          components: [{
            type: ComponentType.StringSelect,
            custom_id: "ticket_choice_select",
            placeholder: "문의 유형을 선택하세요",
            options: choices.length
              ? choices.slice(0, 25).map((choice) => ({
                  label: String(choice.label).slice(0, 100),
                  value: String(choice.id),
                  description: String(choice.description ?? "").slice(0, 100),
                }))
              : [{ label: "선택지 없음", value: "none" }],
          }],
        },
        {
          type: ComponentType.ActionRow,
          components: [
            new ButtonBuilder()
              .setCustomId(TICKET_STAGE_IDS.openTicket)
              .setLabel("티켓 생성")
              .setStyle(ButtonStyle.Success)
              .toJSON(),
          ],
        },
        ...(footer ? [
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          footerIconUrl
            ? { type: ComponentType.Section, components: [{ type: ComponentType.TextDisplay, content: footer }], accessory: { type: 11, media: { url: footerIconUrl } } }
            : { type: ComponentType.TextDisplay, content: footer },
        ] : []),
      ],
    }],
  };
}

function buildTicketCreationPanel(channelName, choices = [], imageUrl = null, title = null, description = null, footer = null, thumbnailUrl = null, titleIcon = "", footerIconUrl = "") {
  const panel = buildTicketCreationPanelBase(channelName, choices, imageUrl, title, description, footer, thumbnailUrl, titleIcon, footerIconUrl);
  const container = panel.components?.[0];
  if (container?.components) {
    container.components = container.components.filter((component) =>
      !(component.type === ComponentType.ActionRow && component.components?.some((button) => button.custom_id === TICKET_STAGE_IDS.openTicket)),
    );
  }
  return panel;
}

function buildTicketChoiceConfirmation(messageId, choice) {
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [{ type: ComponentType.Container, accentColor: 0x5865f2, components: [
      { type: ComponentType.TextDisplay, content: `선택한 문의: ${choice.label}` },
      { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
      { type: ComponentType.TextDisplay, content: "해당 티켓을 여시겠습니까?" },
      { type: ComponentType.ActionRow, components: [new ButtonBuilder().setCustomId(`ticket_open:${messageId}`).setLabel("티켓 열기").setStyle(ButtonStyle.Success).toJSON()] },
    ] }],
  };
}

function buildTicketPanelEditor(messages = []) {
  const options = messages.slice(0, 25).map((message) => ({
    label: String(message.title || "티켓 패널").slice(0, 100),
    value: message.id,
    description: String(message.channelName || "티켓 채널").slice(0, 100),
  }));

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [{
      type: ComponentType.Container,
      accentColor: 0x5865f2,
      components: [
        { type: ComponentType.TextDisplay, content: "## 티켓 패널 설정" },
        { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
        { type: ComponentType.TextDisplay, content: "수정할 티켓 생성 메시지를 선택하세요." },
        {
          type: ComponentType.ActionRow,
          components: [{
            type: ComponentType.StringSelect,
            custom_id: "ticket_panel_edit_select",
            placeholder: "티켓 생성 메시지를 선택하세요",
            options: options.length ? options : [{ label: "등록된 티켓 패널 없음", value: "none" }],
          }],
        },
      ],
    }],
  };
}

function buildTicketChoiceManager(messageId, choices = [], selectedId = null) {
  const options = choices.slice(0, 24).map((choice) => ({
    label: String(choice.label).slice(0, 100),
    value: String(choice.id),
    description: String(choice.description ?? "").slice(0, 100),
    default: String(choice.id) === String(selectedId),
  }));
  options.push({ label: "새 선택지 추가", value: "__add__", description: "새 선택지를 등록합니다." });

  const components = [
    {
      type: ComponentType.Section,
      components: [{ type: ComponentType.TextDisplay, content: "## 〈티켓 패널 설정 | TICKET PANEL SETUP〉" }],
      accessory: new ButtonBuilder().setCustomId("ticket_panel_edit_back").setLabel("뒤로가기").setStyle(ButtonStyle.Secondary).toJSON(),
    },
    { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
    { type: ComponentType.TextDisplay, content: "티켓 생성 메시지의 제목, 역할 권한, 문의 선택지를 설정합니다." },
    { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
    {
      type: ComponentType.ActionRow,
      components: [
        new ButtonBuilder().setCustomId(`ticket_panel_text:${messageId}`).setLabel("티켓 패널 제목/설명 바꾸기").setStyle(ButtonStyle.Primary).toJSON(),
      ],
    },
    { type: ComponentType.TextDisplay, content: "역할 권한 설정" },
    {
      type: ComponentType.ActionRow,
      components: [
        new ButtonBuilder().setCustomId(`ticket_panel_roles:${messageId}`).setLabel("관리 역할 수정").setStyle(ButtonStyle.Primary).toJSON(),
        new ButtonBuilder().setCustomId(`ticket_panel_use_roles:${messageId}`).setLabel("사용 역할 수정").setStyle(ButtonStyle.Primary).toJSON(),
      ],
    },
    { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
    { type: ComponentType.TextDisplay, content: "티켓 문의 선택지" },
    {
      type: ComponentType.ActionRow,
      components: [{
        type: ComponentType.StringSelect,
        custom_id: `ticket_panel_choices_select:${messageId}`,
        placeholder: "선택지를 선택하세요",
        options,
      }],
    },
  ];
  if (selectedId === "__add__") {
    components.push({
      type: ComponentType.ActionRow,
      components: [new ButtonBuilder().setCustomId(`ticket_panel_choice_add:${messageId}`).setLabel("추가하기").setStyle(ButtonStyle.Success).toJSON()],
    });
  } else if (selectedId) {
    components.push({
      type: ComponentType.ActionRow,
      components: [
        new ButtonBuilder().setCustomId(`ticket_panel_choice_edit:${messageId}:${selectedId}`).setLabel("수정하기").setStyle(ButtonStyle.Primary).toJSON(),
        new ButtonBuilder().setCustomId(`ticket_panel_choice_delete:${messageId}:${selectedId}`).setLabel("선택지 삭제").setStyle(ButtonStyle.Danger).toJSON(),
      ],
    });
  }

  components.push({
    type: ComponentType.Separator,
    divider: true,
    spacing: SeparatorSpacingSize.Small,
  }, {
    type: ComponentType.ActionRow,
    components: [new ButtonBuilder().setCustomId(`ticket_panel_internal:${messageId}`).setLabel("티켓 내부 메시지 설정").setStyle(ButtonStyle.Secondary).toJSON()],
  });

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [{ type: ComponentType.Container, accentColor: 0x5865f2, components }],
  };
}

module.exports = {
  normalizeTicketType,
  getTicketTypeMeta,
  getCategoryOptions,
  getChannelOptions,
  getRoleButtonsPage,
  buildTicketPanelRoleManager,
  buildTicketPanel,
  buildTicketCreationPanel,
  buildTicketChoiceConfirmation,
  buildTicketPanelEditor,
  buildTicketChoiceManager,
};
