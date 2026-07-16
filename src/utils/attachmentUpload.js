const fs = require("node:fs/promises");
const path = require("node:path");
const { createSplitZip } = require("./splitZip");

const DEFAULT_SPLIT_ZIP_MARGIN_BYTES = 16 * 1024;
const DEFAULT_ATTACHMENT_SIZE_LIMIT_BYTES = 10 * 1024 * 1024;
const ATTACHMENT_SIZE_LIMIT_ENV = "RAILRA_ATTACHMENT_SIZE_LIMIT_BYTES";

function normalizePositiveInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function resolveAttachmentSizeLimit(options = {}) {
  return (
    normalizePositiveInteger(options.attachmentSizeLimit) ??
    normalizePositiveInteger(options.interaction?.attachmentSizeLimit) ??
    normalizePositiveInteger(options.env?.[ATTACHMENT_SIZE_LIMIT_ENV] ?? process.env[ATTACHMENT_SIZE_LIMIT_ENV]) ??
    DEFAULT_ATTACHMENT_SIZE_LIMIT_BYTES
  );
}

function getAttachmentSizeLimit(interaction) {
  return normalizePositiveInteger(interaction?.attachmentSizeLimit);
}

function uniqueItems(items) {
  return [...new Set(items)];
}

async function buildAttachmentUploadBatches(uploadFiles, options = {}) {
  const fileSystem = options.fs ?? fs;
  const maxFilesPerMessage = Number.isInteger(options.maxFilesPerMessage) && options.maxFilesPerMessage > 0
    ? options.maxFilesPerMessage
    : 10;
  const maxBatchSizeBytes = resolveAttachmentSizeLimit(options);
  const batches = [];
  let currentBatch = [];
  let currentBatchSize = 0;

  for (const uploadFile of uploadFiles) {
    const stat = await fileSystem.stat(uploadFile.uploadPath);
    const uploadSize = stat.size;
    const exceedsFileCount = currentBatch.length >= maxFilesPerMessage;
    const exceedsBatchSize = currentBatch.length > 0 && currentBatchSize + uploadSize > maxBatchSizeBytes;

    if (exceedsFileCount || exceedsBatchSize) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBatchSize = 0;
    }

    currentBatch.push({ ...uploadFile, uploadSize });
    currentBatchSize += uploadSize;
  }

  if (currentBatch.length > 0) batches.push(currentBatch);
  return batches;
}

async function prepareAttachmentUpload(attachmentFiles, options = {}) {
  const fileSystem = options.fs ?? fs;
  const createSplitZipFn = options.createSplitZip ?? createSplitZip;
  const attachmentSizeLimit = resolveAttachmentSizeLimit(options);
  const splitZipMarginBytes = Number.isFinite(options.splitZipMarginBytes) && options.splitZipMarginBytes > 0
    ? options.splitZipMarginBytes
    : DEFAULT_SPLIT_ZIP_MARGIN_BYTES;
  const uploadFiles = [];
  const cleanupPaths = [];

  for (const file of attachmentFiles) {
    const stat = await fileSystem.stat(file.path);
    if (!attachmentSizeLimit || stat.size <= attachmentSizeLimit) {
      uploadFiles.push({ ...file, uploadPath: file.path, uploadName: file.storedName ?? path.basename(file.path) });
      continue;
    }

    const sourceBaseName = path.basename(file.path);
    const zipOutputPath = path.join(path.dirname(file.path), `${sourceBaseName}.zip`);
    const partSizeBytes = Math.max(1, attachmentSizeLimit - splitZipMarginBytes);
    const splitZip = await createSplitZipFn({
      sourcePath: file.path,
      outputPath: zipOutputPath,
      partSizeBytes,
    });
    const partPaths = uniqueItems(splitZip.partPaths);

    cleanupPaths.push(zipOutputPath, ...partPaths);
    uploadFiles.push(...partPaths.map((partPath) => ({
      ...file,
      uploadPath: partPath,
      uploadName: path.basename(partPath),
      splitSourcePath: file.path,
      splitZipBasePath: zipOutputPath,
    })));
  }

  return { uploadFiles, cleanupPaths };
}

module.exports = {
  ATTACHMENT_SIZE_LIMIT_ENV,
  DEFAULT_ATTACHMENT_SIZE_LIMIT_BYTES,
  DEFAULT_SPLIT_ZIP_MARGIN_BYTES,
  buildAttachmentUploadBatches,
  getAttachmentSizeLimit,
  prepareAttachmentUpload,
  resolveAttachmentSizeLimit,
};
