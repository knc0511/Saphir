const {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");

const commandData = new SlashCommandBuilder()
  .setName("임시통화방설정")
  .setDescription("임시통화방설정 채널별 활성화를 설정합니다.")
  .addChannelOption((option) =>
    option
      .setName("channel")
      .setDescription("설정할 채널을 선택하세요.")
      .addChannelTypes(ChannelType.GuildVoice)
      .setRequired(true),
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

module.exports = { commandData };
