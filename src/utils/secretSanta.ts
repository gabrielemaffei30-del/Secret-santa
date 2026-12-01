export interface ParticipantInput<TId extends string | number = number> {
  id: TId;
  first_name: string;
  last_name?: string | null;
  email?: string | null;
  username?: string | null;
}

export interface AssignmentPair<TId extends string | number = number> {
  participantId: TId;
  recipientId: TId;
}

export interface DrawValidationResult {
  valid: boolean;
  errors: string[];
}

export interface ReassignResult<TId extends string | number = number> {
  ok: boolean;
  pairs?: AssignmentPair<TId>[];
  error?: string;
}

export function normalizeText(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function formatFullName(firstName: string, lastName?: string | null): string {
  const f = firstName.trim();
  const l = (lastName ?? '').trim();
  return l ? `${f} ${l}` : f;
}

export function formatItalianDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Da definire';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('it-IT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function validateParticipantsForDraw<TId extends string | number = number>(
  participants: ParticipantInput<TId>[]
): DrawValidationResult {
  const errors: string[] = [];

  if (participants.length < 2) {
    errors.push('Servono almeno 2 partecipanti per avviare il sorteggio.');
    return { valid: false, errors };
  }

  const seenNames = new Map<string, TId>();
  const seenEmails = new Map<string, TId>();
  const seenUsernames = new Map<string, TId>();

  for (const p of participants) {
    const first = (p.first_name ?? '').trim();
    if (!first) {
      errors.push(`Il partecipante #${String(p.id)} non ha un nome valido.`);
      continue;
    }

    const fullNameKey = normalizeText(formatFullName(first, p.last_name));
    if (seenNames.has(fullNameKey)) {
      errors.push(`Partecipante duplicato rilevato: "${formatFullName(first, p.last_name)}".`);
    } else {
      seenNames.set(fullNameKey, p.id);
    }

    const emailKey = normalizeText(p.email);
    if (emailKey) {
      if (seenEmails.has(emailKey)) {
        errors.push(`Email duplicata rilevata: "${p.email?.trim()}".`);
      } else {
        seenEmails.set(emailKey, p.id);
      }
    }

    const usernameKey = normalizeText(p.username);
    if (usernameKey) {
      if (seenUsernames.has(usernameKey)) {
        errors.push(`Username duplicato rilevato: "${p.username?.trim()}".`);
      } else {
        seenUsernames.set(usernameKey, p.id);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Generates a mathematically valid derangement of participant IDs:
 * - Every participant gives to exactly 1 recipient.
 * - Every participant receives from exactly 1 giver.
 * - No participant is assigned to themselves (giver !== recipient).
 *
 * Uses uniform Fisher-Yates rejection sampling (expected < 3 tries for any N >= 2),
 * falling back to Sattolo's single-cycle derangement algorithm if maxAttempts is reached.
 */
export function generateDerangement<TId extends string | number = number>(
  participantIds: TId[],
  randomFn: () => number = Math.random
): AssignmentPair<TId>[] {
  if (participantIds.length < 2) {
    throw new Error('Servono almeno 2 partecipanti per generare un sorteggio.');
  }

  const uniqueIds = new Set(participantIds);
  if (uniqueIds.size !== participantIds.length) {
    throw new Error('Gli ID dei partecipanti devono essere univoci.');
  }

  const n = participantIds.length;
  const maxAttempts = 64;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const shuffled = [...participantIds];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(randomFn() * (i + 1));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    let isDerangement = true;
    for (let i = 0; i < n; i++) {
      if (shuffled[i] === participantIds[i]) {
        isDerangement = false;
        break;
      }
    }

    if (isDerangement) {
      return participantIds.map((giverId, idx) => ({
        participantId: giverId,
        recipientId: shuffled[idx],
      }));
    }
  }

  // Fallback: Sattolo's algorithm guarantees a single-cycle derangement in O(N)
  const sattolo = [...participantIds];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * i); // strictly < i
    const tmp = sattolo[i];
    sattolo[i] = sattolo[j];
    sattolo[j] = tmp;
  }

  const pairs = participantIds.map((giverId, idx) => ({
    participantId: giverId,
    recipientId: sattolo[idx],
  }));

  verifyDerangementInvariants(participantIds, pairs);
  return pairs;
}

export function verifyDerangementInvariants<TId extends string | number = number>(
  participantIds: TId[],
  pairs: AssignmentPair<TId>[]
): void {
  if (pairs.length !== participantIds.length) {
    throw new Error('Numero di assegnazioni diverso dal numero di partecipanti.');
  }

  const expectedSet = new Set(participantIds);
  const givers = new Set<TId>();
  const recipients = new Set<TId>();

  for (const pair of pairs) {
    if (!expectedSet.has(pair.participantId) || !expectedSet.has(pair.recipientId)) {
      throw new Error('Assegnazione contiene un ID partecipante non valido.');
    }
    if (pair.participantId === pair.recipientId) {
      throw new Error(`Auto-assegnazione rilevata per il partecipante ${String(pair.participantId)}.`);
    }
    if (givers.has(pair.participantId)) {
      throw new Error(`Partecipante duplicato come mittente: ${String(pair.participantId)}.`);
    }
    if (recipients.has(pair.recipientId)) {
      throw new Error(`Destinatario assegnato più volte: ${String(pair.recipientId)}.`);
    }
    givers.add(pair.participantId);
    recipients.add(pair.recipientId);
  }

  if (givers.size !== expectedSet.size || recipients.size !== expectedSet.size) {
    throw new Error('Non tutti i partecipanti sono stati coperti dal sorteggio.');
  }
}

/**
 * Safely updates a single giver's recipient while preserving all derangement invariants:
 * - No self-assignment
 * - Exact 1-to-1 bijection across all participants
 */
export function reassignAssignment<TId extends string | number = number>(
  currentPairs: AssignmentPair<TId>[],
  giverId: TId,
  newRecipientId: TId
): ReassignResult<TId> {
  if (giverId === newRecipientId) {
    return { ok: false, error: 'Un partecipante non può essere assegnato a sé stesso.' };
  }

  const giverIndex = currentPairs.findIndex((p) => p.participantId === giverId);
  const otherIndex = currentPairs.findIndex((p) => p.recipientId === newRecipientId);

  if (giverIndex === -1 || otherIndex === -1) {
    return { ok: false, error: 'Partecipante o destinatario non trovato nelle assegnazioni.' };
  }

  const oldRecipientId = currentPairs[giverIndex].recipientId;
  if (oldRecipientId === newRecipientId) {
    return { ok: true, pairs: currentPairs.map((p) => ({ ...p })) };
  }

  const nextPairs = currentPairs.map((p) => ({ ...p }));
  const otherGiverId = nextPairs[otherIndex].participantId;

  // Case A: direct swap does not cause self-assignment
  if (otherGiverId !== oldRecipientId) {
    nextPairs[giverIndex].recipientId = newRecipientId;
    nextPairs[otherIndex].recipientId = oldRecipientId;
    verifyDerangementInvariants(
      nextPairs.map((p) => p.participantId),
      nextPairs
    );
    return { ok: true, pairs: nextPairs };
  }

  // Case B: direct swap would cause otherGiver === oldRecipient (A -> B, B -> C => B -> B).
  // With 2 participants, only one valid derangement exists.
  if (nextPairs.length < 3) {
    return {
      ok: false,
      error: 'Con soli 2 partecipanti esiste una sola combinazione valida possibile.',
    };
  }

  // 3-way rotation using a third pair X -> Y where X !== giverId and X !== otherGiverId
  const thirdIndex = nextPairs.findIndex(
    (p) => p.participantId !== giverId && p.participantId !== otherGiverId
  );

  if (thirdIndex === -1) {
    return { ok: false, error: 'Impossibile riassegnare mantenendo i vincoli del sorteggio.' };
  }

  const thirdRecipientId = nextPairs[thirdIndex].recipientId;
  nextPairs[giverIndex].recipientId = newRecipientId;
  nextPairs[otherIndex].recipientId = thirdRecipientId;
  nextPairs[thirdIndex].recipientId = oldRecipientId;

  verifyDerangementInvariants(
    nextPairs.map((p) => p.participantId),
    nextPairs
  );

  return { ok: true, pairs: nextPairs };
}
