const registerVoiceJoinLog = require("../voice/voiceJoinLog");
const registerVoiceLeaveLog = require("../voice/voiceLeaveLog");
const registerVoiceMoveLog = require("../voice/voiceMoveLog");
const registerVoiceTempCreateLog = require("../voice/tempchannel/TempCreate");
const registerVoiceTempDeleteLog = require("../voice/tempchannel/TempDelete");
const registerVoiceTempLog = require("../voice/tempchannel/TempLog");
const registerMessageDeleteLog = require("../message/messageDeleteLog");
const registerMessageEditLog = require("../message/messageEditLog");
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
