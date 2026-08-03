const { SlashCommandBuilder } = require("discord.js");
const { buildTicketPanel } = require("../ticket/presenters/ticketView");

const commandData = new SlashCommandBuilder()
  .setName("티켓활성화")
  .setDescription("티켓 생성 패널을 현재 채널에 보냅니다.");

async function execute(interaction) {
  await interaction.editReply(buildTicketPanel(interaction.guild, 2, "admin", "admin"));
}

module.exports = { commandData, execute };
