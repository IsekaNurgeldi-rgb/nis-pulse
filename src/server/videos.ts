import "server-only";

export type Video = { id: string; title: string; channel: string; url: string };

/**
 * YouTube Data API search when YOUTUBE_API_KEY is set. Without it we never invent
 * video links; the UI offers a plain YouTube search link instead.
 */
export function videosConfigured() {
  return Boolean(process.env.YOUTUBE_API_KEY);
}

export function youtubeSearchUrl(query: string) {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

export async function searchVideos(query: string, language: string): Promise<Video[] | null> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    maxResults: "6",
    safeSearch: "strict",
    videoEmbeddable: "true",
    relevanceLanguage: language,
    q: query,
    key,
  });
  try {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal: AbortSignal.timeout(8000), next: { revalidate: 86400 } });
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } }[] };
    return (data.items ?? [])
      .filter((i) => i.id?.videoId && /^[\w-]{11}$/.test(i.id.videoId))
      .map((i) => ({ id: i.id!.videoId!, title: decodeEntities(i.snippet?.title ?? ""), channel: decodeEntities(i.snippet?.channelTitle ?? ""), url: `https://www.youtube.com/watch?v=${i.id!.videoId}` }));
  } catch {
    return [];
  }
}

function decodeEntities(s: string) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}
