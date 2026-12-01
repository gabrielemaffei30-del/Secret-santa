import type { User } from 'firebase/auth';
import { EyeOff, Gift, Heart, Lock, LogOut, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { formatAppError } from '../firebase';
import {
  claimParticipantByCredentials,
  getMyParticipantState,
  revealMyAssignment,
  updateMyWishlist,
} from '../services/firestoreService';
import type { ParticipantSessionInfo, PublicEventInfo, RevealedRecipient } from '../types';
import { formatItalianDate } from '../utils/secretSanta';

interface ParticipantViewProps {
  info: PublicEventInfo;
  firebaseUser: User | null;
  isAdmin: boolean;
  inviteTokenFromUrl: string | null;
  participant: ParticipantSessionInfo | null;
  onSignInWithGoogle: () => Promise<User | null>;
  onAuthenticated: (participant: ParticipantSessionInfo) => void;
  onLogout: () => Promise<void>;
  onGoToHome: () => void;
  onGoToAdmin: () => void;
  onUpdateParticipant: (updated: ParticipantSessionInfo) => void;
}

function InteractiveGiftBox({ opened }: { opened: boolean }) {
  return (
    <div className="relative flex items-center justify-center py-2">
      <svg
        viewBox="0 0 200 180"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-40 w-44"
      >
        <circle cx="100" cy="96" r="76" fill="#ECFDF5" />

        {/* Box base */}
        <rect x="44" y="78" width="112" height="74" rx="12" fill="#DC2626" />
        <rect x="90" y="78" width="20" height="74" fill="#FBBF24" />
        <rect x="44" y="108" width="112" height="14" fill="#FBBF24" />

        {/* Animated Lid */}
        <motion.g
          initial={false}
          animate={
            opened
              ? { y: -26, rotate: -10, opacity: 0.95 }
              : { y: 0, rotate: 0, opacity: 1 }
          }
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: '40px 76px' }}
        >
          <rect x="36" y="58" width="128" height="24" rx="8" fill="#EF4444" />
          <rect x="90" y="58" width="20" height="24" fill="#FBBF24" />
          <path d="M100 58C86 38 66 40 68 52C70 62 88 60 100 58Z" fill="#F59E0B" />
          <path d="M100 58C114 38 134 40 132 52C130 62 112 60 100 58Z" fill="#F59E0B" />
          <circle cx="100" cy="57" r="7" fill="#D97706" />
        </motion.g>

        {opened && (
          <motion.g
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35 }}
          >
            <path d="M54 34L57 42L65 45L57 48L54 56L51 48L43 45L51 42L54 34Z" fill="#F59E0B" />
            <path d="M148 28L151 36L159 39L151 42L148 50L145 42L137 39L145 36L148 28Z" fill="#F59E0B" />
            <circle cx="100" cy="28" r="5" fill="#166534" />
          </motion.g>
        )}
      </svg>
    </div>
  );
}

export function ParticipantView({
  info,
  firebaseUser,
  isAdmin,
  inviteTokenFromUrl,
  participant,
  onSignInWithGoogle,
  onAuthenticated,
  onLogout,
  onGoToHome,
  onGoToAdmin,
  onUpdateParticipant,
}: ParticipantViewProps) {
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState('');
  const [revealedRecipient, setRevealedRecipient] = useState<RevealedRecipient | null>(null);
  const [revealVisible, setRevealVisible] = useState(false);

  const [wishlistDraft, setWishlistDraft] = useState(participant?.wishlist ?? '');
  const [wishlistSaving, setWishlistSaving] = useState(false);
  const [wishlistMessage, setWishlistMessage] = useState('');

  const claimedInviteRef = useRef<string | null>(null);

  useEffect(() => {
    setWishlistDraft(participant?.wishlist ?? '');
  }, [participant?.wishlist]);

  useEffect(() => {
    if (!inviteTokenFromUrl || !firebaseUser) return;
    const attemptKey = `${firebaseUser.uid}:${inviteTokenFromUrl}`;
    if (claimedInviteRef.current === attemptKey) return;
    claimedInviteRef.current = attemptKey;

    let active = true;
    setLoggingIn(true);
    setLoginError('');
    claimParticipantByCredentials(firebaseUser, { inviteToken: inviteTokenFromUrl })
      .then((session) => {
        if (!active) return;
        onAuthenticated(session);
      })
      .catch((err) => {
        if (!active) return;
        setLoginError(
          formatAppError(
            err,
            'Il link personale non è valido o è stato sostituito da un nuovo sorteggio.'
          )
        );
      })
      .finally(() => {
        if (active) setLoggingIn(false);
      });

    return () => {
      active = false;
    };
  }, [inviteTokenFromUrl, firebaseUser, onAuthenticated]);

  async function handleGoogleSignIn() {
    setLoginError('');
    setLoggingIn(true);
    try {
      const user = await onSignInWithGoogle();
      if (!user) return;
      if (inviteTokenFromUrl) {
        const session = await claimParticipantByCredentials(user, {
          inviteToken: inviteTokenFromUrl,
        });
        onAuthenticated(session);
      } else {
        const session = await getMyParticipantState(user);
        if (session) {
          onAuthenticated(session);
        }
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (!raw.includes('popup-closed-by-user') && !raw.includes('cancelled-popup-request')) {
        setLoginError(formatAppError(err, 'Accesso non riuscito.'));
      }
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleSwitchGoogleAccount() {
    setLoginError('');
    setLoggingIn(true);
    try {
      await onLogout();
      const user = await onSignInWithGoogle();
      if (!user) return;
      if (inviteTokenFromUrl) {
        const session = await claimParticipantByCredentials(user, {
          inviteToken: inviteTokenFromUrl,
        });
        onAuthenticated(session);
      } else {
        const session = await getMyParticipantState(user);
        if (session) {
          onAuthenticated(session);
        }
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (!raw.includes('popup-closed-by-user') && !raw.includes('cancelled-popup-request')) {
        setLoginError(formatAppError(err, 'Cambio account non riuscito.'));
      }
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleRevealClick() {
    if (!participant) return;
    setRevealError('');
    setRevealing(true);
    try {
      const res = await revealMyAssignment(participant.id);
      setRevealedRecipient(res.recipient);
      setRevealVisible(true);
      onUpdateParticipant({ ...participant, has_viewed_assignment: true });
    } catch (err) {
      setRevealError(
        formatAppError(err, 'Impossibile recuperare la tua assegnazione.')
      );
    } finally {
      setRevealing(false);
    }
  }

  async function handleSaveWishlist(e: React.FormEvent) {
    e.preventDefault();
    if (!participant) return;
    setWishlistSaving(true);
    setWishlistMessage('');
    try {
      const saved = await updateMyWishlist(participant.id, wishlistDraft);
      onUpdateParticipant({ ...participant, wishlist: saved });
      setWishlistMessage('Wishlist salvata!');
      setTimeout(() => setWishlistMessage(''), 3000);
    } catch (err) {
      setWishlistMessage(
        formatAppError(err, 'Errore nel salvataggio della wishlist.')
      );
    } finally {
      setWishlistSaving(false);
    }
  }

  if (!participant) {
    return (
      <div className="mx-auto max-w-md px-5 py-12 lg:py-16">
        <div className="rounded-3xl border border-zinc-200/80 bg-white p-8 shadow-xs">
          <div className="flex items-center gap-2 text-[#DC2626]">
            <Mail className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-semibold">Accesso Partecipanti</span>
          </div>

          <h1 className="mt-2 font-editorial text-3xl font-extrabold text-zinc-900">
            Accedi al Tuo Sorteggio
          </h1>

          {!firebaseUser ? (
            <>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                {inviteTokenFromUrl
                  ? 'Accedi con il tuo account Google per aprire il tuo invito personale.'
                  : 'Accedi direttamente con la tua email Google, senza nessun codice da ricordare.'}
              </p>

              {loginError && (
                <div
                  role="alert"
                  className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#DC2626]"
                >
                  {loginError}
                </div>
              )}

              <button
                type="button"
                disabled={loggingIn}
                onClick={handleGoogleSignIn}
                className="mt-6 w-full rounded-xl bg-[#166534] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#14532D] disabled:opacity-60"
              >
                {loggingIn ? 'Accesso in corso...' : 'Accedi con Google'}
              </button>
            </>
          ) : (
            <div className="mt-4 space-y-4">
              {loginError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#DC2626]"
                >
                  {loginError}
                </div>
              ) : isAdmin ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5 text-sm text-zinc-700">
                  Accesso amministratore attivo con{' '}
                  <strong className="font-semibold text-zinc-900">{firebaseUser.email}</strong>.
                  Puoi aprire la dashboard Admin oppure iscriverti anche come partecipante dalla
                  Home.
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3.5 text-sm text-zinc-700">
                  Nessuna partecipazione collegata all’email{' '}
                  <strong className="font-semibold text-zinc-900">{firebaseUser.email}</strong>.
                  Iscriviti prima dalla Home oppure accedi con l’account Google usato per
                  l’iscrizione.
                </div>
              )}

              <div className="flex flex-col gap-2.5">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={onGoToAdmin}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#166534] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#14532D]"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Vai all’Area Admin</span>
                  </button>
                )}
                {info.registrations_open && !info.draw_completed && (
                  <button
                    type="button"
                    onClick={onGoToHome}
                    className="w-full rounded-xl bg-[#DC2626] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C]"
                  >
                    Vai all’Iscrizione
                  </button>
                )}
                <button
                  type="button"
                  disabled={loggingIn}
                  onClick={handleSwitchGoogleAccount}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-6 py-3 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-60"
                >
                  {loggingIn ? 'Verifica in corso...' : 'Cambia account Google'}
                </button>
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-6 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Esci
                </button>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center gap-2 border-t border-zinc-200/80 pt-4 text-xs text-zinc-500">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Solo tu puoi vedere la persona che ti è stata assegnata.</span>
          </div>
        </div>
      </div>
    );
  }

  const fullName = participant.last_name
    ? `${participant.first_name} ${participant.last_name}`
    : participant.first_name;

  return (
    <div className="mx-auto max-w-4xl px-5 py-8 sm:px-6 lg:py-12">
      {/* Greeting Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#166534]">Area Personale</p>
          <h1 className="mt-0.5 font-editorial text-3xl font-extrabold text-zinc-900 sm:text-4xl">
            Ciao, {fullName}
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          {isAdmin && (
            <button
              type="button"
              onClick={onGoToAdmin}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-[#166534] hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Area Admin</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setRevealedRecipient(null);
              setRevealVisible(false);
              void onLogout();
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Esci</span>
          </button>
        </div>
      </div>

      {/* BRIGHT CENTERPIECE GIFT REVEAL CARD */}
      <section className="mt-6 rounded-3xl border border-zinc-200/80 bg-white p-7 shadow-xs sm:p-10">
        <div className="grid grid-cols-1 items-center gap-8 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <InteractiveGiftBox opened={Boolean(revealVisible && revealedRecipient)} />
          </div>

          <div className="sm:col-span-8">
            {!info.draw_completed ? (
              <div>
                <p className="text-xs font-semibold text-amber-700">In attesa del sorteggio</p>
                <h2 className="mt-1.5 font-editorial text-2xl font-bold text-zinc-900">
                  Il sorteggio non è ancora stato avviato
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                  Appena l’organizzatore avvierà l’estrazione, qui troverai il pulsante per
                  scoprire a chi fare il regalo. Nel frattempo puoi compilare la tua wishlist qui
                  sotto!
                </p>
              </div>
            ) : !revealVisible || !revealedRecipient ? (
              <div>
                <p className="text-xs font-semibold text-[#166534]">Sorteggio pronto</p>
                <h2 className="mt-1.5 font-editorial text-2xl font-bold text-zinc-900">
                  Il tuo pacco segreto è pronto
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                  Assicurati che nessuno stia guardando lo schermo e clicca il pulsante qui sotto.
                </p>

                {revealError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#DC2626]"
                  >
                    {revealError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleRevealClick}
                  disabled={revealing}
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#DC2626] px-6 py-4 text-xs font-bold tracking-wide text-white transition-colors hover:bg-[#B91C1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] disabled:opacity-60 sm:w-auto sm:text-sm whitespace-nowrap"
                >
                  <Gift className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {revealing ? 'Apertura in corso...' : 'SCOPRI A CHI DEVI FARE IL REGALO'}
                  </span>
                </button>
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="flex items-center gap-2 text-[#DC2626]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span className="text-xs font-bold tracking-wide">
                    IL TUO SECRET SANTA È...
                  </span>
                </div>

                <p className="mt-2 font-editorial text-4xl font-extrabold tracking-tight text-[#166534]">
                  {revealedRecipient.last_name
                    ? `${revealedRecipient.first_name} ${revealedRecipient.last_name}`
                    : revealedRecipient.first_name}
                </p>

                {revealedRecipient.username && (
                  <p className="mt-0.5 font-mono text-xs text-zinc-500">
                    @{revealedRecipient.username}
                  </p>
                )}

                <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <p className="text-xs font-semibold text-[#166534]">
                    Wishlist di {revealedRecipient.first_name}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                    {revealedRecipient.wishlist
                      ? revealedRecipient.wishlist
                      : 'Nessuna preferenza inserita ancora: lasciati ispirare!'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setRevealVisible(false)}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 whitespace-nowrap"
                >
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Nascondi risultato</span>
                </button>
              </motion.div>
            )}
          </div>
        </div>
      </section>

      {/* BOTTOM 2-COLUMN SIMPLE PANELS */}
      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-zinc-200/80 bg-white p-6">
          <div className="flex items-center gap-2 text-[#DC2626]">
            <Heart className="h-4 w-4" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-bold text-zinc-900">LA MIA WISHLIST</h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500">
            Scrivi qualche idea regalo per aiutare chi ti ha pescato.
          </p>

          <form onSubmit={handleSaveWishlist} className="mt-4 space-y-3">
            <label htmlFor="my-wishlist-input" className="sr-only">
              Le tue idee regalo
            </label>
            <textarea
              id="my-wishlist-input"
              rows={4}
              maxLength={1500}
              value={wishlistDraft}
              onChange={(e) => setWishlistDraft(e.target.value)}
              placeholder="Es. Libri thriller, tisane invernali, sciarpa rossa..."
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-sm leading-relaxed text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
            />

            {wishlistMessage && (
              <p className="text-xs font-semibold text-[#166534]">{wishlistMessage}</p>
            )}

            <button
              type="submit"
              disabled={wishlistSaving}
              className="w-full rounded-xl bg-[#166534] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#14532D] disabled:opacity-60"
            >
              {wishlistSaving ? 'Salvataggio...' : 'Salva Wishlist'}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-zinc-200/80 bg-white p-6">
          <h2 className="font-editorial text-lg font-bold text-zinc-900">
            Dettagli dello Scambio
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5">
              <dt className="text-zinc-500">Budget</dt>
              <dd className="font-semibold text-zinc-900 tabular-nums">
                €{info.budget_min} – €{info.budget_max}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5">
              <dt className="text-zinc-500">Data</dt>
              <dd className="font-semibold text-zinc-900 tabular-nums">
                {formatItalianDate(info.exchange_date)}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5">
              <dt className="text-zinc-500">Luogo</dt>
              <dd className="font-semibold text-zinc-900">{info.location || 'Da definire'}</dd>
            </div>
          </dl>
          {info.rules && (
            <p className="mt-4 text-xs leading-relaxed text-zinc-600">{info.rules}</p>
          )}
        </section>
      </div>
    </div>
  );
}
