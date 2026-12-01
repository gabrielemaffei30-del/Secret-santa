import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ShieldCheck } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { HomeView } from './components/HomeView';
import { ParticipantView } from './components/ParticipantView';
import { SnowfallOverlay } from './components/SnowfallOverlay';
import { auth, formatAppError, googleProvider } from './firebase';
import {
  fetchPublicEventInfo,
  getMyParticipantState,
  isCurrentUserAdmin,
} from './services/firestoreService';
import type { ParticipantSessionInfo, PublicEventInfo } from './types';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((mod) => ({ default: mod.AdminDashboard }))
);

type AppRoute = 'home' | 'sorteggio' | 'admin';

const DEFAULT_PUBLIC_INFO: PublicEventInfo = {
  budget_min: 10,
  budget_max: 25,
  exchange_date: '2026-12-24',
  location: 'Da definire',
  rules: '',
  notes: '',
  registrations_open: true,
  draw_completed: false,
  draw_date: null,
  participant_count: 0,
  self_registered_name: null,
};

function getBasePathname(pathname: string): string {
  const withoutAdmin = pathname.replace(/\/admin\/?$/, '/');
  return withoutAdmin || '/';
}

function getInitialRoute(): AppRoute {
  const params = new URLSearchParams(window.location.search);
  if (params.get('invite')) return 'sorteggio';
  const normalizedPath = window.location.pathname.replace(/\/+$/, '');
  if (params.get('view') === 'admin' || normalizedPath.endsWith('/admin')) return 'admin';
  if (params.get('view') === 'sorteggio') return 'sorteggio';
  return 'home';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(getInitialRoute);

  const [inviteTokenFromUrl] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invite');
  });

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [publicInfo, setPublicInfo] = useState<PublicEventInfo>(DEFAULT_PUBLIC_INFO);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [participantSession, setParticipantSession] = useState<ParticipantSessionInfo | null>(
    null
  );
  const [isAdmin, setIsAdmin] = useState(false);
  const [publicLoadError, setPublicLoadError] = useState<string | null>(null);

  const loadPublicAndParticipantState = useCallback(async (user: User | null) => {
    setPublicLoadError(null);
    try {
      if (user && user.emailVerified) {
        const [myState, adminAllowed] = await Promise.all([
          getMyParticipantState(user),
          isCurrentUserAdmin(user),
        ]);
        setParticipantSession(myState);
        setIsAdmin(adminAllowed);
      } else {
        setParticipantSession(null);
        setIsAdmin(false);
      }
      const info = await fetchPublicEventInfo(user);
      setPublicInfo(info);
    } catch (err) {
      setPublicLoadError(
        formatAppError(err, 'Impossibile caricare i dati dell’evento in questo momento.')
      );
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      void loadPublicAndParticipantState(user);
    });
    return () => unsubscribe();
  }, [loadPublicAndParticipantState]);

  const refreshPublicInfo = useCallback(() => {
    void loadPublicAndParticipantState(auth.currentUser);
  }, [loadPublicAndParticipantState]);

  const handleSignInWithGoogle = useCallback(async (): Promise<User | null> => {
    const result = await signInWithPopup(auth, googleProvider);
    setFirebaseUser(result.user);
    try {
      const adminAllowed = await isCurrentUserAdmin(result.user);
      setIsAdmin(adminAllowed);
    } catch {
      setIsAdmin(false);
    }
    return result.user;
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setParticipantSession(null);
    setIsAdmin(false);
    void loadPublicAndParticipantState(null);
  }, [loadPublicAndParticipantState]);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    url.searchParams.delete('view');
    url.pathname = getBasePathname(url.pathname);
    if (next === 'admin') {
      url.searchParams.set('view', 'admin');
    } else if (next === 'sorteggio') {
      url.searchParams.set('view', 'sorteggio');
    }
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="relative min-h-screen bg-[#F4F7F5] text-zinc-900">
      <SnowfallOverlay />

      {/* Simple 3-zone header (Admin intentionally hidden from public nav) */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="font-editorial text-xl font-extrabold tracking-tight text-[#166534] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#166534]"
          >
            SECRET SANTA
          </button>

          <nav
            aria-label="Navigazione principale"
            className="hidden items-center gap-7 text-sm font-medium text-zinc-600 md:flex"
          >
            <button
              type="button"
              onClick={() => navigate('home')}
              className={`transition-colors hover:text-zinc-900 whitespace-nowrap shrink-0 ${
                route === 'home' ? 'font-semibold text-[#166534]' : ''
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigate('sorteggio')}
              className={`transition-colors hover:text-zinc-900 whitespace-nowrap shrink-0 ${
                route === 'sorteggio' ? 'font-semibold text-[#166534]' : ''
              }`}
            >
              Il Mio Sorteggio
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className={`inline-flex items-center gap-1.5 transition-colors hover:text-zinc-900 whitespace-nowrap shrink-0 ${
                  route === 'admin' ? 'font-semibold text-[#166534]' : ''
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
                <span>Area Admin</span>
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAdmin && route !== 'admin' && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-[#166534] transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Area Admin</span>
              </button>
            )}
            {route === 'home' ? (
              <button
                type="button"
                onClick={() => navigate('sorteggio')}
                className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B91C1C] whitespace-nowrap shrink-0"
              >
                Scopri il Regalo
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('home')}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0"
              >
                Torna alla Home
              </button>
            )}
          </div>
        </div>

        {/* Mobile compact nav */}
        <nav
          aria-label="Navigazione mobile"
          className="flex items-center justify-center gap-6 border-t border-zinc-200/80 px-4 py-2 text-xs font-medium text-zinc-600 md:hidden"
        >
          <button
            type="button"
            onClick={() => navigate('home')}
            className={route === 'home' ? 'font-semibold text-[#166534]' : ''}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => navigate('sorteggio')}
            className={route === 'sorteggio' ? 'font-semibold text-[#166534]' : ''}
          >
            Il Mio Sorteggio
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate('admin')}
              className={`inline-flex items-center gap-1 ${
                route === 'admin' ? 'font-semibold text-[#166534]' : ''
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
              <span>Area Admin</span>
            </button>
          )}
        </nav>
      </header>

      <main className="relative z-20 min-h-[calc(100vh-136px)]">
        {publicLoadError && (
          <div className="mx-auto max-w-5xl px-5 pt-6 sm:px-6">
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-[#DC2626]"
            >
              <span>{publicLoadError}</span>
              <button
                type="button"
                onClick={refreshPublicInfo}
                className="rounded-xl bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C]"
              >
                Riprova
              </button>
            </div>
          </div>
        )}
        {!authReady || loadingPublic ? (
          <div className="mx-auto max-w-5xl px-6 py-16">
            <div className="h-56 animate-pulse rounded-3xl border border-zinc-200 bg-white" />
          </div>
        ) : route === 'home' ? (
          <HomeView
            info={publicInfo}
            firebaseUser={firebaseUser}
            isAdmin={isAdmin}
            onSignInWithGoogle={handleSignInWithGoogle}
            onSignOut={handleSignOut}
            onGoToSorteggio={() => navigate('sorteggio')}
            onGoToAdmin={() => navigate('admin')}
            onRegistered={(participant) => {
              setParticipantSession(participant);
              refreshPublicInfo();
            }}
          />
        ) : route === 'sorteggio' ? (
          <ParticipantView
            info={publicInfo}
            firebaseUser={firebaseUser}
            isAdmin={isAdmin}
            inviteTokenFromUrl={inviteTokenFromUrl}
            participant={participantSession}
            onSignInWithGoogle={handleSignInWithGoogle}
            onAuthenticated={(part) => {
              setParticipantSession(part);
              refreshPublicInfo();
            }}
            onLogout={handleSignOut}
            onGoToHome={() => navigate('home')}
            onGoToAdmin={() => navigate('admin')}
            onUpdateParticipant={(updated) => setParticipantSession(updated)}
          />
        ) : (
          <Suspense
            fallback={
              <div className="mx-auto max-w-5xl px-6 py-16">
                <div className="h-56 animate-pulse rounded-3xl border border-zinc-200 bg-white" />
              </div>
            }
          >
            <AdminDashboard
              firebaseUser={firebaseUser}
              onSignInWithGoogle={handleSignInWithGoogle}
              onSignOut={handleSignOut}
              onPublicInfoChanged={refreshPublicInfo}
            />
          </Suspense>
        )}
      </main>

      <footer className="relative z-20 border-t border-zinc-200/80 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-5 text-xs text-zinc-500">
          <span className="font-editorial text-sm font-bold text-[#166534]">
            SECRET SANTA – Il Regalo Segreto
          </span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="hover:text-zinc-900"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigate('sorteggio')}
              className="hover:text-zinc-900"
            >
              Il Mio Sorteggio
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="font-medium text-[#166534] hover:underline"
              >
                Area Admin
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
