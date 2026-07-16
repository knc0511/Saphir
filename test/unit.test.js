const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const { withRetry, isTransientError } = require("../src/utils/retryOperation");
const { createSplitZip } = require("../src/utils/splitZip");
const { WorkQueue } = require("../src/utils/workQueue");
const {
  DEFAULT_ATTACHMENT_SIZE_LIMIT_BYTES,
  buildAttachmentUploadBatches,
  getAttachmentSizeLimit,
  prepareAttachmentUpload,
  resolveAttachmentSizeLimit,
} = require("../src/utils/attachmentUpload");
const {
  createStableMessageNonce,
  sendMessageWithStableNonce,
} = require("../src/utils/discordMessage");
const tempDump = require("../src/tempvoicechannel/TempDumpService");

async function makeTempDir(prefix = "railra-test-") {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

async function writeRandomFile(filePath, sizeBytes) {
  const buffer = crypto.randomBytes(sizeBytes);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, buffer);
}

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
      sleep: async (ms, context) => {
        cooldowns.push({ ms, attempt: context.attempt });
      },
    },
  );

  assert.equal(isTransientError(new DOMException("This operation was aborted", "AbortError")), true);
  assert.equal(result, "ok");
  assert.equal(calls, 2);
  assert.deepEqual(cooldowns, [{ ms: 25, attempt: 1 }]);
});

test("WorkQueue runs jobs sequentially and continues after failures", async () => {
  const queue = new WorkQueue();
  const events = [];

  const first = queue.enqueue(async () => {
    events.push("first:start");
    await new Promise((resolve) => setImmediate(resolve));
    events.push("first:end");
    return "first";
  });
  const second = queue.enqueue(async () => {
    events.push("second:start");
    throw new Error("expected");
  });
  const third = queue.enqueue(async () => {
    events.push("third:start");
    return "third";
  });

  assert.equal(await first, "first");
  await assert.rejects(() => second, /expected/);
  assert.equal(await third, "third");
  assert.deepEqual(events, ["first:start", "first:end", "second:start", "third:start"]);
});

test("WorkQueue shares keyed jobs and releases the key after completion or failure", async () => {
  const queue = new WorkQueue();
  const events = [];
  let sharedCalls = 0;
  let failingCalls = 0;

  const sharedOne = queue.enqueue("guild:channel", async () => {
    sharedCalls += 1;
    events.push("shared:start");
    await new Promise((resolve) => setImmediate(resolve));
    events.push("shared:end");
    return "shared";
  });
  const sharedTwo = queue.enqueue("guild:channel", async () => {
    sharedCalls += 1;
    return "duplicate";
  });
  const other = queue.enqueue("other:channel", async () => {
    events.push("other:start");
    return "other";
  });

  assert.equal(sharedOne, sharedTwo);
  assert.equal(await sharedOne, "shared");
  assert.equal(await sharedTwo, "shared");
  assert.equal(await other, "other");
  assert.equal(sharedCalls, 1);
  assert.deepEqual(events, ["shared:start", "shared:end", "other:start"]);

  await assert.rejects(
    () => queue.enqueue("failing:channel", async () => {
      failingCalls += 1;
      throw new Error("expected keyed failure");
    }),
    /expected keyed failure/,
  );
  assert.equal(await queue.enqueue("failing:channel", async () => {
    failingCalls += 1;
    return "recovered";
  }), "recovered");
  assert.equal(failingCalls, 2);
});

test("getAttachmentSizeLimit returns positive limits only", () => {
  assert.equal(getAttachmentSizeLimit({ attachmentSizeLimit: 1024 }), 1024);
  assert.equal(getAttachmentSizeLimit({ attachmentSizeLimit: 0 }), null);
  assert.equal(getAttachmentSizeLimit({ attachmentSizeLimit: Number.NaN }), null);
});

test("resolveAttachmentSizeLimit applies explicit interaction env and default precedence", () => {
  assert.equal(resolveAttachmentSizeLimit({
    attachmentSizeLimit: 4096,
    interaction: { attachmentSizeLimit: 2048 },
    env: { RAILRA_ATTACHMENT_SIZE_LIMIT_BYTES: "1024" },
  }), 4096);
  assert.equal(resolveAttachmentSizeLimit({
    interaction: { attachmentSizeLimit: 2048 },
    env: { RAILRA_ATTACHMENT_SIZE_LIMIT_BYTES: "1024" },
  }), 2048);
  assert.equal(resolveAttachmentSizeLimit({
    env: { RAILRA_ATTACHMENT_SIZE_LIMIT_BYTES: "1024" },
  }), 1024);
  assert.equal(resolveAttachmentSizeLimit({
    env: { RAILRA_ATTACHMENT_SIZE_LIMIT_BYTES: "invalid" },
  }), DEFAULT_ATTACHMENT_SIZE_LIMIT_BYTES);
});

test("createSplitZip preserves the original basename in split part names", async () => {
  const root = await makeTempDir();
  const sourcePath = path.join(root, "report.pdf");
  const outputPath = path.join(root, "report.pdf.zip");

  try {
    await writeRandomFile(sourcePath, 32 * 1024);

    const result = await createSplitZip({
      sourcePath,
      outputPath,
      partSizeBytes: 4 * 1024,
    });

    assert.equal(result.partPaths.length > 1, true);
    assert.equal(path.basename(result.partPaths[0]), "report.pdf.zip.001");
    assert.equal(result.partPaths.every((partPath) => path.basename(partPath).startsWith("report.pdf.zip.")), true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("prepareAttachmentUpload keeps small files unchanged", async () => {
  const root = await makeTempDir();
  const filePath = path.join(root, "small.txt");

  try {
    await writeRandomFile(filePath, 1024);

    const result = await prepareAttachmentUpload([
      {
        path: filePath,
        storedName: "small.txt",
      },
    ], {
      attachmentSizeLimit: 10 * 1024,
    });

    assert.equal(result.uploadFiles.length, 1);
    assert.equal(result.uploadFiles[0].uploadPath, filePath);
    assert.equal(result.uploadFiles[0].uploadName, "small.txt");
    assert.deepEqual(result.cleanupPaths, []);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("prepareAttachmentUpload splits oversized files using the original basename", async () => {
  const root = await makeTempDir();
  const filePath = path.join(root, "chat dump.txt");

  try {
    await writeRandomFile(filePath, 48 * 1024);

    const result = await prepareAttachmentUpload([
      {
        path: filePath,
        storedName: "chat dump.txt",
      },
    ], {
      attachmentSizeLimit: 6 * 1024,
      splitZipMarginBytes: 512,
    });

    assert.equal(result.uploadFiles.length > 1, true);
    assert.equal(result.uploadFiles[0].uploadName, "chat dump.txt.zip.001");
    assert.equal(result.uploadFiles.every((item) => item.uploadName.startsWith("chat dump.txt.zip.")), true);
    assert.equal(result.cleanupPaths.length > 0, true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("prepareAttachmentUpload deduplicates split zip part paths before upload", async () => {
  const root = await makeTempDir();
  const filePath = path.join(root, "archive.zip");
  const partOne = path.join(root, "archive.zip.zip.001");
  const partTwo = path.join(root, "archive.zip.zip.002");

  try {
    await writeRandomFile(filePath, 48 * 1024);

    const result = await prepareAttachmentUpload([
      {
        path: filePath,
        storedName: "archive.zip",
      },
    ], {
      attachmentSizeLimit: 6 * 1024,
      createSplitZip: async () => ({
        outputPath: path.join(root, "archive.zip.zip"),
        partPaths: [partOne, partTwo, partOne, partTwo],
      }),
    });

    assert.deepEqual(result.uploadFiles.map((item) => item.uploadPath), [partOne, partTwo]);
    assert.deepEqual(result.cleanupPaths, [path.join(root, "archive.zip.zip"), partOne, partTwo]);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("prepareAttachmentUpload splits oversized files using the default limit", async () => {
  const root = await makeTempDir();
  const filePath = path.join(root, "large.bin");

  try {
    await writeRandomFile(filePath, DEFAULT_ATTACHMENT_SIZE_LIMIT_BYTES + 1024);

    const result = await prepareAttachmentUpload([
      {
        path: filePath,
        storedName: "large.bin",
      },
    ], {
      splitZipMarginBytes: 512,
    });

    assert.equal(result.uploadFiles.length > 1, true);
    assert.equal(result.uploadFiles[0].uploadName, "large.bin.zip.001");
    assert.equal(result.uploadFiles.every((item) => item.uploadName.startsWith("large.bin.zip.")), true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("attachment upload batches respect both the file count and aggregate byte limit", async () => {
  const partSize = DEFAULT_ATTACHMENT_SIZE_LIMIT_BYTES - (16 * 1024);
  const uploadFiles = Array.from({ length: 10 }, (_, index) => ({
    uploadPath: `part-${index + 1}`,
    uploadName: `archive.zip.${String(index + 1).padStart(3, "0")}`,
  }));

  const batches = await buildAttachmentUploadBatches(uploadFiles, {
    attachmentSizeLimit: DEFAULT_ATTACHMENT_SIZE_LIMIT_BYTES,
    maxFilesPerMessage: 10,
    fs: {
      stat: async () => ({ size: partSize }),
    },
  });

  assert.equal(batches.length, 10);
  assert.equal(batches.every((batch) => batch.length === 1), true);
  assert.deepEqual(
    batches.flat().map((file) => file.uploadName),
    uploadFiles.map((file) => file.uploadName),
  );
});

test("stable Discord message nonces deduplicate ambiguous AbortError retries", async () => {
  const serverMessages = new Map();
  const sentPayloads = [];
  let calls = 0;
  const channel = {
    send: async (payload) => {
      calls += 1;
      sentPayloads.push(payload);
      const existing = serverMessages.get(payload.nonce);
      if (existing) return existing;

      const created = { id: "message-1", nonce: payload.nonce };
      serverMessages.set(payload.nonce, created);
      throw new DOMException("This operation was aborted", "AbortError");
    },
  };
  const nonceSeed = ["railra-temp-dump", "guild", "channel", "attachments", "archive.zip.001"];

  const result = await sendMessageWithStableNonce(
    channel,
    { files: [{ name: "archive.zip.001" }] },
    nonceSeed,
    {
      attempts: 2,
      cooldownMs: 0,
      sleep: async () => {},
    },
  );

  assert.equal(result.id, "message-1");
  assert.equal(calls, 2);
  assert.equal(serverMessages.size, 1);
  assert.equal(sentPayloads[0].nonce, sentPayloads[1].nonce);
  assert.equal(sentPayloads.every((payload) => payload.enforceNonce === true), true);
  assert.equal(createStableMessageNonce(nonceSeed), sentPayloads[0].nonce);
  assert.notEqual(
    createStableMessageNonce([...nonceSeed, "different-part"]),
    sentPayloads[0].nonce,
  );
});

test("temp dump split uploads remain single-copy when Discord accepts before AbortError", async () => {
  const root = await makeTempDir();
  const transcriptPath = path.join(root, "channel.txt");
  const sourcePath = path.join(root, "archive.zip");
  const splitBasePath = `${sourcePath}.zip`;
  const partOne = `${splitBasePath}.001`;
  const partTwo = `${splitBasePath}.002`;
  const serverMessages = new Map();
  const sendAttempts = [];

  try {
    await fs.writeFile(transcriptPath, "transcript");
    await writeRandomFile(sourcePath, 10 * 1024);
    await writeRandomFile(partOne, 5 * 1024);
    await writeRandomFile(partTwo, 5 * 1024);

    const logChannel = {
      isTextBased: () => true,
      send: async (payload) => {
        const fileNames = payload.files?.map((file) => file.name) ?? [];
        sendAttempts.push({ nonce: payload.nonce, enforceNonce: payload.enforceNonce, fileNames });

        const existing = serverMessages.get(payload.nonce);
        if (existing) return existing;

        const created = { id: `message-${serverMessages.size + 1}`, nonce: payload.nonce, fileNames };
        serverMessages.set(payload.nonce, created);
        if (fileNames.some((name) => name.endsWith(".001") || name.endsWith(".002"))) {
          throw new DOMException("This operation was aborted", "AbortError");
        }
        return created;
      },
    };

    await tempDump.__test__.uploadDump(
      { channels: { fetch: async () => logChannel } },
      "guild",
      "channel",
      transcriptPath,
      {},
      "owner",
      [{ path: sourcePath, storedName: "archive.zip" }],
      {
        attachmentSizeLimit: 6 * 1024,
        splitZipMarginBytes: 512,
        createSplitZip: async () => ({
          outputPath: splitBasePath,
          partPaths: [partOne, partTwo],
        }),
        getGuildSettings: async () => ({
          TEMP_CHANNEL_DUMP_ENABLED: true,
          TEMP_CHANNEL_DUMP_CHANNEL_ID: "log-channel",
        }),
        retryOptions: {
          attempts: 2,
          cooldownMs: 0,
          sleep: async () => {},
        },
      },
    );

    const uploadedFileNames = [...serverMessages.values()].flatMap((message) => message.fileNames);
    assert.equal(serverMessages.size, 4);
    assert.equal(sendAttempts.length, 6);
    assert.equal(sendAttempts.every((attempt) => attempt.enforceNonce === true), true);
    assert.equal(uploadedFileNames.filter((name) => name.endsWith(".001")).length, 1);
    assert.equal(uploadedFileNames.filter((name) => name.endsWith(".002")).length, 1);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
