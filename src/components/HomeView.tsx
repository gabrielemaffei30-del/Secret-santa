import type { User } from 'firebase/auth';
import { ArrowRight, CheckCircle2, ChevronDown, Gift, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { formatAppError } from '../firebase';
import { registerSelfInFirestore } from '../services/firestoreService';
import type { ParticipantSessionInfo, PublicEventInfo } from '../types';
import { formatItalianDate } from '../utils/secretSanta';

interface HomeViewProps {
  info: PublicEventInfo;
  firebaseUser: User | null;
  isAdmin: boolean;
  onSignInWithGoogle: () => Promise<User | null>;
  onSignOut: () => Promise<void>;
  onGoToSorteggio: () => void;
  onGoToAdmin: () => void;
  onRegistered: (participant: ParticipantSessionInfo) => void;
}

function FestiveGiftIllustration() {
  return (
    <svg
      viewBox="0 0 360 260"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="h-auto w-full max-w-[320px]"
    >
      {/* Soft winter backdrop circle */}
      <circle cx="180" cy="134" r="108" fill="#ECFDF5" />
      <circle cx="180" cy="134" r="88" stroke="#D1FAE5" strokeWidth="2" strokeDasharray="6 6" />

      {/* Sparkle stars */}
      <path d="M76 74L80 84L90 88L80 92L76 102L72 92L62 88L72 84L76 74Z" fill="#F59E0B" />
      <path d="M288 64L291 72L299 75L291 78L288 86L285 78L277 75L285 72L288 64Z" fill="#F59E0B" />
      <circle cx="278" cy="184" r="5" fill="#DC2626" fillOpacity="0.35" />
      <circle cx="88" cy="188" r="4" fill="#166534" fillOpacity="0.3" />

      {/* Gift box base */}
      <rect x="108" y="114" width="144" height="96" rx="14" fill="#DC2626" />
      <rect x="108" y="114" width="144" height="14" fill="#B91C1C" />

      {/* Vertical gold ribbon on box */}
      <rect x="168" y="114" width="24" height="96" fill="#FBBF24" />
      {/* Horizontal gold ribbon */}
      <rect x="108" y="154" width="144" height="18" fill="#FBBF24" />

      {/* Gift lid */}
      <rect x="98" y="88" width="164" height="32" rx="10" fill="#EF4444" />
      <rect x="168" y="88" width="24" height="32" fill="#FBBF24" />

      {/* Ribbon bow */}
      <path
        d="M180 88C162 62 134 62 136 78C138 92 164 90 180 88Z"
        fill="#F59E0B"
      />
      <path
        d="M180 88C198 62 226 62 224 78C222 92 196 90 180 88Z"
        fill="#F59E0B"
      />
      <circle cx="180" cy="86" r="9" fill="#D97706" />

      {/* Pine leaves accent */}
      <path d="M128 88C118 76 112 72 106 72" stroke="#166534" strokeWidth="4" strokeLinecap="round" />
      <path d="M232 88C242 76 248 72 254 72" stroke="#166534" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function HomeView({
  info,
  firebaseUser,
  isAdmin,
  onSignInWithGoogle,
  onSignOut,
  onGoToSorteggio,
  onGoToAdmin,
  onRegistered,
}: HomeViewProps) {
  const [showOptionalFields, setShowOptionalFields] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [wishlist, setWishlist] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [regError, setRegError] = useState('');
  const [registeredResult, setRegisteredResult] = useState<{
    first_name: string;
    last_name: string;
  } | null>(null);

  const canSelfRegister = info.registrations_open && !info.draw_completed;

  async function handleSelfRegister(e: FormEvent) {
    e.preventDefault();
    setRegError('');
    if (!firstName.trim()) {
      setRegError('Inserisci il tuo nome per iscriverti.');
      return;
    }

    setSubmitting(true);
    try {
      let activeUser = firebaseUser;
      if (!activeUser) {
        activeUser = await onSignInWithGoogle();
      }
      if (!activeUser) {
        setRegError('Accedi con il tuo account Google per confermare l’iscrizione.');
        return;
      }

      const res = await registerSelfInFirestore(activeUser, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim() || activeUser.email || '',
        username: username.trim(),
        wishlist: wishlist.trim(),
      });
      setRegisteredResult({
        first_name: res.participant.first_name,
        last_name: res.participant.last_name,
      });
      setFirstName('');
      setLastName('');
      setEmail('');
      setUsername('');
      setWishlist('');
      onRegistered(res.session);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw.includes('popup-closed-by-user') || raw.includes('cancelled-popup-request')) {
        setRegError('Accesso Google annullato. Riprova per completare la tua iscrizione.');
      } else {
        setRegError(formatAppError(err, 'Errore durante l’iscrizione.'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const budgetText =
    info.budget_min > 0
      ? `€${info.budget_min} – €${info.budget_max}`
      : `Fino a €${info.budget_max}`;

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-6 lg:py-12">
      {/* MAIN HERO CARD */}
      <section className="rounded-3xl border border-zinc-200/80 bg-white p-7 shadow-xs sm:p-10 lg:p-12">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-sm font-semibold text-[#DC2626]">
              Scambio di Regali Natalizio
            </p>

            <h1
              className="mt-2 font-editorial font-extrabold tracking-tight text-zinc-900"
              style={{
                fontSize: 'clamp(2.5rem, 4.5vw, 3.75rem)',
                lineHeight: 1.05,
                textWrap: 'balance',
              }}
            >
              SECRET SANTA
            </h1>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-zinc-600">
              Scopri a chi fare il regalo quest’anno: ogni partecipante riceve un solo nome in
              modo casuale e completamente segreto.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onGoToSorteggio}
                className="inline-flex items-center gap-2 rounded-xl bg-[#DC2626] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] whitespace-nowrap shrink-0"
              >
                <Gift className="h-4 w-4" aria-hidden="true" />
                <span>Accedi al Tuo Sorteggio</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={onGoToAdmin}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm font-semibold text-[#166534] transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Area Admin</span>
                </button>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span className="tabular-nums font-medium text-zinc-700">
                {info.participant_count} partecipanti
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {info.draw_completed ? 'Sorteggio già eseguito' : 'Sorteggio in attesa'}
              </span>
              {canSelfRegister && (
                <>
                  <span aria-hidden="true">·</span>
                  <a href="#iscrizione" className="font-medium text-[#166534] hover:underline">
                    Iscrizioni aperte
                  </a>
                </>
              )}
            </div>
          </div>

          <div className="flex justify-center lg:col-span-5">
            <FestiveGiftIllustration />
          </div>
        </div>
      </section>

      {/* CLEAN 4-ITEM INFO BAR */}
      <section
        aria-label="Informazioni dello scambio"
        className="mt-6 grid grid-cols-2 divide-x divide-y divide-zinc-200/80 rounded-2xl border border-zinc-200/80 bg-white sm:divide-y-0 lg:grid-cols-4"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500">Budget</p>
          <p className="mt-1 text-lg font-bold text-zinc-900 tabular-nums">{budgetText}</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500">Data Scambio</p>
          <p className="mt-1 text-lg font-bold text-zinc-900 tabular-nums">
            {formatItalianDate(info.exchange_date)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500">Luogo</p>
          <p className="mt-1 text-lg font-bold text-zinc-900">{info.location || 'Da definire'}</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-zinc-500">Stato</p>
          <p className="mt-1 text-lg font-bold text-[#166534]">
            {info.draw_completed ? 'Sorteggio pronto' : 'Iscrizioni in corso'}
          </p>
        </div>
      </section>

      {/* SIMPLE STEPS + SELF-REGISTRATION */}
      <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className={canSelfRegister ? 'lg:col-span-6' : 'lg:col-span-12'}>
          <div className="h-full rounded-2xl border border-zinc-200/80 bg-white p-7">
            <h2 className="font-editorial text-xl font-bold text-zinc-900">
              Come funziona in 3 passaggi
            </h2>

            <ol className="mt-5 space-y-4 text-sm text-zinc-600">
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-[#166534]">
                  1
                </span>
                <span>
                  <strong className="font-semibold text-zinc-900">Iscriviti al gruppo</strong>{' '}
                  inserendo il tuo nome con il tuo account Google.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-[#166534]">
                  2
                </span>
                <span>
                  <strong className="font-semibold text-zinc-900">Entra in "Accedi al Tuo Sorteggio"</strong>{' '}
                  direttamente con la tua email Google, senza codici da ricordare.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-[#166534]">
                  3
                </span>
                <span>
                  <strong className="font-semibold text-zinc-900">Apri il regalo virtuale</strong>{' '}
                  per scoprire a chi fare il regalo e leggere la sua wishlist.
                </span>
              </li>
            </ol>

            {(info.rules || info.notes) && (
              <div className="mt-6 border-t border-zinc-200/80 pt-5">
                <h3 className="text-xs font-semibold text-zinc-900">Regole del gruppo</h3>
                {info.rules && (
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-zinc-600">
                    {info.rules}
                  </p>
                )}
                {info.notes && (
                  <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-zinc-500">
                    {info.notes}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {canSelfRegister && (
          <div id="iscrizione" className="lg:col-span-6">
            <div className="h-full rounded-2xl border border-zinc-200/80 bg-white p-7">
              <h2 className="font-editorial text-xl font-bold text-zinc-900">
                Iscriviti al Secret Santa
              </h2>
              <p className="mt-1 text-sm text-zinc-600">
                Puoi iscrivere solo te stesso: inserisci i tuoi dati per confermare la
                partecipazione con la tua email Google.
              </p>

              {registeredResult ? (
                <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5">
                  <div className="flex items-center gap-2 text-[#166534]">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    <h3 className="font-semibold">
                      Iscrizione completata, {registeredResult.first_name}!
                    </h3>
                  </div>
                  <p className="mt-2 text-sm text-zinc-700">
                    Sei dentro! Quando il sorteggio sarà pronto ti basterà accedere con la tua email
                    Google, senza alcun codice.
                  </p>
                  <p className="mt-3 text-xs text-zinc-500">
                    Ogni partecipante può iscrivere solo sé stesso con il proprio account.
                  </p>
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={onGoToSorteggio}
                      className="rounded-xl bg-[#166534] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D] whitespace-nowrap shrink-0"
                    >
                      Vai al tuo sorteggio
                    </button>
                  </div>
                </div>
              ) : info.self_registered_name ? (
                <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5">
                  <div className="flex items-center gap-2 text-[#166534]">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    <h3 className="font-semibold">Sei già iscritto al gruppo</h3>
                  </div>
                  <p className="mt-2 text-sm text-zinc-700">
                    Risulti già iscritto come{' '}
                    <strong className="font-semibold text-zinc-900">
                      {info.self_registered_name}
                    </strong>
                    . Ogni persona può iscrivere solo sé stessa.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={onGoToSorteggio}
                      className="rounded-xl bg-[#166534] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D] whitespace-nowrap shrink-0"
                    >
                      Vai al tuo sorteggio
                    </button>
                    {firebaseUser && (
                      <button
                        type="button"
                        onClick={() => void onSignOut()}
                        className="text-xs font-medium text-zinc-600 underline hover:text-zinc-900"
                      >
                        Cambia account Google
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSelfRegister} className="mt-5 space-y-4">
                  {firebaseUser && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs text-zinc-600">
                      <span className="truncate">
                        Account Google: <strong className="text-zinc-900">{firebaseUser.email}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => void onSignOut()}
                        className="font-semibold text-zinc-700 underline hover:text-zinc-900 shrink-0"
                      >
                        Esci
                      </button>
                    </div>
                  )}

                  {regError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#DC2626]"
                    >
                      {regError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-first-name" className="block text-xs font-medium text-zinc-700">
                        Il tuo Nome *
                      </label>
                      <input
                        id="reg-first-name"
                        type="text"
                        required
                        maxLength={80}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="Es. Chiara"
                        className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-last-name" className="block text-xs font-medium text-zinc-700">
                        Cognome (facoltativo)
                      </label>
                      <input
                        id="reg-last-name"
                        type="text"
                        maxLength={80}
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Es. Moretti"
                        className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-expanded={showOptionalFields}
                    onClick={() => setShowOptionalFields((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900"
                  >
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        showOptionalFields ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>Aggiungi email, username o wishlist (facoltativo)</span>
                  </button>

                  {showOptionalFields && (
                    <div className="space-y-3.5 pt-1">
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                        <div>
                          <label htmlFor="reg-email" className="block text-xs font-medium text-zinc-700">
                            Email
                          </label>
                          <input
                            id="reg-email"
                            type="email"
                            maxLength={160}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="chiara@esempio.it"
                            className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div>
                          <label htmlFor="reg-username" className="block text-xs font-medium text-zinc-700">
                            Username
                          </label>
                          <input
                            id="reg-username"
                            type="text"
                            maxLength={60}
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder="chiara_m"
                            className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="reg-wishlist" className="block text-xs font-medium text-zinc-700">
                          Idee regalo (Wishlist)
                        </label>
                        <textarea
                          id="reg-wishlist"
                          rows={2}
                          maxLength={1500}
                          value={wishlist}
                          onChange={(e) => setWishlist(e.target.value)}
                          placeholder="Cosa ti piacerebbe ricevere?"
                          className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-xl bg-[#166534] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#14532D] disabled:opacity-60"
                  >
                    {submitting
                      ? 'Iscrizione in corso...'
                      : firebaseUser
                        ? 'Conferma la mia iscrizione'
                        : 'Accedi con Google e Iscriviti'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
