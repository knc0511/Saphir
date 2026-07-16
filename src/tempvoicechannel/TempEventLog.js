const { AttachmentBuilder } = require("discord.js");
const { getGuildSettings } = require("../infrastructure/storage");

async function getTempLogChannel(client, guildId) {
  const settings = await getGuildSettings(guildId);
  const channelId = settings?.TEMP_CHANNEL_DUMP_CHANNEL_ID ?? null;
  if (!channelId) return null;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased?.() || typeof channel.send !== "function") return null;
  return channel;
}

async function sendTempChannelDeleteFile(client, guildId, channelId, filePath) {
  const logChannel = await getTempLogChannel(client, guildId);
  if (!logChannel || !filePath) return;
  await logChannel.send({
    allowedMentions: { parse: [] },
    files: [new AttachmentBuilder(filePath, { name: `${channelId}.txt` })],
  });
}

module.exports = {
  sendTempChannelDeleteFile,
};
