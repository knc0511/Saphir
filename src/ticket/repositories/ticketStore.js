const fs = require("node:fs/promises");
const path = require("node:path");

const ROOT_DIR = process.env.SAPHIR_ROOT_DIR ?? path.join(__dirname, "..", "..", "..");
const DATA_DIR = path.join(ROOT_DIR, "data", "settings");
const DATA_FILE = path.join(DATA_DIR, "tickets.json");

const DEFAULT_GUILD_TICKET_CONFIG = {
  channelId: null,
  categoryId: null,
  ticketMessageAdminRoleIds: {},
  ticketMessageUseRoles: {},
  ticketChoices: {},
  ticketPanelText: {},
  stage2Choice: null,
  openCount: 0,
};

async function ensureFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, `${JSON.stringify({ guilds: {} }, null, 2)}\n`, "utf8");
  }
}

async function loadTicketsConfig() {
  await ensureFile();
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : { guilds: {} };
  } catch {
    return { guilds: {} };
  }
}

async function saveTicketsConfig(config) {
  await ensureFile();
  await fs.writeFile(DATA_FILE, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

async function getGuildTicketConfig(guildId) {
  const config = await loadTicketsConfig();
  const guildConfig = config.guilds[guildId];
  if (!guildConfig) return null;
  return { ...DEFAULT_GUILD_TICKET_CONFIG, ...guildConfig };
}

async function setGuildTicketConfig(guildId, patch) {
  const config = await loadTicketsConfig();
  const current = {
    ...DEFAULT_GUILD_TICKET_CONFIG,
    ...(config.guilds[guildId] ?? {}),
  };

  config.guilds[guildId] = {
    ...current,
    ...patch,
  };

  await saveTicketsConfig(config);
  return config.guilds[guildId];
}

async function getGuildTicketChannelId(guildId) {
  const config = await getGuildTicketConfig(guildId);
  return config?.channelId ?? null;
}

async function getGuildTicketCategoryId(guildId) {
  const config = await getGuildTicketConfig(guildId);
  return config?.categoryId ?? null;
}

async function setGuildTicketChannelId(guildId, channelId) {
  return setGuildTicketConfig(guildId, { channelId: channelId ?? null });
}

async function setGuildTicketCategoryId(guildId, categoryId) {
  return setGuildTicketConfig(guildId, { categoryId: categoryId ?? null });
}

async function getTicketMessageAdminRoleIds(guildId, messageId) {
  const config = await getGuildTicketConfig(guildId);
  const roleIds = config?.ticketMessageAdminRoleIds?.[messageId];
  return Array.isArray(roleIds) ? roleIds : [];
}

async function setTicketMessageAdminRoleIds(guildId, messageId, roleIds) {
  const config = await getGuildTicketConfig(guildId);
  const ticketMessageAdminRoleIds = {
    ...(config?.ticketMessageAdminRoleIds ?? {}),
    [messageId]: Array.isArray(roleIds) ? roleIds : [],
  };
  return setGuildTicketConfig(guildId, { ticketMessageAdminRoleIds });
}

async function getTicketMessageUseRoleIds(guildId, messageId) {
  const config = await getGuildTicketConfig(guildId);
  const roleIds = config?.ticketMessageUseRoles?.[messageId];
  return Array.isArray(roleIds) ? roleIds : [];
}

async function setTicketMessageUseRoleIds(guildId, messageId, roleIds) {
  const config = await getGuildTicketConfig(guildId);
  return setGuildTicketConfig(guildId, {
    ticketMessageUseRoles: {
      ...(config?.ticketMessageUseRoles ?? {}),
      [messageId]: Array.isArray(roleIds) ? roleIds : [],
    },
  });
}

async function getTicketMessageChoices(guildId, messageId) {
  const config = await getGuildTicketConfig(guildId);
  const choices = config?.ticketChoices?.[messageId];
  return Array.isArray(choices) ? choices : [];
}

async function setTicketMessageChoices(guildId, messageId, choices) {
  const config = await getGuildTicketConfig(guildId);
  const ticketChoices = {
    ...(config?.ticketChoices ?? {}),
    [messageId]: Array.isArray(choices) ? choices.slice(0, 25) : [],
  };
  return setGuildTicketConfig(guildId, { ticketChoices });
}

async function getTicketPanelText(guildId, messageId) {
  const config = await getGuildTicketConfig(guildId);
  return config?.ticketPanelText?.[messageId] ?? { title: "", description: "", imageUrl: "", footer: "", openMessage: "", footerIconUrl: "", thumbnailUrl: "", titleIcon: "" };
}

async function setTicketPanelText(guildId, messageId, title, description, imageUrl = "", footer = "", thumbnailUrl = "", titleIcon = "", footerIconUrl = "", openMessage = "") {
  const config = await getGuildTicketConfig(guildId);
  return setGuildTicketConfig(guildId, {
    ticketPanelText: {
      ...(config?.ticketPanelText ?? {}),
      [messageId]: { title: String(title ?? ""), description: String(description ?? ""), imageUrl: String(imageUrl ?? ""), footer: String(footer ?? ""), openMessage: String(openMessage ?? ""), footerIconUrl: String(footerIconUrl ?? ""), thumbnailUrl: String(thumbnailUrl ?? ""), titleIcon: String(titleIcon ?? "") },
    },
  });
}

async function removeTicketMessageData(guildId, messageId) {
  const config = await getGuildTicketConfig(guildId);
  const tracked = [config?.ticketMessageAdminRoleIds, config?.ticketMessageUseRoles, config?.ticketChoices, config?.ticketPanelText]
    .some((map) => Object.prototype.hasOwnProperty.call(map ?? {}, messageId));
  if (!tracked) return config;
  const remove = (map) => {
    const next = { ...(map ?? {}) };
    delete next[messageId];
    return next;
  };
  return setGuildTicketConfig(guildId, {
    ticketMessageAdminRoleIds: remove(config?.ticketMessageAdminRoleIds),
    ticketMessageUseRoles: remove(config?.ticketMessageUseRoles),
    ticketChoices: remove(config?.ticketChoices),
    ticketPanelText: remove(config?.ticketPanelText),
  });
}

async function setGuildTicketStage2Choice(guildId, choice) {
  return setGuildTicketConfig(guildId, { stage2Choice: choice ?? null });
}

module.exports = {
  getGuildTicketConfig,
  setGuildTicketConfig,
  getGuildTicketChannelId,
  getGuildTicketCategoryId,
  setGuildTicketChannelId,
  setGuildTicketCategoryId,
  getTicketMessageAdminRoleIds,
  setTicketMessageAdminRoleIds,
  getTicketMessageUseRoleIds,
  setTicketMessageUseRoleIds,
  getTicketMessageChoices,
  setTicketMessageChoices,
  getTicketPanelText,
  setTicketPanelText,
  removeTicketMessageData,
  setGuildTicketStage2Choice,
};
