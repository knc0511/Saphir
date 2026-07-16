let chalk = null;
let boxen = null;
let Table = null;

try {
  const chalkModule = require("chalk");
  const boxenModule = require("boxen");
  const tableModule = require("cli-table3");

  chalk = chalkModule.default || chalkModule;
  boxen = boxenModule.default || boxenModule;
  Table = tableModule.default || tableModule;
} catch (_error) {
  chalk = new Proxy(
    {},
    {
      get: () => (value) => String(value),
    },
  );
}

function isAutomationMessage(message) {
  if (!message) return true;
  if (message.author?.bot) return true;
  if (message.webhookId) return true;
  if (message.system) return true;
  return false;
}

function isAutomationVoiceState(member) {
  return Boolean(member?.user?.bot);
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
  const width = getTerminalWidth();
  const isDevelopment = process.env.NODE_ENV === "development";

  if (!isDevelopment) {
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
    const statusTable = new Table({
      colWidths: [18, width - 25],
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
      colWidths: [6, width - 28, 18],
      chars: createBorderChars(),
      style: {
        head: [],
        border: ["gray"],
        compact: true,
      },
    });

    commands.forEach((command, index) => {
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
    commands.forEach((command, index) => {
      console.log(`${String(index + 1).padStart(2, "0")} /${command} REGISTERED`);
    });
    console.log("");
  }

  const footer = [
    "\u2713 \ub85c\uadf8\uc778 \uc644\ub8cc",
    `\u2713 \uba85\ub839\uc5b4 ${commands.length}\uac1c \ub4f1\ub85d`,
    `ACCOUNT ${botTag}`,
    `Started at ${getTime()}`,
  ].join("   ");

  if (boxen) {
    console.log(
      boxen(footer, {
        width,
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
  isAutomationMessage,
  isAutomationVoiceState,
  renderDashboard,
};
