export interface Episode {
  guid: string;
  title: string;
  description: string;
  publishedAt: string;
  audioUrl: string;
  fileSize: number;
  duration: number;
  season?: number;
  episode?: number;
}

export interface Word {
  word: string;
  start: number;
  end: number;
}

export interface Segment {
  id: number;
  start: number;
  end: number;
  text: string;
  words?: Word[];
}

export interface Transcription {
  language: string;
  duration: number;
  text: string;
  segments: Segment[];
}

export interface TranscriptionOutput {
  episode: {
    guid: string;
    title: string;
    season?: number;
    episode?: number;
    publishedAt: string;
    duration: number;
    audioFile: string;
  };
  transcription: Transcription;
  metadata: {
    model: string;
    processedAt: string;
  };
}

export interface WhisperResponse {
  text: string;
  segments?: Array<{
    id: number;
    start: number;
    end: number;
    text: string;
    words?: Array<{
      word: string;
      start: number;
      end: number;
    }>;
  }>;
  language?: string;
  duration?: number;
}

export interface CLIOptions {
  episode?: string;
  force?: boolean;
  dryRun?: boolean;
}
