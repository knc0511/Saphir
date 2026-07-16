const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");

const storage = require("../src/infrastructure/storage");
const voiceTemp = require("../src/commands/voiceTempSettingHandler");
const messageEditLog = require("../src/logging/messageEditLog");
const tempDump = require("../src/tempvoicechannel/TempDumpService");
const { isTransientError, withRetry } = require("../src/utils/retryOperation");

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

test("temp dump retries aborted Discord log sends", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "railra-temp-dump-rest-retry-"));
  const dumpDir = path.join(root, "dumps");
  const channelId = "rest-retry-channel";
  const states = [];
  const cooldowns = [];
  let sendCalls = 0;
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
    send: async () => {
      sendCalls += 1;
      if (sendCalls === 1) throw new DOMException("This operation was aborted", "AbortError");
    },
  };
  const sourceChannel = {
    name: "temp",
    isTextBased: () => true,
    messages: { fetch: async () => messages },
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
        getGuildSettings: async () => ({
          TEMP_CHANNEL_DUMP_ENABLED: true,
          TEMP_CHANNEL_DUMP_CHANNEL_ID: "log-channel",
        }),
        getVoiceTempSettings: async () => ({ tempChannels: {} }),
        setTempDumpState: async (_guildId, _channelId, state) => { states.push(state); },
        restRetryAttempts: 2,
        restRetryCooldownMs: 50,
        restSleep: async (ms, context) => { cooldowns.push({ ms, attempt: context.attempt }); },
      },
    );

    assert.equal(sendCalls, 3);
    assert.deepEqual(cooldowns, [{ ms: 50, attempt: 1 }]);
    assert.deepEqual(states, ["pending", "completed"]);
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
          downloadRetryAttempts: 2,
          downloadRetryCooldownMs: 0,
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
  }
});
