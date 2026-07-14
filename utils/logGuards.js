function isAutomationMessage(message) {
  if (!message) return true;
  if (message.author?.bot) return true;
  if (message.webhookId) return true;
  if (message.system) return true;
  return false;
}

function isAutomationVoiceState(member) {
  return Boolean(member?.user?.bot);
}

module.exports = {
  isAutomationMessage,
  isAutomationVoiceState,
};
