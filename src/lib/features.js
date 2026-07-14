const registerVoiceJoinLog = require("../voiceLog/voiceJoinLog");
const registerVoiceLeaveLog = require("../voiceLog/voiceLeaveLog");
const registerVoiceMoveLog = require("../voiceLog/voiceMoveLog");
const registerVoiceTempCreateLog = require("../voiceTemp/voiceTempCreate");
const registerVoiceTempDeleteLog = require("../voiceTemp/voiceTempDelete");
const registerVoiceTempLog = require("../voiceTemp/voiceTempLog");
const registerMessageDeleteLog = require("../message/messageDeleteLog");
const registerMessageEditLog = require("../message/messageEditLog");
const registerReactionAddLog = require("../reaction/reactionAddLog");
const registerReactionRemoveLog = require("../reaction/reactionRemoveLog");

function registerFeatureHandlers(client) {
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

module.exports = { registerFeatureHandlers };
