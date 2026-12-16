import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  Compass,
  Crown,
  Disc3,
  Flame,
  FolderOpen,
  Heart,
  Home,
  Library,
  Music2,
  Pause,
  Play,
  Radio,
  Search,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { usePlaybackClock } from '../lib/playbackClock';
import type { TrackItem, ViewRoute } from '../types/music';
import { Artwork } from '../components/Artwork';
import { PWAInstallButton } from '../components/PWAInstallButton';
import animeSkyWallpaper from '../assets/images/anime_sky_wallpaper_1797424088876.jpg';

interface AndroidHomeViewProps {
  currentTrack: TrackItem | null;
  isPlaying: boolean;
  likedCount: number;
  recentTracks: TrackItem[];
  fallbackTracks: TrackItem[];
  onPlayTrack: (track: TrackItem, queue?: TrackItem[]) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSearchSubmit: (query: string) => void;
  onOpenNowPlaying: () => void;
  onOpenLibrary: () => void;
  onNavigate: (route: ViewRoute) => void;
}

interface LauncherFolderItem {
  id: string;
  label: string;
  color: string;
  onClick: () => void;
}

interface LauncherFolder {
  id: string;
  label: string;
  items: LauncherFolderItem[];
}

export function AndroidHomeView({
  currentTrack,
  isPlaying,
  likedCount,
  recentTracks,
  fallbackTracks,
  onPlayTrack,
  onTogglePlay,
  onPrev,
  onNext,
  onSearchSubmit,
  onOpenNowPlaying,
  onOpenLibrary,
  onNavigate,
}: AndroidHomeViewProps) {
  const { currentTime, duration } = usePlaybackClock();
  const [clockText, setClockText] = useState(() => {
    const now = new Date();
    return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  });
  const [searchText, setSearchText] = useState('');
  const [pageIndex, setPageIndex] = useState<0 | 1>(0);
  const [notifExpanded, setNotifExpanded] = useState(true);
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setClockText(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const displayTrack = currentTrack || recentTracks[0] || fallbackTracks[0] || null;
  const effectiveDuration = duration > 0 ? duration : displayTrack?.durationSeconds || 0;
  const progressPct =
    currentTrack && effectiveDuration > 0
      ? Math.min(100, (currentTime / effectiveDuration) * 100)
      : 0;

  const folders: LauncherFolder[] = [
    {
      id: 'moods',
      label: 'Music Moods',
      items: [
        {
          id: 'phonk',
          label: 'Phonk',
          color: 'bg-[#E11D48]',
          onClick: () => onSearchSubmit('phonk drift'),
        },
        {
          id: 'lofi',
          label: 'Lo-Fi',
          color: 'bg-[#2563EB]',
          onClick: () => onSearchSubmit('lofi chill beats'),
        },
        {
          id: 'desi',
          label: 'Bollywood',
          color: 'bg-[#D97706]',
          onClick: () => onSearchSubmit('hindi bollywood hits'),
        },
        {
          id: 'pop',
          label: 'Pop Hits',
          color: 'bg-[#16A34A]',
          onClick: () => onSearchSubmit('top pop hits'),
        },
      ],
    },
    {
      id: 'library',
      label: 'Collection',
      items: [
        {
          id: 'liked',
          label: 'Liked',
          color: 'bg-[#1ED760]',
          onClick: () => onNavigate({ view: 'library', tab: 'liked' }),
        },
        {
          id: 'recent',
          label: 'History',
          color: 'bg-[#7C3AED]',
          onClick: () => onNavigate({ view: 'library', tab: 'recent' }),
        },
        {
          id: 'playlists',
          label: 'Playlists',
          color: 'bg-[#0891B2]',
          onClick: () => onNavigate({ view: 'library', tab: 'playlists' }),
        },
        {
          id: 'account',
          label: 'Account',
          color: 'bg-[#3F3F46]',
          onClick: () => onNavigate({ view: 'account' }),
        },
      ],
    },
    {
      id: 'discover',
      label: 'Discover',
      items: [
        {
          id: 'explore',
          label: 'Explore',
          color: 'bg-[#059669]',
          onClick: () => onNavigate({ view: 'explore' }),
        },
        {
          id: 'charts',
          label: 'Charts',
          color: 'bg-[#DC2626]',
          onClick: () => onNavigate({ view: 'charts' }),
        },
        {
          id: 'artists',
          label: 'Artists',
          color: 'bg-[#9333EA]',
          onClick: () => onNavigate({ view: 'artists' }),
        },
        {
          id: 'moods-all',
          label: 'Genres',
          color: 'bg-[#EA580C]',
          onClick: () => onNavigate({ view: 'moods' }),
        },
      ],
    },
    {
      id: 'meloori-tools',
      label: 'Audio App',
      items: [
        {
          id: 'home-app',
          label: 'Meloori',
          color: 'bg-[#1ED760]',
          onClick: () => onNavigate({ view: 'home' }),
        },
        {
          id: 'now-playing',
          label: 'Player',
          color: 'bg-[#18181B]',
          onClick: () => {
            if (currentTrack) onOpenNowPlaying();
            else if (displayTrack) onPlayTrack(displayTrack, fallbackTracks);
          },
        },
        {
          id: 'premium',
          label: 'Premium',
          color: 'bg-[#CA8A04]',
          onClick: () => onNavigate({ view: 'premium' }),
        },
        {
          id: 'search-hub',
          label: 'Search',
          color: 'bg-[#0284C7]',
          onClick: () => onNavigate({ view: 'search', query: '', filter: 'all' }),
        },
      ],
    },
  ];

  const activeFolder = folders.find((f) => f.id === openFolderId) || null;
  const pageTwoTracks = (recentTracks.length > 0 ? recentTracks : fallbackTracks).slice(0, 6);

  return (
    <div className="min-h-[calc(100dvh-11rem)] flex flex-col lg:flex-row items-center lg:items-stretch justify-center gap-8 pb-6">
      {/* Android Phone Interactive Viewport */}
      <section
        aria-label="Interactive Android home screen"
        className="relative w-full max-w-[410px] min-h-[700px] h-[min(780px,calc(100dvh-10rem))] rounded-[36px] overflow-hidden border border-white/15 shadow-2xl bg-[#101214] flex flex-col select-none shrink-0"
      >
        {/* Full-Screen Anime Wallpaper */}
        <img
          src={animeSkyWallpaper}
          alt="Anime dusk landscape wallpaper"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/15 to-black/65"
        />

        {/* Android Status Bar + Dynamic Island Playback Pill */}
        <header className="relative z-20 px-5 pt-3 pb-2 flex items-center justify-between text-white text-xs font-semibold">
          <div className="flex items-center gap-2">
            <span className="font-mono tabular-nums">{clockText}</span>
            <span className="w-4 h-4 rounded-full bg-white text-black text-[10px] font-bold inline-flex items-center justify-center">
              G
            </span>
          </div>

          {/* Dynamic Island Music Playback Pill */}
          <button
            type="button"
            onClick={() => setNotifExpanded((v) => !v)}
            aria-label={notifExpanded ? 'Collapse music notification' : 'Expand music notification'}
            className="px-2.5 py-1 rounded-full bg-black/95 border border-white/15 flex items-center gap-2 shadow-lg hover:scale-[1.03] transition-transform cursor-pointer"
          >
            {displayTrack ? (
              <Artwork
                src={displayTrack.thumbnail}
                alt={displayTrack.title}
                className="w-4 h-4 shrink-0"
                rounded="full"
                width={16}
                height={16}
              />
            ) : (
              <Music2 className="w-3.5 h-3.5 text-[#1ED760]" aria-hidden="true" />
            )}
            <div className="flex items-end gap-[2px] h-3" aria-hidden="true">
              <span className={`w-[2px] rounded-full bg-[#38BDF8] ${isPlaying ? 'h-2.5 animate-pulse' : 'h-1.5'}`} />
              <span className={`w-[2px] rounded-full bg-[#1ED760] ${isPlaying ? 'h-3 animate-pulse' : 'h-1'}`} />
              <span className={`w-[2px] rounded-full bg-[#38BDF8] ${isPlaying ? 'h-2 animate-pulse' : 'h-1.5'}`} />
            </div>
          </button>

          <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
            <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
            <span>5G</span>
            <BatteryCharging className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
          </div>
        </header>

        {/* Scrollable Android Home Canvas */}
        <div className="relative z-10 flex-1 min-h-0 px-4 pt-2 pb-3 flex flex-col justify-between overflow-y-auto no-scrollbar gap-3">
          {/* Top Stack: Floating Music Notification + Google Search Widget */}
          <div className="space-y-3">
            {/* Floating Music Playback Notification */}
            {notifExpanded && displayTrack && (
              <div className="rounded-2xl bg-[#111317]/88 backdrop-blur-xl border border-white/15 p-3 shadow-xl space-y-2.5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (currentTrack) onOpenNowPlaying();
                      else onPlayTrack(displayTrack, fallbackTracks);
                    }}
                    className="w-11 h-11 rounded-xl overflow-hidden shrink-0 cursor-pointer"
                  >
                    <Artwork
                      src={displayTrack.thumbnail}
                      alt={displayTrack.title}
                      className="w-full h-full"
                      rounded="md"
                      width={44}
                      height={44}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (currentTrack) onOpenNowPlaying();
                      else onPlayTrack(displayTrack, fallbackTracks);
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-white truncate">{displayTrack.title}</div>
                    <div className="text-[11px] text-zinc-300 truncate">
                      {displayTrack.artists.map((a) => a.name).join(', ')}
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={onPrev}
                      aria-label="Previous track"
                      className="p-1.5 text-zinc-200 hover:text-white cursor-pointer"
                    >
                      <SkipBack className="w-4 h-4 fill-current" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (currentTrack) onTogglePlay();
                        else onPlayTrack(displayTrack, fallbackTracks);
                      }}
                      aria-label={currentTrack && isPlaying ? 'Pause' : 'Play'}
                      className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center cursor-pointer"
                    >
                      {currentTrack && isPlaying ? (
                        <Pause className="w-4 h-4 fill-black" aria-hidden="true" />
                      ) : (
                        <Play className="w-4 h-4 fill-black ml-0.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onNext}
                      aria-label="Next track"
                      className="p-1.5 text-zinc-200 hover:text-white cursor-pointer"
                    >
                      <SkipForward className="w-4 h-4 fill-current" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden" aria-hidden="true">
                  <div
                    className="h-full bg-[#1ED760] transition-[width] duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Google Search Widget */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (searchText.trim()) {
                  onSearchSubmit(searchText.trim());
                } else {
                  onNavigate({ view: 'search', query: '', filter: 'all' });
                }
              }}
              className="flex items-center gap-2.5 h-12 px-4 rounded-full bg-[#1E2024]/85 backdrop-blur-xl border border-white/15 shadow-lg"
            >
              <span className="text-base font-bold bg-gradient-to-r from-[#4285F4] via-[#EA4335] to-[#34A853] bg-clip-text text-transparent shrink-0">
                G
              </span>
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search songs & artists on Meloori"
                aria-label="Android home search widget"
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-white placeholder:text-zinc-300/80 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Search"
                className="p-1.5 text-zinc-200 hover:text-white cursor-pointer"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>

            {/* Page 1: Activity Widget + Quick App Icons */}
            {pageIndex === 0 ? (
              <div className="space-y-3 pt-1">
                {/* Listening Streak / Quick Mix Widget */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'library', tab: 'recent' })}
                    className="rounded-2xl bg-gradient-to-br from-[#6D28D9]/90 to-[#4C1D95]/90 backdrop-blur-md border border-white/15 p-3.5 text-left shadow-lg hover:brightness-110 transition-all cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-white">
                      <Flame className="w-4 h-4 text-amber-300 fill-amber-300" aria-hidden="true" />
                      <span className="font-display text-lg font-bold tabular-nums">
                        {recentTracks.length}
                      </span>
                    </div>
                    <div className="text-[11px] font-medium text-purple-100 mt-0.5">
                      Songs in History
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'library', tab: 'liked' })}
                    className="rounded-2xl bg-black/55 backdrop-blur-md border border-white/15 p-3.5 text-left shadow-lg hover:bg-black/65 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-white">
                      <Heart className="w-4 h-4 text-[#1ED760] fill-[#1ED760]" aria-hidden="true" />
                      <span className="font-display text-lg font-bold tabular-nums">{likedCount}</span>
                    </div>
                    <div className="text-[11px] font-medium text-zinc-200 mt-0.5">
                      Liked Favorites
                    </div>
                  </button>
                </div>

                {/* Direct App Icons Row */}
                <div className="grid grid-cols-4 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'home' })}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-[#1ED760] text-black flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                      <Disc3 className="w-7 h-7" aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-medium text-white drop-shadow">Meloori</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'explore' })}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-[#18181D]/90 border border-white/15 text-white flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                      <Compass className="w-6 h-6 text-[#1ED760]" aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-medium text-white drop-shadow">Explore</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (displayTrack) onPlayTrack(displayTrack, fallbackTracks);
                    }}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-[#18181D]/90 border border-white/15 text-white flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                      <Radio className="w-6 h-6 text-rose-400" aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-medium text-white drop-shadow">Play Radio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'account' })}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-[#18181D]/90 border border-white/15 text-white flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                      <User className="w-6 h-6 text-sky-400" aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-medium text-white drop-shadow">Profile</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Page 2: Recently Played & Instant Android Music Launcher Grid */
              <div className="rounded-2xl bg-black/55 backdrop-blur-xl border border-white/15 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Jump Back In</span>
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'home' })}
                    className="text-[11px] font-medium text-[#1ED760] hover:underline cursor-pointer"
                  >
                    Open App
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {pageTwoTracks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onPlayTrack(t, pageTwoTracks)}
                      className="flex items-center gap-2 p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-left transition-colors cursor-pointer"
                    >
                      <Artwork
                        src={t.thumbnail}
                        alt={t.title}
                        className="w-9 h-9 shrink-0"
                        rounded="md"
                        width={36}
                        height={36}
                      />
                      <span className="text-[11px] font-medium text-white truncate">{t.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Folders + Page Indicator Dots + Translucent Dock */}
          <div className="space-y-3">
            {/* 4 Interactive Android App Folders (Matching Screenshot 2 bottom grid) */}
            <div className="grid grid-cols-4 gap-3">
              {folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setOpenFolderId(folder.id)}
                  aria-label={`Open ${folder.label} folder`}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <div className="w-14 h-14 rounded-2xl bg-white/12 backdrop-blur-md border border-white/15 p-2 grid grid-cols-2 gap-1 group-hover:scale-105 transition-transform">
                    {folder.items.map((sub) => (
                      <span
                        key={sub.id}
                        className={`w-full h-full rounded-md ${sub.color} opacity-90`}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-medium text-white/90 truncate max-w-full drop-shadow">
                    {folder.label}
                  </span>
                </button>
              ))}
            </div>

            {/* Page Indicator Dots */}
            <div className="flex items-center justify-center gap-2" role="tablist" aria-label="Home screen pages">
              {[0, 1].map((idx) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={pageIndex === idx}
                  aria-label={`Home page ${idx + 1}`}
                  onClick={() => setPageIndex(idx as 0 | 1)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    pageIndex === idx ? 'w-5 bg-white' : 'w-2 bg-white/45 hover:bg-white/75'
                  }`}
                />
              ))}
            </div>

            {/* Bottom Frosted Dock */}
            <div className="rounded-[26px] bg-white/15 backdrop-blur-xl border border-white/15 px-4 py-2.5 flex items-center justify-around">
              <button
                type="button"
                onClick={() => onNavigate({ view: 'home' })}
                aria-label="Open Meloori Home"
                className="w-11 h-11 rounded-2xl bg-[#1ED760] text-black flex items-center justify-center shadow hover:scale-105 transition-transform cursor-pointer"
              >
                <Home className="w-5 h-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'search', query: '', filter: 'all' })}
                aria-label="Open Search"
                className="w-11 h-11 rounded-2xl bg-black/45 text-white flex items-center justify-center hover:bg-black/65 transition-colors cursor-pointer"
              >
                <Search className="w-5 h-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenLibrary}
                aria-label="Open Your Library"
                className="w-11 h-11 rounded-2xl bg-black/45 text-white flex items-center justify-center hover:bg-black/65 transition-colors cursor-pointer"
              >
                <Library className="w-5 h-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (currentTrack) onOpenNowPlaying();
                  else if (displayTrack) onPlayTrack(displayTrack, fallbackTracks);
                }}
                aria-label="Open Full Music Player"
                className="w-11 h-11 rounded-2xl bg-black/45 text-white flex items-center justify-center hover:bg-black/65 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Open Android Folder Popover */}
        {activeFolder && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${activeFolder.label} folder`}
            className="absolute inset-0 z-30 bg-black/70 backdrop-blur-md flex items-center justify-center p-6"
          >
            <div className="w-full rounded-3xl bg-[#1A1C20]/95 border border-white/15 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-white font-display font-semibold">
                  <FolderOpen className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
                  <span>{activeFolder.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenFolderId(null)}
                  aria-label="Close folder"
                  className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {activeFolder.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpenFolderId(null);
                      item.onClick();
                    }}
                    className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] transition-colors text-left cursor-pointer"
                  >
                    <span className={`w-9 h-9 rounded-xl ${item.color} shrink-0`} />
                    <span className="text-xs font-semibold text-white truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Desktop Companion Integration Panel (Ensures balanced desktop presence & native PWA install guide) */}
      <aside className="flex-1 max-w-md w-full flex flex-col justify-center space-y-5 px-2">
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#1ED760]">
            Android Home Integration
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Meloori on your Android Home Screen
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Control playback from the floating notification pill, launch your favorite moods from home folders, or install Meloori as a standalone Android app for uninterrupted background and lock-screen listening.
          </p>
        </div>

        <div className="rounded-2xl bg-[#141418] border border-white/[0.08] p-4 space-y-3">
          <div className="text-sm font-semibold text-white">Live Launcher Features</div>
          <ul className="space-y-2 text-xs text-zinc-300">
            <li>• Tap the top playback pill to expand or collapse live lock-screen controls.</li>
            <li>• Use the Google-style search widget to search songs and artists directly.</li>
            <li>• Tap any bottom folder to jump straight to Phonk, Lo-Fi, Bollywood, or Liked Songs.</li>
            <li>• Switch dots above the dock to preview Page 2 Jump Back In widgets.</li>
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'home' })}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1ED760] hover:bg-[#1FDF64] text-black text-xs sm:text-sm font-bold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Return to Music App</span>
          </button>

          <PWAInstallButton variant="account" />

          <button
            type="button"
            onClick={() => onNavigate({ view: 'premium' })}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer"
          >
            <Crown className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
            <span>Explore Features</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
