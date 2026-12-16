import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  registerMediaSessionHandlers,
  updateMediaSessionMetadata,
  updateMediaSessionPlaybackState,
  updateMediaSessionPositionState,
} from '../lib/mediaSession';
import type { TrackItem } from '../types/music';

export interface AudioEngineHandle {
  activateTrack: (videoId: string, startSeconds?: number, trackHint?: TrackItem | null) => void;
  setPlayState: (shouldPlay: boolean) => void;
  seekTo: (seconds: number, resumeIfPaused?: boolean) => void;
}

interface YouTubeAudioEngineProps {
  videoId: string | null;
  track: TrackItem | null;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  seekRequest: { seconds: number; nonce: number } | null;
  showVideoFrame: boolean;
  onCloseVideoFrame: () => void;
  onProgress: (currentTime: number, duration: number) => void;
  onPlaybackStateChange: (playing: boolean, buffering: boolean) => void;
  onEnded: () => void;
  onPlaybackError: (code: number) => void;
  onMediaPlayPause: (shouldPlay: boolean) => void;
  onMediaNext: () => void;
  onMediaPrev: () => void;
  onMediaSeekTo: (seconds: number) => void;
  trackTitle?: string;
}

function buildStreamUrl(videoId: string, trackHint?: TrackItem | null, refresh = false): string {
  const base = `/api/ytmusic/stream/${encodeURIComponent(videoId)}`;
  const params = new URLSearchParams();
  const title = trackHint?.title?.trim();
  const artist = trackHint?.artists
    ?.map((a) => a.name)
    .filter(Boolean)
    .join(', ')
    .trim();
  if (title) params.set('title', title.slice(0, 160));
  if (artist) params.set('artist', artist.slice(0, 100));
  if (refresh) params.set('refresh', '1');
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export const YouTubeAudioEngine = memo(
  forwardRef<AudioEngineHandle, YouTubeAudioEngineProps>(function YouTubeAudioEngine(
    {
      videoId,
      track,
      isPlaying,
      volume,
      muted,
      seekRequest,
      showVideoFrame,
      onCloseVideoFrame,
      onProgress,
      onPlaybackStateChange,
      onEnded,
      onPlaybackError,
      onMediaPlayPause,
      onMediaNext,
      onMediaPrev,
      onMediaSeekTo,
      trackTitle,
    },
    ref
  ) {
    const audioRef = useRef<HTMLAudioElement>(null);
    const iframeRef = useRef<HTMLIFrameElement>(null);

    const html5FailedIdsRef = useRef<Set<string>>(new Set());
    const html5RetryIdsRef = useRef<Map<string, number>>(new Map());
    const recoveringRef = useRef(false);
    const recoveryTimerRef = useRef<number | null>(null);
    const userPauseRequestedRef = useRef(false);
    const hiddenAtRef = useRef(0);
    const autoResumeUsedRef = useRef(false);
    const backgroundHandoffRef = useRef(false);
    const activeVideoIdRef = useRef<string | null>(videoId);
    const loadedAudioVideoIdRef = useRef<string | null>(null);
    const intentionalAudioPauseRef = useRef(false);
    const pendingSeekRef = useRef<number | null>(null);
    const lastAudioTimeRef = useRef(0);
    const lastIframeTimeRef = useRef(0);
    const lastIframeDurationRef = useRef(0);
    const lastPositionSyncAtRef = useRef(0);
    const prevShowVideoRef = useRef(showVideoFrame);

    const playerReadyRef = useRef(false);
    const playerStateRef = useRef<number>(-1);
    const iframeStartSecondsRef = useRef<number>(0);
    const initialAutoplayRef = useRef<number>(isPlaying ? 1 : 0);

    const shouldPreferIframe = (id: string | null, videoOpen: boolean): boolean => {
      if (!id) return false;
      return videoOpen || html5FailedIdsRef.current.has(id);
    };

    const [engineMode, setEngineMode] = useState<'html5' | 'iframe'>(() =>
      shouldPreferIframe(videoId, showVideoFrame) ? 'iframe' : 'html5'
    );
    const engineModeRef = useRef<'html5' | 'iframe'>(engineMode);
    engineModeRef.current = engineMode;

    const callbacksRef = useRef({
      onProgress,
      onPlaybackStateChange,
      onEnded,
      onPlaybackError,
      onMediaPlayPause,
      onMediaNext,
      onMediaPrev,
      onMediaSeekTo,
    });
    callbacksRef.current = {
      onProgress,
      onPlaybackStateChange,
      onEnded,
      onPlaybackError,
      onMediaPlayPause,
      onMediaNext,
      onMediaPrev,
      onMediaSeekTo,
    };

    const desiredRef = useRef({ isPlaying, volume, muted, showVideoFrame, track });
    desiredRef.current = { isPlaying, volume, muted, showVideoFrame, track };

    const syncMediaPosition = useCallback((positionSec: number, durationSec: number, rate = 1) => {
      const effectiveDuration =
        durationSec > 0
          ? durationSec
          : desiredRef.current.track?.durationSeconds || 0;
      if (effectiveDuration > 0) {
        updateMediaSessionPositionState(effectiveDuration, positionSec, rate);
      }
    }, []);

    // Reload the same <audio> element at the last position. Reusing the element (instead of
    // switching to the YouTube iframe) is what keeps playback alive while the page is backgrounded.
    const reloadHtml5Stream = useCallback((delayMs = 0) => {
      const id = activeVideoIdRef.current;
      if (!id) return;
      recoveringRef.current = true;
      if (recoveryTimerRef.current !== null) window.clearTimeout(recoveryTimerRef.current);

      recoveryTimerRef.current = window.setTimeout(() => {
        recoveryTimerRef.current = null;
        const audio = audioRef.current;
        if (!audio || activeVideoIdRef.current !== id || engineModeRef.current !== 'html5') {
          recoveringRef.current = false;
          return;
        }
        const resumeSec = Math.floor(
          audio.currentTime > 1 ? audio.currentTime : pendingSeekRef.current || lastAudioTimeRef.current || 0
        );
        if (resumeSec > 0) {
          pendingSeekRef.current = resumeSec;
          lastAudioTimeRef.current = resumeSec;
        }
        loadedAudioVideoIdRef.current = id;
        audio.src = buildStreamUrl(id, desiredRef.current.track, true);
        if (desiredRef.current.isPlaying) {
          void audio.play().catch((err: unknown) => {
            const name = err instanceof Error ? err.name : '';
            if (name === 'AbortError') return;
            if (name === 'NotAllowedError') {
              recoveringRef.current = false;
              callbacksRef.current.onPlaybackStateChange(false, false);
              updateMediaSessionPlaybackState('paused');
            }
          });
        }
      }, delayMs);
    }, []);

    useEffect(
      () => () => {
        if (recoveryTimerRef.current !== null) window.clearTimeout(recoveryTimerRef.current);
      },
      []
    );

    // Imperative controller for synchronous user-gesture playback (iOS Safari / Android Chrome)
    const startHtml5Track = useCallback(
      (nextId: string, startSeconds = 0, trackHint?: TrackItem | null, force = false) => {
        const audio = audioRef.current;
        if (!audio || !nextId) return;
        if (html5FailedIdsRef.current.has(nextId)) return;
        if (!force && desiredRef.current.showVideoFrame) return;
        userPauseRequestedRef.current = false;
        if (activeVideoIdRef.current !== nextId) recoveringRef.current = false;

        activeVideoIdRef.current = nextId;
        engineModeRef.current = 'html5';
        setEngineMode('html5');

        if (loadedAudioVideoIdRef.current !== nextId) {
          // Do not call audio.pause() or audio.load() before assigning audio.src:
          // pausing between tracks releases OS Audio Focus / MediaSession while backgrounded.
          html5RetryIdsRef.current.delete(nextId);
          loadedAudioVideoIdRef.current = nextId;
          lastAudioTimeRef.current = startSeconds > 0 ? startSeconds : 0;
          pendingSeekRef.current = startSeconds > 0 ? startSeconds : null;
          audio.volume = Math.max(0, Math.min(1, desiredRef.current.volume / 100));
          audio.muted = desiredRef.current.muted;
          audio.src = buildStreamUrl(nextId, trackHint || desiredRef.current.track);
        } else if (startSeconds > 0 && audio.readyState >= 1) {
          audio.currentTime = startSeconds;
        }

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err: unknown) => {
            if (activeVideoIdRef.current !== nextId || engineModeRef.current !== 'html5') return;
            const name = err instanceof Error ? err.name : '';
            if (name === 'AbortError') return;
            if (name === 'NotAllowedError') {
              callbacksRef.current.onPlaybackStateChange(false, false);
              updateMediaSessionPlaybackState('paused');
            }
          });
        }
      },
      []
    );

    const sendCommand = useCallback((func: string, args: unknown[] = []) => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      try {
        win.postMessage(
          JSON.stringify({
            event: 'command',
            func,
            args,
          }),
          '*'
        );
      } catch {
        // Ignore cross-origin postMessage errors during frame transitions
      }
    }, []);

    const registerListener = useCallback(() => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      try {
        win.postMessage(
          JSON.stringify({
            event: 'listening',
            id: 1,
            channel: 'widget',
          }),
          '*'
        );
      } catch {
        // Ignore
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        activateTrack: (nextVideoId: string, startSeconds = 0, trackHint?: TrackItem | null) => {
          if (!nextVideoId) return;
          initialAutoplayRef.current = 1;
          if (shouldPreferIframe(nextVideoId, desiredRef.current.showVideoFrame)) {
            if (audioRef.current && loadedAudioVideoIdRef.current) {
              intentionalAudioPauseRef.current = true;
              audioRef.current.pause();
              audioRef.current.removeAttribute('src');
              audioRef.current.load();
              loadedAudioVideoIdRef.current = null;
            }
            activeVideoIdRef.current = nextVideoId;
            playerReadyRef.current = false;
            playerStateRef.current = -1;
            lastAudioTimeRef.current = 0;
            lastIframeTimeRef.current = Math.max(0, startSeconds);
            iframeStartSecondsRef.current = Math.max(0, Math.floor(startSeconds));
            engineModeRef.current = 'iframe';
            setEngineMode('iframe');
            return;
          }
          startHtml5Track(nextVideoId, startSeconds, trackHint);
        },
        setPlayState: (shouldPlay: boolean) => {
          const currentId = activeVideoIdRef.current;
          if (!currentId) return;
          if (engineModeRef.current === 'html5' && audioRef.current) {
            const audio = audioRef.current;
            if (shouldPlay) {
              if (loadedAudioVideoIdRef.current !== currentId) {
                startHtml5Track(currentId, lastAudioTimeRef.current);
                return;
              }
              const p = audio.play();
              if (p && typeof p.catch === 'function') {
                p.catch((err: unknown) => {
                  const name = err instanceof Error ? err.name : '';
                  if (name === 'NotAllowedError') {
                    callbacksRef.current.onPlaybackStateChange(false, false);
                    updateMediaSessionPlaybackState('paused');
                  }
                });
              }
            } else {
              userPauseRequestedRef.current = true;
              audio.pause();
            }
            return;
          }
          if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand(shouldPlay ? 'playVideo' : 'pauseVideo');
          }
        },
        seekTo: (seconds: number, resumeIfPaused = false) => {
          const clamped = Math.max(0, seconds);
          if (engineModeRef.current === 'html5' && audioRef.current) {
            const audio = audioRef.current;
            lastAudioTimeRef.current = clamped;
            if (audio.readyState >= 1) {
              const dur = Number.isFinite(audio.duration) ? audio.duration : clamped;
              audio.currentTime = Math.min(clamped, dur || clamped);
              syncMediaPosition(audio.currentTime, dur);
            } else {
              pendingSeekRef.current = clamped;
            }
            if (resumeIfPaused && audio.paused) {
              void audio.play().catch(() => {
                // Handled by playback state listeners
              });
            }
            return;
          }
          if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            lastIframeTimeRef.current = clamped;
            sendCommand('seekTo', [clamped, true]);
            if (resumeIfPaused) {
              sendCommand('playVideo');
            }
            syncMediaPosition(clamped, lastIframeDurationRef.current);
          }
        },
      }),
      [startHtml5Track, sendCommand, syncMediaPosition]
    );

    // Media Session metadata sync (updates only when track metadata changes)
    useEffect(() => {
      updateMediaSessionMetadata(track);
    }, [track]);

    // Media Session playbackState sync
    useEffect(() => {
      if (!videoId) {
        updateMediaSessionPlaybackState('none');
        return;
      }
      updateMediaSessionPlaybackState(isPlaying ? 'playing' : 'paused');
    }, [videoId, isPlaying]);

    // Register Media Session lock-screen controls once and keep active across navigation
    useEffect(() => {
      return registerMediaSessionHandlers({
        onPlay: () => {
          if (engineModeRef.current === 'html5' && audioRef.current && loadedAudioVideoIdRef.current) {
            void audioRef.current.play().catch(() => {});
          } else if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand('playVideo');
          }
          callbacksRef.current.onMediaPlayPause(true);
        },
        onPause: () => {
          if (engineModeRef.current === 'html5' && audioRef.current) {
            userPauseRequestedRef.current = true;
            audioRef.current.pause();
          } else if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand('pauseVideo');
          }
          callbacksRef.current.onMediaPlayPause(false);
        },
        onNext: () => {
          callbacksRef.current.onMediaNext();
        },
        onPrev: () => {
          callbacksRef.current.onMediaPrev();
        },
        onSeekTo: (seconds) => {
          if (engineModeRef.current === 'html5' && audioRef.current) {
            const audio = audioRef.current;
            if (audio.readyState >= 1) {
              audio.currentTime = seconds;
              syncMediaPosition(seconds, audio.duration);
            } else {
              pendingSeekRef.current = seconds;
            }
          } else if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand('seekTo', [seconds, true]);
            syncMediaPosition(seconds, lastIframeDurationRef.current);
          }
          callbacksRef.current.onMediaSeekTo(seconds);
        },
        onSeekBy: (offset) => {
          const cur =
            engineModeRef.current === 'html5'
              ? audioRef.current?.currentTime ?? lastAudioTimeRef.current
              : lastIframeTimeRef.current;
          const nextTime = Math.max(0, cur + offset);
          if (engineModeRef.current === 'html5' && audioRef.current) {
            const audio = audioRef.current;
            if (audio.readyState >= 1) {
              audio.currentTime = nextTime;
              syncMediaPosition(nextTime, audio.duration);
            } else {
              pendingSeekRef.current = nextTime;
            }
          } else if (engineModeRef.current === 'iframe' && playerReadyRef.current) {
            sendCommand('seekTo', [nextTime, true]);
            syncMediaPosition(nextTime, lastIframeDurationRef.current);
          }
          callbacksRef.current.onMediaSeekTo(nextTime);
        },
      });
    }, [sendCommand, syncMediaPosition]);

    // Sync videoId and showVideoFrame transitions cleanly without reloading unchanged audio
    useEffect(() => {
      const prevShowVideo = prevShowVideoRef.current;
      prevShowVideoRef.current = showVideoFrame;

      if (!videoId) {
        activeVideoIdRef.current = null;
        if (loadedAudioVideoIdRef.current && audioRef.current) {
          intentionalAudioPauseRef.current = true;
          audioRef.current.pause();
          audioRef.current.removeAttribute('src');
          audioRef.current.load();
          loadedAudioVideoIdRef.current = null;
        }
        playerReadyRef.current = false;
        playerStateRef.current = -1;
        lastAudioTimeRef.current = 0;
        lastIframeTimeRef.current = 0;
        return;
      }

      const trackChanged = activeVideoIdRef.current !== videoId;
      if (trackChanged) {
        activeVideoIdRef.current = videoId;
        recoveringRef.current = false;
        html5RetryIdsRef.current.delete(videoId);
        playerReadyRef.current = false;
        playerStateRef.current = -1;
        lastAudioTimeRef.current = 0;
        lastIframeTimeRef.current = 0;
        lastIframeDurationRef.current = 0;
        iframeStartSecondsRef.current = 0;
        initialAutoplayRef.current = desiredRef.current.isPlaying ? 1 : 0;

        const nextMode = shouldPreferIframe(videoId, showVideoFrame) ? 'iframe' : 'html5';
        engineModeRef.current = nextMode;
        setEngineMode(nextMode);

        if (nextMode === 'html5') {
          if (loadedAudioVideoIdRef.current !== videoId && audioRef.current) {
            // Keep existing audio session continuous across track switches in background
            loadedAudioVideoIdRef.current = videoId;
            pendingSeekRef.current = null;
            audioRef.current.volume = Math.max(0, Math.min(1, desiredRef.current.volume / 100));
            audioRef.current.muted = desiredRef.current.muted;
            audioRef.current.src = buildStreamUrl(videoId, desiredRef.current.track);
            if (desiredRef.current.isPlaying) {
              void audioRef.current.play().catch((err: unknown) => {
                const name = err instanceof Error ? err.name : '';
                if (name === 'AbortError') return;
                if (name === 'NotAllowedError') {
                  callbacksRef.current.onPlaybackStateChange(false, false);
                  updateMediaSessionPlaybackState('paused');
                }
              });
            }
          }
        } else if (audioRef.current && loadedAudioVideoIdRef.current) {
          intentionalAudioPauseRef.current = true;
          audioRef.current.pause();
          loadedAudioVideoIdRef.current = null;
        }
        return;
      }

      // Same track, user toggled video frame on/off
      if (showVideoFrame !== prevShowVideo) {
        if (showVideoFrame) {
          const cur = Math.floor(audioRef.current?.currentTime || lastAudioTimeRef.current || 0);
          iframeStartSecondsRef.current = cur;
          initialAutoplayRef.current = desiredRef.current.isPlaying ? 1 : 0;
          if (audioRef.current && !audioRef.current.paused) {
            intentionalAudioPauseRef.current = true;
            audioRef.current.pause();
          }
          playerReadyRef.current = false;
          playerStateRef.current = -1;
          engineModeRef.current = 'iframe';
          setEngineMode('iframe');
        } else if (!html5FailedIdsRef.current.has(videoId)) {
          const resumeAt = Math.max(0, lastIframeTimeRef.current || lastAudioTimeRef.current || 0);
          engineModeRef.current = 'html5';
          setEngineMode('html5');
          const audio = audioRef.current;
          if (audio) {
            if (loadedAudioVideoIdRef.current !== videoId) {
              startHtml5Track(videoId, resumeAt);
            } else {
              if (resumeAt > 0 && audio.readyState >= 1) {
                audio.currentTime = resumeAt;
              } else if (resumeAt > 0) {
                pendingSeekRef.current = resumeAt;
              }
              if (desiredRef.current.isPlaying) {
                void audio.play().catch(() => {});
              }
            }
          }
        }
      }
    }, [videoId, showVideoFrame, startHtml5Track]);

    // Sync play / pause when state updates outside direct gesture
    useEffect(() => {
      if (!videoId) return;
      if (engineMode === 'html5' && audioRef.current && loadedAudioVideoIdRef.current === videoId) {
        const audio = audioRef.current;
        if (isPlaying && audio.paused) {
          const p = audio.play();
          if (p && typeof p.catch === 'function') {
            p.catch((err: unknown) => {
              const name = err instanceof Error ? err.name : '';
              if (name === 'NotAllowedError') {
                callbacksRef.current.onPlaybackStateChange(false, false);
                updateMediaSessionPlaybackState('paused');
              }
            });
          }
        } else if (!isPlaying && !audio.paused) {
          userPauseRequestedRef.current = true;
          audio.pause();
        }
        return;
      }

      if (engineMode === 'iframe' && playerReadyRef.current) {
        if (isPlaying && playerStateRef.current !== 1 && playerStateRef.current !== 3) {
          sendCommand('playVideo');
        } else if (!isPlaying && (playerStateRef.current === 1 || playerStateRef.current === 3)) {
          sendCommand('pauseVideo');
        }
      }
    }, [isPlaying, videoId, engineMode, sendCommand]);

    // Sync volume & mute across whichever engine is active
    useEffect(() => {
      if (audioRef.current) {
        audioRef.current.volume = Math.max(0, Math.min(1, volume / 100));
        audioRef.current.muted = muted;
      }
      if (videoId && engineMode === 'iframe' && playerReadyRef.current) {
        sendCommand('setVolume', [volume]);
        sendCommand(muted ? 'mute' : 'unMute');
      }
    }, [volume, muted, videoId, engineMode, sendCommand]);

    // Sync seek requests
    useEffect(() => {
      if (!videoId || !seekRequest) return;
      const target = Math.max(0, seekRequest.seconds);
      if (engineMode === 'html5' && audioRef.current) {
        const audio = audioRef.current;
        lastAudioTimeRef.current = target;
        if (audio.readyState >= 1) {
          if (Math.abs(audio.currentTime - target) > 0.35) {
            audio.currentTime = target;
          }
          syncMediaPosition(target, audio.duration);
        } else {
          pendingSeekRef.current = target;
        }
        return;
      }
      if (engineMode === 'iframe') {
        lastIframeTimeRef.current = target;
        sendCommand('seekTo', [target, true]);
        syncMediaPosition(target, lastIframeDurationRef.current);
      }
    }, [seekRequest, videoId, engineMode, sendCommand, syncMediaPosition]);

    // Preserve clock and OS media notification sync when returning from background / screen lock
    useEffect(() => {
      const isTouchDevice =
        typeof window !== 'undefined' &&
        (navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)').matches);

      const handleHidden = () => {
        hiddenAtRef.current = Date.now();
        autoResumeUsedRef.current = false;

        // Mobile browsers suspend YouTube iframes in background tabs. Hand playback over to the
        // persistent <audio> element so the song keeps going while another app/site is open.
        const id = activeVideoIdRef.current;
        if (
          isTouchDevice &&
          id &&
          engineModeRef.current === 'iframe' &&
          desiredRef.current.isPlaying &&
          !html5FailedIdsRef.current.has(id)
        ) {
          const resumeAt = Math.max(0, lastIframeTimeRef.current || 0);
          sendCommand('pauseVideo');
          playerReadyRef.current = false;
          playerStateRef.current = -1;
          backgroundHandoffRef.current = true;
          startHtml5Track(id, resumeAt, desiredRef.current.track, true);
        }
      };

      const handleVisibilityOrPageShow = () => {
        if (document.visibilityState === 'hidden') {
          handleHidden();
          return;
        }
        if (document.visibilityState !== 'visible') return;
        hiddenAtRef.current = 0;

        if (backgroundHandoffRef.current) {
          backgroundHandoffRef.current = false;
          const id = activeVideoIdRef.current;
          if (id && desiredRef.current.showVideoFrame && engineModeRef.current === 'html5' && audioRef.current) {
            const audio = audioRef.current;
            iframeStartSecondsRef.current = Math.floor(audio.currentTime || lastAudioTimeRef.current || 0);
            initialAutoplayRef.current = desiredRef.current.isPlaying ? 1 : 0;
            if (!audio.paused) {
              intentionalAudioPauseRef.current = true;
              audio.pause();
            }
            playerReadyRef.current = false;
            playerStateRef.current = -1;
            engineModeRef.current = 'iframe';
            setEngineMode('iframe');
            return;
          }
        }

        if (engineModeRef.current === 'html5' && audioRef.current && loadedAudioVideoIdRef.current) {
          const audio = audioRef.current;
          const dur =
            Number.isFinite(audio.duration) && audio.duration > 0
              ? audio.duration
              : desiredRef.current.track?.durationSeconds || 0;
          const cur = audio.currentTime || 0;
          lastAudioTimeRef.current = cur;
          callbacksRef.current.onProgress(cur, dur);
          const actuallyPlaying = !audio.paused && !audio.ended;
          updateMediaSessionPlaybackState(actuallyPlaying ? 'playing' : 'paused');
          syncMediaPosition(cur, dur, audio.playbackRate || 1);
          if (actuallyPlaying !== desiredRef.current.isPlaying) {
            callbacksRef.current.onPlaybackStateChange(actuallyPlaying, false);
          }
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityOrPageShow);
      window.addEventListener('pageshow', handleVisibilityOrPageShow);
      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityOrPageShow);
        window.removeEventListener('pageshow', handleVisibilityOrPageShow);
      };
    }, [syncMediaPosition, sendCommand, startHtml5Track]);

    // Stall watchdog + reconnect: background tabs on mobile often lose the network briefly when the
    // user switches apps. Instead of silently stopping, reload the stream at the same position.
    useEffect(() => {
      if (!videoId || engineMode !== 'html5') return;
      let lastTime = -1;
      let lastProgressAt = Date.now();

      const check = () => {
        const audio = audioRef.current;
        if (!audio || !loadedAudioVideoIdRef.current || !desiredRef.current.isPlaying || audio.ended) {
          lastProgressAt = Date.now();
          return;
        }
        if (audio.currentTime !== lastTime) {
          lastTime = audio.currentTime;
          lastProgressAt = Date.now();
          return;
        }
        const stalledFor = Date.now() - lastProgressAt;
        if (stalledFor >= 15000 && audio.readyState < 3 && navigator.onLine && !recoveringRef.current) {
          lastProgressAt = Date.now();
          reloadHtml5Stream(0);
        }
      };

      const handleOnline = () => {
        const audio = audioRef.current;
        if (!audio || !desiredRef.current.isPlaying || engineModeRef.current !== 'html5') return;
        if (audio.paused || audio.readyState < 3 || audio.error) {
          reloadHtml5Stream(300);
        }
      };

      const id = window.setInterval(check, 3000);
      window.addEventListener('online', handleOnline);
      return () => {
        window.clearInterval(id);
        window.removeEventListener('online', handleOnline);
      };
    }, [videoId, engineMode, reloadHtml5Stream]);

    // Listen for YouTube embed postMessage events (used in video mode or iframe fallback)
    useEffect(() => {
      const handleMessage = (event: MessageEvent) => {
        if (
          typeof event.origin !== 'string' ||
          (!event.origin.includes('youtube.com') && !event.origin.includes('youtube-nocookie.com'))
        ) {
          return;
        }
        if (engineModeRef.current !== 'iframe') return;

        let data: Record<string, unknown> | null = null;
        if (typeof event.data === 'string') {
          try {
            data = JSON.parse(event.data) as Record<string, unknown>;
          } catch {
            return;
          }
        } else if (event.data && typeof event.data === 'object') {
          data = event.data as Record<string, unknown>;
        }

        if (!data) return;

        const eventName = data.event;

        if (eventName === 'onReady') {
          playerReadyRef.current = true;
          sendCommand('setVolume', [desiredRef.current.volume]);
          sendCommand(desiredRef.current.muted ? 'mute' : 'unMute');
          if (desiredRef.current.isPlaying) {
            sendCommand('playVideo');
          }
        } else if (eventName === 'infoDelivery' && data.info && typeof data.info === 'object') {
          const info = data.info as Record<string, unknown>;

          if (typeof info.currentTime === 'number' || typeof info.duration === 'number') {
            const cur = typeof info.currentTime === 'number' ? info.currentTime : lastIframeTimeRef.current;
            const dur = typeof info.duration === 'number' ? info.duration : lastIframeDurationRef.current;
            lastIframeTimeRef.current = cur;
            if (dur > 0) lastIframeDurationRef.current = dur;
            callbacksRef.current.onProgress(cur, dur);

            const now = Date.now();
            if (now - lastPositionSyncAtRef.current >= 1000) {
              lastPositionSyncAtRef.current = now;
              syncMediaPosition(cur, dur);
            }
          }

          if (typeof info.playerState === 'number') {
            const state = info.playerState;
            if (state !== playerStateRef.current) {
              playerStateRef.current = state;
              if (state === 0) {
                callbacksRef.current.onPlaybackStateChange(false, false);
                callbacksRef.current.onEnded();
              } else if (state === 1) {
                callbacksRef.current.onPlaybackStateChange(true, false);
                syncMediaPosition(lastIframeTimeRef.current, lastIframeDurationRef.current);
              } else if (state === 2) {
                callbacksRef.current.onPlaybackStateChange(false, false);
                syncMediaPosition(lastIframeTimeRef.current, lastIframeDurationRef.current);
              } else if (state === 3) {
                callbacksRef.current.onPlaybackStateChange(desiredRef.current.isPlaying, true);
              }
            }
          }
        } else if (eventName === 'onStateChange' && typeof data.info === 'number') {
          const state = data.info;
          playerStateRef.current = state;
          if (state === 0) {
            callbacksRef.current.onPlaybackStateChange(false, false);
            callbacksRef.current.onEnded();
          } else if (state === 1) {
            callbacksRef.current.onPlaybackStateChange(true, false);
            syncMediaPosition(lastIframeTimeRef.current, lastIframeDurationRef.current);
          } else if (state === 2) {
            callbacksRef.current.onPlaybackStateChange(false, false);
            syncMediaPosition(lastIframeTimeRef.current, lastIframeDurationRef.current);
          } else if (state === 3) {
            callbacksRef.current.onPlaybackStateChange(desiredRef.current.isPlaying, true);
          }
        } else if (eventName === 'onError' && typeof data.info === 'number') {
          callbacksRef.current.onPlaybackError(data.info);
        }
      };

      window.addEventListener('message', handleMessage);
      return () => window.removeEventListener('message', handleMessage);
    }, [sendCommand, syncMediaPosition]);

    // Periodically ensure widget handshake when iframe engine is mounted
    useEffect(() => {
      if (!videoId || engineMode !== 'iframe') return;
      const id = window.setInterval(() => {
        if (!playerReadyRef.current) {
          registerListener();
        }
      }, 450);
      return () => window.clearInterval(id);
    }, [videoId, engineMode, registerListener]);

    const showIframe = Boolean(videoId && (showVideoFrame || engineMode === 'iframe'));
    const startParam = iframeStartSecondsRef.current > 0 ? `&start=${iframeStartSecondsRef.current}` : '';
    const originParam =
      typeof window !== 'undefined' && window.location.origin
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : '';
    const embedSrc = videoId
      ? `https://www.youtube.com/embed/${encodeURIComponent(
          videoId
        )}?enablejsapi=1&autoplay=${initialAutoplayRef.current}&controls=1&rel=0&playsinline=1&modestbranding=1${startParam}${originParam}`
      : '';

    return (
      <>
        {/* Single persistent HTML5 <audio> element kept alive across all route navigation */}
        <audio
          ref={audioRef}
          preload="auto"
          playsInline
          x-webkit-airplay="allow"
          aria-hidden="true"
          className="sr-only"
          onLoadStart={() => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            callbacksRef.current.onPlaybackStateChange(desiredRef.current.isPlaying, true);
          }}
          onLoadedMetadata={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            audio.volume = Math.max(0, Math.min(1, desiredRef.current.volume / 100));
            audio.muted = desiredRef.current.muted;

            if (pendingSeekRef.current !== null && pendingSeekRef.current > 0) {
              const target = pendingSeekRef.current;
              pendingSeekRef.current = null;
              if (Number.isFinite(audio.duration) && audio.duration > 0) {
                audio.currentTime = Math.min(target, audio.duration);
              } else {
                audio.currentTime = target;
              }
            }

            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            callbacksRef.current.onProgress(audio.currentTime || 0, dur);
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);

            if (desiredRef.current.isPlaying && audio.paused) {
              void audio.play().catch((err: unknown) => {
                const name = err instanceof Error ? err.name : '';
                if (name === 'NotAllowedError') {
                  callbacksRef.current.onPlaybackStateChange(false, false);
                  updateMediaSessionPlaybackState('paused');
                }
              });
            }
          }}
          onDurationChange={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);
          }}
          onCanPlay={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            if (!audio.paused) {
              callbacksRef.current.onPlaybackStateChange(true, false);
            }
          }}
          onPlaying={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            intentionalAudioPauseRef.current = false;
            userPauseRequestedRef.current = false;
            recoveringRef.current = false;
            html5RetryIdsRef.current.delete(activeVideoIdRef.current);
            const audio = e.currentTarget;
            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            lastAudioTimeRef.current = audio.currentTime || 0;
            callbacksRef.current.onPlaybackStateChange(true, false);
            updateMediaSessionPlaybackState('playing');
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);
          }}
          onWaiting={() => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            callbacksRef.current.onPlaybackStateChange(desiredRef.current.isPlaying, true);
          }}
          onStalled={() => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            if (!audioRef.current?.paused) {
              callbacksRef.current.onPlaybackStateChange(desiredRef.current.isPlaying, true);
            }
          }}
          onTimeUpdate={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            const cur = audio.currentTime || 0;
            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            lastAudioTimeRef.current = cur;
            callbacksRef.current.onProgress(cur, dur);

            const now = Date.now();
            if (now - lastPositionSyncAtRef.current >= 1000) {
              lastPositionSyncAtRef.current = now;
              syncMediaPosition(cur, dur, audio.playbackRate || 1);
            }
          }}
          onSeeked={(e) => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);
          }}
          onPause={(e) => {
            if (intentionalAudioPauseRef.current) {
              intentionalAudioPauseRef.current = false;
              return;
            }
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            const audio = e.currentTarget;
            if (audio.ended) return;
            if (recoveringRef.current) return;

            const userPaused = userPauseRequestedRef.current;
            userPauseRequestedRef.current = false;

            // Some Android OEM browsers pause media the moment the tab is backgrounded.
            // If the pause wasn't requested by the user and happened right as the page was hidden,
            // resume once so the music keeps playing while another site/app is open.
            const justHidden =
              document.visibilityState === 'hidden' &&
              hiddenAtRef.current > 0 &&
              Date.now() - hiddenAtRef.current < 2000;
            if (!userPaused && justHidden && desiredRef.current.isPlaying && !autoResumeUsedRef.current) {
              autoResumeUsedRef.current = true;
              window.setTimeout(() => {
                const el = audioRef.current;
                if (!el || !el.paused || !desiredRef.current.isPlaying) return;
                void el.play().catch(() => {
                  callbacksRef.current.onPlaybackStateChange(false, false);
                  updateMediaSessionPlaybackState('paused');
                });
              }, 250);
              return;
            }

            const dur =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : desiredRef.current.track?.durationSeconds || 0;
            callbacksRef.current.onPlaybackStateChange(false, false);
            updateMediaSessionPlaybackState('paused');
            syncMediaPosition(audio.currentTime || 0, dur, audio.playbackRate || 1);
          }}
          onEnded={() => {
            if (engineModeRef.current !== 'html5' || !activeVideoIdRef.current) return;
            // Advance straight to next track without flickering MediaSession to 'paused'
            callbacksRef.current.onEnded();
          }}
          onError={(e) => {
            const currentId = activeVideoIdRef.current;
            const audio = e.currentTarget;
            if (!currentId || engineModeRef.current !== 'html5' || !audio.getAttribute('src')) {
              return;
            }

            const resumeSec = Math.floor(
              audio.currentTime > 1
                ? audio.currentTime
                : pendingSeekRef.current || lastAudioTimeRef.current || 0
            );

            if (resumeSec > 0) {
              pendingSeekRef.current = resumeSec;
              lastAudioTimeRef.current = resumeSec;
            }

            const pageHidden = document.visibilityState === 'hidden';

            // Offline (e.g. switching networks while another app is open): wait for the
            // 'online' event, which reloads the stream, rather than burning retries.
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
              recoveringRef.current = true;
              return;
            }

            // Retry with a refreshed upstream URL and backoff. Background pages get more attempts
            // because the iframe fallback cannot play while the page is hidden on mobile.
            const attempts = html5RetryIdsRef.current.get(currentId) || 0;
            const maxAttempts = pageHidden ? 5 : 2;
            if (attempts < maxAttempts) {
              html5RetryIdsRef.current.set(currentId, attempts + 1);
              reloadHtml5Stream(attempts === 0 ? 0 : Math.min(8000, 1000 * 2 ** (attempts - 1)));
              return;
            }

            recoveringRef.current = false;
            html5FailedIdsRef.current.add(currentId);

            if (pageHidden) {
              // A hidden iframe would stay silent; move on to the next song instead.
              html5RetryIdsRef.current.delete(currentId);
              callbacksRef.current.onMediaNext();
              return;
            }

            // Preserve current position and transparently hand off to YouTube iframe fallback
            html5FailedIdsRef.current.add(currentId);
            intentionalAudioPauseRef.current = true;
            audio.pause();
            audio.removeAttribute('src');
            loadedAudioVideoIdRef.current = null;
            iframeStartSecondsRef.current = Math.max(0, resumeSec);
            initialAutoplayRef.current = desiredRef.current.isPlaying ? 1 : 0;
            playerReadyRef.current = false;
            playerStateRef.current = -1;
            engineModeRef.current = 'iframe';
            setEngineMode('iframe');
          }}
        />

        {showIframe && videoId && (
          <div
            role={showVideoFrame ? 'region' : undefined}
            aria-label={
              showVideoFrame
                ? trackTitle
                  ? `Video player for ${trackTitle}`
                  : 'Music video player'
                : undefined
            }
            className={
              showVideoFrame
                ? 'fixed bottom-24 right-4 sm:right-6 z-[60] w-[320px] sm:w-[380px] rounded-xl overflow-hidden bg-[#141418] border border-white/[0.12] shadow-2xl'
                : 'fixed bottom-0 right-0 w-[200px] h-[200px] opacity-[0.001] pointer-events-none z-0'
            }
            aria-hidden={!showVideoFrame}
          >
            {showVideoFrame && (
              <div className="flex items-center justify-between px-3 py-2 bg-[#18181F] border-b border-white/[0.08]">
                <span className="text-xs font-medium text-zinc-200 truncate pr-2">
                  {trackTitle || 'Music Video'}
                </span>
                <button
                  type="button"
                  onClick={onCloseVideoFrame}
                  aria-label="Minimize video"
                  className="p-1 text-zinc-400 hover:text-white rounded"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
            <div className="aspect-video w-full bg-black">
              <iframe
                key={`${videoId}-${iframeStartSecondsRef.current}`}
                ref={iframeRef}
                tabIndex={showVideoFrame ? undefined : -1}
                title={trackTitle ? `${trackTitle} audio player` : 'Meloori audio player'}
                src={embedSrc}
                onLoad={() => {
                  playerReadyRef.current = true;
                  registerListener();
                  sendCommand('setVolume', [desiredRef.current.volume]);
                  sendCommand(desiredRef.current.muted ? 'mute' : 'unMute');
                  if (desiredRef.current.isPlaying) {
                    sendCommand('playVideo');
                  }
                }}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        )}
      </>
    );
  })
);
