const fs = require("node:fs/promises");
const path = require("node:path");

const COMMAND_DIR = path.join(process.env.SAPHIR_ROOT_DIR ?? path.join(__dirname, "..", ".."), "src", "commands");

async function loadCommandModules() {
  const files = await fs.readdir(COMMAND_DIR);
  const modules = [];

  for (const file of files) {
    if (!file.endsWith(".js")) continue;
    const commandModule = require(path.join(COMMAND_DIR, file));
    const data = commandModule.commandData ?? commandModule.data;

    if (data?.toJSON && typeof commandModule.execute === "function") {
      modules.push({
        name: data.name,
        data,
        execute: commandModule.execute,
      });
    }
  }

  return modules;
}

module.exports = { COMMAND_DIR, loadCommandModules };
