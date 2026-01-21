import { createWriteStream, existsSync, mkdirSync, statSync } from "fs";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import cliProgress from "cli-progress";
import type { Episode } from "./types.js";
import { getEpisodeFilename } from "./rss-parser.js";

const DOWNLOADS_DIR = "./downloads";

export function ensureDownloadsDir(): void {
  if (!existsSync(DOWNLOADS_DIR)) {
    mkdirSync(DOWNLOADS_DIR, { recursive: true });
  }
}

export function getAudioFilePath(episode: Episode): string {
  const filename = getEpisodeFilename(episode);
  return `${DOWNLOADS_DIR}/${filename}.mp3`;
}

export function isAlreadyDownloaded(episode: Episode): boolean {
  const filePath = getAudioFilePath(episode);
  if (!existsSync(filePath)) {
    return false;
  }

  // Check if file size matches expected size (if known)
  if (episode.fileSize > 0) {
    const stats = statSync(filePath);
    // Allow 1% tolerance for file size differences
    const tolerance = episode.fileSize * 0.01;
    return Math.abs(stats.size - episode.fileSize) < tolerance;
  }

  // If no expected size, just check if file exists and has content
  const stats = statSync(filePath);
  return stats.size > 0;
}

export async function downloadEpisode(episode: Episode): Promise<string> {
  ensureDownloadsDir();

  const filePath = getAudioFilePath(episode);

  if (isAlreadyDownloaded(episode)) {
    console.log(`  Already downloaded: ${filePath}`);
    return filePath;
  }

  console.log(`  Downloading: ${episode.audioUrl}`);

  const response = await fetch(episode.audioUrl);
  if (!response.ok) {
    throw new Error(`Failed to download: ${response.status} ${response.statusText}`);
  }

  const contentLength = response.headers.get("content-length");
  const totalSize = contentLength ? parseInt(contentLength, 10) : episode.fileSize;

  const progressBar = new cliProgress.SingleBar(
    {
      format: "  Progress |{bar}| {percentage}% | {value}/{total} MB",
      barCompleteChar: "\u2588",
      barIncompleteChar: "\u2591",
      hideCursor: true,
    },
    cliProgress.Presets.shades_classic
  );

  if (totalSize > 0) {
    progressBar.start(Math.round(totalSize / 1024 / 1024), 0);
  }

  const fileStream = createWriteStream(filePath);
  const body = response.body;

  if (!body) {
    throw new Error("Response body is null");
  }

  let downloadedSize = 0;

  const reader = body.getReader();
  const readable = new Readable({
    async read() {
      const { done, value } = await reader.read();
      if (done) {
        this.push(null);
        return;
      }
      downloadedSize += value.length;
      if (totalSize > 0) {
        progressBar.update(Math.round(downloadedSize / 1024 / 1024));
      }
      this.push(value);
    },
  });

  await pipeline(readable, fileStream);

  if (totalSize > 0) {
    progressBar.stop();
  }

  console.log(`  Downloaded: ${filePath} (${Math.round(downloadedSize / 1024 / 1024)} MB)`);
  return filePath;
}
