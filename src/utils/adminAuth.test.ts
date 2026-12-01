import assert from 'node:assert/strict';
import test from 'node:test';
import { isBootstrappedAdminUser } from './adminAuth';

test('isBootstrappedAdminUser grants admin access to verified bootstrapped emails', () => {
  assert.equal(isBootstrappedAdminUser('gabrielemaffei30@gmail.com', true), true);
  assert.equal(isBootstrappedAdminUser('epifania.pasquale@panettipitagora.edu.it', true), true);
  assert.equal(
    isBootstrappedAdminUser('  Epifania.Pasquale@PanettiPitagora.EDU.IT ', true),
    true
  );
});

test('isBootstrappedAdminUser rejects unverified, empty, or non-admin emails', () => {
  assert.equal(isBootstrappedAdminUser('gabrielemaffei30@gmail.com', false), false);
  assert.equal(isBootstrappedAdminUser('epifania.pasquale@panettipitagora.edu.it', false), false);
  assert.equal(isBootstrappedAdminUser('altro.utente@gmail.com', true), false);
  assert.equal(isBootstrappedAdminUser(null, true), false);
  assert.equal(isBootstrappedAdminUser(undefined, true), false);
  assert.equal(isBootstrappedAdminUser('', true), false);
});
