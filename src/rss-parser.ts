import { parseStringPromise } from "xml2js";
import type { Episode } from "./types.js";

const RSS_FEED_URL = "https://preview.codeklets.nl/feed/xml";

interface RSSItem {
  guid?: [{ _: string } | string];
  title?: [string];
  description?: [string];
  pubDate?: [string];
  enclosure?: [{ $: { url: string; length?: string; type?: string } }];
  "itunes:duration"?: [string];
  "itunes:season"?: [string];
  "itunes:episode"?: [string];
}

interface RSSFeed {
  rss?: {
    channel?: [
      {
        item?: RSSItem[];
      }
    ];
  };
}

function parseDuration(duration: string | undefined): number {
  if (!duration) return 0;

  // Handle HH:MM:SS or MM:SS format
  if (duration.includes(":")) {
    const parts = duration.split(":").map(Number);
    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    }
  }

  // Handle plain seconds
  const seconds = parseInt(duration, 10);
  return isNaN(seconds) ? 0 : seconds;
}

function extractGuid(item: RSSItem): string {
  if (!item.guid || !item.guid[0]) {
    // Fallback to audio URL or title
    return (
      item.enclosure?.[0]?.$.url ||
      item.title?.[0] ||
      `episode-${Date.now()}`
    );
  }

  const guid = item.guid[0];
  if (typeof guid === "string") {
    return guid;
  }
  return guid._ || "";
}

function sanitizeFilename(name: string): string {
  return name
    .replace(/[<>:"/\\|?*]/g, "")
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 100);
}

export async function fetchRSSFeed(): Promise<Episode[]> {
  console.log(`Fetching RSS feed from ${RSS_FEED_URL}...`);

  const response = await fetch(RSS_FEED_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch RSS feed: ${response.status} ${response.statusText}`);
  }

  const xml = await response.text();
  const result: RSSFeed = await parseStringPromise(xml);

  const items = result.rss?.channel?.[0]?.item || [];
  console.log(`Found ${items.length} episodes in RSS feed`);

  const episodes: Episode[] = items.map((item) => {
    const enclosure = item.enclosure?.[0]?.$;

    return {
      guid: extractGuid(item),
      title: item.title?.[0] || "Untitled Episode",
      description: item.description?.[0] || "",
      publishedAt: item.pubDate?.[0] || new Date().toISOString(),
      audioUrl: enclosure?.url || "",
      fileSize: parseInt(enclosure?.length || "0", 10),
      duration: parseDuration(item["itunes:duration"]?.[0]),
      season: item["itunes:season"]?.[0]
        ? parseInt(item["itunes:season"][0], 10)
        : undefined,
      episode: item["itunes:episode"]?.[0]
        ? parseInt(item["itunes:episode"][0], 10)
        : undefined,
    };
  });

  // Filter out episodes without audio URLs
  return episodes.filter((ep) => ep.audioUrl);
}

export function getEpisodeFilename(episode: Episode): string {
  if (episode.season !== undefined && episode.episode !== undefined) {
    const seasonStr = String(episode.season).padStart(2, "0");
    const episodeStr = String(episode.episode).padStart(2, "0");
    return `s${seasonStr}e${episodeStr}-${sanitizeFilename(episode.title)}`;
  }

  return sanitizeFilename(episode.guid || episode.title);
}
