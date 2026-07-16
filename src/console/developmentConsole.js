function isDevelopmentMode() {
  return process.env.NODE_ENV === "development";
}

function formatActivity(presenceActivityName, presenceActivityType) {
  if (!presenceActivityName) return "-";
  return `${presenceActivityType || "unknown"} / ${presenceActivityName}`;
}

function emitDevelopmentLog(prefix, message) {
  console.log(`[${prefix}] ${message}`);
}

function logDevelopmentBoot(message) {
  emitDevelopmentLog("BOOT", message);
}

function logDevelopmentInfo(message) {
  emitDevelopmentLog("INFO", message);
}

function logDevelopmentDebug(message) {
  emitDevelopmentLog("DEBUG", message);
}

function logDevelopmentError(message, error) {
  const detail = error?.stack || error?.message || String(error);
  emitDevelopmentLog("ERROR", `${message} :: ${detail}`);
}

function logDevelopmentBootstrap({
  botName,
  botTag,
  botId,
  guildCount,
  presenceStatus = "offline",
  presenceActivityName = null,
  presenceActivityType = null,
  environment = "development",
  version = "1.0.0",
}) {
  const time = new Date().toLocaleTimeString("ko-KR", { hour12: false });

  logDevelopmentInfo(`status=${presenceStatus} time=${time}`);
  logDevelopmentInfo(`client=${botName} id=${botId}`);
  logDevelopmentInfo(`account=${botTag} guilds=${guildCount}`);
  logDevelopmentInfo(`activity=${formatActivity(presenceActivityName, presenceActivityType)}`);
  logDevelopmentInfo(`environment=${environment} version=v${version}`);
}

function logDevelopmentSlashCommands(commandNames = [], applicationId = null) {
  logDevelopmentBoot(`sync slash commands application=${applicationId || "-"}`);
  logDevelopmentInfo(`slash command count=${commandNames.length}`);
  commandNames.forEach((command) => {
    logDevelopmentDebug(`slash command ${command} registered`);
  });
  logDevelopmentBoot("slash command sync complete");
}

function summarizeInteraction(interaction) {
  if (!interaction) return "unknown interaction";

  if (interaction.isChatInputCommand?.()) {
    return [
      "chat_input",
      `name=${interaction.commandName}`,
      `user=${interaction.user?.tag || interaction.user?.id || "-"}`,
      `guild=${interaction.guildId || "-"}`,
      `channel=${interaction.channelId || "-"}`,
    ].join(" ");
  }

  if (interaction.isButton?.()) {
    return [
      "button",
      `customId=${interaction.customId}`,
      `user=${interaction.user?.tag || interaction.user?.id || "-"}`,
      `guild=${interaction.guildId || "-"}`,
      `channel=${interaction.channelId || "-"}`,
    ].join(" ");
  }

  if (interaction.isStringSelectMenu?.()) {
    return [
      "select_menu",
      `customId=${interaction.customId}`,
      `user=${interaction.user?.tag || interaction.user?.id || "-"}`,
      `guild=${interaction.guildId || "-"}`,
      `channel=${interaction.channelId || "-"}`,
    ].join(" ");
  }

  return [
    interaction.type || "interaction",
    `user=${interaction.user?.tag || interaction.user?.id || "-"}`,
    `guild=${interaction.guildId || "-"}`,
    `channel=${interaction.channelId || "-"}`,
  ].join(" ");
}

function logDevelopmentInteractionStart(interaction) {
  emitDevelopmentLog("BOOT", `interaction start ${summarizeInteraction(interaction)}`);
}

function logDevelopmentInteractionFinish(interaction, result) {
  emitDevelopmentLog("INFO", `interaction done ${summarizeInteraction(interaction)} result=${result}`);
}

function logDevelopmentInteractionError(interaction, error) {
  emitDevelopmentLog("ERROR", `interaction error ${summarizeInteraction(interaction)} :: ${error?.stack || error?.message || error}`);
}

module.exports = {
  isDevelopmentMode,
  logDevelopmentBoot,
  logDevelopmentInfo,
  logDevelopmentDebug,
  logDevelopmentError,
  logDevelopmentBootstrap,
  logDevelopmentSlashCommands,
  logDevelopmentInteractionStart,
  logDevelopmentInteractionFinish,
  logDevelopmentInteractionError,
};
