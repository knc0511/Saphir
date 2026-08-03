const { SlashCommandBuilder } = require("discord.js");

const commandData = new SlashCommandBuilder()
  .setName("티켓패널설정")
  .setDescription("등록된 티켓 생성 메시지를 선택합니다.");

module.exports = { commandData };
