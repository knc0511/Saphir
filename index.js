require("dotenv").config();

const { ActivityType, Client, Events, GatewayIntentBits, Partials } = require("discord.js");
const registerVoiceJoinLog = require("./voiceLog/voiceJoinLog");
const registerVoiceLeaveLog = require("./voiceLog/voiceLeaveLog");
const registerVoiceMoveLog = require("./voiceLog/voiceMoveLog");
const registerVoiceTempCreateLog = require("./voiceTemp/voiceTempCreate");
const registerVoiceTempDeleteLog = require("./voiceTemp/voiceTempDelete");
const registerVoiceTempLog = require("./voiceTemp/voiceTempLog");
const registerMessageDeleteLog = require("./message/messageDeleteLog");
const registerMessageEditLog = require("./message/messageEditLog");
const registerReactionAddLog = require("./reaction/reactionAddLog");
const registerReactionRemoveLog = require("./reaction/reactionRemoveLog");
const { commandData: logSettingCommandData, handleLogSetting, handleLogSettingComponent } = require("./settings/logsetting");
const { commandData: voiceTempCommandData, handleVoiceTempSetting, handleVoiceTempSettingComponent } = require("./settings/voiceTempSetting");

if (!process.env.TOKEN) {
  throw new Error(".env 파일에 TOKEN을 설정하세요.");
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildMessageReactions, GatewayIntentBits.MessageContent],
  partials: [Partials.Message, Partials.Channel, Partials.GuildMember, Partials.Reaction],
});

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

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`RailRa에 로그인했습니다. ${readyClient.user.tag}`);

  readyClient.user.setPresence({
    status: "idle",
    activities: [
      {
        name: "아무생각이 없는듯 하다",
        type: ActivityType.Watching,
      },
    ],
  });

  try {
    await readyClient.application.commands.set([logSettingCommandData.toJSON(), voiceTempCommandData.toJSON()]);
    console.log("logsetting 명령어를 등록했습니다.");
    console.log("voicetemp 명령어를 등록했습니다.");
  } catch (error) {
    console.error("설정 명령어 등록 실패:", error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "로그설정") {
        await handleLogSetting(interaction);
        return;
      }

      if (interaction.commandName === "임시통화방설정") {
        await handleVoiceTempSetting(interaction);
        return;
      }
    }

    if (interaction.isStringSelectMenu() || interaction.isButton()) {
      if (interaction.customId.startsWith("logsetting_")) {
        await handleLogSettingComponent(interaction);
        return;
      }

      if (interaction.customId.startsWith("voicetemp_")) {
        await handleVoiceTempSettingComponent(interaction);
        return;
      }
    }
  } catch (error) {
    console.error("설정 처리 실패:", error);
    if (interaction.replied || interaction.deferred) return;
    await interaction.reply({ content: "설정 처리에 실패했어요.", ephemeral: true });
  }
});

client.login(process.env.TOKEN);

