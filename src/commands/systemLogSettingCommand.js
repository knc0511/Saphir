const {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");

const commandData = new SlashCommandBuilder()
  .setName("시스템로그설정")
  .setDescription("시스템 로그 종류별 채널과 활성 여부를 설정합니다.")
  .addChannelOption((option) =>
    option
      .setName("채널")
      .setDescription("선택한 시스템 로그를 연결할 텍스트 채널을 선택하세요. 비우면 현재 채널을 사용합니다.")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(false),
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

module.exports = { commandData };
