import { ArrowRight, CheckCircle2, Crown, Headphones, Lock, Smartphone, Wifi } from 'lucide-react';
import type { ViewRoute } from '../types/music';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface PremiumViewProps {
  onNavigate: (route: ViewRoute) => void;
}

const FEATURES = [
  {
    icon: Lock,
    title: 'Lock-Screen & Background Playback',
    description:
      'Keep music playing across WhatsApp, other websites, and screen lock with native Media Session metadata and lock-screen Next/Previous controls.',
  },
  {
    icon: Smartphone,
    title: 'Android Home Screen Integration',
    description:
      'Install Meloori on Android, iPhone, or desktop as a standalone PWA with floating media notifications and one-tap home screen launch.',
  },
  {
    icon: Headphones,
    title: 'Adaptive High-Bitrate Streaming',
    description:
      'Range-capable HTML5 audio streaming paired with seamless fallback sources and automatic endless radio queueing.',
  },
  {
    icon: Wifi,
    title: 'Synced Library Across Devices',
    description:
      'Save liked songs, custom playlists, and recently played history securely to your Meloori account across phone and laptop.',
  },
];

export function PremiumView({ onNavigate }: PremiumViewProps) {
  return (
    <div className="space-y-8 pb-10">
      <section className="rounded-3xl bg-gradient-to-br from-[#134E2E] via-[#12261C] to-[#111116] border border-white/[0.1] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#1ED760]">
            <Crown className="w-4 h-4" aria-hidden="true" />
            <span>Meloori Experience</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight">
            Built for uninterrupted listening on Android &amp; Desktop
          </h1>
          <p className="text-sm text-zinc-300 leading-relaxed">
            Every Meloori listener gets background audio playback, lock-screen artwork &amp; controls, synced playlists, and instant Android home screen launch—all free inside Meloori.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'android-home' })}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#1ED760] hover:bg-[#1FDF64] text-black text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            >
              <Smartphone className="w-4 h-4" aria-hidden="true" />
              <span>Open Android Home View</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <PWAInstallButton variant="account" />
          </div>
        </div>

        <div className="rounded-2xl bg-black/40 border border-white/[0.08] p-5 space-y-2.5 lg:w-72 shrink-0">
          <div className="text-xs font-semibold text-zinc-300">Included Right Now</div>
          {['Zero playback interruptions', 'Android Media Session API', 'Cloud-synced liked songs', 'Endless Up Next radio'].map(
            (item) => (
              <div key={item} className="flex items-center gap-2 text-xs text-white">
                <CheckCircle2 className="w-4 h-4 text-[#1ED760] shrink-0" aria-hidden="true" />
                <span>{item}</span>
              </div>
            )
          )}
        </div>
      </section>

      <section aria-labelledby="premium-features-heading" className="space-y-4">
        <h2 id="premium-features-heading" className="font-display text-xl font-bold text-white">
          Core Audio &amp; Mobile Capabilities
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl bg-[#141418] border border-white/[0.08] p-5 space-y-2"
              >
                <div className="w-10 h-10 rounded-xl bg-[#1ED760]/15 text-[#1ED760] flex items-center justify-center">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="font-display text-base font-semibold text-white">{feat.title}</h3>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{feat.description}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
