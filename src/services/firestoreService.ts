import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AdminAssignment,
  AdminDashboardData,
  AdminParticipant,
  AdminSettings,
  ParticipantSessionInfo,
  PublicEventInfo,
  RevealedRecipient,
} from '../types';
import {
  formatFullName,
  generateDerangement,
  normalizeText,
  reassignAssignment,
  validateParticipantsForDraw,
  verifyDerangementInvariants,
} from '../utils/secretSanta';

import { isBootstrappedAdminUser } from '../utils/adminAuth';

const PUBLIC_EVENT_DOC_PATH = 'publicEvents/main';

const DEFAULT_SETTINGS: AdminSettings = {
  budget_min: 10,
  budget_max: 25,
  exchange_date: '2026-12-24',
  location: 'Da definire',
  rules:
    'Ogni partecipante deve acquistare un regalo rispettando il budget concordato e mantenere il segreto fino allo scambio.',
  notes: '',
  registrations_open: true,
  draw_completed: false,
  draw_date: null,
  draw_epoch: 'epoch-initial',
};

const SAMPLE_FRIENDS = [
  {
    first_name: 'Marco',
    last_name: 'Rossi',
    email: 'marco.rossi@example.com',
    username: 'marco_r',
    wishlist: 'Un libro giallo, una sciarpa calda oppure caffè in grani.',
  },
  {
    first_name: 'Luca',
    last_name: 'Bianchi',
    email: 'luca.bianchi@example.com',
    username: 'luca_b',
    wishlist: 'Calzini natalizi divertenti, tisane invernali o giochi da tavolo.',
  },
  {
    first_name: 'Giulia',
    last_name: 'Verdi',
    email: 'giulia.verdi@example.com',
    username: 'giulia_v',
    wishlist: 'Candele profumate alla vaniglia, taccuini o cioccolato fondente.',
  },
  {
    first_name: 'Matteo',
    last_name: 'Conti',
    email: 'matteo.conti@example.com',
    username: 'matteo_c',
    wishlist: 'Tazza termica da viaggio o accessori per la scrivania.',
  },
  {
    first_name: 'Sofia',
    last_name: 'Esposito',
    email: 'sofia.esposito@example.com',
    username: 'sofia_e',
    wishlist: 'Vinile indie, pianta grassa o plaid morbido.',
  },
];

// ==========================================
// Crypto & String Sanitization Helpers
// ==========================================
function clampString(value: string | null | undefined, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateParticipantDocId(): string {
  return `p_${randomHex(10)}`;
}

function generateDrawEpoch(): string {
  return `ep_${randomHex(8)}`;
}

function generatePersonalCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  window.crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 8; i++) {
    if (i === 4) code += '-';
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

function generateAccessToken(): string {
  return randomHex(18); // 36-char hex, safe for ^[a-zA-Z0-9_\-]+$ and >= 16 chars
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function buildClaimTokenDescriptors(params: {
  first_name: string;
  last_name: string;
  username: string;
  email?: string;
  personal_code: string;
  access_token: string;
}): Promise<{ raw: string; hash: string }[]> {
  const normCode = params.personal_code.trim().toUpperCase();
  const rawKeys = new Set<string>();
  rawKeys.add(`invite:${params.access_token}`);
  const emailNorm = (params.email ?? '').trim().toLowerCase();
  if (emailNorm) {
    rawKeys.add(`email:${emailNorm}`);
  }
  const firstNorm = normalizeText(params.first_name);
  if (firstNorm) {
    rawKeys.add(`code:${firstNorm}:${normCode}`);
  }
  const fullNorm = normalizeText(formatFullName(params.first_name, params.last_name));
  if (fullNorm) {
    rawKeys.add(`code:${fullNorm}:${normCode}`);
  }
  const userNorm = normalizeText(params.username);
  if (userNorm) {
    rawKeys.add(`code:${userNorm}:${normCode}`);
  }

  const results: { raw: string; hash: string }[] = [];
  for (const raw of rawKeys) {
    const hash = await sha256Hex(raw);
    results.push({ raw, hash });
  }
  return results;
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

async function commitBatchedOperations(
  operations: Array<(batch: WriteBatch) => void>,
  operationType: OperationType,
  path: string
): Promise<void> {
  const CHUNK_SIZE = 400; // Strictly under Firestore's 500-op batch limit
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      op(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, operationType, path);
    }
  }
}

function mapDocToSettings(data: Record<string, unknown> | undefined): AdminSettings {
  if (!data) return { ...DEFAULT_SETTINGS };
  return {
    budget_min: typeof data.budget_min === 'number' ? data.budget_min : DEFAULT_SETTINGS.budget_min,
    budget_max: typeof data.budget_max === 'number' ? data.budget_max : DEFAULT_SETTINGS.budget_max,
    exchange_date:
      typeof data.exchange_date === 'string' ? data.exchange_date : DEFAULT_SETTINGS.exchange_date,
    location: typeof data.location === 'string' ? data.location : DEFAULT_SETTINGS.location,
    rules: typeof data.rules === 'string' ? data.rules : DEFAULT_SETTINGS.rules,
    notes: typeof data.notes === 'string' ? data.notes : DEFAULT_SETTINGS.notes,
    registrations_open:
      typeof data.registrations_open === 'boolean'
        ? data.registrations_open
        : DEFAULT_SETTINGS.registrations_open,
    draw_completed:
      typeof data.draw_completed === 'boolean'
        ? data.draw_completed
        : DEFAULT_SETTINGS.draw_completed,
    draw_date: typeof data.draw_date === 'string' ? data.draw_date : null,
    draw_epoch:
      typeof data.draw_epoch === 'string' && data.draw_epoch
        ? data.draw_epoch
        : DEFAULT_SETTINGS.draw_epoch,
  };
}

// ==========================================
// PUBLIC & AUTH STATUS HELPERS
// ==========================================
export async function isCurrentUserAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (isBootstrappedAdminUser(user.email, user.emailVerified)) {
    return true;
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `admins/${user.uid}`);
  }
}

export async function fetchPublicEventInfo(user: User | null): Promise<PublicEventInfo> {
  let settings = { ...DEFAULT_SETTINGS };
  let participantCount = 0;

  try {
    const snap = await getDoc(doc(db, 'publicEvents', 'main'));
    if (snap.exists()) {
      const data = snap.data();
      settings = mapDocToSettings(data);
      participantCount =
        typeof data.participant_count === 'number' ? data.participant_count : 0;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, PUBLIC_EVENT_DOC_PATH);
  }

  let selfRegisteredName: string | null = null;
  if (user && user.emailVerified) {
    try {
      const linkSnap = await getDoc(doc(db, 'userLinks', user.uid));
      if (linkSnap.exists()) {
        const participantId = String(linkSnap.data().participantId ?? '');
        if (participantId) {
          const pSnap = await getDoc(doc(db, 'participants', participantId));
          if (pSnap.exists()) {
            const pData = pSnap.data();
            selfRegisteredName = formatFullName(
              String(pData.first_name ?? ''),
              typeof pData.last_name === 'string' ? pData.last_name : ''
            );
          }
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `userLinks/${user.uid}`);
    }
  }

  return {
    budget_min: settings.budget_min,
    budget_max: settings.budget_max,
    exchange_date: settings.exchange_date,
    location: settings.location,
    rules: settings.rules,
    notes: settings.notes,
    registrations_open: settings.registrations_open,
    draw_completed: settings.draw_completed,
    draw_date: settings.draw_date,
    participant_count: participantCount,
    self_registered_name: selfRegisteredName,
  };
}

// ==========================================
// SELF-REGISTRATION (Strict 1-person-1-self-signup)
// ==========================================
export async function registerSelfInFirestore(
  user: User,
  input: {
    first_name: string;
    last_name: string;
    email: string;
    username: string;
    wishlist: string;
  }
): Promise<{
  participant: {
    id: string;
    first_name: string;
    last_name: string;
    personal_code: string;
    access_token: string;
  };
  session: ParticipantSessionInfo;
}> {
  if (!user.emailVerified) {
    throw new Error('Verifica il tuo account Google per completare l’iscrizione.');
  }

  const firstName = clampString(input.first_name, 80);
  const lastName = clampString(input.last_name, 80);
  const email = clampString(input.email || user.email || '', 160);
  const username = clampString(input.username, 60);
  const wishlist = clampString(input.wishlist, 1500);

  if (!firstName) {
    throw new Error('Inserisci il tuo nome per iscriverti.');
  }

  // Enforce one self-registration per account
  let linkSnap;
  try {
    linkSnap = await getDoc(doc(db, 'userLinks', user.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userLinks/${user.uid}`);
  }

  if (linkSnap.exists()) {
    throw new Error(
      'Risulti già iscritto al Secret Santa con questo account Google. Ogni persona può iscrivere solo sé stessa.'
    );
  }

  // If admin pre-added this Google email, claim that record instead of creating a duplicate
  if (user.email) {
    const emailClaimKey = await sha256Hex(`email:${user.email.trim().toLowerCase()}`);
    let preAddedSnap;
    try {
      preAddedSnap = await getDoc(doc(db, 'claimTokens', emailClaimKey));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `claimTokens/${emailClaimKey}`);
    }
    if (preAddedSnap.exists()) {
      const existingState = await getMyParticipantState(user);
      if (existingState) {
        throw new Error(
          'Sei già stato inserito nel gruppo con questa email Google! Accedi direttamente a "Il Mio Sorteggio".'
        );
      }
    }
  }

  let eventSnap;
  try {
    eventSnap = await getDoc(doc(db, 'publicEvents', 'main'));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, PUBLIC_EVENT_DOC_PATH);
  }

  let drawCompleted = false;
  if (eventSnap.exists()) {
    const eventData = eventSnap.data();
    if (eventData.registrations_open === false) {
      throw new Error('Le iscrizioni sono attualmente chiuse dall’amministratore.');
    }
    if (eventData.draw_completed === true) {
      throw new Error(
        'Il sorteggio è già stato effettuato. Contatta l’amministratore per modifiche.'
      );
    }
    drawCompleted = Boolean(eventData.draw_completed);
  }

  const uid = user.uid;
  const personalCode = generatePersonalCode();
  const accessToken = generateAccessToken();

  const batch = writeBatch(db);
  batch.set(doc(db, 'participants', uid), {
    first_name: firstName,
    last_name: lastName,
    username,
    ownerUid: uid,
    has_viewed_assignment: false,
    last_viewed_at: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'participants', uid, 'private', 'secret'), {
    email,
    personal_code: personalCode,
    access_token: accessToken,
    ownerUid: uid,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'wishlists', uid), {
    wishlist,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'userLinks', uid), {
    participantId: uid,
    claimKey: null,
    updatedAt: serverTimestamp(),
  });

  if (eventSnap.exists()) {
    batch.update(doc(db, 'publicEvents', 'main'), {
      participant_count: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `participants/${uid}`);
  }

  return {
    participant: {
      id: uid,
      first_name: firstName,
      last_name: lastName,
      personal_code: personalCode,
      access_token: accessToken,
    },
    session: {
      id: uid,
      first_name: firstName,
      last_name: lastName,
      username,
      wishlist,
      has_viewed_assignment: false,
      draw_completed: drawCompleted,
    },
  };
}

// ==========================================
// PARTICIPANT ACCESS, CLAIM, REVEAL & WISHLIST
// ==========================================
export async function getMyParticipantState(
  user: User
): Promise<ParticipantSessionInfo | null> {
  if (!user.emailVerified) return null;

  let linkSnap;
  try {
    linkSnap = await getDoc(doc(db, 'userLinks', user.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userLinks/${user.uid}`);
  }

  let participantId = linkSnap.exists() ? String(linkSnap.data().participantId ?? '') : '';

  // Auto-link by verified Google email if admin pre-added this participant with their email
  if (!participantId && user.email) {
    const emailClaimKey = await sha256Hex(`email:${user.email.trim().toLowerCase()}`);
    let claimSnap;
    try {
      claimSnap = await getDoc(doc(db, 'claimTokens', emailClaimKey));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `claimTokens/${emailClaimKey}`);
    }

    if (claimSnap.exists()) {
      const claimData = claimSnap.data();
      const targetPid = String(claimData.participantId ?? '');
      if (targetPid && !claimData.claimedByUid) {
        const batch = writeBatch(db);
        batch.update(doc(db, 'claimTokens', emailClaimKey), {
          claimedByUid: user.uid,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'userLinks', user.uid), {
          participantId: targetPid,
          claimKey: emailClaimKey,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'participants', targetPid), {
          ownerUid: user.uid,
          updatedAt: serverTimestamp(),
        });
        try {
          await batch.commit();
          participantId = targetPid;
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `claimTokens/${emailClaimKey}`);
        }
      }
    }
  }

  if (!participantId) return null;

  try {
    const [pSnap, wSnap, eventSnap] = await Promise.all([
      getDoc(doc(db, 'participants', participantId)),
      getDoc(doc(db, 'wishlists', participantId)),
      getDoc(doc(db, 'publicEvents', 'main')),
    ]);

    if (!pSnap.exists()) return null;

    const pData = pSnap.data();
    const wData = wSnap.exists() ? wSnap.data() : null;
    const drawCompleted = eventSnap.exists() ? Boolean(eventSnap.data().draw_completed) : false;

    return {
      id: participantId,
      first_name: String(pData.first_name ?? ''),
      last_name: typeof pData.last_name === 'string' ? pData.last_name : '',
      username: typeof pData.username === 'string' ? pData.username : '',
      wishlist: wData && typeof wData.wishlist === 'string' ? wData.wishlist : '',
      has_viewed_assignment: Boolean(pData.has_viewed_assignment),
      draw_completed: drawCompleted,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `participants/${participantId}`);
  }
}

export async function claimParticipantByCredentials(
  user: User,
  payload: { name?: string; code?: string; inviteToken?: string }
): Promise<ParticipantSessionInfo> {
  if (!user.emailVerified) {
    throw new Error('Verifica il tuo account Google prima di accedere.');
  }

  // First check if this Google account is already linked to a participant
  let linkSnap;
  try {
    linkSnap = await getDoc(doc(db, 'userLinks', user.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userLinks/${user.uid}`);
  }

  if (linkSnap.exists()) {
    const linkedPid = String(linkSnap.data().participantId ?? '');
    if (linkedPid) {
      let pSnap;
      let secretSnap;
      try {
        [pSnap, secretSnap] = await Promise.all([
          getDoc(doc(db, 'participants', linkedPid)),
          getDoc(doc(db, 'participants', linkedPid, 'private', 'secret')),
        ]);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `participants/${linkedPid}`);
      }

      if (pSnap.exists() && secretSnap.exists()) {
        const pData = pSnap.data();
        const sData = secretSnap.data();
        const existingFull = formatFullName(
          String(pData.first_name ?? ''),
          typeof pData.last_name === 'string' ? pData.last_name : ''
        );

        if (payload.inviteToken) {
          if (payload.inviteToken.trim() === sData.access_token) {
            const existingState = await getMyParticipantState(user);
            if (existingState) return existingState;
          }
          throw new Error(
            `Questo account Google è già collegato a ${existingFull}. Se stai aprendo il link di un’altra persona, esci e accedi con un altro account Google.`
          );
        }

        const normName = normalizeText(payload.name);
        const normCode = (payload.code ?? '').trim().toUpperCase();
        const matchesName =
          normName === normalizeText(String(pData.first_name ?? '')) ||
          normName === normalizeText(existingFull) ||
          (typeof pData.username === 'string' &&
            pData.username &&
            normName === normalizeText(pData.username));

        if (matchesName && normCode === String(sData.personal_code ?? '').toUpperCase()) {
          const existingState = await getMyParticipantState(user);
          if (existingState) return existingState;
        }

        throw new Error(
          `Questo account Google è già collegato a ${existingFull}. Verifica le credenziali oppure cambia account Google.`
        );
      }
    }
  }

  let rawKey = '';
  if (payload.inviteToken && payload.inviteToken.trim()) {
    rawKey = `invite:${payload.inviteToken.trim()}`;
  } else if (payload.name?.trim() && payload.code?.trim()) {
    rawKey = `code:${normalizeText(payload.name)}:${payload.code.trim().toUpperCase()}`;
  } else {
    throw new Error('Inserisci sia il tuo nome sia il codice personale segreto.');
  }

  const claimKey = await sha256Hex(rawKey);
  let claimSnap;
  try {
    claimSnap = await getDoc(doc(db, 'claimTokens', claimKey));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `claimTokens/${claimKey}`);
  }

  if (!claimSnap.exists()) {
    throw new Error(
      'Credenziali non valide o codice scaduto. Verifica nome e codice personale oppure richiedi il link aggiornato all’amministratore.'
    );
  }

  const claimData = claimSnap.data();
  const participantId = String(claimData.participantId ?? '');
  if (!participantId) {
    throw new Error('Token di accesso non valido.');
  }
  if (claimData.claimedByUid && claimData.claimedByUid !== user.uid) {
    throw new Error(
      'Questo codice o link è già stato collegato a un altro account Google.'
    );
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'claimTokens', claimKey), {
    claimedByUid: user.uid,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'userLinks', user.uid), {
    participantId,
    claimKey,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'participants', participantId), {
    ownerUid: user.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `claimTokens/${claimKey}`);
  }

  const state = await getMyParticipantState(user);
  if (!state) {
    throw new Error('Partecipante non trovato dopo l’accesso.');
  }
  return state;
}

export async function revealMyAssignment(
  participantId: string
): Promise<{ recipient: RevealedRecipient; drawDate: string }> {
  let assignSnap;
  try {
    assignSnap = await getDoc(doc(db, 'assignments', participantId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `assignments/${participantId}`);
  }

  if (!assignSnap.exists()) {
    throw new Error('Il sorteggio non è ancora stato avviato dall’amministratore.');
  }

  const assignData = assignSnap.data();
  const recipientId = String(assignData.recipientId ?? '');
  const recipientFullName = String(assignData.recipientName ?? '');
  const recipientUsername =
    typeof assignData.recipientUsername === 'string' ? assignData.recipientUsername : '';
  const drawDate = String(assignData.drawDate ?? '');

  let wishlistText = '';
  try {
    const wishSnap = await getDoc(doc(db, 'wishlists', recipientId));
    if (wishSnap.exists()) {
      const wData = wishSnap.data();
      wishlistText = typeof wData.wishlist === 'string' ? wData.wishlist : '';
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `wishlists/${recipientId}`);
  }

  try {
    const pSnap = await getDoc(doc(db, 'participants', participantId));
    if (pSnap.exists() && !pSnap.data().has_viewed_assignment) {
      await updateDoc(doc(db, 'participants', participantId), {
        has_viewed_assignment: true,
        last_viewed_at: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `participants/${participantId}`);
  }

  const spaceIdx = recipientFullName.indexOf(' ');
  const firstName =
    spaceIdx === -1 ? recipientFullName : recipientFullName.slice(0, spaceIdx);
  const lastName = spaceIdx === -1 ? '' : recipientFullName.slice(spaceIdx + 1);

  return {
    recipient: {
      first_name: firstName,
      last_name: lastName,
      username: recipientUsername,
      wishlist: wishlistText,
    },
    drawDate,
  };
}

export async function updateMyWishlist(
  participantId: string,
  wishlistText: string
): Promise<string> {
  const clamped = wishlistText.slice(0, 1500);
  try {
    await updateDoc(doc(db, 'wishlists', participantId), {
      wishlist: clamped,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wishlists/${participantId}`);
  }
  return clamped;
}

// ==========================================
// ADMIN DASHBOARD OPERATIONS
// ==========================================
export async function fetchAdminDashboard(): Promise<AdminDashboardData> {
  let eventSnap;
  try {
    eventSnap = await getDoc(doc(db, 'publicEvents', 'main'));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, PUBLIC_EVENT_DOC_PATH);
  }

  let participantsSnap;
  try {
    participantsSnap = await getDocs(collection(db, 'participants'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'participants');
  }

  let wishlistsSnap;
  try {
    wishlistsSnap = await getDocs(collection(db, 'wishlists'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'wishlists');
  }

  const wishlistMap = new Map<string, string>();
  for (const wDoc of wishlistsSnap.docs) {
    const wData = wDoc.data();
    wishlistMap.set(wDoc.id, typeof wData.wishlist === 'string' ? wData.wishlist : '');
  }

  const participants: AdminParticipant[] = await Promise.all(
    participantsSnap.docs.map(async (pDoc) => {
      const pData = pDoc.data();
      let secretData: Record<string, unknown> = {};
      try {
        const sSnap = await getDoc(doc(db, 'participants', pDoc.id, 'private', 'secret'));
        if (sSnap.exists()) {
          secretData = sSnap.data();
        }
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.GET,
          `participants/${pDoc.id}/private/secret`
        );
      }

      return {
        id: pDoc.id,
        first_name: String(pData.first_name ?? ''),
        last_name: typeof pData.last_name === 'string' ? pData.last_name : '',
        username: typeof pData.username === 'string' ? pData.username : '',
        email: typeof secretData.email === 'string' ? secretData.email : '',
        personal_code:
          typeof secretData.personal_code === 'string' ? secretData.personal_code : '',
        access_token:
          typeof secretData.access_token === 'string' ? secretData.access_token : '',
        wishlist: wishlistMap.get(pDoc.id) ?? '',
        owner_uid: typeof pData.ownerUid === 'string' ? pData.ownerUid : null,
        has_viewed_assignment: Boolean(pData.has_viewed_assignment),
        last_viewed_at:
          typeof pData.last_viewed_at === 'string' ? pData.last_viewed_at : null,
        created_at: timestampToIso(pData.createdAt),
      };
    })
  );

  participants.sort((a, b) => a.created_at.localeCompare(b.created_at));

  // Ensure publicEvents/main exists on first admin visit
  let settings: AdminSettings;
  if (!eventSnap.exists()) {
    settings = { ...DEFAULT_SETTINGS };
    try {
      await setDoc(doc(db, 'publicEvents', 'main'), {
        ...settings,
        participant_count: participants.length,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, PUBLIC_EVENT_DOC_PATH);
    }
  } else {
    settings = mapDocToSettings(eventSnap.data());
    const storedCount = Number(eventSnap.data().participant_count ?? 0);
    if (storedCount !== participants.length) {
      try {
        await updateDoc(doc(db, 'publicEvents', 'main'), {
          participant_count: participants.length,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, PUBLIC_EVENT_DOC_PATH);
      }
    }
  }

  let assignments: AdminAssignment[] = [];
  if (settings.draw_completed) {
    let assignSnap;
    try {
      assignSnap = await getDocs(collection(db, 'assignments'));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'assignments');
    }

    const participantById = new Map(participants.map((p) => [p.id, p]));
    assignments = assignSnap.docs.map((aDoc) => {
      const aData = aDoc.data();
      const giver = participantById.get(String(aData.participantId ?? aDoc.id));
      return {
        id: aDoc.id,
        participant_id: String(aData.participantId ?? aDoc.id),
        participant_name: String(aData.participantName ?? ''),
        recipient_id: String(aData.recipientId ?? ''),
        recipient_name: String(aData.recipientName ?? ''),
        has_viewed_assignment: giver ? giver.has_viewed_assignment : false,
        last_viewed_at: giver ? giver.last_viewed_at : null,
        draw_date: String(aData.drawDate ?? ''),
      };
    });
    assignments.sort((a, b) => a.participant_name.localeCompare(b.participant_name));
  }

  return {
    settings,
    participants,
    assignments,
  };
}

function checkDuplicateParticipant(
  existing: AdminParticipant[],
  candidate: {
    first_name: string;
    last_name: string;
    email: string;
    username: string;
  },
  excludeId?: string
): string | null {
  const candidateNameKey = normalizeText(
    formatFullName(candidate.first_name, candidate.last_name)
  );
  const candidateEmailKey = normalizeText(candidate.email);
  const candidateUsernameKey = normalizeText(candidate.username);

  for (const row of existing) {
    if (excludeId && row.id === excludeId) continue;
    if (
      normalizeText(formatFullName(row.first_name, row.last_name)) === candidateNameKey
    ) {
      return `Esiste già un partecipante con nome "${formatFullName(
        candidate.first_name,
        candidate.last_name
      )}".`;
    }
    if (candidateEmailKey && normalizeText(row.email) === candidateEmailKey) {
      return `Email già associata al partecipante ${formatFullName(
        row.first_name,
        row.last_name
      )}.`;
    }
    if (candidateUsernameKey && normalizeText(row.username) === candidateUsernameKey) {
      return `Username già in uso da ${formatFullName(row.first_name, row.last_name)}.`;
    }
  }
  return null;
}

export async function adminAddParticipant(input: {
  first_name: string;
  last_name: string;
  email: string;
  username: string;
  wishlist?: string;
}): Promise<void> {
  const firstName = clampString(input.first_name, 80);
  const lastName = clampString(input.last_name, 80);
  const email = clampString(input.email, 160);
  const username = clampString(input.username, 60);
  const wishlist = clampString(input.wishlist, 1500);

  if (!firstName) {
    throw new Error('Il nome del partecipante è obbligatorio.');
  }

  const dashboard = await fetchAdminDashboard();
  const duplicateError = checkDuplicateParticipant(dashboard.participants, {
    first_name: firstName,
    last_name: lastName,
    email,
    username,
  });
  if (duplicateError) {
    throw new Error(duplicateError);
  }

  const pid = generateParticipantDocId();
  const personalCode = generatePersonalCode();
  const accessToken = generateAccessToken();
  const claimTokens = await buildClaimTokenDescriptors({
    first_name: firstName,
    last_name: lastName,
    username,
    email,
    personal_code: personalCode,
    access_token: accessToken,
  });

  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) =>
      batch.set(doc(db, 'participants', pid), {
        first_name: firstName,
        last_name: lastName,
        username,
        ownerUid: null,
        has_viewed_assignment: false,
        last_viewed_at: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    (batch) =>
      batch.set(doc(db, 'participants', pid, 'private', 'secret'), {
        email,
        personal_code: personalCode,
        access_token: accessToken,
        ownerUid: null,
        updatedAt: serverTimestamp(),
      }),
    (batch) =>
      batch.set(doc(db, 'wishlists', pid), {
        wishlist,
        updatedAt: serverTimestamp(),
      }),
    (batch) =>
      batch.update(doc(db, 'publicEvents', 'main'), {
        participant_count: dashboard.participants.length + 1,
        updatedAt: serverTimestamp(),
      }),
  ];

  for (const token of claimTokens) {
    ops.push((batch) =>
      batch.set(doc(db, 'claimTokens', token.hash), {
        participantId: pid,
        claimedByUid: null,
        updatedAt: serverTimestamp(),
      })
    );
  }

  await commitBatchedOperations(ops, OperationType.WRITE, `participants/${pid}`);
}

export async function adminLoadSampleParticipants(): Promise<number> {
  const dashboard = await fetchAdminDashboard();
  if (dashboard.participants.length > 0) {
    throw new Error(
      'I partecipanti di esempio possono essere caricati solo quando la lista è vuota.'
    );
  }

  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const sample of SAMPLE_FRIENDS) {
    const pid = generateParticipantDocId();
    const personalCode = generatePersonalCode();
    const accessToken = generateAccessToken();
    const claimTokens = await buildClaimTokenDescriptors({
      first_name: sample.first_name,
      last_name: sample.last_name,
      username: sample.username,
      email: sample.email,
      personal_code: personalCode,
      access_token: accessToken,
    });

    ops.push(
      (batch) =>
        batch.set(doc(db, 'participants', pid), {
          first_name: sample.first_name,
          last_name: sample.last_name,
          username: sample.username,
          ownerUid: null,
          has_viewed_assignment: false,
          last_viewed_at: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      (batch) =>
        batch.set(doc(db, 'participants', pid, 'private', 'secret'), {
          email: sample.email,
          personal_code: personalCode,
          access_token: accessToken,
          ownerUid: null,
          updatedAt: serverTimestamp(),
        }),
      (batch) =>
        batch.set(doc(db, 'wishlists', pid), {
          wishlist: sample.wishlist,
          updatedAt: serverTimestamp(),
        })
    );

    for (const token of claimTokens) {
      ops.push((batch) =>
        batch.set(doc(db, 'claimTokens', token.hash), {
          participantId: pid,
          claimedByUid: null,
          updatedAt: serverTimestamp(),
        })
      );
    }
  }

  ops.push((batch) =>
    batch.update(doc(db, 'publicEvents', 'main'), {
      participant_count: SAMPLE_FRIENDS.length,
      updatedAt: serverTimestamp(),
    })
  );

  await commitBatchedOperations(ops, OperationType.WRITE, 'participants');
  return SAMPLE_FRIENDS.length;
}

export async function adminUpdateParticipant(
  participantId: string,
  input: {
    first_name: string;
    last_name: string;
    email: string;
    username: string;
  }
): Promise<void> {
  const firstName = clampString(input.first_name, 80);
  const lastName = clampString(input.last_name, 80);
  const email = clampString(input.email, 160);
  const username = clampString(input.username, 60);

  if (!firstName) {
    throw new Error('Il nome del partecipante è obbligatorio.');
  }

  const dashboard = await fetchAdminDashboard();
  const target = dashboard.participants.find((p) => p.id === participantId);
  if (!target) {
    throw new Error('Partecipante non trovato.');
  }

  const duplicateError = checkDuplicateParticipant(
    dashboard.participants,
    { first_name: firstName, last_name: lastName, email, username },
    participantId
  );
  if (duplicateError) {
    throw new Error(duplicateError);
  }

  const oldTokens = await buildClaimTokenDescriptors({
    first_name: target.first_name,
    last_name: target.last_name,
    username: target.username,
    email: target.email,
    personal_code: target.personal_code,
    access_token: target.access_token,
  });
  const newTokens = await buildClaimTokenDescriptors({
    first_name: firstName,
    last_name: lastName,
    username,
    email,
    personal_code: target.personal_code,
    access_token: target.access_token,
  });

  const oldHashes = new Set(oldTokens.map((t) => t.hash));
  const newHashes = new Set(newTokens.map((t) => t.hash));
  const updatedFullName = formatFullName(firstName, lastName);

  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) =>
      batch.update(doc(db, 'participants', participantId), {
        first_name: firstName,
        last_name: lastName,
        username,
        updatedAt: serverTimestamp(),
      }),
    (batch) =>
      batch.update(doc(db, 'participants', participantId, 'private', 'secret'), {
        email,
        updatedAt: serverTimestamp(),
      }),
  ];

  // Update claimTokens only if name/username/email hashes changed
  for (const hash of oldHashes) {
    if (!newHashes.has(hash)) {
      ops.push((batch) => batch.delete(doc(db, 'claimTokens', hash)));
    }
  }
  for (const hash of newHashes) {
    if (!oldHashes.has(hash)) {
      ops.push((batch) =>
        batch.set(doc(db, 'claimTokens', hash), {
          participantId,
          claimedByUid: target.owner_uid,
          updatedAt: serverTimestamp(),
        })
      );
    }
  }

  // Keep denormalized names in assignments synchronized if a draw is active
  if (dashboard.settings.draw_completed) {
    for (const a of dashboard.assignments) {
      if (a.participant_id === participantId) {
        ops.push((batch) =>
          batch.update(doc(db, 'assignments', a.id), {
            participantName: updatedFullName,
            updatedAt: serverTimestamp(),
          })
        );
      }
      if (a.recipient_id === participantId) {
        ops.push((batch) =>
          batch.update(doc(db, 'assignments', a.id), {
            recipientName: updatedFullName,
            recipientUsername: username,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
  }

  await commitBatchedOperations(ops, OperationType.WRITE, `participants/${participantId}`);
}

export async function adminDeleteParticipant(participantId: string): Promise<void> {
  const dashboard = await fetchAdminDashboard();
  const target = dashboard.participants.find((p) => p.id === participantId);
  if (!target) {
    throw new Error('Partecipante non trovato.');
  }

  const oldTokens = await buildClaimTokenDescriptors({
    first_name: target.first_name,
    last_name: target.last_name,
    username: target.username,
    email: target.email,
    personal_code: target.personal_code,
    access_token: target.access_token,
  });

  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) => batch.delete(doc(db, 'participants', participantId, 'private', 'secret')),
    (batch) => batch.delete(doc(db, 'participants', participantId)),
    (batch) => batch.delete(doc(db, 'wishlists', participantId)),
  ];

  if (target.owner_uid) {
    const ownerUid = target.owner_uid;
    ops.push((batch) => batch.delete(doc(db, 'userLinks', ownerUid)));
  }

  for (const token of oldTokens) {
    ops.push((batch) => batch.delete(doc(db, 'claimTokens', token.hash)));
  }

  // If a draw was active, removing a participant invalidates the bijection, so clear assignments cleanly
  if (dashboard.settings.draw_completed) {
    for (const a of dashboard.assignments) {
      ops.push((batch) => batch.delete(doc(db, 'assignments', a.id)));
    }
    for (const p of dashboard.participants) {
      if (p.id !== participantId) {
        ops.push((batch) =>
          batch.update(doc(db, 'participants', p.id), {
            has_viewed_assignment: false,
            last_viewed_at: null,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
  }

  ops.push((batch) =>
    batch.update(doc(db, 'publicEvents', 'main'), {
      participant_count: Math.max(0, dashboard.participants.length - 1),
      draw_completed: false,
      draw_date: null,
      draw_epoch: dashboard.settings.draw_completed
        ? generateDrawEpoch()
        : dashboard.settings.draw_epoch,
      updatedAt: serverTimestamp(),
    })
  );

  await commitBatchedOperations(ops, OperationType.DELETE, `participants/${participantId}`);
}

export async function adminUpdateSettings(input: {
  budget_min: number;
  budget_max: number;
  exchange_date: string;
  location: string;
  rules: string;
  notes: string;
  registrations_open: boolean;
}): Promise<void> {
  const minNum = Number(input.budget_min);
  const maxNum = Number(input.budget_max);

  if (!Number.isFinite(minNum) || minNum < 0) {
    throw new Error('Il budget minimo deve essere un numero valido >= 0.');
  }
  if (!Number.isFinite(maxNum) || maxNum < minNum) {
    throw new Error('Il budget massimo deve essere maggiore o uguale al budget minimo.');
  }

  try {
    await updateDoc(doc(db, 'publicEvents', 'main'), {
      budget_min: minNum,
      budget_max: maxNum,
      exchange_date: clampString(input.exchange_date, 32),
      location: clampString(input.location, 200),
      rules: clampString(input.rules, 2000),
      notes: clampString(input.notes, 1000),
      registrations_open: Boolean(input.registrations_open),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, PUBLIC_EVENT_DOC_PATH);
  }
}

export async function adminRunDraw(): Promise<{
  assignmentsCount: number;
  rotatedCodes: boolean;
  drawDate: string;
}> {
  const dashboard = await fetchAdminDashboard();
  const participants = dashboard.participants;

  const validation = validateParticipantsForDraw(participants);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const isRedraw = dashboard.settings.draw_completed;
  const ids = participants.map((p) => p.id);
  const pairs = generateDerangement(ids);
  verifyDerangementInvariants(ids, pairs);

  const byId = new Map(participants.map((p) => [p.id, p]));
  const drawDate = new Date().toISOString();
  const newEpoch = generateDrawEpoch();

  const ops: Array<(batch: WriteBatch) => void> = [];

  if (isRedraw) {
    // Rotate codes, invite tokens, and reset owner links on re-draw so stale links/codes are invalidated
    for (const p of participants) {
      const oldTokens = await buildClaimTokenDescriptors({
        first_name: p.first_name,
        last_name: p.last_name,
        username: p.username,
        email: p.email,
        personal_code: p.personal_code,
        access_token: p.access_token,
      });
      for (const token of oldTokens) {
        ops.push((batch) => batch.delete(doc(db, 'claimTokens', token.hash)));
      }

      const nextCode = generatePersonalCode();
      const nextToken = generateAccessToken();
      const nextTokens = await buildClaimTokenDescriptors({
        first_name: p.first_name,
        last_name: p.last_name,
        username: p.username,
        email: p.email,
        personal_code: nextCode,
        access_token: nextToken,
      });

      ops.push((batch) =>
        batch.update(doc(db, 'participants', p.id, 'private', 'secret'), {
          personal_code: nextCode,
          access_token: nextToken,
          updatedAt: serverTimestamp(),
        })
      );

      for (const token of nextTokens) {
        ops.push((batch) =>
          batch.set(doc(db, 'claimTokens', token.hash), {
            participantId: p.id,
            claimedByUid: p.owner_uid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
  }

  for (const pair of pairs) {
    const giver = byId.get(pair.participantId)!;
    const recipient = byId.get(pair.recipientId)!;
    ops.push((batch) =>
      batch.set(doc(db, 'assignments', giver.id), {
        participantId: giver.id,
        participantName: formatFullName(giver.first_name, giver.last_name),
        recipientId: recipient.id,
        recipientName: formatFullName(recipient.first_name, recipient.last_name),
        recipientUsername: recipient.username,
        drawDate,
        drawEpoch: newEpoch,
        updatedAt: serverTimestamp(),
      })
    );
    ops.push((batch) =>
      batch.update(doc(db, 'participants', giver.id), {
        has_viewed_assignment: false,
        last_viewed_at: null,
        updatedAt: serverTimestamp(),
      })
    );
  }

  ops.push((batch) =>
    batch.update(doc(db, 'publicEvents', 'main'), {
      draw_completed: true,
      draw_date: drawDate,
      draw_epoch: newEpoch,
      updatedAt: serverTimestamp(),
    })
  );

  await commitBatchedOperations(ops, OperationType.WRITE, 'assignments');

  return {
    assignmentsCount: pairs.length,
    rotatedCodes: isRedraw,
    drawDate,
  };
}

export async function adminReassignParticipant(
  participantId: string,
  newRecipientId: string
): Promise<void> {
  const dashboard = await fetchAdminDashboard();
  if (!dashboard.settings.draw_completed || dashboard.assignments.length === 0) {
    throw new Error('Nessun sorteggio attivo da modificare.');
  }

  const currentPairs = dashboard.assignments.map((a) => ({
    participantId: a.participant_id,
    recipientId: a.recipient_id,
  }));

  const result = reassignAssignment(currentPairs, participantId, newRecipientId);
  if (!result.ok || !result.pairs) {
    throw new Error(result.error ?? 'Impossibile aggiornare l’assegnazione.');
  }

  const byId = new Map(dashboard.participants.map((p) => [p.id, p]));
  const drawDate = dashboard.settings.draw_date || new Date().toISOString();
  const drawEpoch = dashboard.settings.draw_epoch;

  const ops: Array<(batch: WriteBatch) => void> = result.pairs.map((pair) => {
    const giver = byId.get(pair.participantId)!;
    const recipient = byId.get(pair.recipientId)!;
    return (batch) =>
      batch.set(doc(db, 'assignments', giver.id), {
        participantId: giver.id,
        participantName: formatFullName(giver.first_name, giver.last_name),
        recipientId: recipient.id,
        recipientName: formatFullName(recipient.first_name, recipient.last_name),
        recipientUsername: recipient.username,
        drawDate,
        drawEpoch,
        updatedAt: serverTimestamp(),
      });
  });

  await commitBatchedOperations(ops, OperationType.UPDATE, 'assignments');
}

export async function adminResetSecretSanta(
  mode: 'draw_only' | 'full'
): Promise<void> {
  const dashboard = await fetchAdminDashboard();
  const newEpoch = generateDrawEpoch();
  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const a of dashboard.assignments) {
    ops.push((batch) => batch.delete(doc(db, 'assignments', a.id)));
  }

  if (mode === 'full') {
    for (const p of dashboard.participants) {
      const oldTokens = await buildClaimTokenDescriptors({
        first_name: p.first_name,
        last_name: p.last_name,
        username: p.username,
        email: p.email,
        personal_code: p.personal_code,
        access_token: p.access_token,
      });
      for (const token of oldTokens) {
        ops.push((batch) => batch.delete(doc(db, 'claimTokens', token.hash)));
      }
      if (p.owner_uid) {
        const uid = p.owner_uid;
        ops.push((batch) => batch.delete(doc(db, 'userLinks', uid)));
      }
      ops.push(
        (batch) => batch.delete(doc(db, 'participants', p.id, 'private', 'secret')),
        (batch) => batch.delete(doc(db, 'participants', p.id)),
        (batch) => batch.delete(doc(db, 'wishlists', p.id))
      );
    }

    ops.push((batch) =>
      batch.update(doc(db, 'publicEvents', 'main'), {
        participant_count: 0,
        registrations_open: true,
        draw_completed: false,
        draw_date: null,
        draw_epoch: newEpoch,
        updatedAt: serverTimestamp(),
      })
    );
  } else {
    for (const p of dashboard.participants) {
      const oldTokens = await buildClaimTokenDescriptors({
        first_name: p.first_name,
        last_name: p.last_name,
        username: p.username,
        email: p.email,
        personal_code: p.personal_code,
        access_token: p.access_token,
      });
      for (const token of oldTokens) {
        ops.push((batch) => batch.delete(doc(db, 'claimTokens', token.hash)));
      }

      const nextCode = generatePersonalCode();
      const nextToken = generateAccessToken();
      const nextTokens = await buildClaimTokenDescriptors({
        first_name: p.first_name,
        last_name: p.last_name,
        username: p.username,
        email: p.email,
        personal_code: nextCode,
        access_token: nextToken,
      });

      ops.push(
        (batch) =>
          batch.update(doc(db, 'participants', p.id), {
            has_viewed_assignment: false,
            last_viewed_at: null,
            updatedAt: serverTimestamp(),
          }),
        (batch) =>
          batch.update(doc(db, 'participants', p.id, 'private', 'secret'), {
            personal_code: nextCode,
            access_token: nextToken,
            updatedAt: serverTimestamp(),
          })
      );

      for (const token of nextTokens) {
        ops.push((batch) =>
          batch.set(doc(db, 'claimTokens', token.hash), {
            participantId: p.id,
            claimedByUid: p.owner_uid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    ops.push((batch) =>
      batch.update(doc(db, 'publicEvents', 'main'), {
        draw_completed: false,
        draw_date: null,
        draw_epoch: newEpoch,
        updatedAt: serverTimestamp(),
      })
    );
  }

  await commitBatchedOperations(ops, OperationType.WRITE, 'publicEvents/main');
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadAssignmentsCsv(data: AdminDashboardData): void {
  if (!data.settings.draw_completed || data.assignments.length === 0) {
    throw new Error('Nessun sorteggio completato da esportare.');
  }

  const header = [
    'Partecipante',
    'Destinatario Assegnato',
    'Stato Accesso',
    'Data Sorteggio',
  ];
  const rows = data.assignments.map((a) => [
    escapeCsvCell(a.participant_name),
    escapeCsvCell(a.recipient_name),
    escapeCsvCell(a.has_viewed_assignment ? 'Visualizzato' : 'Non ancora visualizzato'),
    escapeCsvCell(a.draw_date),
  ]);

  const csvContent =
    '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'secret-santa-assegnazioni.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
