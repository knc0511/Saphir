const registerVoiceLog = require("../logging/voiceLog");
const registerVoiceTempCreateLog = require("../tempvoicechannel/TempCreate");
const registerVoiceTempDeleteLog = require("../tempvoicechannel/TempDelete");
const registerVoiceTempLog = require("../tempvoicechannel/TempLog");
const registerMessageDeleteLog = require("../logging/messageDeleteLog");
const registerMessageEditLog = require("../logging/messageEditLog");
const registerReactionAddLog = require("../reaction/reactionAddLog");
const registerReactionRemoveLog = require("../reaction/reactionRemoveLog");

function registerEventHandlers(client) {
  registerVoiceLog(client);
  registerVoiceTempCreateLog(client);
  registerVoiceTempDeleteLog(client);
  registerVoiceTempLog(client);
  registerMessageDeleteLog(client);
  registerMessageEditLog(client);
  registerReactionAddLog(client);
  registerReactionRemoveLog(client);
}

module.exports = { registerEventHandlers };
