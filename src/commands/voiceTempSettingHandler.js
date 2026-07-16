const fs = require("fs/promises");
const path = require("path");
const { ButtonBuilder, ButtonStyle } = require("discord.js");
const { ComponentType, MessageFlags, SeparatorSpacingSize } = require("discord-api-types/v10");

const RAILRA_ROOT_DIR = process.env.RAILRA_ROOT_DIR ?? path.join(__dirname, "..", "..");
const DATA_FILE = path.join(RAILRA_ROOT_DIR, "data", "voiceTempSettings.json");
const DEFAULT_DATA = { guilds: {} };

let writeQueue = Promise.resolve();

function withWriteLock(operation) {
  const next = writeQueue.then(operation, operation);
  writeQueue = next.catch(() => {});
  return next;
}

async function readData() {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      guilds: typeof parsed.guilds === "object" && parsed.guilds ? parsed.guilds : {},
    };
  } catch {
    return { ...DEFAULT_DATA };
  }
}

async function writeData(data) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  await fs.writeFile(DATA_FILE, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

async function getVoiceTempSettings(guildId) {
  const data = await readData();
  data.guilds[guildId] ??= {
    VOICE_TEMP_CHANNELS: {},
    VOICE_TEMP_CREATED_CHANNEL_IDS: [],
    VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS: [],
    VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS: [],
  };
  data.guilds[guildId].VOICE_TEMP_CHANNELS ??= {};
  data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS ??= [];
  data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS ??= [];
  data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS ??= [];
  return data.guilds[guildId];
}

async function setVoiceTempChannel(guildId, channelId, enabled) {
  return withWriteLock(async () => {
    const data = await readData();
    data.guilds[guildId] ??= {
      VOICE_TEMP_CHANNELS: {},
      VOICE_TEMP_CREATED_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS: [],
    };
    data.guilds[guildId].VOICE_TEMP_CHANNELS ??= {};
    data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_CHANNELS[channelId] = Boolean(enabled);
    await writeData(data);
    return data.guilds[guildId];
  });
}

async function addCreatedTempChannel(guildId, channelId) {
  return withWriteLock(async () => {
    const data = await readData();
    data.guilds[guildId] ??= {
      VOICE_TEMP_CHANNELS: {},
      VOICE_TEMP_CREATED_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS: [],
    };
    data.guilds[guildId].VOICE_TEMP_CHANNELS ??= {};
    data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS ??= [];

    if (!data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS.includes(channelId)) {
      data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS.push(channelId);
      await writeData(data);
    }

    return data.guilds[guildId];
  });
}

async function removeCreatedTempChannel(guildId, channelId) {
  return withWriteLock(async () => {
    const data = await readData();
    data.guilds[guildId] ??= {
      VOICE_TEMP_CHANNELS: {},
      VOICE_TEMP_CREATED_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS: [],
    };
    data.guilds[guildId].VOICE_TEMP_CHANNELS ??= {};
    data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS ??= [];

    data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS = data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS.filter((id) => id !== channelId);
    await writeData(data);
    return data.guilds[guildId];
  });
}

async function addTempDumpPendingChannel(guildId, channelId) {
  return withWriteLock(async () => {
    const data = await readData();
    data.guilds[guildId] ??= {
      VOICE_TEMP_CHANNELS: {},
      VOICE_TEMP_CREATED_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS: [],
    };
    data.guilds[guildId].VOICE_TEMP_CHANNELS ??= {};
    data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS ??= [];

    if (!data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS.includes(channelId)) {
      data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS.push(channelId);
    }
    data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS = data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS.filter((id) => id !== channelId);
    await writeData(data);
    return data.guilds[guildId];
  });
}

async function removeTempDumpPendingChannel(guildId, channelId) {
  return withWriteLock(async () => {
    const data = await readData();
    data.guilds[guildId] ??= {
      VOICE_TEMP_CHANNELS: {},
      VOICE_TEMP_CREATED_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS: [],
    };
    data.guilds[guildId].VOICE_TEMP_CHANNELS ??= {};
    data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS ??= [];

    data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS = data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS.filter((id) => id !== channelId);
    await writeData(data);
    return data.guilds[guildId];
  });
}

async function markTempDumpCompletedChannel(guildId, channelId) {
  return withWriteLock(async () => {
    const data = await readData();
    data.guilds[guildId] ??= {
      VOICE_TEMP_CHANNELS: {},
      VOICE_TEMP_CREATED_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS: [],
      VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS: [],
    };
    data.guilds[guildId].VOICE_TEMP_CHANNELS ??= {};
    data.guilds[guildId].VOICE_TEMP_CREATED_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS ??= [];
    data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS ??= [];

    data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS = data.guilds[guildId].VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS.filter((id) => id !== channelId);
    if (!data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS.includes(channelId)) {
      data.guilds[guildId].VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS.push(channelId);
    }
    await writeData(data);
    return data.guilds[guildId];
  });
}

function isTempTriggerChannel(settings, channelId) {
  return Boolean(channelId && settings.VOICE_TEMP_CHANNELS?.[channelId]);
}

function isCreatedTempChannel(settings, channelId) {
  return Boolean(channelId && settings.VOICE_TEMP_CREATED_CHANNEL_IDS?.includes(channelId));
}

function isTempDumpPendingChannel(settings, channelId) {
  return Boolean(channelId && settings.VOICE_TEMP_DUMP_PENDING_CHANNEL_IDS?.includes(channelId));
}

function isTempDumpCompletedChannel(settings, channelId) {
  return Boolean(channelId && settings.VOICE_TEMP_DUMP_COMPLETED_CHANNEL_IDS?.includes(channelId));
}

function formatChannelMention(channelId) {
  return channelId ? `(<#${channelId}>)` : "(지정되지않음)";
}

function formatCurrentStatus(enabled) {
  return enabled ? "활성화" : "비활성화";
}

function formatTriggerList(settings) {
  const enabledChannels = Object.entries(settings.VOICE_TEMP_CHANNELS ?? {})
    .filter(([, enabled]) => Boolean(enabled))
    .map(([channelId]) => formatChannelMention(channelId));

  if (!enabledChannels.length) return "없음";
  return enabledChannels.map((channel) => `> ${channel}`).join("\n");
}

function formatCreatedChannelSummary(settings) {
  const createdChannels = settings.VOICE_TEMP_CREATED_CHANNEL_IDS ?? [];
  return `${createdChannels.length}개`;
}

function getContextChannelId(interaction, fallback = null) {
  const [, channelId] = String(interaction.customId ?? "").split(":");
  return channelId || fallback || interaction.channelId;
}

function buildPanel(settings, contextChannelId) {
  const enabled = Boolean(settings.VOICE_TEMP_CHANNELS?.[contextChannelId]);
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [
      {
        type: ComponentType.Container,
        accentColor: 0x5cff9d,
        components: [
          { type: ComponentType.TextDisplay, content: "## 임시통화방설정" },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          {
            type: ComponentType.TextDisplay,
            content: [
              `### 현재 설정된 채널: ${formatChannelMention(contextChannelId)}`,
              `선택 채널 상태: ${formatCurrentStatus(enabled)}`,
             `현재 생성된 임시통화방 수: ${formatCreatedChannelSummary(settings)}`,
              "",
              `활성화된 트리거 채널\n${formatTriggerList(settings)}`,
            ].join("\n"),
          },
          { type: ComponentType.Separator, divider: true, spacing: SeparatorSpacingSize.Small },
          {
            type: ComponentType.ActionRow,
            components: [
              new ButtonBuilder().setCustomId(`voicetemp_true:${contextChannelId}`).setLabel("활성화").setStyle(ButtonStyle.Success).toJSON(),
              new ButtonBuilder().setCustomId(`voicetemp_false:${contextChannelId}`).setLabel("비활성화").setStyle(ButtonStyle.Danger).toJSON(),
            ],
          },
        ],
      },
    ],
  };
}

async function registerVoiceTempSettingCommand(client) {
  if (!client.application) return;
  console.log("◇ voicetemp 명령어를 등록했습니다.");
}

async function handleVoiceTempSetting(interaction) {
  const current = await getVoiceTempSettings(interaction.guildId);
  const channelId = interaction.options.getChannel("채널")?.id ?? interaction.channelId;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.editReply(await buildPanel(current, channelId));
}

async function handleVoiceTempSettingComponent(interaction) {
  if (interaction.customId.startsWith("voicetemp_true") || interaction.customId.startsWith("voicetemp_false")) {
    const enabled = interaction.customId.startsWith("voicetemp_true");
    const contextChannelId = getContextChannelId(interaction);
    const updated = await setVoiceTempChannel(interaction.guildId, contextChannelId, enabled);
    await interaction.update(await buildPanel(updated, contextChannelId));
  }
}

module.exports = {
  registerVoiceTempSettingCommand,
  handleVoiceTempSetting,
  handleVoiceTempSettingComponent,
  getVoiceTempSettings,
  setVoiceTempChannel,
  addCreatedTempChannel,
  removeCreatedTempChannel,
  addTempDumpPendingChannel,
  removeTempDumpPendingChannel,
  markTempDumpCompletedChannel,
  isTempTriggerChannel,
  isCreatedTempChannel,
  isTempDumpPendingChannel,
  isTempDumpCompletedChannel,
};








