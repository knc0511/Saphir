const fs = require("node:fs");
const fsPromises = require("node:fs/promises");
const path = require("node:path");
const { Writable } = require("node:stream");
const archiverModule = require("archiver");

class SplitFileWriter extends Writable {
  constructor(outputPath, partSizeBytes) {
    super();
    this.outputPath = outputPath;
    this.partSizeBytes = partSizeBytes;
    this.partNumber = 0;
    this.currentSize = 0;
    this.currentStream = null;
    this.partPaths = [];
  }

  _getPartPath() {
    return `${this.outputPath}.${String(this.partNumber).padStart(3, "0")}`;
  }

  _openNextPart() {
    this.partNumber += 1;
    this.currentSize = 0;
    const partPath = this._getPartPath();
    this.partPaths.push(partPath);
    this.currentStream = fs.createWriteStream(partPath);
    this.currentStream.on("error", (error) => this.destroy(error));
  }

  _write(chunk, encoding, callback) {
    try {
      let offset = 0;
      const writeNext = () => {
        if (offset >= chunk.length) {
          callback();
          return;
        }

        if (!this.currentStream) this._openNextPart();

        const remaining = this.partSizeBytes - this.currentSize;
        const writeSize = Math.min(remaining, chunk.length - offset);
        const piece = chunk.subarray(offset, offset + writeSize);
        const canContinue = this.currentStream.write(piece);
        offset += writeSize;
        this.currentSize += writeSize;

        const continueWriting = () => {
          if (this.currentSize >= this.partSizeBytes) {
            this.currentStream.end(() => {
              this.currentStream = null;
              writeNext();
            });
          } else {
            writeNext();
          }
        };

        if (canContinue) {
          continueWriting();
        } else {
          this.currentStream.once("drain", continueWriting);
        }
      };

      writeNext();
    } catch (error) {
      callback(error);
    }
  }

  _final(callback) {
    if (!this.currentStream) {
      callback();
      return;
    }
    this.currentStream.end(callback);
  }
}

async function cleanupSplitZipArtifacts(partPaths) {
  await Promise.allSettled(partPaths.map((filePath) => fsPromises.rm(filePath, { force: true })));
}

async function createSplitZip({
  sourcePath,
  outputPath,
  partSizeBytes,
}) {
  const sourceStat = await fsPromises.stat(sourcePath);
  if (!sourceStat.isFile() && !sourceStat.isDirectory()) {
    throw new Error(`Unsupported source path: ${sourcePath}`);
  }

  await fsPromises.mkdir(path.dirname(outputPath), { recursive: true });

  const splitWriter = new SplitFileWriter(outputPath, partSizeBytes);
  const archive = new archiverModule.ZipArchive({
    zlib: { level: 9 },
  });

  const completed = new Promise((resolve, reject) => {
    splitWriter.on("finish", resolve);
    splitWriter.on("error", reject);
  });

  archive.on("warning", (error) => {
    if (error.code !== "ENOENT") splitWriter.destroy(error);
  });
  archive.on("error", (error) => splitWriter.destroy(error));

  archive.pipe(splitWriter);

  if (sourceStat.isDirectory()) {
    archive.directory(sourcePath, false);
  } else {
    archive.file(sourcePath, { name: path.basename(sourcePath) });
  }

  try {
    await archive.finalize();
    await completed;
    return {
      outputPath,
      partPaths: splitWriter.partPaths,
    };
  } catch (error) {
    await cleanupSplitZipArtifacts(splitWriter.partPaths);
    throw error;
  }
}

module.exports = {
  createSplitZip,
  cleanupSplitZipArtifacts,
};
