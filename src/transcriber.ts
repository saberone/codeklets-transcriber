import { readFileSync, existsSync, writeFileSync, mkdirSync } from "fs";
import { basename, resolve } from "path";
import { Agent, fetch as undiciFetch, FormData as UndiciFormData } from "undici";
import type { Episode, TranscriptionOutput, WhisperResponse } from "./types.js";
import { getEpisodeFilename } from "./rss-parser.js";

// Custom HTTP agent with extended timeouts for long transcriptions
const transcriptionAgent = new Agent({
  headersTimeout: 60 * 60 * 1000, // 60 minutes for headers
  bodyTimeout: 60 * 60 * 1000,    // 60 minutes for body
  keepAliveTimeout: 60 * 60 * 1000,
});

const WHISPER_API_URL = process.env.WHISPER_API_URL || "http://localhost:8000";
const TRANSCRIPTIONS_DIR = "./transcriptions";
const WHISPER_MODEL = "Systran/faster-whisper-medium";

export function ensureTranscriptionsDir(): void {
  if (!existsSync(TRANSCRIPTIONS_DIR)) {
    mkdirSync(TRANSCRIPTIONS_DIR, { recursive: true });
  }
}

export function getTranscriptionFilePath(episode: Episode): string {
  const filename = getEpisodeFilename(episode);
  return `${TRANSCRIPTIONS_DIR}/${filename}.json`;
}

export function isAlreadyTranscribed(episode: Episode): boolean {
  const filePath = getTranscriptionFilePath(episode);
  return existsSync(filePath);
}

export async function checkWhisperHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${WHISPER_API_URL}/health`);
    return response.ok;
  } catch {
    return false;
  }
}

export async function transcribeEpisode(
  episode: Episode,
  audioFilePath: string
): Promise<TranscriptionOutput> {
  ensureTranscriptionsDir();

  const transcriptionPath = getTranscriptionFilePath(episode);

  console.log(`  Transcribing: ${audioFilePath}`);
  console.log(`  This may take a while for long episodes...`);

  // Read the audio file
  const audioBuffer = readFileSync(audioFilePath);
  const audioBlob = new Blob([audioBuffer], { type: "audio/mpeg" });

  // Create form data for the API request (use Undici's FormData for compatibility)
  const formData = new UndiciFormData();
  formData.append("file", audioBlob, basename(audioFilePath));
  formData.append("model", WHISPER_MODEL);
  formData.append("language", "nl");
  formData.append("response_format", "verbose_json");
  formData.append("timestamp_granularities[]", "segment");
  // Prompt helps the model recognize domain-specific terms
  formData.append("prompt", "CodeKlets podcast, Nederlandse podcast over software development.");

  const startTime = Date.now();

  // Use a longer timeout for transcription (30 minutes for very long episodes)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30 * 60 * 1000);

  let response: Response;
  try {
    response = await undiciFetch(`${WHISPER_API_URL}/v1/audio/transcriptions`, {
      method: "POST",
      body: formData,
      signal: controller.signal,
      dispatcher: transcriptionAgent,
    }) as unknown as Response;
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        throw new Error('Transcription timed out after 30 minutes');
      }
      // Get the underlying cause if available
      const cause = (err as any).cause;
      const causeMsg = cause ? ` (cause: ${cause.code || cause.message || cause})` : '';
      throw new Error(`Transcription request failed: ${err.name} - ${err.message}${causeMsg}`);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Transcription failed: ${response.status} ${response.statusText}\n${errorText}`);
  }

  const whisperResponse: WhisperResponse = await response.json();

  const elapsedTime = Math.round((Date.now() - startTime) / 1000);
  console.log(`  Transcription completed in ${elapsedTime} seconds`);

  // Build the output structure
  const output: TranscriptionOutput = {
    episode: {
      guid: episode.guid,
      title: episode.title,
      season: episode.season,
      episode: episode.episode,
      publishedAt: episode.publishedAt,
      duration: episode.duration,
      audioFile: resolve(audioFilePath),
    },
    transcription: {
      language: whisperResponse.language || "nl",
      duration: whisperResponse.duration || episode.duration,
      text: whisperResponse.text,
      segments: (whisperResponse.segments || []).map((seg) => ({
        id: seg.id,
        start: seg.start,
        end: seg.end,
        text: seg.text,
        words: seg.words?.map((w) => ({
          word: w.word,
          start: w.start,
          end: w.end,
        })),
      })),
    },
    metadata: {
      model: WHISPER_MODEL,
      processedAt: new Date().toISOString(),
    },
  };

  // Save the transcription
  writeFileSync(transcriptionPath, JSON.stringify(output, null, 2), "utf-8");
  console.log(`  Saved transcription: ${transcriptionPath}`);

  return output;
}
