const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");

const storage = require("../src/infrastructure/storage");
const voiceTemp = require("../src/commands/voiceTempSettingHandler");
const messageEditLog = require("../src/logging/messageEditLog");
const tempDump = require("../src/tempvoicechannel/TempDumpService");

test("normalizeGuildSettings maps legacy fields and defaults", () => {
  const settings = storage.normalizeGuildSettings({
    LOG_CHANNEL_ID: "legacy-log",
    VOICE_JOIN_ENABLED: true,
    MESSAGE_LOG_ENABLED: true,
    SELECTED_LOG_TYPE: "temp_dump",
  });

  assert.equal(settings.VOICE_LOG_CHANNEL_ID, "legacy-log");
  assert.equal(settings.VOICE_LOG_ENABLED, true);
  assert.equal(settings.MESSAGE_DELETE_LOG_ENABLED, true);
  assert.equal(settings.SELECTED_LOG_TYPE, "temp_voice");
});

test("normalizeGuildState returns safe defaults", () => {
  const state = voiceTemp.normalizeGuildState({
    triggers: null,
    tempChannels: [],
    numberReservations: undefined,
  });

  assert.deepEqual(state, {
    triggers: {},
    tempChannels: {},
    numberReservations: {},
  });
});

test("temp channel predicates recognize trigger and created channels", () => {
  const settings = {
    triggers: {
      "123": { enabled: true },
    },
    tempChannels: {
      "456": { disabled: false },
    },
  };

  assert.equal(voiceTemp.isTempTriggerChannel(settings, "123"), true);
  assert.equal(voiceTemp.isTempTriggerChannel(settings, "999"), false);
  assert.equal(voiceTemp.isCreatedTempChannel(settings, "456"), true);
  assert.equal(voiceTemp.isCreatedTempChannel(settings, "999"), false);
});

test("message content escapes markdown and truncates long values", () => {
  assert.equal(messageEditLog.escapeMarkdownText("a`b~c|d\ne"), "aˋb〜c｜d e");

  const longText = "x".repeat(501);
  const truncated = messageEditLog.formatMessageContent(longText);
  assert.equal(truncated.length, 500);
  assert.equal(truncated.endsWith("…"), true);
});

test("atomic writes remove invalid temp files on validation failure", async () => {
  const originalWriteFile = fs.writeFile;
  const originalStat = fs.stat;
  const originalRm = fs.rm;
  let rmCalls = 0;
  let writeCalls = 0;

  fs.writeFile = async () => { writeCalls += 1; };
  fs.stat = async () => ({ isFile: () => false, size: 0 });
  fs.rm = async () => { rmCalls += 1; };

  await assert.rejects(
    () => storage.__test__.atomicWriteFile(path.join(os.tmpdir(), "storage-test.json"), "{}"),
  );
  await assert.rejects(
    () => voiceTemp.__test__.atomicWriteData({ guilds: {} }),
  );

  assert.equal(writeCalls > 0, true);
  assert.equal(rmCalls >= 2, true);

  fs.writeFile = originalWriteFile;
  fs.stat = originalStat;
  fs.rm = originalRm;
});

test("temp dump uploads downloaded attachments before marking completed", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-attachments-"));
  const dumpDir = path.join(root, "dumps");
  const channelId = "attachment-channel";
  const states = [];
  const events = [];
  let capturedDumpText = "";
  const messages = new Map([
    ["message-1", {
      id: "message-1",
      createdTimestamp: 1,
      author: { tag: "user", id: "user-id" },
      content: "file attached",
      attachments: new Map([
        ["attachment-1", {
          id: "attachment-1",
          name: "drive filenames.txt",
          url: "https://cdn.example/drive_filenames.txt",
          contentType: "text/plain",
          size: 5,
        }],
      ]),
      embeds: [],
    }],
  ]);
  messages.last = () => messages.values().next().value;
  const logChannel = {
    isTextBased: () => true,
    send: async (payload) => {
      if (payload.files?.length === 1 && payload.files[0].name === `${channelId}.txt`) {
        capturedDumpText = await fs.readFile(payload.files[0].attachment, "utf8");
        events.push("dump-text-uploaded");
        return;
      }
      if (payload.files?.length === 1 && payload.files[0].name === "message-1_1_drive_filenames.txt") {
        events.push("attachment-uploaded");
      }
    },
  };
  const sourceChannel = {
    name: "temp",
    isTextBased: () => true,
    messages: {
      fetch: async () => messages,
    },
    guild: {},
  };

  try {
    const result = await tempDump.dumpTempChannel(
      {
        channels: {
          fetch: async (id) => (id === "log-channel" ? logChannel : sourceChannel),
        },
      },
      "guild",
      channelId,
      {},
      {
        dumpDir,
        downloadAttachment: async () => {
          events.push("attachment-downloaded");
          return Buffer.from("hello");
        },
        getGuildSettings: async () => ({
          TEMP_CHANNEL_DUMP_ENABLED: true,
          TEMP_CHANNEL_DUMP_CHANNEL_ID: "log-channel",
        }),
        getVoiceTempSettings: async () => ({ tempChannels: {} }),
        setTempDumpState: async (_guildId, _channelId, state) => {
          states.push(state);
          events.push(`state:${state}`);
        },
      },
    );

    assert.deepEqual(result, { skipped: false, path: tempDump.dumpPath(channelId, dumpDir) });
    assert.deepEqual(states, ["pending", "completed"]);
    assert.deepEqual(events, ["state:pending", "attachment-downloaded", "dump-text-uploaded", "attachment-uploaded", "state:completed"]);
    assert.match(capturedDumpText, /original: drive filenames\.txt/);
    assert.match(capturedDumpText, /saved: message-1_1_drive_filenames\.txt/);
    assert.match(capturedDumpText, /status: downloaded/);
    await assert.rejects(() => fs.access(path.join(dumpDir, channelId)), (error) => error?.code === "ENOENT");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("temp dump fails before completion when attachment download fails", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-attachment-failure-"));
  const dumpDir = path.join(root, "dumps");
  const states = [];
  const messages = new Map([
    ["message-1", {
      id: "message-1",
      createdTimestamp: 1,
      author: { tag: "user", id: "user-id" },
      content: "",
      attachments: new Map([
        ["attachment-1", { id: "attachment-1", name: "bad.txt", url: "https://cdn.example/bad.txt" }],
      ]),
      embeds: [],
    }],
  ]);
  messages.last = () => messages.values().next().value;
  const sourceChannel = {
    name: "temp",
    isTextBased: () => true,
    messages: { fetch: async () => messages },
    guild: {},
  };

  try {
    await assert.rejects(
      () => tempDump.dumpTempChannel(
        { channels: { fetch: async () => sourceChannel } },
        "guild",
        "failure-channel",
        {},
        {
          dumpDir,
          downloadAttachment: async () => { throw new Error("download failed"); },
          getGuildSettings: async () => ({
            TEMP_CHANNEL_DUMP_ENABLED: true,
            TEMP_CHANNEL_DUMP_CHANNEL_ID: "log-channel",
          }),
          getVoiceTempSettings: async () => ({ tempChannels: {} }),
          setTempDumpState: async (_guildId, _channelId, state) => { states.push(state); },
        },
      ),
      /download failed/,
    );

    assert.deepEqual(states, ["pending", "failed"]);
    await assert.rejects(() => fs.access(path.join(dumpDir, "failure-channel")), (error) => error?.code === "ENOENT");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
