export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
}

export interface YouTubeOEmbedInfo {
  title: string;
  authorName: string;
  thumbnailUrl: string;
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts an 11-character YouTube video ID from a URL or raw ID.
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '');

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const vParam = url.searchParams.get('v');
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) return vParam;

      const segments = url.pathname.split('/').filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live')
      ) {
        const id = segments[1];
        return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function buildYouTubeSearchUrl(songTitle: string, artist: string): string {
  const query = [songTitle.trim(), artist.trim(), 'karaoke'].filter(Boolean).join(' ');
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

/**
 * Fetches video title and artwork via YouTube oEmbed (no API key required).
 */
export async function fetchYouTubeOEmbed(videoId: string): Promise<YouTubeOEmbedInfo | null> {
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    return {
      title: data.title || 'YouTube Karaoke Track',
      authorName: data.author_name || '',
      thumbnailUrl: data.thumbnail_url || getYouTubeThumbnailUrl(videoId),
    };
  } catch {
    return null;
  }
}

export const hasYouTubeApiKey = Boolean(import.meta.env.VITE_YOUTUBE_API_KEY?.trim());

export interface YouTubeSearchResponse {
  results: YouTubeSearchResult[];
  status: 'ok' | 'no_key' | 'error';
  errorMessage?: string;
}

/**
 * Searches YouTube Data API v3 for "<songTitle> <artist> karaoke".
 */
export async function searchYouTubeKaraoke(
  songTitle: string,
  artist: string,
  maxResults = 4
): Promise<YouTubeSearchResponse> {
  const apiKey = import.meta.env.VITE_YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    return { results: [], status: 'no_key' };
  }

  const query = [songTitle.trim(), artist.trim(), 'karaoke'].filter(Boolean).join(' ');
  if (!query) {
    return { results: [], status: 'ok' };
  }

  try {
    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: String(maxResults),
      q: query,
      key: apiKey,
    });

    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const msg =
        (errBody as { error?: { message?: string } })?.error?.message ||
        `YouTube API error (${res.status})`;
      return { results: [], status: 'error', errorMessage: msg };
    }

    const data = (await res.json()) as {
      items?: Array<{
        id?: { videoId?: string };
        snippet?: {
          title?: string;
          channelTitle?: string;
          thumbnails?: {
            high?: { url?: string };
            medium?: { url?: string };
            default?: { url?: string };
          };
        };
      }>;
    };

    const results: YouTubeSearchResult[] = (data.items || [])
      .filter((item) => item.id?.videoId)
      .map((item) => {
        const videoId = item.id!.videoId!;
        return {
          videoId,
          title: decodeHtmlEntities(item.snippet?.title || 'Karaoke Track'),
          channelTitle: item.snippet?.channelTitle || 'YouTube',
          thumbnailUrl:
            item.snippet?.thumbnails?.medium?.url ||
            item.snippet?.thumbnails?.high?.url ||
            getYouTubeThumbnailUrl(videoId),
        };
      });

    return { results, status: 'ok' };
  } catch (err) {
    return {
      results: [],
      status: 'error',
      errorMessage: err instanceof Error ? err.message : 'Failed to search YouTube',
    };
  }
}

function decodeHtmlEntities(text: string): string {
  const textarea = document.createElement('textarea');
  textarea.innerHTML = text;
  return textarea.value;
}
