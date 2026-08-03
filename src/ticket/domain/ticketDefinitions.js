const TICKET_TYPES = {
  admin: {
    value: "admin",
    label: "비공개 티켓",
    emoji: "🔒",
    channelPrefix: "admin",
    title: "비공개 티켓 설정",
    description: "권한이 지정된 역할만 볼 수 있는 비공개 문의용 티켓입니다.",
    accentColor: 0xe67e22,
  },
  general: {
    value: "general",
    label: "공개 티켓",
    emoji: "💬",
    channelPrefix: "ticket",
    title: "공개 티켓 설정",
    description: "모든 유저가 볼 수 있는 공개 문의용 티켓입니다.",
    accentColor: 0x00b0f4,
  },
};

const TICKET_STAGE_IDS = {
  stage2Select: (ticketType) => `ticket_stage2_select:${ticketType}`,
  stage2Category: (ticketType) => `ticket_stage2_category:${ticketType}`,
  stage2Confirm: (ticketType) => `ticket_stage2_confirm:${ticketType}`,
  stage2NameModal: (ticketType) => `ticket_stage2_name_modal:${ticketType}`,
  stage3Category: (ticketType) => `ticket_stage3_category:${ticketType}`,
  stage4Channel: (ticketType, categoryId) => `ticket_stage4_channel:${ticketType}:${categoryId ?? "none"}`,
  roleButton: (roleId, page) => `ticket_stage5_role:${roleId}:${page}`,
  rolePage: (direction, page) => `ticket_stage5_page:${direction}:${page}`,
  roleConfirm: "ticket_stage5_confirm",
  createTicket: "ticket_create",
  openTicket: "ticket_open",
};

module.exports = {
  TICKET_TYPES,
  TICKET_STAGE_IDS,
};
