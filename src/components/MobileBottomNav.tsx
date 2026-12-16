import { memo } from 'react';
import { Compass, Home, Library, User } from 'lucide-react';
import type { AuthUser } from '../lib/firebase';
import type { ViewRoute } from '../types/music';

interface MobileBottomNavProps {
  route: ViewRoute;
  authUser: AuthUser | null;
  onNavigate: (route: ViewRoute) => void;
  onOpenLibrary: () => void;
  onOpenAccount: () => void;
}

export const MobileBottomNav = memo(function MobileBottomNav({
  route,
  authUser,
  onNavigate,
  onOpenLibrary,
  onOpenAccount,
}: MobileBottomNavProps) {
  const userInitial =
    (authUser?.displayName || authUser?.email || 'M').trim().charAt(0).toUpperCase();

  const items: Array<{
    id: 'home' | 'explore' | 'library' | 'account';
    label: string;
    active: boolean;
    onClick: () => void;
    icon: typeof Home;
  }> = [
    {
      id: 'home',
      label: 'Home',
      active: route.view === 'home',
      onClick: () => onNavigate({ view: 'home' }),
      icon: Home,
    },
    {
      id: 'explore',
      label: 'Explore',
      active:
        route.view === 'explore' ||
        route.view === 'charts' ||
        route.view === 'songs' ||
        route.view === 'albums' ||
        route.view === 'artists' ||
        route.view === 'moods' ||
        route.view === 'playlists' ||
        route.view === 'search',
      onClick: () => onNavigate({ view: 'explore' }),
      icon: Compass,
    },
    {
      id: 'library',
      label: 'Library',
      active: route.view === 'library',
      onClick: onOpenLibrary,
      icon: Library,
    },
    {
      id: 'account',
      label: authUser ? 'Profile' : 'Sign in',
      active: route.view === 'account' || route.view === 'auth',
      onClick: onOpenAccount,
      icon: User,
    },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden shrink-0 bg-[#0B0B0E]/95 backdrop-blur-md border-t border-white/[0.08] px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] z-40"
    >
      <div className="grid grid-cols-4 items-center gap-1 max-w-lg mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg transition-colors cursor-pointer ${
                item.active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.id === 'account' && authUser ? (
                authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName || 'Profile'}
                    referrerPolicy="no-referrer"
                    className={`w-5 h-5 rounded-full object-cover ${
                      item.active ? 'ring-2 ring-[#FF4D6D]' : 'ring-1 ring-white/20'
                    }`}
                  />
                ) : (
                  <span
                    className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                      item.active ? 'bg-[#FF2D55] text-white' : 'bg-white/15 text-zinc-200'
                    }`}
                  >
                    {userInitial}
                  </span>
                )
              ) : (
                <Icon
                  className={`w-5 h-5 ${item.active ? 'text-[#FF4D6D]' : ''}`}
                  strokeWidth={item.active ? 2.1 : 1.75}
                  aria-hidden="true"
                />
              )}
              <span className={`text-[10px] leading-tight ${item.active ? 'font-semibold text-white' : 'font-medium'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});
