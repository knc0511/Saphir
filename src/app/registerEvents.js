const registerVoiceJoinLog = require("../logging/voiceJoinLog");
const registerVoiceLeaveLog = require("../logging/voiceLeaveLog");
const registerVoiceMoveLog = require("../logging/voiceMoveLog");
const registerVoiceTempCreateLog = require("../tempvoicechannel/TempCreate");
const registerVoiceTempDeleteLog = require("../tempvoicechannel/TempDelete");
const registerVoiceTempLog = require("../tempvoicechannel/TempLog");
const registerMessageDeleteLog = require("../logging/messageDeleteLog");
const registerMessageEditLog = require("../logging/messageEditLog");
const registerReactionAddLog = require("../reaction/reactionAddLog");
const registerReactionRemoveLog = require("../reaction/reactionRemoveLog");

function registerEventHandlers(client) {
  registerVoiceJoinLog(client);
  registerVoiceLeaveLog(client);
  registerVoiceMoveLog(client);
  registerVoiceTempCreateLog(client);
  registerVoiceTempDeleteLog(client);
  registerVoiceTempLog(client);
  registerMessageDeleteLog(client);
  registerMessageEditLog(client);
  registerReactionAddLog(client);
  registerReactionRemoveLog(client);
}

module.exports = { registerEventHandlers };
