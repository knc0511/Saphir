function isDevelopmentMode() {
  return process.env.NODE_ENV === "development";
}

function emitDevelopmentLog(prefix, message) {
  console.log(`[${prefix}] ${message}`);
}

function logDevelopmentDebug(message) {
  emitDevelopmentLog("DEBUG", message);
}

function logDevelopmentError(message, error) {
  const detail = error?.stack || error?.message || String(error);
  emitDevelopmentLog("ERROR", `${message} :: ${detail}`);
}

function logTaskSeparator() {
  console.log("--------------------------------------------------");
}

module.exports = {
  isDevelopmentMode,
  logDevelopmentDebug,
  logDevelopmentError,
  logTaskSeparator,
};
