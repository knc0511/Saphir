const registerVoiceLog = require("../logging/voiceLog");
const registerVoiceTempCreateLog = require("../tempvoicechannel/TempCreate");
const registerVoiceTempDeleteLog = require("../tempvoicechannel/TempDelete");
const registerTempEventLogger = require("../tempvoicechannel/TempEventLogger");
const registerMessageDeleteLog = require("../logging/messageDeleteLog");
const registerMessageEditLog = require("../logging/messageEditLog");
const registerReactionLog = require("../reaction/reactionLog");

function registerEventHandlers(client) {
  registerVoiceLog(client);
  registerVoiceTempCreateLog(client);
  registerVoiceTempDeleteLog(client);
  registerTempEventLogger(client);
  registerMessageDeleteLog(client);
  registerMessageEditLog(client);
  registerReactionLog(client);
}

module.exports = { registerEventHandlers };
