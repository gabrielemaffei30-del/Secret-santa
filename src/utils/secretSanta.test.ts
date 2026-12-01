import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateDerangement,
  reassignAssignment,
  validateParticipantsForDraw,
  verifyDerangementInvariants,
} from './secretSanta';

test('generateDerangement produces valid derangements across group sizes 2, 3, 5, 10, 50, 100', () => {
  const sizes = [2, 3, 5, 10, 50, 100];

  for (const size of sizes) {
    const ids = Array.from({ length: size }, (_, i) => i + 1);
    for (let run = 0; run < 250; run++) {
      const pairs = generateDerangement(ids);
      assert.doesNotThrow(() => verifyDerangementInvariants(ids, pairs));
    }
  }
});

test('generateDerangement produces randomized results over multiple runs', () => {
  const ids = [1, 2, 3, 4, 5];
  const outcomes = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const pairs = generateDerangement(ids);
    const key = pairs.map((p) => `${p.participantId}->${p.recipientId}`).join(',');
    outcomes.add(key);
  }
  assert.ok(outcomes.size > 1, 'Expected multiple distinct random assignments');
});

test('generateDerangement rejects fewer than 2 participants or duplicate IDs', () => {
  assert.throws(() => generateDerangement([]));
  assert.throws(() => generateDerangement([1]));
  assert.throws(() => generateDerangement([1, 1, 2]));
});

test('validateParticipantsForDraw enforces minimum count, required name, and no duplicates', () => {
  assert.equal(validateParticipantsForDraw([{ id: 1, first_name: 'Marco' }]).valid, false);

  assert.equal(
    validateParticipantsForDraw([
      { id: 1, first_name: 'Marco', last_name: 'Rossi' },
      { id: 2, first_name: 'marco', last_name: 'rossi' },
    ]).valid,
    false
  );

  assert.equal(
    validateParticipantsForDraw([
      { id: 1, first_name: 'Marco', email: 'test@example.com' },
      { id: 2, first_name: 'Luca', email: 'TEST@example.com' },
    ]).valid,
    false
  );

  assert.equal(
    validateParticipantsForDraw([
      { id: 1, first_name: 'Marco', username: 'marco99' },
      { id: 2, first_name: 'Luca', username: 'Marco99' },
    ]).valid,
    false
  );

  assert.equal(
    validateParticipantsForDraw([
      { id: 1, first_name: 'Marco', last_name: 'Rossi', email: 'm@example.com' },
      { id: 2, first_name: 'Luca', last_name: 'Bianchi', email: 'l@example.com' },
      { id: 3, first_name: 'Giulia', last_name: '', email: '' },
    ]).valid,
    true
  );
});

test('reassignAssignment preserves derangement invariants for direct swap and 3-way rotation', () => {
  // Cycle: 1->2, 2->3, 3->4, 4->1
  const initial = [
    { participantId: 1, recipientId: 2 },
    { participantId: 2, recipientId: 3 },
    { participantId: 3, recipientId: 4 },
    { participantId: 4, recipientId: 1 },
  ];

  // Self-assignment must fail
  const selfRes = reassignAssignment(initial, 1, 1);
  assert.equal(selfRes.ok, false);

  // Case B (3-way rotation): 1 currently has 2, and 2 currently has 3. Assigning 1->3 triggers 3-way rotation.
  const caseB = reassignAssignment(initial, 1, 3);
  assert.equal(caseB.ok, true);
  assert.ok(caseB.pairs);
  assert.equal(caseB.pairs.find((p) => p.participantId === 1)?.recipientId, 3);
  assert.doesNotThrow(() => verifyDerangementInvariants([1, 2, 3, 4], caseB.pairs!));

  // Case A (direct swap): assign 1 -> 4 (4 currently has 1, not 2)
  const caseA = reassignAssignment(initial, 1, 4);
  assert.equal(caseA.ok, true);
  assert.ok(caseA.pairs);
  assert.equal(caseA.pairs.find((p) => p.participantId === 1)?.recipientId, 4);
  assert.equal(caseA.pairs.find((p) => p.participantId === 3)?.recipientId, 2);
  assert.doesNotThrow(() => verifyDerangementInvariants([1, 2, 3, 4], caseA.pairs!));

  // 2-person impossibility
  const twoPerson = [
    { participantId: 1, recipientId: 2 },
    { participantId: 2, recipientId: 1 },
  ];
  assert.equal(reassignAssignment(twoPerson, 1, 1).ok, false);
});
