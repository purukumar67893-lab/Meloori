import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Disc3,
  FileText,
  ListMusic,
  Loader2,
  LogIn,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { aiStudioApi } from '../lib/api';
import {
  commitSuccessfulAiGeneration,
  DAILY_AI_CREDIT_LIMIT,
  deleteAiGeneration,
  getFirebaseIdToken,
  type AuthUser,
} from '../lib/firebase';
import { TrackRow } from '../components/TrackRow';
import type {
  AiGenerationMode,
  AiGenerationRecord,
  TrackItem,
  UserPlaylist,
  UserProfileData,
  UserUsageData,
  ViewRoute,
} from '../types/music';

interface StudioViewProps {
  authUser: AuthUser | null;
  authReady: boolean;
  userProfile: UserProfileData | null;
  usage: UserUsageData | null;
  history: AiGenerationRecord[];
  currentTrack: TrackItem | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  userPlaylists: UserPlaylist[];
  onPlayTrack: (track: TrackItem, list?: TrackItem[]) => void;
  onToggleLike: (track: TrackItem) => void;
  onAddToQueue: (track: TrackItem) => void;
  onAddToPlaylist: (playlistId: string, track: TrackItem) => void;
  onCreatePlaylistWithTrack: (track: TrackItem) => void;
  onSaveGeneratedPlaylist: (name: string, description: string, tracks: TrackItem[]) => void;
  onUsageAndHistoryUpdated: (usage: UserUsageData, record: AiGenerationRecord) => void;
  onHistoryDeleted: (generationId: string) => void;
  onOpenAuth: (mode?: 'signin' | 'verify') => void;
  onNavigate: (route: ViewRoute) => void;
}

const MODE_META: Array<{
  id: AiGenerationMode;
  label: string;
  description: string;
  placeholder: string;
  icon: typeof ListMusic;
}> = [
  {
    id: 'playlist',
    label: 'AI Playlist',
    description: 'Curate real playable songs matched to your mood, scene, or activity.',
    placeholder: 'e.g., Late-night rain drive in Mumbai with soulful lo-fi & acoustic vibes...',
    icon: ListMusic,
  },
  {
    id: 'lyrics',
    label: 'Original Lyrics',
    description: 'Write original verses, chorus, and bridge tailored to any theme.',
    placeholder: 'e.g., Upbeat anthem about chasing dreams after sunset with synthwave energy...',
    icon: FileText,
  },
  {
    id: 'insight',
    label: 'Music Breakdown',
    description: 'Explore sonic DNA, instrumentation, tempo feel, and production ideas.',
    placeholder: 'e.g., Break down what makes modern melodic phonk hits feel hypnotic...',
    icon: Disc3,
  },
];

const QUICK_PROMPTS: Record<AiGenerationMode, string[]> = {
  playlist: [
    'Late-night rainy drive with chill R&B and Hindi lo-fi',
    'High-energy gym workout phonk and trap anthems',
    'Sunday morning acoustic coffeehouse melodies',
  ],
  lyrics: [
    'Nostalgic summer road trip with friends at golden hour',
    'Soulful heartbreak ballad in modern pop style',
    'Motivational comeback song with crisp hip-hop cadence',
  ],
  insight: [
    'How basslines and vocal chops shape modern synth-pop hooks',
    'Arrangement ideas for a dreamy ambient lo-fi track at 82 BPM',
    'Why acoustic guitar + subtle sub-bass works across genres',
  ],
};

const MOOD_CHIPS = ['Chill', 'Energetic', 'Romantic', 'Focus', 'Melancholic', 'Party', 'Late Night'];

export function StudioView({
  authUser,
  authReady,
  userProfile,
  usage,
  history,
  currentTrack,
  isPlaying,
  likedIds,
  userPlaylists,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onSaveGeneratedPlaylist,
  onUsageAndHistoryUpdated,
  onHistoryDeleted,
  onOpenAuth,
  onNavigate,
}: StudioViewProps) {
  const [mode, setMode] = useState<AiGenerationMode>('playlist');
  const [prompt, setPrompt] = useState('');
  const [mood, setMood] = useState('');
  const [genre, setGenre] = useState(userProfile?.favoriteGenre || '');
  const [language, setLanguage] = useState('');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<{
    title: string;
    content: string;
    mode: AiGenerationMode;
    tracks: TrackItem[];
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playlistSaved, setPlaylistSaved] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isVerifiedUser = Boolean(authUser && authUser.emailVerified);
  const remainingCredits = usage ? usage.remainingCredits : DAILY_AI_CREDIT_LIMIT;
  const dailyLimit = usage ? usage.dailyLimit : DAILY_AI_CREDIT_LIMIT;
  const usedCredits = usage ? usage.usedCredits : 0;
  const creditPercent = Math.min(100, Math.round((remainingCredits / dailyLimit) * 100));

  const activeModeMeta = MODE_META.find((m) => m.id === mode) || MODE_META[0];

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedUser || !authUser) {
      onOpenAuth(authUser ? 'verify' : 'signin');
      return;
    }

    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      setError('Please describe the mood, song idea, or playlist you want to generate.');
      return;
    }
    if (remainingCredits <= 0) {
      setError('You have used all 15 AI credits for today. Your credits reset at midnight.');
      return;
    }

    setError(null);
    setPlaylistSaved(false);
    setGenerating(true);

    try {
      const idToken = await getFirebaseIdToken(false);
      if (!idToken) {
        throw new Error('Could not verify your sign-in session. Please sign in again.');
      }

      const timezone =
        userProfile?.timezone ||
        usage?.timezone ||
        (() => {
          try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
          } catch {
            return 'UTC';
          }
        })();

      // Step 1: Call server-side Gemini endpoint (does NOT deduct client Firestore credits yet)
      const generated = await aiStudioApi.generate(idToken, {
        mode,
        prompt: cleanPrompt,
        mood: mood || undefined,
        genre: genre.trim() || undefined,
        language: language.trim() || undefined,
        trackTitle: currentTrack?.title,
        trackArtist: currentTrack?.artists.map((a) => a.name).join(', '),
        timezone,
      });

      // Step 2: Only after valid AI output succeeds, atomically deduct 1 credit and save history
      const committed = await commitSuccessfulAiGeneration({
        uid: authUser.uid,
        mode: generated.mode,
        prompt: cleanPrompt,
        title: generated.title,
        content: generated.content,
        timezone,
      });

      setActiveResult({
        title: generated.title,
        content: generated.content,
        mode: generated.mode,
        tracks: generated.tracks || [],
      });
      onUsageAndHistoryUpdated(committed.usage, committed.generation);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'AI generation could not be completed. No credits were deducted.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteHistoryItem = async (generationId: string) => {
    if (!authUser || !isVerifiedUser) return;
    setDeletingId(generationId);
    try {
      await deleteAiGeneration(authUser.uid, generationId);
      onHistoryDeleted(generationId);
    } catch {
      setError('Unable to delete this saved AI creation right now.');
    } finally {
      setDeletingId(null);
    }
  };

  if (!authReady) {
    return (
      <div className="space-y-6 animate-pulse py-4">
        <div className="h-28 rounded-2xl bg-[#141418]" />
        <div className="h-64 rounded-2xl bg-[#141418]" />
      </div>
    );
  }

  if (!isVerifiedUser) {
    return (
      <div className="py-6 md:py-10 pb-16 max-w-2xl mx-auto">
        <div className="rounded-2xl bg-[#141418] border border-white/[0.08] p-6 md:p-8 space-y-5 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#D81B43]/15 border border-[#FF4D6D]/30 flex items-center justify-center mx-auto">
            <Sparkles className="w-6 h-6 text-[#FF4D6D]" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold text-white">Meloori AI Music Studio</h1>
            <p className="text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
              Sign in with Google or your verified Meloori account to unlock 15 free daily AI credits for
              mood-matched playlists, original lyrics, and music breakdowns.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenAuth(authUser ? 'verify' : 'signin')}
            className="h-10 px-6 rounded-lg bg-[#D81B43] hover:bg-[#BE123C] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>{authUser ? 'Verify Email to Continue' : 'Sign in to Use AI Studio'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      {/* Studio Header & Daily Credit Meter */}
      <section className="rounded-2xl bg-gradient-to-br from-[#1C121B] via-[#141418] to-[#121216] border border-white/[0.08] p-5 md:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FF4D6D]">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>Meloori AI Music Studio</span>
          </div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white tracking-tight">
            Every Mood Has a Melody
          </h1>
          <p className="text-xs md:text-sm text-zinc-400 max-w-xl">
            Curate playable mood mixes, write original lyrics, or explore track arrangement insights.
          </p>
        </div>

        <div className="w-full md:w-72 rounded-xl bg-[#0E0E12]/90 border border-white/[0.08] p-4 space-y-2.5 shrink-0">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium">Daily AI Credits</span>
            <span className="font-mono font-semibold text-white tabular-nums">
              {remainingCredits} / {dailyLimit} left
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#D81B43] to-[#FF4D6D] transition-all duration-300"
              style={{ width: `${creditPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>{usedCredits} used today</span>
            <span>Resets at midnight</span>
          </div>
        </div>
      </section>

      {/* Generator Panel */}
      <section className="rounded-2xl bg-[#141418] border border-white/[0.08] p-5 md:p-6 space-y-5">
        {/* Mode Tabs */}
        <div role="tablist" aria-label="AI Studio mode" className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {MODE_META.map((item) => {
            const Icon = item.icon;
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMode(item.id);
                  setError(null);
                }}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D81B43]/15 border-[#FF4D6D]/60 text-white'
                    : 'bg-[#0E0E12] border-white/[0.07] text-zinc-300 hover:border-white/[0.18]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Icon className={`w-4 h-4 ${active ? 'text-[#FF4D6D]' : 'text-zinc-400'}`} aria-hidden="true" />
                  <span>{item.label}</span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">{item.description}</p>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="ai-studio-prompt" className="text-xs font-medium text-zinc-200">
                Your creative prompt
              </label>
              {currentTrack && (
                <button
                  type="button"
                  onClick={() =>
                    setPrompt(
                      mode === 'playlist'
                        ? `Songs with the same vibe and energy as "${currentTrack.title}" by ${currentTrack.artists.map((a) => a.name).join(', ')}`
                        : mode === 'lyrics'
                          ? `Original song inspired by the mood of "${currentTrack.title}"`
                          : `Musical & production breakdown inspired by "${currentTrack.title}" by ${currentTrack.artists.map((a) => a.name).join(', ')}`
                    )
                  }
                  className="text-[11px] text-[#FF4D6D] hover:text-[#FF758F] font-medium cursor-pointer"
                >
                  Use Now Playing: {currentTrack.title}
                </button>
              )}
            </div>
            <textarea
              id="ai-studio-prompt"
              rows={3}
              maxLength={500}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={activeModeMeta.placeholder}
              className="w-full p-3.5 rounded-xl bg-[#0E0E12] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF4D6D] resize-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS[mode].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setPrompt(sample)}
                    className="px-2.5 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] text-[11px] text-zinc-300 transition-colors cursor-pointer text-left"
                  >
                    {sample}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums shrink-0">
                {prompt.length}/500
              </span>
            </div>
          </div>

          {/* Mood / Genre / Language refinements */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-zinc-300">Mood &amp; Style (optional)</span>
            <div className="flex flex-wrap gap-1.5">
              {MOOD_CHIPS.map((chip) => {
                const selected = mood === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setMood(selected ? '' : chip)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#D81B43] border-[#D81B43] text-white'
                        : 'bg-[#0E0E12] border-white/[0.08] text-zinc-300 hover:text-white'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-studio-genre" className="block text-xs font-medium text-zinc-400 mb-1">
                Genre
              </label>
              <input
                id="ai-studio-genre"
                type="text"
                maxLength={80}
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="e.g., Lo-Fi, Bollywood, Phonk, Indie Pop"
                className="w-full h-9 px-3 rounded-lg bg-[#0E0E12] border border-white/[0.09] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF4D6D]"
              />
            </div>
            <div>
              <label htmlFor="ai-studio-lang" className="block text-xs font-medium text-zinc-400 mb-1">
                Language / Region
              </label>
              <input
                id="ai-studio-lang"
                type="text"
                maxLength={60}
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                placeholder="e.g., English, Hindi, Punjabi, Instrumental"
                className="w-full h-9 px-3 rounded-lg bg-[#0E0E12] border border-white/[0.09] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF4D6D]"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 flex items-start gap-2.5 text-xs text-red-100"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-zinc-400">
              1 credit is used only after generation succeeds.
            </span>
            <button
              type="submit"
              disabled={generating || remainingCredits <= 0}
              className="h-10 px-6 rounded-lg bg-[#D81B43] hover:bg-[#BE123C] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {remainingCredits <= 0 ? 'Daily Limit Reached' : `Generate (${remainingCredits} left)`}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Active Result Card */}
      {activeResult && (
        <section
          aria-label="Generated AI result"
          className="rounded-2xl bg-[#141418] border border-[#FF4D6D]/30 p-5 md:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FF4D6D]">
                {MODE_META.find((m) => m.id === activeResult.mode)?.label || 'AI Result'}
              </span>
              <h2 className="font-display text-xl font-bold text-white break-words">
                {activeResult.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeResult.tracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onPlayTrack(activeResult.tracks[0], activeResult.tracks)}
                    className="h-9 px-4 rounded-lg bg-[#D81B43] hover:bg-[#BE123C] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" aria-hidden="true" />
                    <span>Play All ({activeResult.tracks.length})</span>
                  </button>
                  <button
                    type="button"
                    disabled={playlistSaved}
                    onClick={() => {
                      onSaveGeneratedPlaylist(
                        activeResult.title,
                        `Created in Meloori AI Music Studio`,
                        activeResult.tracks
                      );
                      setPlaylistSaved(true);
                    }}
                    className="h-9 px-3.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-70 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {playlistSaved ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>Saved to Library</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Save Playlist</span>
                      </>
                    )}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void handleCopy(`${activeResult.title}\n\n${activeResult.content}`, 'active')}
                className="h-9 px-3 rounded-lg bg-[#0E0E12] border border-white/[0.08] hover:border-white/[0.2] text-xs text-zinc-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedId === 'active' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {activeResult.tracks.length > 0 && (
            <div className="rounded-xl bg-[#0E0E12] border border-white/[0.06] divide-y divide-white/[0.04] p-2">
              {activeResult.tracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  isCurrent={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isLiked={likedIds.has(track.id)}
                  userPlaylists={userPlaylists}
                  onPlay={(t) => onPlayTrack(t, activeResult.tracks)}
                  onToggleLike={onToggleLike}
                  onAddToQueue={onAddToQueue}
                  onAddToPlaylist={onAddToPlaylist}
                  onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                  onNavigate={onNavigate}
                  showAlbum={false}
                />
              ))}
            </div>
          )}

          <div className="rounded-xl bg-[#0E0E12] border border-white/[0.06] p-4 text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
            {activeResult.content}
          </div>
        </section>
      )}

      {/* Saved AI Generation History */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-white">
            Saved AI Creations ({history.length})
          </h2>
        </div>

        {history.length === 0 ? (
          <div className="rounded-xl bg-[#141418] border border-white/[0.07] p-6 text-center text-xs text-zinc-400">
            Your generated playlists, original lyrics, and breakdowns will appear here automatically.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {history.map((item) => (
              <article
                key={item.id}
                className="rounded-xl bg-[#141418] border border-white/[0.08] p-4 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-[#FF4D6D]">
                        {MODE_META.find((m) => m.id === item.mode)?.label || item.mode}
                      </span>
                      <h3 className="font-display text-sm font-semibold text-white truncate">
                        {item.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopy(`${item.title}\n\n${item.content}`, item.id)}
                        aria-label={`Copy ${item.title}`}
                        className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => void handleDeleteHistoryItem(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="p-1.5 rounded-md text-zinc-400 hover:text-red-300 hover:bg-white/[0.06] disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-400 italic line-clamp-2">
                    Prompt: &ldquo;{item.prompt}&rdquo;
                  </p>
                  <div className="text-xs text-zinc-300 whitespace-pre-wrap line-clamp-5 leading-relaxed bg-[#0E0E12] rounded-lg p-3 border border-white/[0.05]">
                    {item.content}
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1">
                  <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveResult({
                        title: item.title,
                        content: item.content,
                        mode: item.mode,
                        tracks: [],
                      })
                    }
                    className="text-[#FF4D6D] hover:underline font-medium cursor-pointer"
                  >
                    Expand full view
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
