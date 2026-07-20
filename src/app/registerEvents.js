const registerVoiceLog = require("../logging/voiceLog");
const registerSystemMemberLog = require("../System/systemMemberLog");
const registerVoiceTempCreateLog = require("../tempvoicechannel/TempCreate");
const registerVoiceTempDeleteLog = require("../tempvoicechannel/TempDelete");
const registerTempEventLogger = require("../tempvoicechannel/TempEventLogger");
const registerMessageDeleteLog = require("../logging/messageDeleteLog");
const registerMessageEditLog = require("../logging/messageEditLog");
const registerReactionLog = require("../reaction/reactionLog");
const { isDevelopmentMode } = require("../console/consoleOutput");

function registerEventHandlers(client) {
  registerVoiceLog(client);
  registerSystemMemberLog(client);
  registerVoiceTempCreateLog(client);
  registerVoiceTempDeleteLog(client);
  registerMessageDeleteLog(client);
  registerMessageEditLog(client);
  registerReactionLog(client);

  if (isDevelopmentMode()) {
    registerTempEventLogger(client);
  }
}

module.exports = { registerEventHandlers };

