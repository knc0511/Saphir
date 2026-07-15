process.env.RAILRA_ROOT_DIR = __dirname;
require("dotenv").config();

if (!process.env.TOKEN) {
  throw new Error(".env 파일에 TOKEN을 설정하세요.");
}

require("./src/app/bootstrap").startRailRa();
