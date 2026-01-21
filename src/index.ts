import "dotenv/config";
import { fetchRSSFeed } from "./rss-parser.js";
import { downloadEpisode, isAlreadyDownloaded } from "./downloader.js";
import {
  transcribeEpisode,
  isAlreadyTranscribed,
  checkWhisperHealth,
  getTranscriptionFilePath,
} from "./transcriber.js";
import { interactiveSelect } from "./cli.js";
import type { CLIOptions, Episode } from "./types.js";

function parseArgs(): CLIOptions & { interactive: boolean } {
  const args = process.argv.slice(2);
  const options: CLIOptions & { interactive: boolean } = { interactive: true };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--episode" && args[i + 1]) {
      options.episode = args[++i];
      options.interactive = false;
    } else if (arg === "--force") {
      options.force = true;
    } else if (arg === "--dry-run") {
      options.dryRun = true;
      options.interactive = false;
    } else if (arg === "--all") {
      options.interactive = false;
    } else if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`
CodeKlets Podcast Transcriber

Usage: npm start [options]

Options:
  --all             Process all episodes (non-interactive)
  --episode <guid>  Process a single episode by GUID
  --force           Reprocess even if transcription exists
  --dry-run         List episodes without processing
  --help, -h        Show this help message

Interactive mode:
  Running without flags opens an interactive menu to select episodes.

Examples:
  npm start                    # Interactive episode selection
  npm start --all              # Process all episodes
  npm start --dry-run          # List all episodes
  npm start --episode abc123   # Process specific episode
  npm start --all --force      # Reprocess all episodes
`);
}

async function processEpisode(
  episode: Episode,
  index: number,
  total: number,
  force: boolean
): Promise<boolean> {
  const episodeLabel =
    episode.season !== undefined && episode.episode !== undefined
      ? `S${String(episode.season).padStart(2, "0")}E${String(episode.episode).padStart(2, "0")}`
      : `#${index + 1}`;

  console.log(`\n[${index + 1}/${total}] ${episodeLabel}: ${episode.title}`);

  // Check if already transcribed
  if (!force && isAlreadyTranscribed(episode)) {
    console.log(`  Skipping: Already transcribed (${getTranscriptionFilePath(episode)})`);
    return false;
  }

  // Download the episode
  const audioFilePath = await downloadEpisode(episode);

  // Transcribe the episode
  await transcribeEpisode(episode, audioFilePath);
  return true;
}

function printDryRun(episode: Episode, index: number, total: number): void {
  const episodeLabel =
    episode.season !== undefined && episode.episode !== undefined
      ? `S${String(episode.season).padStart(2, "0")}E${String(episode.episode).padStart(2, "0")}`
      : `#${index + 1}`;

  console.log(`\n[${index + 1}/${total}] ${episodeLabel}: ${episode.title}`);
  const downloaded = isAlreadyDownloaded(episode) ? "yes" : "no";
  const transcribed = isAlreadyTranscribed(episode) ? "yes" : "no";
  console.log(`  Audio URL: ${episode.audioUrl}`);
  console.log(`  Duration: ${Math.round(episode.duration / 60)} minutes`);
  console.log(`  Downloaded: ${downloaded}`);
  console.log(`  Transcribed: ${transcribed}`);
}

async function runInteractive(episodes: Episode[]): Promise<void> {
  const selection = await interactiveSelect(episodes);

  if (!selection) {
    console.log("\nCancelled.");
    return;
  }

  // Check Whisper availability
  console.log("\nChecking Whisper API availability...");
  const whisperAvailable = await checkWhisperHealth();

  if (!whisperAvailable) {
    console.error("\nError: Whisper API is not available at http://localhost:8000");
    console.error("Please start the Whisper Docker container:");
    console.error("  docker compose -f docker/docker-compose.yml up -d");
    process.exit(1);
  }
  console.log("Whisper API is ready.");

  // Process selected episodes
  let successCount = 0;
  let skipCount = 0;
  let errorCount = 0;

  for (let i = 0; i < selection.episodes.length; i++) {
    const episode = selection.episodes[i];

    try {
      const processed = await processEpisode(
        episode,
        i,
        selection.episodes.length,
        selection.force
      );
      if (processed) {
        successCount++;
      } else {
        skipCount++;
      }
    } catch (error) {
      errorCount++;
      console.error(`  Error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Summary
  console.log("\n=============================");
  console.log("Summary:");
  console.log(`  Processed: ${successCount}`);
  console.log(`  Skipped: ${skipCount}`);
  console.log(`  Errors: ${errorCount}`);
}

async function runNonInteractive(
  episodes: Episode[],
  options: CLIOptions
): Promise<void> {
  // Filter to specific episode if requested
  let episodesToProcess: Episode[];
  if (options.episode) {
    episodesToProcess = episodes.filter(
      (ep) =>
        ep.guid === options.episode ||
        ep.guid.includes(options.episode!) ||
        ep.title.toLowerCase().includes(options.episode!.toLowerCase())
    );

    if (episodesToProcess.length === 0) {
      console.log(`No episode found matching: ${options.episode}`);
      return;
    }
  } else {
    episodesToProcess = episodes;
  }

  console.log(`Processing ${episodesToProcess.length} episode(s)...`);

  // Handle dry-run mode
  if (options.dryRun) {
    for (let i = 0; i < episodesToProcess.length; i++) {
      printDryRun(episodesToProcess[i], i, episodesToProcess.length);
    }
    console.log("\n=============================");
    console.log(`Episodes found: ${episodesToProcess.length}`);
    return;
  }

  // Check Whisper availability
  console.log("\nChecking Whisper API availability...");
  const whisperAvailable = await checkWhisperHealth();

  if (!whisperAvailable) {
    console.error("\nError: Whisper API is not available at http://localhost:8000");
    console.error("Please start the Whisper Docker container:");
    console.error("  docker compose -f docker/docker-compose.yml up -d");
    process.exit(1);
  }
  console.log("Whisper API is ready.");

  // Process each episode
  let successCount = 0;
  let skipCount = 0;
  let errorCount = 0;

  for (let i = 0; i < episodesToProcess.length; i++) {
    const episode = episodesToProcess[i];

    try {
      const processed = await processEpisode(
        episode,
        i,
        episodesToProcess.length,
        options.force || false
      );
      if (processed) {
        successCount++;
      } else {
        skipCount++;
      }
    } catch (error) {
      errorCount++;
      console.error(`  Error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Summary
  console.log("\n=============================");
  console.log("Summary:");
  console.log(`  Processed: ${successCount}`);
  console.log(`  Skipped: ${skipCount}`);
  console.log(`  Errors: ${errorCount}`);
}

async function main(): Promise<void> {
  console.log("CodeKlets Podcast Transcriber");
  console.log("=============================\n");

  const options = parseArgs();

  // Fetch all episodes from RSS
  const episodes = await fetchRSSFeed();

  if (episodes.length === 0) {
    console.log("No episodes found in RSS feed.");
    return;
  }

  if (options.interactive) {
    await runInteractive(episodes);
  } else {
    await runNonInteractive(episodes, options);
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
