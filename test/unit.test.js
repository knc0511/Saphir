const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");

const storage = require("../src/infrastructure/storage");
const voiceTemp = require("../src/commands/voiceTempSettingHandler");
const messageEditLog = require("../src/logging/messageEditLog");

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
