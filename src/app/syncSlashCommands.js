process.env.SAPHIR_ROOT_DIR = process.env.SAPHIR_ROOT_DIR ?? require("node:path").join(__dirname, "..", "..");

require("dotenv").config({ quiet: true });

const { createSaphirClient } = require("./createClient");
const { syncSlashCommands } = require("./commandRegistry");

async function main() {
  if (!process.env.TOKEN) {
    throw new Error(".env 파일에 TOKEN을 설정하세요.");
  }

  const client = createSaphirClient();
  client.once("ready", async () => {
    try {
      const result = await syncSlashCommands(client, { force: true, autoSync: true });
      console.log(
        result.synced
          ? `slash commands synced: ${result.names.join(", ")}`
          : `slash commands unchanged: ${result.reason}`,
      );
    } finally {
      client.destroy();
    }
  });

  await client.login(process.env.TOKEN);
}

main().catch((error) => {
  console.error("slash command sync failed:", error);
  process.exitCode = 1;
});
