# CodeKlets Podcast Transcriber

A Node.js/TypeScript tool that downloads and transcribes all [CodeKlets](https://codeklets.nl) podcast episodes using [Speaches](https://github.com/speaches-ai/speaches) (built on faster-whisper) with NVIDIA GPU acceleration.

## Features

- Downloads MP3 files from the CodeKlets RSS feed
- Transcribes audio using Speaches/faster-whisper (medium model) optimized for Dutch
- Segment-level timestamps in JSON output
- Interactive CLI for selecting episodes
- Resume support - skips already downloaded/transcribed episodes
- Progress bars for downloads

## Requirements

- Node.js 18+
- Docker with NVIDIA GPU support
- NVIDIA GPU with 8GB+ VRAM (tested on RTX 3060 Ti)

## Installation

```bash
npm install
```

## Usage

### Start the Speaches service

First, start the Speaches Docker container:

```bash
docker compose -f docker/docker-compose.yml up -d
```

On first run, the model will be downloaded from Hugging Face (~1.5GB). Check progress with `docker compose -f docker/docker-compose.yml logs -f`.

### Run the transcriber

**Interactive mode** (default):

```bash
npm start
```

This opens a menu where you can:
- Transcribe all episodes
- Transcribe only untranscribed episodes
- Select specific episodes from a list

**Non-interactive mode**:

```bash
npm start -- --all              # Process all episodes
npm start -- --all --force      # Reprocess everything
npm start -- --episode <guid>   # Process specific episode
npm start -- --dry-run          # List episodes without processing
npm start -- --help             # Show help
```

## Output

### Downloads

MP3 files are saved to `downloads/` with filenames like:
```
s01e01-pauline-vos-over-php-git-en-dingetjes.mp3
```

### Transcriptions

JSON files are saved to `transcriptions/` with the same base filename:

```json
{
  "episode": {
    "guid": "unique-id",
    "title": "Episode Title",
    "season": 1,
    "episode": 1,
    "publishedAt": "2024-01-15T12:00:00Z",
    "duration": 5400,
    "audioFile": "downloads/s01e01-episode-title.mp3"
  },
  "transcription": {
    "language": "nl",
    "duration": 5400.5,
    "text": "Full transcription text...",
    "segments": [
      {
        "id": 0,
        "start": 0.0,
        "end": 4.5,
        "text": "Welkom bij CodeKlets!"
      }
    ]
  },
  "metadata": {
    "model": "Systran/faster-whisper-medium",
    "processedAt": "2024-01-20T15:30:00Z"
  }
}
```

## Configuration

Create a `.env` file (optional):

```bash
WHISPER_API_URL=http://localhost:8000
```

## Project Structure

```
codeklets-transcriber/
├── src/
│   ├── index.ts        # Main entry point & CLI
│   ├── cli.ts          # Interactive episode selection
│   ├── rss-parser.ts   # RSS feed parsing
│   ├── downloader.ts   # MP3 download with progress
│   ├── transcriber.ts  # Whisper API client
│   └── types.ts        # TypeScript interfaces
├── docker/
│   └── docker-compose.yml
├── downloads/          # Downloaded MP3 files
└── transcriptions/     # Output JSON files
```

## How It Works

1. **RSS Parsing**: Fetches the podcast feed from `https://preview.codeklets.nl/feed/xml` and extracts episode metadata (title, audio URL, duration, season/episode numbers).

2. **Downloading**: Downloads MP3 files with a progress bar. Skips files that already exist with matching size.

3. **Transcription**: Sends audio to the Speaches API (`/v1/audio/transcriptions`) configured for Dutch language with segment timestamps.

4. **Output**: Saves structured JSON with episode metadata, full text, and timed segments.

## Docker Configuration

The `docker-compose.yml` runs the Speaches container with:

- **Image**: `ghcr.io/speaches-ai/speaches:latest-cuda`
- **GPU**: NVIDIA CUDA acceleration
- **Model caching**: Hugging Face models cached in a named volume

The model (`medium`) is loaded dynamically on first transcription request. Speaches downloads it from Hugging Face (`Systran/faster-whisper-medium`) and caches it for subsequent runs. The medium model provides good Dutch transcription quality while fitting comfortably in 8GB VRAM.

## License

MIT
