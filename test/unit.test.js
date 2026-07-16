const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");

const storage = require("../src/infrastructure/storage");
const voiceTemp = require("../src/commands/voiceTempSettingHandler");
const messageEditLog = require("../src/logging/messageEditLog");
<<<<<<< HEAD
const tempDump = require("../src/tempvoicechannel/TempDumpService");
const { isTransientError, withRetry } = require("../src/utils/retryOperation");
=======
const voiceLog = require("../src/logging/voiceLog");
const reactionLog = require("../src/reaction/reactionLog");
const tempDump = require("../src/tempvoicechannel/TempDumpService");
const tempCleanup = require("../src/tempvoicechannel/TempCleanupService");
const { acknowledgeInteraction } = require("../src/app/interactionRouter");
const { createRailRaClient } = require("../src/app/createClient");
const { startDiscordRestWarmup, stopDiscordRestWarmup } = require("../src/app/restConnection");
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545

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

<<<<<<< HEAD
test("retry helper treats AbortError as transient and cools down before retry", async () => {
  let calls = 0;
  const cooldowns = [];

  const result = await withRetry(
    async () => {
      calls += 1;
      if (calls === 1) {
        throw new DOMException("This operation was aborted", "AbortError");
      }
      return "ok";
    },
    {
      attempts: 2,
      cooldownMs: 25,
      sleep: async (ms, context) => { cooldowns.push({ ms, attempt: context.attempt }); },
    },
  );

  assert.equal(isTransientError(new DOMException("This operation was aborted", "AbortError")), true);
  assert.equal(result, "ok");
  assert.equal(calls, 2);
  assert.deepEqual(cooldowns, [{ ms: 25, attempt: 1 }]);
});

test("temp dump uploads downloaded attachments before marking completed", async () => {
=======
test("legacy voice temp settings migrate once and preserve the legacy file", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-voice-temp-"));
  const legacyFile = path.join(root, "data", "voiceTempSettings.json");
  const dataFile = path.join(root, "data", "settings", "voiceTempSettings.json");
  const legacyData = {
    guilds: {
      guild: {
        triggers: { trigger: { enabled: true } },
        tempChannels: { temp: { ownerId: "owner", cleanupPending: true } },
        numberReservations: {},
      },
    },
  };
  const legacyContent = `${JSON.stringify(legacyData, null, 2)}\n`;

  try {
    await fs.mkdir(path.dirname(legacyFile), { recursive: true });
    await fs.writeFile(legacyFile, legacyContent, "utf8");

    assert.deepEqual(await voiceTemp.__test__.loadDataFile(dataFile, legacyFile), legacyData);
    assert.deepEqual(JSON.parse(await fs.readFile(dataFile, "utf8")), legacyData);
    assert.equal(await fs.readFile(legacyFile, "utf8"), legacyContent);

    await fs.writeFile(legacyFile, `${JSON.stringify({ guilds: { stale: {} } })}\n`, "utf8");
    assert.deepEqual(await voiceTemp.__test__.loadDataFile(dataFile, legacyFile), legacyData);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("invalid current voice temp settings do not fall back to legacy data", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-voice-temp-invalid-"));
  const legacyFile = path.join(root, "data", "voiceTempSettings.json");
  const dataFile = path.join(root, "data", "settings", "voiceTempSettings.json");

  try {
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    await fs.writeFile(dataFile, "{invalid", "utf8");
    await fs.writeFile(legacyFile, JSON.stringify({ guilds: { legacy: {} } }), "utf8");

    await assert.rejects(() => voiceTemp.__test__.loadDataFile(dataFile, legacyFile), SyntaxError);
    assert.equal(await fs.readFile(dataFile, "utf8"), "{invalid");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("voice temp migration propagates atomic write failures", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-voice-temp-write-failure-"));
  const legacyFile = path.join(root, "data", "voiceTempSettings.json");
  const dataFile = path.join(root, "data", "settings", "voiceTempSettings.json");
  const originalRename = fs.rename;

  try {
    await fs.mkdir(path.dirname(legacyFile), { recursive: true });
    await fs.writeFile(legacyFile, JSON.stringify({ guilds: { legacy: {} } }), "utf8");
    fs.rename = async () => {
      const error = new Error("rename failed");
      error.code = "ENOENT";
      throw error;
    };

    await assert.rejects(
      () => voiceTemp.__test__.loadDataFile(dataFile, legacyFile),
      (error) => error?.code === "ENOENT",
    );
    await assert.rejects(() => fs.access(dataFile), (error) => error?.code === "ENOENT");

    const settingsFiles = await fs.readdir(path.dirname(dataFile));
    assert.deepEqual(settingsFiles, []);
  } finally {
    fs.rename = originalRename;
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("voice logs preserve event order while an earlier send is delayed", async () => {
  const sent = [];
  const dependencies = {
    getGuildSettings: async () => ({
      VOICE_LOG_ENABLED: true,
      VOICE_LOG_CHANNEL_ID: "log-channel",
    }),
    sendLog: async (_client, _channelId, payload) => {
      const channelBlock = payload.components[0].components.find((component) =>
        component.content?.includes("**입장한 통화방**"),
      );
      const eventId = channelBlock.content.includes("<#first>") ? "first" : "second";
      if (eventId === "first") {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      sent.push(eventId);
    },
  };
  const createJoinStates = (channelId, userId) => [
    { guild: { id: "guild" }, channelId: null, member: { user: { id: userId } } },
    {
      guild: { id: "guild" },
      channelId,
      channel: { name: channelId },
      member: { user: { id: userId } },
    },
  ];
  const [firstOld, firstNew] = createJoinStates("first", "user-1");
  const [secondOld, secondNew] = createJoinStates("second", "user-2");

  await Promise.all([
    voiceLog.__test__.handleVoiceStateUpdate({}, firstOld, firstNew, dependencies),
    voiceLog.__test__.handleVoiceStateUpdate({}, secondOld, secondNew, dependencies),
  ]);

  assert.deepEqual(sent, ["first", "second"]);
});

test("reaction removal labels the user who removed the reaction", () => {
  assert.equal(reactionLog.__test__.getReactionActorLabel("추가된"), "반응을 단 유저");
  assert.equal(reactionLog.__test__.getReactionActorLabel("제거된"), "반응을 뺀 유저");
});

test("chat input interactions are acknowledged with an ephemeral defer", async () => {
  let deferOptions;
  const interaction = {
    replied: false,
    deferred: false,
    isChatInputCommand: () => true,
    deferReply: async (options) => { deferOptions = options; },
  };

  assert.equal(await acknowledgeInteraction(interaction), true);
  assert.equal(deferOptions.flags != null, true);
});

test("component interactions are acknowledged before handler work", async () => {
  let deferred = false;
  const interaction = {
    replied: false,
    deferred: false,
    isChatInputCommand: () => false,
    deferUpdate: async () => { deferred = true; },
  };

  assert.equal(await acknowledgeInteraction(interaction), true);
  assert.equal(deferred, true);
});

test("expired interactions stop routing without throwing", async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  const interaction = {
    id: "expired",
    createdTimestamp: Date.now() - 4000,
    replied: false,
    deferred: false,
    isChatInputCommand: () => true,
    deferReply: async () => {
      const error = new Error("Unknown interaction");
      error.code = 10062;
      throw error;
    },
  };

  try {
    assert.equal(await acknowledgeInteraction(interaction), false);
  } finally {
    console.warn = originalWarn;
  }
});

test("railra client uses a reusable REST dispatcher", () => {
  const client = createRailRaClient();

  try {
    assert.equal(typeof client.options.rest.agent?.dispatch, "function");
  } finally {
    client.destroy();
  }
});

test("discord REST warmup reuses one timer per client", async () => {
  let calls = 0;
  const client = {
    rest: {
      get: async () => { calls += 1; },
    },
  };

  const firstTimer = startDiscordRestWarmup(client, { intervalMs: 60_000, logger: () => {} });
  const secondTimer = startDiscordRestWarmup(client, { intervalMs: 60_000, logger: () => {} });

  try {
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(firstTimer, secondTimer);
    assert.equal(calls, 1);
  } finally {
    stopDiscordRestWarmup(client);
  }
});

test("temp dump skips extraction when dump logging is disabled", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-disabled-"));
  const dumpDir = path.join(root, "dumps");
  const channelId = "disabled-channel";
  const outputPath = tempDump.dumpPath(channelId, dumpDir);
  const temporaryPath = `${outputPath}.tmp`;
  let fetchCalls = 0;
  const states = [];

  try {
    await fs.mkdir(dumpDir, { recursive: true });
    await fs.writeFile(outputPath, "stale", "utf8");
    await fs.writeFile(temporaryPath, "stale", "utf8");

    const result = await tempDump.dumpTempChannel(
      {
        channels: {
          fetch: async () => {
            fetchCalls += 1;
            throw new Error("channel should not be fetched");
          },
        },
      },
      "guild",
      channelId,
      {},
      {
        dumpDir,
        getGuildSettings: async () => ({
          TEMP_CHANNEL_DUMP_ENABLED: false,
          TEMP_CHANNEL_DUMP_CHANNEL_ID: "log-channel",
        }),
        setTempDumpState: async (_guildId, _channelId, state) => { states.push(state); },
      },
    );

    assert.deepEqual(result, {
      skipped: true,
      reason: tempDump.__test__.DUMP_SKIP_REASON_NOT_CONFIGURED,
    });
    assert.equal(fetchCalls, 0);
    assert.deepEqual(states, []);
    await assert.rejects(() => fs.access(outputPath), (error) => error?.code === "ENOENT");
    await assert.rejects(() => fs.access(temporaryPath), (error) => error?.code === "ENOENT");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("temp dump skips extraction when dump channel is not configured", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-missing-channel-"));
  let fetchCalls = 0;

  try {
    const result = await tempDump.dumpTempChannel(
      {
        channels: {
          fetch: async () => {
            fetchCalls += 1;
            throw new Error("channel should not be fetched");
          },
        },
      },
      "guild",
      "missing-channel",
      {},
      {
        dumpDir: path.join(root, "dumps"),
        getGuildSettings: async () => ({
          TEMP_CHANNEL_DUMP_ENABLED: true,
          TEMP_CHANNEL_DUMP_CHANNEL_ID: null,
        }),
      },
    );

    assert.equal(result.skipped, true);
    assert.equal(result.reason, tempDump.__test__.DUMP_SKIP_REASON_NOT_CONFIGURED);
    assert.equal(fetchCalls, 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("temp dump uploads configured dumps and removes the local file", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-upload-"));
  const dumpDir = path.join(root, "dumps");
  const channelId = "upload-channel";
  const states = [];
  const sent = [];
  const messages = new Map([
    ["message-1", {
      id: "message-1",
      createdTimestamp: 1,
      author: { tag: "user", id: "user-id" },
      content: "hello",
      attachments: new Map(),
      embeds: [],
    }],
  ]);
  messages.last = () => messages.values().next().value;
  const logChannel = {
    isTextBased: () => true,
    send: async (payload) => { sent.push(payload); },
  };
  const sourceChannel = {
    name: "temp",
    isTextBased: () => true,
    messages: {
      fetch: async () => messages,
    },
    guild: {
      members: {
        fetch: async () => ({ user: { tag: "owner", username: "owner" } }),
      },
    },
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
      { ownerId: "owner-id" },
      {
        dumpDir,
        getGuildSettings: async () => ({
          TEMP_CHANNEL_DUMP_ENABLED: true,
          TEMP_CHANNEL_DUMP_CHANNEL_ID: "log-channel",
        }),
        getVoiceTempSettings: async () => ({
          tempChannels: {
            [channelId]: { ownerId: "owner-id" },
          },
        }),
        setTempDumpState: async (_guildId, _channelId, state) => { states.push(state); },
      },
    );

    assert.deepEqual(result, { skipped: false, path: tempDump.dumpPath(channelId, dumpDir) });
    assert.deepEqual(states, ["pending", "completed"]);
    assert.equal(sent.length, 2);
    await assert.rejects(() => fs.access(result.path), (error) => error?.code === "ENOENT");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("temp dump downloads attachments, records metadata, and uploads files", async () => {
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-attachments-"));
  const dumpDir = path.join(root, "dumps");
  const channelId = "attachment-channel";
  const states = [];
<<<<<<< HEAD
  const events = [];
=======
  const sent = [];
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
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
<<<<<<< HEAD
          size: 5,
=======
          size: 12,
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
        }],
      ]),
      embeds: [],
    }],
  ]);
  messages.last = () => messages.values().next().value;
  const logChannel = {
    isTextBased: () => true,
    send: async (payload) => {
<<<<<<< HEAD
      if (payload.files?.length === 1 && payload.files[0].name === `${channelId}.txt`) {
        capturedDumpText = await fs.readFile(payload.files[0].attachment, "utf8");
        events.push("dump-text-uploaded");
        return;
      }
      if (payload.files?.length === 1 && payload.files[0].name === "message-1_1_drive_filenames.txt") {
        events.push("attachment-uploaded");
=======
      sent.push(payload);
      if (payload.files?.length === 1 && payload.files[0].name === `${channelId}.txt`) {
        capturedDumpText = await fs.readFile(payload.files[0].attachment, "utf8");
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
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
<<<<<<< HEAD
        downloadAttachment: async () => {
          events.push("attachment-downloaded");
          return Buffer.from("hello");
        },
=======
        downloadAttachment: async () => Buffer.from("hello"),
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
        getGuildSettings: async () => ({
          TEMP_CHANNEL_DUMP_ENABLED: true,
          TEMP_CHANNEL_DUMP_CHANNEL_ID: "log-channel",
        }),
        getVoiceTempSettings: async () => ({ tempChannels: {} }),
<<<<<<< HEAD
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
=======
        setTempDumpState: async (_guildId, _channelId, state) => { states.push(state); },
      },
    );

    assert.equal(result.skipped, false);
    assert.deepEqual(states, ["pending", "completed"]);
    assert.match(capturedDumpText, /original: drive filenames\.txt/);
    assert.match(capturedDumpText, /saved: message-1_1_drive_filenames\.txt/);
    assert.match(capturedDumpText, /contentType: text\/plain/);
    assert.match(capturedDumpText, /url: https:\/\/cdn\.example\/drive_filenames\.txt/);
    assert.match(capturedDumpText, /status: downloaded/);
    assert.equal(sent.length, 3);
    assert.equal(sent[2].files.length, 1);
    assert.equal(sent[2].files[0].name, "message-1_1_drive_filenames.txt");
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
    await assert.rejects(() => fs.access(path.join(dumpDir, channelId)), (error) => error?.code === "ENOENT");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

<<<<<<< HEAD
test("temp dump retries aborted Discord log sends", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-rest-retry-"));
  const dumpDir = path.join(root, "dumps");
  const channelId = "rest-retry-channel";
  const states = [];
  const cooldowns = [];
  let sendCalls = 0;
=======
test("temp dump uploads attachments in batches of ten", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-attachment-batches-"));
  const dumpDir = path.join(root, "dumps");
  const channelId = "batch-channel";
  const sent = [];
  const attachments = new Map(
    Array.from({ length: 11 }, (_value, index) => [
      `attachment-${index}`,
      {
        id: `attachment-${index}`,
        name: `file-${index}.txt`,
        url: `https://cdn.example/file-${index}.txt`,
        contentType: "text/plain",
        size: 1,
      },
    ]),
  );
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
  const messages = new Map([
    ["message-1", {
      id: "message-1",
      createdTimestamp: 1,
      author: { tag: "user", id: "user-id" },
<<<<<<< HEAD
      content: "hello",
      attachments: new Map(),
=======
      content: "many files",
      attachments,
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
      embeds: [],
    }],
  ]);
  messages.last = () => messages.values().next().value;
  const logChannel = {
    isTextBased: () => true,
<<<<<<< HEAD
    send: async () => {
      sendCalls += 1;
      if (sendCalls === 1) throw new DOMException("This operation was aborted", "AbortError");
    },
=======
    send: async (payload) => { sent.push(payload); },
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
  };
  const sourceChannel = {
    name: "temp",
    isTextBased: () => true,
<<<<<<< HEAD
    messages: { fetch: async () => messages },
=======
    messages: {
      fetch: async () => messages,
    },
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
    guild: {},
  };

  try {
    await tempDump.dumpTempChannel(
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
<<<<<<< HEAD
=======
        downloadAttachment: async () => Buffer.from("x"),
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
        getGuildSettings: async () => ({
          TEMP_CHANNEL_DUMP_ENABLED: true,
          TEMP_CHANNEL_DUMP_CHANNEL_ID: "log-channel",
        }),
        getVoiceTempSettings: async () => ({ tempChannels: {} }),
<<<<<<< HEAD
        setTempDumpState: async (_guildId, _channelId, state) => { states.push(state); },
        restRetryAttempts: 2,
        restRetryCooldownMs: 50,
        restSleep: async (ms, context) => { cooldowns.push({ ms, attempt: context.attempt }); },
      },
    );

    assert.equal(sendCalls, 3);
    assert.deepEqual(cooldowns, [{ ms: 50, attempt: 1 }]);
    assert.deepEqual(states, ["pending", "completed"]);
=======
        setTempDumpState: async () => {},
      },
    );

    assert.equal(sent.length, 4);
    assert.equal(sent[2].files.length, 10);
    assert.equal(sent[3].files.length, 1);
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

<<<<<<< HEAD
test("temp dump fails before completion when attachment download fails", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-attachment-failure-"));
  const dumpDir = path.join(root, "dumps");
=======
test("temp dump fails and cleans attachment files when attachment download fails", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-attachment-failure-"));
  const dumpDir = path.join(root, "dumps");
  const channelId = "failure-channel";
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
  const states = [];
  const messages = new Map([
    ["message-1", {
      id: "message-1",
      createdTimestamp: 1,
      author: { tag: "user", id: "user-id" },
<<<<<<< HEAD
      content: "",
      attachments: new Map([
        ["attachment-1", { id: "attachment-1", name: "bad.txt", url: "https://cdn.example/bad.txt" }],
=======
      content: "bad file",
      attachments: new Map([
        ["attachment-1", {
          id: "attachment-1",
          name: "bad.txt",
          url: "https://cdn.example/bad.txt",
          contentType: "text/plain",
          size: 1,
        }],
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
      ]),
      embeds: [],
    }],
  ]);
  messages.last = () => messages.values().next().value;
  const sourceChannel = {
    name: "temp",
    isTextBased: () => true,
<<<<<<< HEAD
    messages: { fetch: async () => messages },
=======
    messages: {
      fetch: async () => messages,
    },
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
    guild: {},
  };

  try {
    await assert.rejects(
      () => tempDump.dumpTempChannel(
<<<<<<< HEAD
        { channels: { fetch: async () => sourceChannel } },
        "guild",
        "failure-channel",
=======
        {
          channels: {
            fetch: async () => sourceChannel,
          },
        },
        "guild",
        channelId,
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
        {},
        {
          dumpDir,
          downloadAttachment: async () => { throw new Error("download failed"); },
<<<<<<< HEAD
          downloadRetryAttempts: 2,
          downloadRetryCooldownMs: 0,
=======
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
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
<<<<<<< HEAD
    await assert.rejects(() => fs.access(path.join(dumpDir, "failure-channel")), (error) => error?.code === "ENOENT");
=======
    await assert.rejects(() => fs.access(path.join(dumpDir, channelId)), (error) => error?.code === "ENOENT");
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

<<<<<<< HEAD
test("attachment downloads retry with cooldown before succeeding", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-retry-"));
  const dumpDir = path.join(root, "dumps");
  const message = {
    id: "message-1",
    attachments: new Map([
      ["attachment-1", {
        id: "attachment-1",
        name: "retry.txt",
        url: "https://cdn.example/retry.txt",
      }],
    ]),
  };
  let attempts = 0;
  const cooldowns = [];

  try {
    const result = await tempDump.__test__.downloadMessageAttachments(
      [message],
      "retry-channel",
      dumpDir,
      fs,
      async () => {
        attempts += 1;
        if (attempts < 3) throw new Error(`temporary failure ${attempts}`);
        return "ok";
      },
      {
        attempts: 3,
        cooldownMs: 25,
        sleep: async (ms, context) => { cooldowns.push({ ms, attempt: context.attempt }); },
      },
    );

    assert.equal(attempts, 3);
    assert.deepEqual(cooldowns, [{ ms: 25, attempt: 1 }, { ms: 25, attempt: 2 }]);
    assert.equal(result.files.length, 1);
    assert.equal(result.files[0].storedName, "message-1_1_retry.txt");
    assert.equal(await fs.readFile(result.files[0].path, "utf8"), "ok");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("attachment downloads fail after retry budget is exhausted", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-retry-fail-"));
  const dumpDir = path.join(root, "dumps");
  const message = {
    id: "message-1",
    attachments: new Map([
      ["attachment-1", {
        id: "attachment-1",
        name: "fail.txt",
        url: "https://cdn.example/fail.txt",
      }],
    ]),
  };
  let attempts = 0;
  const cooldowns = [];

  try {
    await assert.rejects(
      () => tempDump.__test__.downloadMessageAttachments(
        [message],
        "retry-fail-channel",
        dumpDir,
        fs,
        async () => {
          attempts += 1;
          throw new Error("temporary failure");
        },
        {
          attempts: 2,
          cooldownMs: 10,
          sleep: async (ms, context) => { cooldowns.push({ ms, attempt: context.attempt }); },
        },
      ),
      /attachment download failed after 2 attempts/,
    );

    assert.equal(attempts, 2);
    assert.deepEqual(cooldowns, [{ ms: 10, attempt: 1 }]);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
=======
test("orphan sweep removes tracked channels that no longer exist", async () => {
  const removed = [];
  const failedState = [];
  const client = {
    channels: {
      fetch: async () => {
        const error = new Error("Unknown Channel");
        error.code = 10003;
        throw error;
      },
    },
  };

  const result = await tempCleanup.sweepTrackedTempChannels(client, {
    getTrackedTempChannels: async () => [{ guildId: "guild", channelId: "missing", channel: {} }],
    removeCreatedTempChannel: async (guildId, channelId) => { removed.push(`${guildId}:${channelId}`); },
    setTempCleanupState: async (...args) => { failedState.push(args); },
    withChannelLock: async (_key, operation) => operation(),
  });

  assert.deepEqual(result, { checked: 1, removed: 1, deleted: 0, retained: 0, failed: 0 });
  assert.deepEqual(removed, ["guild:missing"]);
  assert.deepEqual(failedState, []);
});

test("orphan sweep retains tracked channels with members", async () => {
  let deleted = false;
  let dumped = false;
  const client = {
    channels: {
      fetch: async () => ({
        guild: { id: "guild" },
        members: { size: 1 },
        delete: async () => { deleted = true; },
      }),
    },
  };

  const result = await tempCleanup.sweepTrackedTempChannels(client, {
    getTrackedTempChannels: async () => [{ guildId: "guild", channelId: "active", channel: {} }],
    dumpTempChannel: async () => { dumped = true; },
    withChannelLock: async (_key, operation) => operation(),
  });

  assert.deepEqual(result, { checked: 1, removed: 0, deleted: 0, retained: 1, failed: 0 });
  assert.equal(deleted, false);
  assert.equal(dumped, false);
});

test("orphan sweep dumps and deletes empty tracked channels", async () => {
  const states = [];
  const removed = [];
  let deleted = false;
  let dumped = false;
  const emptyChannel = {
    name: "empty",
    guild: { id: "guild" },
    members: { size: 0 },
    delete: async () => { deleted = true; },
  };
  const client = {
    channels: {
      fetch: async () => emptyChannel,
    },
  };

  const result = await tempCleanup.sweepTrackedTempChannels(client, {
    getTrackedTempChannels: async () => [{
      guildId: "guild",
      channelId: "empty",
      channel: { number: "490", ownerId: "owner", cleanupRetryCount: 0, dump: { state: "none" } },
    }],
    getVoiceTempSettings: async () => ({
      tempChannels: {
        empty: { number: "490", ownerId: "owner", dump: { state: "none" } },
      },
    }),
    dumpTempChannel: async () => { dumped = true; return { skipped: true, reason: "dump_log_channel_not_configured" }; },
    removeCreatedTempChannel: async (guildId, channelId) => { removed.push(`${guildId}:${channelId}`); },
    setTempCleanupState: async (_guildId, _channelId, patch) => { states.push(patch.cleanupState); },
    withChannelLock: async (_key, operation) => operation(),
  });

  assert.deepEqual(result, { checked: 1, removed: 0, deleted: 1, retained: 0, failed: 0 });
  assert.equal(dumped, true);
  assert.equal(deleted, true);
  assert.deepEqual(removed, ["guild:empty"]);
  assert.deepEqual(states, ["pending"]);
});

test("orphan sweep keeps empty channels when dumping fails", async () => {
  const states = [];
  let deleted = false;
  let removed = false;
  const emptyChannel = {
    name: "empty",
    guild: { id: "guild" },
    members: { size: 0 },
    delete: async () => { deleted = true; },
  };
  const client = {
    channels: {
      fetch: async () => emptyChannel,
    },
  };

  const result = await tempCleanup.sweepTrackedTempChannels(client, {
    getTrackedTempChannels: async () => [{
      guildId: "guild",
      channelId: "empty",
      channel: { cleanupRetryCount: 0, dump: { state: "none" } },
    }],
    getVoiceTempSettings: async () => ({
      tempChannels: {
        empty: { dump: { state: "none" } },
      },
    }),
    dumpTempChannel: async () => { throw new Error("dump failed"); },
    removeCreatedTempChannel: async () => { removed = true; },
    setTempCleanupState: async (_guildId, _channelId, patch) => { states.push(patch.cleanupState); },
    withChannelLock: async (_key, operation) => operation(),
  });

  assert.deepEqual(result, { checked: 1, removed: 0, deleted: 0, retained: 0, failed: 1 });
  assert.equal(deleted, false);
  assert.equal(removed, false);
  assert.deepEqual(states, ["pending", "failed"]);
});

test("temp orphan monitor starts only one timer per client", () => {
  const client = {};
  const firstTimer = tempCleanup.startTempOrphanChannelMonitor(client, {
    intervalMs: 60_000,
    dependencies: {
      getTrackedTempChannels: async () => [],
      withChannelLock: async (_key, operation) => operation(),
    },
  });
  const secondTimer = tempCleanup.startTempOrphanChannelMonitor(client, {
    intervalMs: 60_000,
    dependencies: {
      getTrackedTempChannels: async () => [],
      withChannelLock: async (_key, operation) => operation(),
    },
  });

  try {
    assert.equal(firstTimer, secondTimer);
  } finally {
    assert.equal(tempCleanup.stopTempOrphanChannelMonitor(client), true);
>>>>>>> 3aef7d8e0ce500a5c29c7d799ad5e41ad05e1545
  }
});
