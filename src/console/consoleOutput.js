let boxen = null;
let Table = null;

try {
  const boxenModule = require("boxen");
  const tableModule = require("cli-table3");

  boxen = boxenModule.default || boxenModule;
  Table = tableModule.default || tableModule;
} catch (_error) {
  boxen = null;
  Table = null;
}

function getTime() {
  return new Date().toLocaleTimeString("ko-KR", { hour12: false });
}

function getTerminalWidth() {
  return Math.min(process.stdout.columns || 80, 90);
}

function createBorderChars() {
  return {
    top: "\u2500",
    "top-mid": "\u252c",
    "top-left": "\u250c",
    "top-right": "\u2510",
    bottom: "\u2500",
    "bottom-mid": "\u2534",
    "bottom-left": "\u2514",
    "bottom-right": "\u2518",
    left: "\u2502",
    "left-mid": "\u251c",
    mid: "\u2500",
    "mid-mid": "\u253c",
    right: "\u2502",
    "right-mid": "\u2524",
    middle: "\u2502",
  };
}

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

function renderDashboard({
  botName,
  botTag,
  presenceStatus = "offline",
  presenceActivityName = null,
  presenceActivityType = null,
  commands = [],
  environment = "development",
  version = "1.0.0",
}) {
  const commandNames = Array.isArray(commands) ? commands : commands?.names ?? [];
  const width = getTerminalWidth();
  const shouldClearConsole = process.env.RAILRA_CLEAR_CONSOLE === "1";
  const panelWidth = width;

  if (shouldClearConsole) {
    console.clear();
  }

  const header = ["RAILRA CONSOLE", "Discord Bot Runtime"].join("\n");

  if (boxen) {
    console.log(
      boxen(header, {
        width,
        padding: 1,
        borderStyle: "double",
        borderColor: "cyan",
        textAlignment: "center",
      }),
    );
  } else {
    console.log(header);
  }

  if (Table) {
    const statusContentWidth = width - 3;
    const commandContentWidth = width - 4;
    const statusTable = new Table({
      colWidths: [18, statusContentWidth - 18],
      chars: createBorderChars(),
      style: {
        head: [],
        border: ["gray"],
        compact: true,
      },
    });

    statusTable.push(
      ["STATUS", `\u25cf ONLINE  [${getTime()}]`],
      ["CLIENT", botName],
      ["ACCOUNT", botTag],
      ["BOT STATUS", presenceStatus],
      [
        "ACTIVITY",
        presenceActivityName
          ? `${presenceActivityType || "unknown"} / ${presenceActivityName}`
          : "-",
      ],
      ["ENVIRONMENT", environment],
      ["VERSION", `v${version}`],
    );

    console.log(statusTable.toString());
    console.log();

    const commandTable = new Table({
      head: ["#", "COMMAND", "STATUS"],
      colWidths: [6, commandContentWidth - 24, 18],
      chars: createBorderChars(),
      style: {
        head: [],
        border: ["gray"],
        compact: true,
      },
    });

    commandNames.forEach((command, index) => {
      commandTable.push([String(index + 1).padStart(2, "0"), `/${command}`, "\u2713 REGISTERED"]);
    });

    console.log(" COMMAND REGISTRY");
    console.log(commandTable.toString());
    console.log();
  } else {
    console.log("STATUS");
    console.log(`CLIENT: ${botName}`);
    console.log(`ACCOUNT: ${botTag}`);
    console.log(`BOT STATUS: ${presenceStatus}`);
    console.log(
      `ACTIVITY: ${presenceActivityName ? `${presenceActivityType || "unknown"} / ${presenceActivityName}` : "-"}`,
    );
    console.log(`ENVIRONMENT: ${environment}`);
    console.log(`VERSION: v${version}`);
    console.log("");
    console.log("COMMAND REGISTRY");
    commandNames.forEach((command, index) => {
      console.log(`${String(index + 1).padStart(2, "0")} /${command} REGISTERED`);
    });
    console.log("");
  }

  const footer = [
    "\u2713 \ub85c\uadf8\uc778 \uc644\ub8cc",
    `\u2713 \uba85\ub839\uc5b4 ${commandNames.length}\uac1c \ub4f1\ub85d`,
    `ACCOUNT ${botTag}`,
    `Started at ${getTime()}`,
  ].join("   ");

  if (boxen) {
    console.log(
      boxen(footer, {
        width: panelWidth,
        padding: {
          top: 0,
          bottom: 0,
          left: 1,
          right: 1,
        },
        borderStyle: "round",
        borderColor: "green",
        textAlignment: "center",
      }),
    );
  } else {
    console.log(footer);
  }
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
  renderDashboard,
};
