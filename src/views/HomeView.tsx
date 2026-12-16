import { useEffect, useMemo, useState } from 'react';
import { Loader2, Play, RefreshCw, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { ytMusicApi } from '../lib/api';
import type { AuthUser } from '../lib/firebase';
import type {
  GenreFeedResponse,
  HomeFeedResponse,
  MediaCardItem,
  TrackItem,
  UserPlaylist,
  ViewRoute,
} from '../types/music';
import { Artwork } from '../components/Artwork';
import { MediaCard } from '../components/MediaCard';
import { TrackRow } from '../components/TrackRow';
import featuredSpotlightCover from '../assets/images/featured_spotlight_cover_1797424087331.jpg';
import podcastStudioArt from '../assets/images/podcast_studio_art_1797424087780.jpg';
import audiobookNightArt from '../assets/images/audiobook_night_art_1797424088798.jpg';

type HomeCategoryTab = 'all' | 'music' | 'podcasts' | 'audiobooks';

interface HomeViewProps {
  data: HomeFeedResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  currentTrack: TrackItem | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  recentTracks: TrackItem[];
  userPlaylists: UserPlaylist[];
  authUser: AuthUser | null;
  onOpenAuth: () => void;
  onOpenAccount: () => void;
  onPlayTrack: (track: TrackItem, queue?: TrackItem[]) => void;
  onToggleLike: (track: TrackItem) => void;
  onAddToQueue: (track: TrackItem) => void;
  onAddToPlaylist: (playlistId: string, track: TrackItem) => void;
  onCreatePlaylistWithTrack: (track: TrackItem) => void;
  onNavigate: (route: ViewRoute) => void;
}

const CATEGORY_TABS: Array<{ id: HomeCategoryTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'music', label: 'Music' },
  { id: 'podcasts', label: 'Podcasts' },
  { id: 'audiobooks', label: 'Audiobooks' },
];

const GENRE_TABS: Array<{ slug: string; label: string }> = [
  { slug: 'for-you', label: 'For You' },
  { slug: 'phonk', label: 'Phonk & Drift' },
  { slug: 'hip-hop', label: 'Hip-Hop' },
  { slug: 'electronic', label: 'Electronic' },
  { slug: 'pop', label: 'Pop' },
  { slug: 'lofi', label: 'Lo-Fi' },
  { slug: 'workout', label: 'Workout' },
  { slug: 'desi', label: 'Bollywood & Desi' },
  { slug: 'rock', label: 'Rock' },
  { slug: 'rnb', label: 'R&B' },
];

const PODCAST_SHOWS: Array<{
  id: string;
  title: string;
  host: string;
  genreSlug: string;
  cover: string;
  duration: string;
}> = [
  {
    id: 'pod-lofi-sessions',
    title: 'Late Night Synth & Lo-Fi Sessions',
    host: 'Meloori Originals · Ambient Talk & Beats',
    genreSlug: 'lofi',
    cover: podcastStudioArt,
    duration: '42 min',
  },
  {
    id: 'pod-desi-unplugged',
    title: 'Desi Acoustic Stories & Studio Cuts',
    host: 'Meloori Sessions · Artist Spotlight',
    genreSlug: 'desi',
    cover: featuredSpotlightCover,
    duration: '36 min',
  },
  {
    id: 'pod-electronic-pulse',
    title: 'Afterhours Electronic Mixshow',
    host: 'Meloori Club · Weekly Radio',
    genreSlug: 'electronic',
    cover: podcastStudioArt,
    duration: '55 min',
  },
  {
    id: 'pod-hiphop-cypher',
    title: 'Underground Rhythm & Verse',
    host: 'Meloori Culture · Culture & Beats',
    genreSlug: 'hip-hop',
    cover: featuredSpotlightCover,
    duration: '29 min',
  },
];

const AUDIOBOOK_CHAPTERS: Array<{
  id: string;
  title: string;
  author: string;
  genreSlug: string;
  cover: string;
  duration: string;
}> = [
  {
    id: 'book-nocturnal-focus',
    title: 'Nocturnal Focus: Deep Work Soundscapes',
    author: 'Chapter 01 · Instrumental Reading Companion',
    genreSlug: 'lofi',
    cover: audiobookNightArt,
    duration: '1h 12m',
  },
  {
    id: 'book-midnight-rain',
    title: 'Midnight Rain & Quiet Pages',
    author: 'Chapter 02 · Calming Acoustic Chapters',
    genreSlug: 'rnb',
    cover: audiobookNightArt,
    duration: '48 min',
  },
  {
    id: 'book-ambient-horizons',
    title: 'Ambient Horizons: Classic Storytelling',
    author: 'Chapter 03 · Atmospheric Score',
    genreSlug: 'electronic',
    cover: featuredSpotlightCover,
    duration: '54 min',
  },
  {
    id: 'book-acoustic-memoirs',
    title: 'Acoustic Memoirs in Minor Key',
    author: 'Chapter 04 · Evening Unplugged',
    genreSlug: 'pop',
    cover: audiobookNightArt,
    duration: '39 min',
  },
];

export function HomeView({
  data,
  loading,
  error,
  onRetry,
  currentTrack,
  isPlaying,
  likedIds,
  recentTracks,
  userPlaylists,
  authUser,
  onOpenAuth,
  onOpenAccount,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onNavigate,
}: HomeViewProps) {
  const [activeCategory, setActiveCategory] = useState<HomeCategoryTab>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('for-you');
  const [genreFeed, setGenreFeed] = useState<GenreFeedResponse | null>(null);
  const [genreLoading, setGenreLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [adMuted, setAdMuted] = useState(true);
  const [spotlightLoading, setSpotlightLoading] = useState(false);

  useEffect(() => {
    if (selectedGenre === 'for-you') {
      setGenreFeed(null);
      return;
    }

    let cancelled = false;
    setGenreLoading(true);
    ytMusicApi
      .getGenre(selectedGenre)
      .then((res) => {
        if (!cancelled) setGenreFeed(res);
      })
      .catch(() => {
        if (!cancelled) setGenreFeed(null);
      })
      .finally(() => {
        if (!cancelled) setGenreLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedGenre]);

  const sections = data?.sections || [];

  const allHomeTracks = useMemo(
    () => sections.flatMap((s) => s.tracks || []),
    [sections]
  );

  const allHomeCards = useMemo(
    () => sections.flatMap((s) => s.cards || []),
    [sections]
  );

  // Two-column Spotify-style quick-access tiles (8 items: mix of playlists, albums, and top picks)
  const quickGridItems = useMemo<Array<{ id: string; title: string; thumbnail: string; card?: MediaCardItem; track?: TrackItem }>>(() => {
    const items: Array<{ id: string; title: string; thumbnail: string; card?: MediaCardItem; track?: TrackItem }> = [];
    const seen = new Set<string>();

    for (const card of allHomeCards) {
      if (items.length >= 8) break;
      if (!card.id || seen.has(card.id)) continue;
      seen.add(card.id);
      items.push({
        id: card.id,
        title: card.title,
        thumbnail: card.thumbnail,
        card,
      });
    }

    for (const track of allHomeTracks) {
      if (items.length >= 8) break;
      if (!track.id || seen.has(track.id)) continue;
      seen.add(track.id);
      items.push({
        id: track.id,
        title: track.title,
        thumbnail: track.thumbnail,
        track,
      });
    }

    return items;
  }, [allHomeCards, allHomeTracks]);

  // "Jump back in" combines recent listening history with fresh albums/playlists
  const jumpBackInCards = useMemo<Array<{ id: string; title: string; subtitle: string; thumbnail: string; track?: TrackItem; card?: MediaCardItem }>>(() => {
    const out: Array<{ id: string; title: string; subtitle: string; thumbnail: string; track?: TrackItem; card?: MediaCardItem }> = [];
    const seen = new Set<string>();

    for (const track of recentTracks) {
      if (out.length >= 10) break;
      if (!track.id || seen.has(track.id)) continue;
      seen.add(track.id);
      out.push({
        id: track.id,
        title: track.title,
        subtitle: track.artists.map((a) => a.name).join(', ') || 'Recently played',
        thumbnail: track.thumbnail,
        track,
      });
    }

    for (const card of allHomeCards.slice(4)) {
      if (out.length >= 10) break;
      if (!card.id || seen.has(card.id)) continue;
      seen.add(card.id);
      out.push({
        id: card.id,
        title: card.title,
        subtitle: card.subtitle || 'Playlist',
        thumbnail: card.thumbnail,
        card,
      });
    }

    for (const track of allHomeTracks.slice(0, 10)) {
      if (out.length >= 10) break;
      if (!track.id || seen.has(track.id)) continue;
      seen.add(track.id);
      out.push({
        id: track.id,
        title: track.title,
        subtitle: track.artists.map((a) => a.name).join(', '),
        thumbnail: track.thumbnail,
        track,
      });
    }

    return out;
  }, [recentTracks, allHomeCards, allHomeTracks]);

  const handleLoadMoreGenre = async () => {
    if (!genreFeed?.nextToken || loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await ytMusicApi.searchMore(genreFeed.nextToken, 'song');
      setGenreFeed((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.tracks.map((t) => t.id));
        const fresh = more.tracks.filter((t) => !existingIds.has(t.id));
        return {
          ...prev,
          tracks: [...prev.tracks, ...fresh],
          nextToken: more.nextToken,
        };
      });
    } finally {
      setLoadingMore(false);
    }
  };

  const handlePlaySpotlight = async () => {
    if (allHomeTracks.length > 0) {
      onPlayTrack(allHomeTracks[0], allHomeTracks.slice(0, 20));
      return;
    }
    setSpotlightLoading(true);
    try {
      const res = await ytMusicApi.getGenre('desi');
      if (res.tracks.length > 0) {
        onPlayTrack(res.tracks[0], res.tracks);
      }
    } finally {
      setSpotlightLoading(false);
    }
  };

  const handlePlayCategoryCollection = async (genreSlug: string) => {
    setSpotlightLoading(true);
    try {
      const res = await ytMusicApi.getGenre(genreSlug);
      if (res.tracks.length > 0) {
        onPlayTrack(res.tracks[0], res.tracks);
        return;
      }
    } catch {
      // Fallback to loaded home tracks if genre search is limited
    } finally {
      setSpotlightLoading(false);
    }
    if (allHomeTracks.length > 0) {
      onPlayTrack(allHomeTracks[0], allHomeTracks);
    }
  };

  const userInitial =
    (authUser?.displayName || authUser?.email || 'P').trim().charAt(0).toUpperCase();

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse pb-8">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-full bg-[#1C1C22]" />
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-9 w-20 rounded-full bg-[#1C1C22]" />
          ))}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-14 rounded-lg bg-[#1C1C22]" />
          ))}
        </div>
        <div className="h-56 rounded-2xl bg-[#16161B]" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="aspect-square rounded-xl bg-[#1C1C22]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="py-20 text-center space-y-4">
        <h1 className="font-display text-xl font-semibold text-zinc-200">Unable to reach Meloori</h1>
        <p className="text-sm text-zinc-400">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#1ED760] text-black text-sm font-semibold hover:bg-[#1FDF64] cursor-pointer"
        >
          <RefreshCw aria-hidden="true" className="w-4 h-4" />
          <span>Retry Connection</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-7 pb-8">
      <h1 className="sr-only">Meloori - Every Mood Has a Melody</h1>

      {/* Top Row: Profile Avatar + Category Tabs (All, Music, Podcasts, Audiobooks) + Android Launcher */}
      <div className="flex items-center justify-between gap-3">
        <div
          role="region"
          aria-label="Browse content categories"
          className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar min-w-0"
        >
          <button
            type="button"
            onClick={authUser ? onOpenAccount : onOpenAuth}
            aria-label={authUser ? 'Open your profile' : 'Sign in to Meloori'}
            className="w-9 h-9 rounded-full shrink-0 overflow-hidden bg-[#D97736] text-black font-bold text-sm flex items-center justify-center ring-1 ring-white/15 hover:scale-105 transition-transform cursor-pointer"
          >
            {authUser?.photoURL ? (
              <img
                src={authUser.photoURL}
                alt={authUser.displayName || 'Profile avatar'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{userInitial}</span>
            )}
          </button>

          {CATEGORY_TABS.map((tab) => {
            const active = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setActiveCategory(tab.id);
                  if (tab.id === 'all' || tab.id === 'music') {
                    setSelectedGenre('for-you');
                  }
                }}
                className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1ED760] text-black'
                    : 'bg-[#232327] text-white hover:bg-[#2F2F35]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onNavigate({ view: 'android-home' })}
          className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#1C1C21] hover:bg-[#27272E] border border-white/[0.08] text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#1ED760]" aria-hidden="true" />
          <span>Android Home</span>
        </button>
      </div>

      {/* PODCASTS TAB */}
      {activeCategory === 'podcasts' && (
        <section aria-labelledby="podcasts-heading" className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 id="podcasts-heading" className="font-display text-xl sm:text-2xl font-bold text-white">
                Music Podcasts &amp; Radio Shows
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                Curated artist conversations, weekly studio mixes, and uninterrupted sound sessions.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {PODCAST_SHOWS.map((show) => (
              <button
                key={show.id}
                type="button"
                onClick={() => void handlePlayCategoryCollection(show.genreSlug)}
                className="group flex items-center gap-3.5 p-3 rounded-xl bg-[#18181C] hover:bg-[#24242A] border border-white/[0.06] text-left transition-colors cursor-pointer"
              >
                <div className="w-20 h-20 rounded-lg overflow-hidden shrink-0 bg-[#111114]">
                  <img
                    src={show.cover}
                    alt={show.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-sm font-semibold text-white line-clamp-2">{show.title}</div>
                  <div className="text-xs text-zinc-400 truncate">
                    {show.host} · {show.duration}
                  </div>
                </div>
                <span className="w-10 h-10 rounded-full bg-[#1ED760] text-black flex items-center justify-center shrink-0 opacity-95 group-hover:scale-105 transition-transform">
                  <Play className="w-4 h-4 fill-black ml-0.5" aria-hidden="true" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* AUDIOBOOKS TAB */}
      {activeCategory === 'audiobooks' && (
        <section aria-labelledby="audiobooks-heading" className="space-y-5">
          <div>
            <h2 id="audiobooks-heading" className="font-display text-xl sm:text-2xl font-bold text-white">
              Audiobooks &amp; Focus Chapters
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
              Long-form nocturnal listening, ambient soundscapes, and acoustic chapters.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {AUDIOBOOK_CHAPTERS.map((book) => (
              <button
                key={book.id}
                type="button"
                onClick={() => void handlePlayCategoryCollection(book.genreSlug)}
                className="group rounded-xl bg-[#18181C] hover:bg-[#232329] border border-white/[0.06] p-3 text-left transition-colors flex flex-col gap-3 cursor-pointer"
              >
                <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-[#111114]">
                  <img
                    src={book.cover}
                    alt={book.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <span className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full bg-[#1ED760] text-black flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                    <Play className="w-4 h-4 fill-black ml-0.5" aria-hidden="true" />
                  </span>
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-semibold text-white line-clamp-2">{book.title}</div>
                  <div className="text-xs text-zinc-400 truncate">
                    {book.author} · {book.duration}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ALL & MUSIC TABS */}
      {(activeCategory === 'all' || activeCategory === 'music') && (
        <>
          {/* Two-Column Quick Playlist & Album Grid (Spotify-Style Tiles) */}
          {quickGridItems.length > 0 && selectedGenre === 'for-you' && (
            <section aria-label="Quick picks and playlists">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
                {quickGridItems.map((item) => {
                  const isCurrent = item.track && currentTrack?.id === item.track.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.card) {
                          if (item.card.itemType === 'album') {
                            onNavigate({ view: 'album', id: item.card.id });
                          } else if (item.card.itemType === 'playlist') {
                            onNavigate({ view: 'playlist', id: item.card.id });
                          } else if (item.card.itemType === 'artist') {
                            onNavigate({ view: 'artist', id: item.card.id });
                          } else {
                            onPlayTrack({
                              id: item.card.id,
                              title: item.card.title,
                              artists: item.card.artists || [{ name: item.card.subtitle }],
                              thumbnail: item.card.thumbnail,
                              itemType: 'song',
                            });
                          }
                        } else if (item.track) {
                          onPlayTrack(item.track, allHomeTracks);
                        }
                      }}
                      className={`group flex items-center gap-2.5 rounded-lg overflow-hidden text-left transition-colors min-h-[56px] cursor-pointer ${
                        isCurrent
                          ? 'bg-[#2C2C34] ring-1 ring-[#1ED760]/60'
                          : 'bg-[#212126] hover:bg-[#2C2C33]'
                      }`}
                    >
                      <Artwork
                        src={item.thumbnail}
                        alt={item.title}
                        className="w-14 h-14 shrink-0"
                        rounded="sm"
                        width={56}
                        height={56}
                        sizes="56px"
                      />
                      <span className="text-xs sm:text-[13px] font-semibold text-white line-clamp-2 pr-2.5 leading-tight flex-1">
                        {item.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Featured Spotlight / Advertisement Section (Screenshot 1) */}
          {activeCategory === 'all' && selectedGenre === 'for-you' && (
            <section aria-label="Featured spotlight">
              <div className="rounded-2xl bg-[#16161B] border border-white/[0.08] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-xs font-medium text-zinc-300">Advertisement</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAdMuted((m) => !m)}
                      aria-label={adMuted ? 'Unmute featured preview' : 'Mute featured preview'}
                      className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                    >
                      {adMuted ? (
                        <VolumeX className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'android-home' })}
                      className="text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
                    >
                      Android View
                    </button>
                  </div>
                </div>

                <div className="relative h-44 sm:h-52 w-full overflow-hidden bg-black">
                  <img
                    src={featuredSpotlightCover}
                    alt="Meloori Featured Studio Mix"
                    className="w-full h-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#16161B] via-black/30 to-transparent"
                  />
                </div>

                <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-semibold text-white truncate">
                      Filtr India · Meloori Fresh Hits
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
                      Non-stop trending tracks with continuous background playback
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={spotlightLoading}
                    onClick={() => void handlePlaySpotlight()}
                    className="px-5 py-2.5 rounded-full bg-white text-black hover:bg-zinc-200 active:scale-[0.98] text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {spotlightLoading ? 'Starting...' : 'Listen now'}
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Jump Back In Section */}
          {jumpBackInCards.length > 0 && selectedGenre === 'for-you' && (
            <section aria-labelledby="section-jump-back-in" className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 id="section-jump-back-in" className="font-display text-xl sm:text-2xl font-bold text-white">
                  Jump back in
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'explore' })}
                  className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  Show all
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4">
                {jumpBackInCards.slice(0, 10).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      if (entry.track) {
                        onPlayTrack(entry.track, recentTracks.length > 0 ? recentTracks : allHomeTracks);
                      } else if (entry.card) {
                        if (entry.card.itemType === 'album') {
                          onNavigate({ view: 'album', id: entry.card.id });
                        } else if (entry.card.itemType === 'playlist') {
                          onNavigate({ view: 'playlist', id: entry.card.id });
                        } else if (entry.card.itemType === 'artist') {
                          onNavigate({ view: 'artist', id: entry.card.id });
                        }
                      }
                    }}
                    className="group text-left space-y-2.5 rounded-xl p-2 -m-2 hover:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-[#18181D]">
                      <Artwork
                        src={entry.thumbnail}
                        alt={entry.title}
                        className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                        rounded="lg"
                        width={240}
                        height={240}
                        sizes="(max-width: 640px) 45vw, 220px"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute right-2 bottom-2 w-10 h-10 rounded-full bg-[#1ED760] text-black flex items-center justify-center shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all"
                      >
                        <Play className="w-4 h-4 fill-black ml-0.5" />
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{entry.title}</div>
                      <div className="text-xs text-zinc-400 truncate mt-0.5">{entry.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Genre Filter Row (visible in Music tab or below Jump back in) */}
          <div
            role="region"
            aria-label="Filter music by genre"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
          >
            {GENRE_TABS.map((tab) => {
              const active = selectedGenre === tab.slug;
              return (
                <button
                  key={tab.slug}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedGenre(tab.slug)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 border cursor-pointer ${
                    active
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-[#16161B] text-zinc-300 border-white/[0.08] hover:text-white hover:bg-[#1E1E24]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Genre Feed OR Full Meloori Live Sections */}
          {selectedGenre !== 'for-you' ? (
            genreLoading ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-7 w-48 bg-[#141418] rounded" />
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="h-14 rounded-lg bg-[#141418]" />
                  ))}
                </div>
              </div>
            ) : genreFeed ? (
              <div className="space-y-10">
                {genreFeed.tracks.length > 0 && (
                  <section aria-labelledby="section-genre-tracks" className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <h2 id="section-genre-tracks" className="font-display text-xl font-semibold text-white">
                          {genreFeed.title} Tracks
                        </h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Live songs from Meloori · Auto-queues endless radio
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onPlayTrack(genreFeed.tracks[0], genreFeed.tracks)}
                        className="px-4 py-2 rounded-full text-xs font-semibold text-black bg-[#1ED760] hover:bg-[#1FDF64] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Play All
                      </button>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-1">
                      {genreFeed.tracks.map((track, idx) => (
                        <TrackRow
                          key={`${track.id}-${idx}`}
                          track={track}
                          index={idx}
                          isCurrent={currentTrack?.id === track.id}
                          isPlaying={isPlaying}
                          isLiked={likedIds.has(track.id)}
                          userPlaylists={userPlaylists}
                          onPlay={(t) => onPlayTrack(t, genreFeed.tracks)}
                          onToggleLike={onToggleLike}
                          onAddToQueue={onAddToQueue}
                          onAddToPlaylist={onAddToPlaylist}
                          onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                          onNavigate={onNavigate}
                          showAlbum={false}
                        />
                      ))}
                    </div>

                    {genreFeed.nextToken && (
                      <div className="pt-2">
                        <button
                          type="button"
                          disabled={loadingMore}
                          onClick={handleLoadMoreGenre}
                          className="h-10 px-5 rounded-lg bg-[#141418] border border-white/[0.1] hover:bg-[#1B1B22] text-xs font-medium text-zinc-200 inline-flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {loadingMore && <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />}
                          <span>{loadingMore ? 'Loading more songs...' : 'Load More Songs'}</span>
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {genreFeed.playlists.length > 0 && (
                  <section aria-labelledby="section-genre-playlists" className="space-y-4">
                    <h2 id="section-genre-playlists" className="font-display text-xl font-semibold text-white">
                      {genreFeed.title} Playlists
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {genreFeed.playlists.slice(0, 10).map((card) => (
                        <MediaCard key={card.id} item={card} onNavigate={onNavigate} />
                      ))}
                    </div>
                  </section>
                )}

                {genreFeed.albums.length > 0 && (
                  <section aria-labelledby="section-genre-albums" className="space-y-4">
                    <h2 id="section-genre-albums" className="font-display text-xl font-semibold text-white">
                      {genreFeed.title} Albums
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {genreFeed.albums.slice(0, 10).map((card) => (
                        <MediaCard key={card.id} item={card} onNavigate={onNavigate} />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            ) : null
          ) : (
            sections.map((section, idx) => {
              if (section.kind === 'tracks' && section.tracks && section.tracks.length > 0) {
                const displayTracks = section.tracks.slice(0, 14);
                const headingId = `section-home-${idx}`;
                return (
                  <section key={`${section.title}-${idx}`} aria-labelledby={headingId} className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <h2 id={headingId} className="font-display text-xl font-semibold text-white">
                          {section.title}
                        </h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Live from Meloori · Every Mood Has a Melody
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onPlayTrack(displayTracks[0], displayTracks)}
                        className="px-4 py-1.5 rounded-full text-xs font-semibold text-black bg-[#1ED760] hover:bg-[#1FDF64] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Play All
                      </button>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-1">
                      {displayTracks.map((track, trackIdx) => (
                        <TrackRow
                          key={track.id}
                          track={track}
                          isCurrent={currentTrack?.id === track.id}
                          isPlaying={isPlaying}
                          isLiked={likedIds.has(track.id)}
                          userPlaylists={userPlaylists}
                          onPlay={(t) => onPlayTrack(t, section.tracks)}
                          onToggleLike={onToggleLike}
                          onAddToQueue={onAddToQueue}
                          onAddToPlaylist={onAddToPlaylist}
                          onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                          onNavigate={onNavigate}
                          showAlbum={false}
                          priority={idx === 0 && trackIdx < 4}
                        />
                      ))}
                    </div>
                  </section>
                );
              }

              if (section.kind === 'cards' && section.cards && section.cards.length > 0) {
                const headingId = `section-home-${idx}`;
                return (
                  <section key={`${section.title}-${idx}`} aria-labelledby={headingId} className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 id={headingId} className="font-display text-xl font-semibold text-white">
                        {section.title}
                      </h2>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {section.cards.slice(0, 10).map((card, cardIdx) => (
                        <MediaCard
                          key={card.id}
                          item={card}
                          onNavigate={onNavigate}
                          onPlayTrack={(t) => onPlayTrack(t)}
                          priority={idx <= 1 && cardIdx < 3}
                        />
                      ))}
                    </div>
                  </section>
                );
              }

              return null;
            })
          )}
        </>
      )}
    </div>
  );
}
