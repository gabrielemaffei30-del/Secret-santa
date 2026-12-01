import type { User } from 'firebase/auth';
import {
  Check,
  Download,
  Edit3,
  FileText,
  Link2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Shuffle,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatAppError, isAuthPopupDismissedError } from '../firebase';
import {
  adminAddParticipant,
  adminDeleteParticipant,
  adminLoadSampleParticipants,
  adminReassignParticipant,
  adminResetSecretSanta,
  adminRunDraw,
  adminUpdateParticipant,
  adminUpdateSettings,
  downloadAssignmentsCsv,
  fetchAdminDashboard,
  isCurrentUserAdmin,
} from '../services/firestoreService';
import type {
  AdminAssignment,
  AdminDashboardData,
  AdminParticipant,
} from '../types';
import { formatItalianDate } from '../utils/secretSanta';
import { ConfirmModal } from './ConfirmModal';

interface AdminDashboardProps {
  firebaseUser: User | null;
  onSignInWithGoogle: () => Promise<User | null>;
  onSignOut: () => Promise<void>;
  onPublicInfoChanged: () => void;
}

type AdminTab = 'partecipanti' | 'sorteggio' | 'impostazioni';

interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'danger' | 'primary';
  action: () => Promise<void>;
}

export function AdminDashboard({
  firebaseUser,
  onSignInWithGoogle,
  onSignOut,
  onPublicInfoChanged,
}: AdminDashboardProps) {
  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<AdminTab>('partecipanti');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add Participant form
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [showExtraFields, setShowExtraFields] = useState(false);
  const [addingParticipant, setAddingParticipant] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Edit Participant modal
  const [editingParticipant, setEditingParticipant] = useState<AdminParticipant | null>(null);
  const [editFirst, setEditFirst] = useState('');
  const [editLast, setEditLast] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editUsername, setEditUsername] = useState('');

  // Manual Reassign modal
  const [reassignTarget, setReassignTarget] = useState<AdminAssignment | null>(null);
  const [newRecipientId, setNewRecipientId] = useState<string>('');

  // Settings form
  const [budgetMin, setBudgetMin] = useState('10');
  const [budgetMax, setBudgetMax] = useState('25');
  const [exchangeDate, setExchangeDate] = useState('');
  const [location, setLocation] = useState('');
  const [rules, setRules] = useState('');
  const [notes, setNotes] = useState('');
  const [registrationsOpen, setRegistrationsOpen] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  // Copy states
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Confirm modal
  const [confirmState, setConfirmState] = useState<ConfirmDialogState>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Conferma',
    tone: 'danger',
    action: async () => {},
  });
  const [confirmBusy, setConfirmBusy] = useState(false);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
  }, []);

  const fetchDashboard = useCallback(async () => {
    setLoadingData(true);
    try {
      const res = await fetchAdminDashboard();
      setData(res);
      setBudgetMin(String(res.settings.budget_min));
      setBudgetMax(String(res.settings.budget_max));
      setExchangeDate(res.settings.exchange_date);
      setLocation(res.settings.location);
      setRules(res.settings.rules);
      setNotes(res.settings.notes);
      setRegistrationsOpen(res.settings.registrations_open);
    } catch (err) {
      showToast(
        'err',
        formatAppError(err, 'Errore nel caricamento della dashboard.')
      );
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  useEffect(() => {
    let active = true;
    if (!firebaseUser) {
      setIsAdmin(false);
      setData(null);
      return;
    }

    setCheckingAdmin(true);
    setAuthError('');
    isCurrentUserAdmin(firebaseUser)
      .then((allowed) => {
        if (!active) return;
        setIsAdmin(allowed);
        if (allowed) {
          void fetchDashboard();
        }
      })
      .catch((err) => {
        if (!active) return;
        setIsAdmin(false);
        setAuthError(
          formatAppError(err, 'Impossibile verificare i permessi admin.')
        );
      })
      .finally(() => {
        if (active) setCheckingAdmin(false);
      });

    return () => {
      active = false;
    };
  }, [firebaseUser, fetchDashboard]);

  async function handleGoogleAdminSignIn() {
    setAuthError('');
    setCheckingAdmin(true);
    try {
      await onSignInWithGoogle();
    } catch (err) {
      if (!isAuthPopupDismissedError(err)) {
        setAuthError(formatAppError(err, 'Accesso Google non riuscito.'));
      }
      setCheckingAdmin(false);
    }
  }

  async function handleSwitchGoogleAccount() {
    setAuthError('');
    setCheckingAdmin(true);
    try {
      await onSignOut();
      await onSignInWithGoogle();
    } catch (err) {
      if (!isAuthPopupDismissedError(err)) {
        setAuthError(formatAppError(err, 'Cambio account non riuscito.'));
      }
      setCheckingAdmin(false);
    }
  }

  async function handleAddParticipant(e: FormEvent) {
    e.preventDefault();
    if (!firstName.trim()) {
      showToast('err', 'Il nome del partecipante è obbligatorio.');
      return;
    }

    setAddingParticipant(true);
    try {
      await adminAddParticipant({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim(),
        username: username.trim(),
      });
      setFirstName('');
      setLastName('');
      setEmail('');
      setUsername('');
      showToast('ok', 'Partecipante aggiunto con successo.');
      await fetchDashboard();
      onPublicInfoChanged();
    } catch (err) {
      showToast('err', formatAppError(err, 'Impossibile aggiungere partecipante.'));
    } finally {
      setAddingParticipant(false);
    }
  }

  async function handleLoadSample() {
    try {
      await adminLoadSampleParticipants();
      showToast('ok', 'Gruppo di esempio (5 partecipanti) caricato.');
      await fetchDashboard();
      onPublicInfoChanged();
    } catch (err) {
      showToast('err', formatAppError(err, 'Errore caricamento esempio.'));
    }
  }

  function openEditModal(p: AdminParticipant) {
    setEditingParticipant(p);
    setEditFirst(p.first_name);
    setEditLast(p.last_name);
    setEditEmail(p.email);
    setEditUsername(p.username);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingParticipant) return;
    try {
      await adminUpdateParticipant(editingParticipant.id, {
        first_name: editFirst.trim(),
        last_name: editLast.trim(),
        email: editEmail.trim(),
        username: editUsername.trim(),
      });
      setEditingParticipant(null);
      showToast('ok', 'Dati partecipante aggiornati.');
      await fetchDashboard();
    } catch (err) {
      showToast('err', formatAppError(err, 'Errore modifica partecipante.'));
    }
  }

  function requestDeleteParticipant(p: AdminParticipant) {
    const fullName = p.last_name ? `${p.first_name} ${p.last_name}` : p.first_name;
    const extraWarning = data?.settings.draw_completed
      ? ' Attenzione: poiché un sorteggio è già attivo, l’eliminazione annullerà le assegnazioni attuali per garantire la validità del gruppo.'
      : '';
    setConfirmState({
      open: true,
      title: `Eliminare ${fullName}?`,
      description: `Questa operazione rimuoverà definitivamente ${fullName} dal Secret Santa.${extraWarning}`,
      confirmLabel: 'Elimina Partecipante',
      tone: 'danger',
      action: async () => {
        await adminDeleteParticipant(p.id);
        showToast('ok', `${fullName} eliminato dalla lista.`);
        await fetchDashboard();
        onPublicInfoChanged();
      },
    });
  }

  function requestRunDraw(isRedraw: boolean) {
    setConfirmState({
      open: true,
      title: isRedraw ? 'Avviare un nuovo sorteggio?' : 'Avviare il sorteggio automatico?',
      description: isRedraw
        ? 'Le assegnazioni precedenti verranno eliminate e sostituite con un nuovo abbinamento casuale.'
        : 'Verranno generate assegnazioni casuali e segrete per tutti i partecipanti iscritti.',
      confirmLabel: isRedraw ? 'Genera Nuovo Sorteggio' : 'Avvia Sorteggio',
      tone: 'primary',
      action: async () => {
        const res = await adminRunDraw();
        showToast(
          'ok',
          res.rotatedCodes
            ? `Nuovo sorteggio completato (${res.assignmentsCount} assegnazioni).`
            : `Sorteggio completato con successo (${res.assignmentsCount} assegnazioni).`
        );
        await fetchDashboard();
        onPublicInfoChanged();
        setActiveTab('sorteggio');
      },
    });
  }

  function requestReset(mode: 'draw_only' | 'full') {
    setConfirmState({
      open: true,
      title: mode === 'full' ? 'Reset completo del Secret Santa?' : 'Annullare il sorteggio?',
      description:
        mode === 'full'
          ? 'Tutti i partecipanti, le wishlist e tutte le assegnazioni verranno eliminati definitivamente. Le iscrizioni verranno riaperte.'
          : 'Tutte le assegnazioni correnti verranno eliminate. I partecipanti resteranno in lista.',
      confirmLabel: mode === 'full' ? 'Conferma Reset Completo' : 'Annulla Sorteggio',
      tone: 'danger',
      action: async () => {
        await adminResetSecretSanta(mode);
        showToast(
          'ok',
          mode === 'full'
            ? 'Secret Santa resettato completamente.'
            : 'Sorteggio annullato.'
        );
        await fetchDashboard();
        onPublicInfoChanged();
      },
    });
  }

  async function executeConfirmAction() {
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState((prev) => ({ ...prev, open: false }));
    } catch (err) {
      showToast('err', formatAppError(err, 'Operazione non riuscita.'));
      setConfirmState((prev) => ({ ...prev, open: false }));
    } finally {
      setConfirmBusy(false);
    }
  }

  function openReassignModal(assignment: AdminAssignment) {
    setReassignTarget(assignment);
    setNewRecipientId(assignment.recipient_id);
  }

  async function handleSaveReassign(e: FormEvent) {
    e.preventDefault();
    if (!reassignTarget) return;
    try {
      await adminReassignParticipant(reassignTarget.participant_id, newRecipientId);
      setReassignTarget(null);
      showToast(
        'ok',
        'Assegnazione aggiornata nel pieno rispetto delle regole di unicità e segretezza.'
      );
      await fetchDashboard();
    } catch (err) {
      showToast('err', formatAppError(err, 'Errore riassegnazione.'));
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await adminUpdateSettings({
        budget_min: Number(budgetMin),
        budget_max: Number(budgetMax),
        exchange_date: exchangeDate,
        location,
        rules,
        notes,
        registrations_open: registrationsOpen,
      });
      showToast('ok', 'Impostazioni evento salvate su Firestore.');
      await fetchDashboard();
      onPublicInfoChanged();
    } catch (err) {
      showToast('err', formatAppError(err, 'Errore salvataggio impostazioni.'));
    } finally {
      setSavingSettings(false);
    }
  }

  function copyText(key: string, text: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    });
  }

  async function handleExportPdf() {
    if (!data || !data.settings.draw_completed) return;
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.setTextColor(22, 101, 52);
      doc.text('SECRET SANTA – Assegnazioni Ufficiali', 48, 56);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(82, 82, 91);
      doc.text(
        `Data scambio: ${data.settings.exchange_date || 'Da definire'}  |  Budget: €${data.settings.budget_min} - €${data.settings.budget_max}  |  Luogo: ${data.settings.location || 'Da definire'}`,
        48,
        76
      );

      let y = 112;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(24, 24, 27);
      doc.text('Partecipante', 48, y);
      doc.text('Persona Assegnata', 240, y);
      doc.text('Stato Accesso', 430, y);

      doc.setDrawColor(228, 228, 231);
      doc.line(48, y + 6, 545, y + 6);
      y += 26;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);

      for (const row of data.assignments) {
        if (y > 760) {
          doc.addPage();
          y = 56;
        }
        doc.setTextColor(28, 25, 23);
        doc.text(row.participant_name, 48, y);
        doc.setFont('helvetica', 'bold');
        doc.text(row.recipient_name, 240, y);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(87, 83, 78);
        doc.text(row.has_viewed_assignment ? 'Visualizzato' : 'Non visualizzato', 430, y);
        doc.line(48, y + 8, 545, y + 8);
        y += 26;
      }

      doc.save('secret-santa-assegnazioni.pdf');
    } catch (err) {
      showToast('err', formatAppError(err, 'Impossibile generare il PDF.'));
    }
  }

  // AUTH GATE (Firebase Google Sign-In)
  if (!firebaseUser || !isAdmin) {
    return (
      <div className="mx-auto max-w-md px-5 py-12 lg:py-16">
        <div className="rounded-3xl border border-zinc-200/80 bg-white p-8 shadow-xs">
          <div className="flex items-center gap-2 text-[#166534]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-semibold">Area Amministratore</span>
          </div>

          <h1 className="mt-2 font-editorial text-3xl font-extrabold text-zinc-900">
            Accesso Amministratore
          </h1>

          {authError && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#DC2626]"
            >
              {authError}
            </div>
          )}

          {checkingAdmin ? (
            <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-5 text-sm text-zinc-600">
              Verifica autorizzazioni in corso...
            </div>
          ) : !firebaseUser ? (
            <>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                Accedi con l’account Google dell’organizzatore per gestire partecipanti, sorteggio
                e impostazioni del Secret Santa.
              </p>

              <button
                type="button"
                onClick={handleGoogleAdminSignIn}
                className="mt-6 w-full rounded-xl bg-[#166534] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#14532D]"
              >
                Accedi con Google
              </button>
            </>
          ) : (
            <div className="mt-5 space-y-4">
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#DC2626]"
              >
                L’account <strong className="font-semibold">{firebaseUser.email}</strong> non ha i
                permessi di amministratore per questo Secret Santa.
              </div>
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleSwitchGoogleAccount}
                  className="w-full rounded-xl bg-[#166534] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#14532D]"
                >
                  Cambia account Google
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-6 py-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Esci
                </button>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center gap-2 border-t border-zinc-200/80 pt-4 text-xs text-zinc-500">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Accesso protetto da Firebase Authentication e Security Rules.</span>
          </div>
        </div>
      </div>
    );
  }

  const participants = data?.participants ?? [];
  const assignments = data?.assignments ?? [];
  const filteredParticipants = participants.filter((p) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.first_name.toLowerCase().includes(q) ||
      p.last_name.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q)
    );
  });

  const drawDone = data?.settings.draw_completed ?? false;

  const guidedMessage =
    participants.length < 2
      ? 'Passo 1 di 3: Aggiungi almeno 2 partecipanti nella lista qui sotto per iniziare.'
      : !drawDone
        ? `Passo 2 di 3: Hai ${participants.length} partecipanti pronti. Premi "Avvia Sorteggio" per creare gli abbinamenti.`
        : 'Passo 3 di 3: Sorteggio completato! Ogni partecipante può accedere direttamente con la propria email Google (o tramite link personale).';

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6 lg:py-10">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200/80 pb-5">
        <div>
          <p className="text-xs font-semibold text-[#166534]">Dashboard Amministratore</p>
          <h1 className="mt-0.5 font-editorial text-2xl font-extrabold text-zinc-900 lg:text-3xl">
            Gestione Secret Santa
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchDashboard}
            disabled={loadingData}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Aggiorna</span>
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Esci</span>
          </button>
        </div>
      </div>

      {/* Guided Next-Step Hint */}
      <div className="mt-5 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 px-5 py-3.5 text-sm font-medium text-[#166534]">
        {guidedMessage}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`mt-4 flex items-center justify-between gap-4 rounded-2xl border px-4 py-3 text-sm ${
            feedback.type === 'err'
              ? 'border-red-200 bg-red-50 text-[#DC2626]'
              : 'border-emerald-200 bg-emerald-50 text-[#166534]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Chiudi notifica"
            className="rounded-lg p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 5-Metric Summary Strip */}
      <section
        aria-label="Riepilogo Secret Santa"
        className="mt-5 grid grid-cols-1 divide-y divide-zinc-200/80 rounded-2xl border border-zinc-200/80 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-5"
      >
        <div className="p-4 lg:p-5">
          <p className="text-xs font-medium text-zinc-500">Partecipanti</p>
          <p className="mt-1 text-xl font-bold text-zinc-900 tabular-nums">
            {participants.length}
          </p>
        </div>
        <div className="p-4 lg:p-5">
          <p className="text-xs font-medium text-zinc-500">Iscrizioni</p>
          <p
            className={`mt-1 text-xl font-bold ${
              data?.settings.registrations_open ? 'text-[#166534]' : 'text-[#DC2626]'
            }`}
          >
            {data?.settings.registrations_open ? 'Aperte' : 'Chiuse'}
          </p>
        </div>
        <div className="p-4 lg:p-5">
          <p className="text-xs font-medium text-zinc-500">Sorteggio</p>
          <p
            className={`mt-1 text-xl font-bold ${
              drawDone ? 'text-[#166534]' : 'text-amber-600'
            }`}
          >
            {drawDone ? 'Completato' : 'Da fare'}
          </p>
        </div>
        <div className="p-4 lg:p-5">
          <p className="text-xs font-medium text-zinc-500">Data Scambio</p>
          <p className="mt-1 text-base font-semibold text-zinc-900 tabular-nums">
            {formatItalianDate(data?.settings.exchange_date)}
          </p>
        </div>
        <div className="p-4 lg:p-5">
          <p className="text-xs font-medium text-zinc-500">Budget</p>
          <p className="mt-1 text-base font-semibold text-zinc-900 tabular-nums">
            €{data?.settings.budget_min ?? 0} – €{data?.settings.budget_max ?? 0}
          </p>
        </div>
      </section>

      {/* Segmented Navigation Tabs */}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Sezioni gestione Secret Santa"
          className="inline-flex items-center gap-1 rounded-xl border border-zinc-200/80 bg-zinc-100 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'partecipanti'}
            onClick={() => setActiveTab('partecipanti')}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'partecipanti'
                ? 'bg-white text-zinc-900 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            1. Partecipanti ({participants.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sorteggio'}
            onClick={() => setActiveTab('sorteggio')}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'sorteggio'
                ? 'bg-white text-zinc-900 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            2. Sorteggio
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'impostazioni'}
            onClick={() => setActiveTab('impostazioni')}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'impostazioni'
                ? 'bg-white text-zinc-900 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            3. Impostazioni
          </button>
        </div>

        {/* Quick Draw CTA */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={participants.length < 2}
            onClick={() => requestRunDraw(drawDone)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#DC2626] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Shuffle className="h-4 w-4" aria-hidden="true" />
            <span>{drawDone ? 'Nuovo Sorteggio' : 'Avvia Sorteggio'}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: PARTECIPANTI */}
      {activeTab === 'partecipanti' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Add Form */}
          <div className="lg:col-span-4">
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-6">
              <h2 className="font-editorial text-lg font-bold text-zinc-900">
                Aggiungi Partecipante
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Inserisci la sua email Google per farlo accedere subito senza codici.
              </p>

              <form onSubmit={handleAddParticipant} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="add-first-name" className="block text-xs font-medium text-zinc-700">
                    Nome *
                  </label>
                  <input
                    id="add-first-name"
                    type="text"
                    required
                    maxLength={80}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Es. Marco"
                    className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="add-last-name" className="block text-xs font-medium text-zinc-700">
                    Cognome (facoltativo)
                  </label>
                  <input
                    id="add-last-name"
                    type="text"
                    maxLength={80}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Es. Rossi"
                    className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="add-email" className="block text-xs font-medium text-zinc-700">
                    Email Google (consigliata)
                  </label>
                  <input
                    id="add-email"
                    type="email"
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="marco@gmail.com"
                    className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  aria-expanded={showExtraFields}
                  onClick={() => setShowExtraFields((v) => !v)}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
                >
                  {showExtraFields
                    ? '− Nascondi username'
                    : '+ Aggiungi username (facoltativo)'}
                </button>

                {showExtraFields && (
                  <div className="space-y-3.5">
                    <div>
                      <label htmlFor="add-username" className="block text-xs font-medium text-zinc-700">
                        Username (facoltativo)
                      </label>
                      <input
                        id="add-username"
                        type="text"
                        maxLength={60}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="marco_r"
                        className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={addingParticipant}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#166534] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#14532D] disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{addingParticipant ? 'Aggiunta...' : 'Aggiungi Partecipante'}</span>
                </button>
              </form>

              {participants.length === 0 && (
                <div className="mt-5 border-t border-zinc-200/80 pt-4">
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
                  >
                    Carica gruppo di esempio (5 amici)
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Participants List */}
          <div className="lg:col-span-8">
            <div className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200/80 px-6 py-4">
                <h2 className="font-editorial text-lg font-bold text-zinc-900">
                  Lista Partecipanti
                </h2>
                <div className="w-full sm:w-64">
                  <label htmlFor="search-participants" className="sr-only">
                    Cerca partecipante
                  </label>
                  <input
                    id="search-participants"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cerca per nome o email..."
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {participants.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                  <Users className="h-10 w-10 text-zinc-300" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-zinc-900">
                    Nessun partecipante inserito
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-zinc-500">
                    Aggiungi almeno 2 partecipanti usando il modulo qui accanto per poter avviare
                    il sorteggio del Secret Santa.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-zinc-200/80 bg-zinc-50 text-xs font-semibold text-zinc-600">
                      <tr>
                        <th className="px-5 py-3">Partecipante</th>
                        <th className="px-4 py-3">Email / Contatti</th>
                        <th className="px-4 py-3">Link Invito</th>
                        <th className="px-5 py-3 text-right">Azioni</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/80">
                      {filteredParticipants.map((p) => {
                        const fullName = p.last_name
                          ? `${p.first_name} ${p.last_name}`
                          : p.first_name;
                        const inviteUrlObj = new URL(window.location.href);
                        inviteUrlObj.pathname =
                          inviteUrlObj.pathname.replace(/\/admin\/?$/, '/') || '/';
                        inviteUrlObj.search = '';
                        inviteUrlObj.hash = '';
                        inviteUrlObj.searchParams.set('invite', p.access_token);
                        const inviteUrl = inviteUrlObj.toString();
                        return (
                          <tr key={p.id} className="hover:bg-zinc-50/70">
                            <td className="px-5 py-3.5 font-medium text-zinc-900">
                              <div>{fullName}</div>
                              {p.wishlist && (
                                <div className="mt-0.5 text-xs text-[#166534]">
                                  Wishlist compilata
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-xs text-zinc-600">
                              <div>{p.email || '—'}</div>
                              {p.username && (
                                <div className="font-mono text-zinc-500">@{p.username}</div>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <button
                                type="button"
                                onClick={() => copyText(`link-${p.id}`, inviteUrl)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 whitespace-nowrap shrink-0"
                              >
                                {copiedId === `link-${p.id}` ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
                                    <span>Link copiato</span>
                                  </>
                                ) : (
                                  <>
                                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Copia link</span>
                                  </>
                                )}
                              </button>
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p)}
                                  aria-label={`Modifica ${fullName}`}
                                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                                >
                                  <Edit3 className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteParticipant(p)}
                                  aria-label={`Elimina ${fullName}`}
                                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-50 hover:text-[#DC2626]"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SORTEGGIO E ASSEGNAZIONI */}
      {activeTab === 'sorteggio' && (
        <div className="mt-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-200/80 bg-white p-6">
            <div>
              <h2 className="font-editorial text-lg font-bold text-zinc-900">
                Tabella delle Assegnazioni
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Visibile solo a te: ogni partecipante vede esclusivamente il proprio destinatario.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {drawDone && (
                <>
                  <button
                    type="button"
                    onClick={() => data && downloadAssignmentsCsv(data)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Esporta CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 whitespace-nowrap shrink-0"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Esporta PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => requestReset('draw_only')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#DC2626] hover:bg-red-50 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Annulla Sorteggio</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => requestReset('full')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Completo</span>
              </button>
            </div>
          </div>

          {!drawDone ? (
            <div className="rounded-2xl border border-zinc-200/80 bg-white px-6 py-14 text-center">
              <Shuffle className="mx-auto h-10 w-10 text-zinc-300" aria-hidden="true" />
              <p className="mt-3 text-base font-semibold text-zinc-900">
                Sorteggio non ancora eseguito
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-zinc-500">
                Quando hai aggiunto tutti i partecipanti, clicca su “Avvia Sorteggio” per generare
                le assegnazioni casuali senza auto-abbinamenti né duplicati.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200/80 bg-zinc-50 text-xs font-semibold text-zinc-600">
                    <tr>
                      <th className="px-6 py-3">Partecipante (Chi fa il regalo)</th>
                      <th className="px-6 py-3">Destinatario Assegnato</th>
                      <th className="px-6 py-3">Stato Apertura</th>
                      <th className="px-6 py-3 text-right">Modifica Manuale</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80">
                    {assignments.map((row) => (
                      <tr key={row.id} className="hover:bg-zinc-50/70">
                        <td className="px-6 py-4 font-semibold text-zinc-900">
                          {row.participant_name}
                        </td>
                        <td className="px-6 py-4 font-bold text-[#166534]">
                          {row.recipient_name}
                        </td>
                        <td className="px-6 py-4 text-xs">
                          {row.has_viewed_assignment ? (
                            <span className="font-semibold text-[#166534]">
                              Visualizzato{' '}
                              {row.last_viewed_at
                                ? `· ${new Date(row.last_viewed_at).toLocaleDateString('it-IT')}`
                                : ''}
                            </span>
                          ) : (
                            <span className="text-zinc-500">Non ancora visualizzato</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => openReassignModal(row)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 whitespace-nowrap shrink-0"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Modifica</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: IMPOSTAZIONI EVENTO */}
      {activeTab === 'impostazioni' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <form
              onSubmit={handleSaveSettings}
              className="rounded-2xl border border-zinc-200/80 bg-white p-7"
            >
              <h2 className="font-editorial text-xl font-bold text-zinc-900">
                Dettagli e Regole dello Scambio
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Queste informazioni sono visibili pubblicamente a tutti i partecipanti.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="set-budget-min" className="block text-xs font-medium text-zinc-700">
                    Budget Minimo (€)
                  </label>
                  <input
                    id="set-budget-min"
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={budgetMin}
                    onChange={(e) => setBudgetMin(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm tabular-nums text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="set-budget-max" className="block text-xs font-medium text-zinc-700">
                    Budget Massimo (€)
                  </label>
                  <input
                    id="set-budget-max"
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={budgetMax}
                    onChange={(e) => setBudgetMax(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm tabular-nums text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="set-exchange-date" className="block text-xs font-medium text-zinc-700">
                    Data dello Scambio
                  </label>
                  <input
                    id="set-exchange-date"
                    type="date"
                    value={exchangeDate}
                    onChange={(e) => setExchangeDate(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm tabular-nums text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="set-location" className="block text-xs font-medium text-zinc-700">
                    Luogo dello Scambio
                  </label>
                  <input
                    id="set-location"
                    type="text"
                    maxLength={200}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Es. Cena di Natale da Marco"
                    className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-5">
                <label htmlFor="set-rules" className="block text-xs font-medium text-zinc-700">
                  Regole del Secret Santa
                </label>
                <textarea
                  id="set-rules"
                  rows={3}
                  maxLength={2000}
                  value={rules}
                  onChange={(e) => setRules(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="mt-5">
                <label htmlFor="set-notes" className="block text-xs font-medium text-zinc-700">
                  Note Aggiuntive
                </label>
                <textarea
                  id="set-notes"
                  rows={2}
                  maxLength={1000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Orario ritrovo, indicazioni parcheggio, tema bigliettini..."
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200/80 bg-zinc-50 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-zinc-900">Iscrizioni Pubbliche</p>
                  <p className="text-xs text-zinc-500">
                    Consenti o blocca la registrazione autonoma dalla homepage.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={registrationsOpen}
                  onClick={() => setRegistrationsOpen((v) => !v)}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    registrationsOpen
                      ? 'bg-[#166534] text-white'
                      : 'border border-zinc-200 bg-white text-zinc-700'
                  }`}
                >
                  {registrationsOpen ? 'Aperte (Clicca per chiudere)' : 'Chiuse (Clicca per aprire)'}
                </button>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#166534] px-6 py-3 text-sm font-semibold text-white hover:bg-[#14532D] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{savingSettings ? 'Salvataggio...' : 'Salva Impostazioni'}</span>
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-4">
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-6">
              <h2 className="font-editorial text-xl font-bold text-zinc-900">
                Sicurezza Amministratore
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-zinc-600">
                Questa dashboard è protetta da Firebase Authentication e regole di sicurezza
                Firestore lato server.
              </p>
              <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-3 text-xs">
                <p className="text-zinc-500">Amministratore connesso</p>
                <p className="mt-1 font-semibold text-zinc-900 break-all">{firebaseUser.email}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT PARTICIPANT MODAL */}
      {editingParticipant && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-participant-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3
                id="edit-participant-title"
                className="font-editorial text-xl font-bold text-zinc-900"
              >
                Modifica Partecipante
              </h3>
              <button
                type="button"
                onClick={() => setEditingParticipant(null)}
                aria-label="Chiudi modifica"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="edit-first" className="block text-xs font-medium text-zinc-700">
                  Nome *
                </label>
                <input
                  id="edit-first"
                  type="text"
                  required
                  maxLength={80}
                  value={editFirst}
                  onChange={(e) => setEditFirst(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-last" className="block text-xs font-medium text-zinc-700">
                  Cognome
                </label>
                <input
                  id="edit-last"
                  type="text"
                  maxLength={80}
                  value={editLast}
                  onChange={(e) => setEditLast(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-email" className="block text-xs font-medium text-zinc-700">
                  Email
                </label>
                <input
                  id="edit-email"
                  type="email"
                  maxLength={160}
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-user" className="block text-xs font-medium text-zinc-700">
                  Username
                </label>
                <input
                  id="edit-user"
                  type="text"
                  maxLength={60}
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingParticipant(null)}
                  className="rounded-xl border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#166534] px-4 py-2 text-sm font-semibold text-white hover:bg-[#14532D]"
                >
                  Salva Modifiche
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANUAL REASSIGN MODAL */}
      {reassignTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reassign-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3
                id="reassign-title"
                className="font-editorial text-xl font-bold text-zinc-900"
              >
                Modifica Assegnazione
              </h3>
              <button
                type="button"
                onClick={() => setReassignTarget(null)}
                aria-label="Chiudi finestra riassegnazione"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-2 text-sm text-zinc-600">
              Seleziona il nuovo destinatario per{' '}
              <strong className="text-zinc-900">{reassignTarget.participant_name}</strong>. Per
              rispettare i vincoli del Secret Santa (nessun duplicato e nessuna auto-assegnazione),
              il sistema scambierà automaticamente l’abbinamento interessato.
            </p>

            <form onSubmit={handleSaveReassign} className="mt-5 space-y-4">
              <div>
                <label htmlFor="reassign-select" className="block text-xs font-medium text-zinc-700">
                  Nuovo Destinatario
                </label>
                <select
                  id="reassign-select"
                  value={newRecipientId}
                  onChange={(e) => setNewRecipientId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#166534] focus:bg-white focus:outline-none"
                >
                  {participants
                    .filter((p) => p.id !== reassignTarget.participant_id)
                    .map((p) => {
                      const label = p.last_name
                        ? `${p.first_name} ${p.last_name}`
                        : p.first_name;
                      return (
                        <option key={p.id} value={p.id}>
                          {label}
                        </option>
                      );
                    })}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReassignTarget(null)}
                  className="rounded-xl border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#166534] px-4 py-2 text-sm font-semibold text-white hover:bg-[#14532D]"
                >
                  Salva Assegnazione
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRMATION DIALOG */}
      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        tone={confirmState.tone}
        busy={confirmBusy}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
