const POPUP_DISMISSED_CODES = [
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
] as const;

export function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  if (typeof err === 'string') {
    return err;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string') {
      return msg;
    }
  }
  return '';
}

export function isAuthPopupDismissedError(err: unknown): boolean {
  const raw = extractErrorMessage(err);
  if (!raw) return false;
  return POPUP_DISMISSED_CODES.some((code) => raw.includes(code));
}

export function formatAppError(
  err: unknown,
  fallback: string,
  hostname?: string
): string {
  const raw = extractErrorMessage(err).trim();
  if (!raw) return fallback;

  if (raw.includes('auth/unauthorized-domain')) {
    const host =
      hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
    return host
      ? `Dominio "${host}" non ancora autorizzato in Firebase Authentication. Aggiungilo in Firebase Console → Authentication → Settings → Authorized domains.`
      : 'Dominio non autorizzato in Firebase Authentication.';
  }

  if (raw.includes('auth/popup-blocked')) {
    return 'Il browser ha bloccato la finestra di accesso Google. Consenti i popup e riprova.';
  }

  if (
    raw.includes('auth/popup-closed-by-user') ||
    raw.includes('auth/cancelled-popup-request')
  ) {
    return 'Accesso Google annullato. Riprova per continuare.';
  }

  if (raw.includes('auth/network-request-failed')) {
    return 'Errore di rete durante la connessione a Google o Firebase. Controlla la connessione e riprova.';
  }

  if (raw.includes('auth/too-many-requests')) {
    return 'Troppi tentativi ravvicinati. Attendi qualche istante prima di riprovare.';
  }

  if (raw.includes('auth/user-disabled')) {
    return 'Questo account Google risulta disabilitato.';
  }

  // Parse structured FirestoreErrorInfo JSON thrown by handleFirestoreError
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return mapFirestoreErrorText(parsed.error);
    }
  } catch {
    // Non-JSON error message; check common Firestore keywords directly
  }

  if (
    raw.includes('Quota exceeded') ||
    raw.includes('Missing or insufficient permissions') ||
    raw.includes('permission-denied') ||
    raw.includes('the client is offline')
  ) {
    return mapFirestoreErrorText(raw);
  }

  return raw;
}

function mapFirestoreErrorText(text: string): string {
  if (text.includes("Quota exceeded for quota metric 'Free daily read units")) {
    return 'Limite giornaliero gratuito di letture Firestore raggiunto. Il contatore si azzera domani oppure puoi aggiornare il piano nella Firebase Console.';
  }
  if (text.includes('Quota exceeded')) {
    return 'Limite giornaliero gratuito del database raggiunto. Riprova domani oppure verifica il piano Firebase.';
  }
  const lower = text.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Permessi insufficienti per completare questa operazione su Firestore.';
  }
  if (lower.includes('offline') || lower.includes('unavailable')) {
    return 'Database temporaneamente non raggiungibile. Verifica la connessione e riprova.';
  }
  return text;
}
