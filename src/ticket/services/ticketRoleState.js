const pendingRolesByGuild = new Map();
const pendingUseRolesByGuild = new Map();
const roleModeByGuild = new Map();
function getRoleMode(guildId) { return roleModeByGuild.get(guildId) ?? "admin"; }
function setRoleMode(guildId, mode) { roleModeByGuild.set(guildId, mode === "use" ? "use" : "admin"); }

function getPendingRoleIds(guildId) {
  return pendingRolesByGuild.get(guildId) ?? [];
}

function setPendingRoleIds(guildId, roleIds) {
  pendingRolesByGuild.set(guildId, Array.isArray(roleIds) ? [...roleIds] : []);
}

function getPendingUseRoleIds(guildId) {
  return pendingUseRolesByGuild.get(guildId) ?? [];
}

function setPendingUseRoleIds(guildId, roleIds) {
  pendingUseRolesByGuild.set(guildId, Array.isArray(roleIds) ? [...roleIds] : []);
}

module.exports = { getPendingRoleIds, setPendingRoleIds, getPendingUseRoleIds, setPendingUseRoleIds, getRoleMode, setRoleMode };
