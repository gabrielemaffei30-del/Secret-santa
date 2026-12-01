import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAppError, isAuthPopupDismissedError } from './errorHandling.ts';

test('isAuthPopupDismissedError detects popup cancellation codes', () => {
  assert.equal(
    isAuthPopupDismissedError(new Error('Firebase: Error (auth/popup-closed-by-user).')),
    true
  );
  assert.equal(
    isAuthPopupDismissedError(new Error('Firebase: Error (auth/cancelled-popup-request).')),
    true
  );
  assert.equal(
    isAuthPopupDismissedError(new Error('Firebase: Error (auth/unauthorized-domain).')),
    false
  );
  assert.equal(isAuthPopupDismissedError(null), false);
});

test('formatAppError translates Firebase Auth errors into Italian guidance', () => {
  const domainErr = formatAppError(
    new Error('Firebase: Error (auth/unauthorized-domain).'),
    'Fallback',
    'demo.github.io'
  );
  assert.match(domainErr, /demo\.github\.io/);
  assert.match(domainErr, /Authorized domains/);

  const popupBlocked = formatAppError(
    new Error('Firebase: Error (auth/popup-blocked).'),
    'Fallback'
  );
  assert.match(popupBlocked, /bloccato la finestra/);
});

test('formatAppError parses structured FirestoreErrorInfo JSON safely', () => {
  const permissionJson = JSON.stringify({
    error: 'Missing or insufficient permissions.',
    operationType: 'get',
    path: 'participants/p_123',
  });
  assert.equal(
    formatAppError(new Error(permissionJson), 'Fallback'),
    'Permessi insufficienti per completare questa operazione su Firestore.'
  );

  const quotaJson = JSON.stringify({
    error: 'Quota exceeded for quota metric...',
    operationType: 'list',
    path: 'participants',
  });
  assert.match(
    formatAppError(new Error(quotaJson), 'Fallback'),
    /Limite giornaliero gratuito/
  );
});

test('formatAppError falls back cleanly for empty or unknown values', () => {
  assert.equal(formatAppError(undefined, 'Errore predefinito'), 'Errore predefinito');
  assert.equal(formatAppError(new Error(''), 'Errore predefinito'), 'Errore predefinito');
  assert.equal(
    formatAppError(new Error('Messaggio personalizzato'), 'Errore predefinito'),
    'Messaggio personalizzato'
  );
});
