import type {
  AiGenerationMode,
  AlbumDetailResponse,
  ArtistDetailResponse,
  ExploreResponse,
  GenreFeedResponse,
  HomeFeedResponse,
  LyricsResponse,
  MoodDetailResponse,
  PlaylistDetailResponse,
  SearchFilterType,
  SearchMoreResponse,
  SearchResponse,
  SongDetailResponse,
  TrackItem,
} from '../types/music';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.error || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

export function getLocalDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface AiGenerateRequest {
  mode: AiGenerationMode;
  prompt: string;
  mood?: string;
  genre?: string;
  language?: string;
  trackTitle?: string;
  trackArtist?: string;
  timezone?: string;
}

export interface AiGenerateResponse {
  mode: AiGenerationMode;
  title: string;
  content: string;
  tracks: TrackItem[];
}

export const aiStudioApi = {
  generate: (idToken: string, payload: AiGenerateRequest) =>
    fetchJson<AiGenerateResponse>('/api/ai/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    }),
};

export const ytMusicApi = {
  getHome: (dateKey = getLocalDateKey(), refresh = false) =>
    fetchJson<HomeFeedResponse>(
      `/api/ytmusic/home?date=${encodeURIComponent(dateKey)}${refresh ? '&refresh=1' : ''}`
    ),
  getGenre: (slug: string) =>
    fetchJson<GenreFeedResponse>(`/api/ytmusic/genre/${encodeURIComponent(slug)}`),
  getExplore: (dateKey = getLocalDateKey(), refresh = false) =>
    fetchJson<ExploreResponse>(
      `/api/ytmusic/explore?date=${encodeURIComponent(dateKey)}${refresh ? '&refresh=1' : ''}`
    ),
  getMood: (browseId: string, params: string) =>
    fetchJson<MoodDetailResponse>(
      `/api/ytmusic/mood?browseId=${encodeURIComponent(browseId)}&params=${encodeURIComponent(params)}`
    ),
  getSuggestions: (q: string) =>
    fetchJson<{ suggestions: string[] }>(`/api/ytmusic/suggestions?q=${encodeURIComponent(q)}`),
  search: (q: string, type: SearchFilterType = 'all') =>
    fetchJson<SearchResponse>(`/api/ytmusic/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}`),
  searchMore: (token: string, type: SearchFilterType) =>
    fetchJson<SearchMoreResponse>(
      `/api/ytmusic/search-more?token=${encodeURIComponent(token)}&type=${encodeURIComponent(type)}`
    ),
  getFallback: (title: string, artist: string, excludeId: string) =>
    fetchJson<{ tracks: TrackItem[] }>(
      `/api/ytmusic/fallback?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&excludeId=${encodeURIComponent(excludeId)}`
    ),
  getSong: (id: string) => fetchJson<SongDetailResponse>(`/api/ytmusic/song/${encodeURIComponent(id)}`),
  getAlbum: (id: string) => fetchJson<AlbumDetailResponse>(`/api/ytmusic/album/${encodeURIComponent(id)}`),
  getPlaylist: (id: string) => fetchJson<PlaylistDetailResponse>(`/api/ytmusic/playlist/${encodeURIComponent(id)}`),
  getArtist: (id: string) => fetchJson<ArtistDetailResponse>(`/api/ytmusic/artist/${encodeURIComponent(id)}`),
  getUpNext: (videoId: string) =>
    fetchJson<{ tracks: TrackItem[] }>(`/api/ytmusic/up-next/${encodeURIComponent(videoId)}`),
  getLyrics: (videoId: string) => fetchJson<LyricsResponse>(`/api/ytmusic/lyrics/${encodeURIComponent(videoId)}`),
};
