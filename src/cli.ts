import { select, checkbox, confirm } from "@inquirer/prompts";
import type { Episode } from "./types.js";
import { isAlreadyTranscribed, getTranscriptionFilePath } from "./transcriber.js";
import { isAlreadyDownloaded } from "./downloader.js";

function formatEpisodeLabel(episode: Episode, index: number): string {
  const episodeNum =
    episode.season !== undefined && episode.episode !== undefined
      ? `S${String(episode.season).padStart(2, "0")}E${String(episode.episode).padStart(2, "0")}`
      : `#${index + 1}`;

  const duration = episode.duration > 0 ? ` (${Math.round(episode.duration / 60)} min)` : "";
  const downloaded = isAlreadyDownloaded(episode) ? " [downloaded]" : "";
  const transcribed = isAlreadyTranscribed(episode) ? " [transcribed]" : "";

  return `${episodeNum}: ${episode.title}${duration}${downloaded}${transcribed}`;
}

export type SelectionMode = "all" | "select" | "untranscribed" | "cancel";

export async function selectMode(): Promise<SelectionMode> {
  const mode = await select<SelectionMode>({
    message: "What would you like to transcribe?",
    choices: [
      {
        name: "All episodes",
        value: "all",
        description: "Transcribe all episodes (skip already transcribed)",
      },
      {
        name: "Only untranscribed episodes",
        value: "untranscribed",
        description: "Transcribe only episodes that haven't been transcribed yet",
      },
      {
        name: "Select specific episodes",
        value: "select",
        description: "Choose which episodes to transcribe",
      },
      {
        name: "Cancel",
        value: "cancel",
        description: "Exit without transcribing",
      },
    ],
  });

  return mode;
}

export async function selectEpisodes(episodes: Episode[]): Promise<Episode[]> {
  const choices = episodes.map((episode, index) => ({
    name: formatEpisodeLabel(episode, index),
    value: episode.guid,
    checked: !isAlreadyTranscribed(episode),
  }));

  const selectedGuids = await checkbox({
    message: "Select episodes to transcribe (space to toggle, enter to confirm):",
    choices,
    pageSize: 15,
  });

  return episodes.filter((ep) => selectedGuids.includes(ep.guid));
}

export async function confirmReprocess(count: number): Promise<boolean> {
  return confirm({
    message: `${count} episode(s) are already transcribed. Reprocess them anyway?`,
    default: false,
  });
}

export async function confirmStart(episodes: Episode[], force: boolean): Promise<boolean> {
  const alreadyTranscribed = episodes.filter((ep) => isAlreadyTranscribed(ep)).length;
  const toProcess = force ? episodes.length : episodes.length - alreadyTranscribed;

  if (toProcess === 0) {
    console.log("\nAll selected episodes are already transcribed.");
    return false;
  }

  const totalDuration = episodes
    .filter((ep) => force || !isAlreadyTranscribed(ep))
    .reduce((sum, ep) => sum + ep.duration, 0);

  const hours = Math.floor(totalDuration / 3600);
  const minutes = Math.round((totalDuration % 3600) / 60);

  console.log(`\nReady to transcribe ${toProcess} episode(s)`);
  console.log(`Total audio duration: ${hours}h ${minutes}m`);

  if (alreadyTranscribed > 0 && !force) {
    console.log(`Skipping ${alreadyTranscribed} already transcribed episode(s)`);
  }

  return confirm({
    message: "Start transcription?",
    default: true,
  });
}

export async function interactiveSelect(episodes: Episode[]): Promise<{
  episodes: Episode[];
  force: boolean;
} | null> {
  const mode = await selectMode();

  if (mode === "cancel") {
    return null;
  }

  let selectedEpisodes: Episode[];
  let force = false;

  switch (mode) {
    case "all":
      selectedEpisodes = episodes;
      const alreadyDone = episodes.filter((ep) => isAlreadyTranscribed(ep)).length;
      if (alreadyDone > 0 && alreadyDone < episodes.length) {
        force = await confirmReprocess(alreadyDone);
      } else if (alreadyDone === episodes.length) {
        force = await confirmReprocess(alreadyDone);
        if (!force) {
          console.log("No episodes to transcribe.");
          return null;
        }
      }
      break;

    case "untranscribed":
      selectedEpisodes = episodes.filter((ep) => !isAlreadyTranscribed(ep));
      if (selectedEpisodes.length === 0) {
        console.log("\nAll episodes are already transcribed!");
        return null;
      }
      break;

    case "select":
      selectedEpisodes = await selectEpisodes(episodes);
      if (selectedEpisodes.length === 0) {
        console.log("\nNo episodes selected.");
        return null;
      }
      const selectedTranscribed = selectedEpisodes.filter((ep) =>
        isAlreadyTranscribed(ep)
      ).length;
      if (selectedTranscribed > 0) {
        force = await confirmReprocess(selectedTranscribed);
      }
      break;

    default:
      return null;
  }

  const confirmed = await confirmStart(selectedEpisodes, force);
  if (!confirmed) {
    return null;
  }

  return { episodes: selectedEpisodes, force };
}
