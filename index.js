process.env.SAPHIR_ROOT_DIR = __dirname;

const runMode = process.env.npm_lifecycle_event === "dev" ? "development" : "production";
process.env.SAPHIR_RUN_MODE = runMode;
process.env.NODE_ENV = runMode;

require("dotenv").config({ quiet: true });

if (!process.env.TOKEN) {
  throw new Error(".env 파일에 TOKEN을 설정하세요.");
}

require("./src/app/bootstrap").startSaphir().catch((error) => {
  console.error("Saphir startup failed:", error);
  process.exitCode = 1;
});
