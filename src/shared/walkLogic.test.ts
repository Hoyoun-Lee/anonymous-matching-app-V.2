import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignAccessoryColors,
  createInitialHandHoldState,
  generateNickname,
  getTimeOfDayFromHour,
  HAND_REJECT_COOLDOWN_MS,
  stepRelativeLead,
  transitionHandHold,
} from './walkLogic';

test('getTimeOfDayFromHour maps hours to day, sunset, and night', () => {
  assert.equal(getTimeOfDayFromHour(6), 'day');
  assert.equal(getTimeOfDayFromHour(13), 'day');
  assert.equal(getTimeOfDayFromHour(16), 'day');
  assert.equal(getTimeOfDayFromHour(17), 'sunset');
  assert.equal(getTimeOfDayFromHour(19), 'sunset');
  assert.equal(getTimeOfDayFromHour(20), 'night');
  assert.equal(getTimeOfDayFromHour(2), 'night');
  assert.equal(getTimeOfDayFromHour(5), 'night');
});

test('assignAccessoryColors guarantees distinct colors for same-gender pairs', () => {
  for (let seed = 0; seed < 8; seed++) {
    const [m1, m2] = assignAccessoryColors('man', 'man', seed);
    assert.notEqual(m1, m2);
    const [w1, w2] = assignAccessoryColors('woman', 'woman', seed);
    assert.notEqual(w1, w2);
  }
});

test('generateNickname produces non-empty two-part Korean nickname', () => {
  const nick = generateNickname(() => 0.25);
  assert.ok(nick.length >= 4);
  assert.ok(nick.includes(' '));
});

test('stepRelativeLead shifts faster walker ahead and aligns when holding hands', () => {
  const ahead = stepRelativeLead(0, 3, 1, false, 0.1);
  assert.ok(ahead > 0);

  const behind = stepRelativeLead(0, 1, 3, false, 0.1);
  assert.ok(behind < 0);

  const aligned = stepRelativeLead(0.6, 3, 1, true, 0.1);
  assert.ok(aligned < 0.6);
});

test('hand-holding state machine handles request, reject cooldown, accept, and release', () => {
  const t0 = 10_000;
  let state = createInitialHandHoldState(t0);

  // User A requests
  const r1 = transitionHandHold(state, { type: 'request', actorId: 'A' }, t0);
  assert.equal(r1.changed, true);
  assert.equal(r1.next.status, 'requested');
  assert.equal(r1.next.requesterId, 'A');
  state = r1.next;

  // Requester A cannot accept their own request
  const selfAccept = transitionHandHold(state, { type: 'accept', actorId: 'A' }, t0 + 100);
  assert.equal(selfAccept.changed, false);

  // User B shakes off (reject)
  const r2 = transitionHandHold(state, { type: 'reject', actorId: 'B' }, t0 + 500);
  assert.equal(r2.changed, true);
  assert.equal(r2.next.status, 'rejected');
  state = r2.next;

  // Immediate re-request blocked by cooldown
  const r3 = transitionHandHold(state, { type: 'request', actorId: 'A' }, t0 + 1000);
  assert.equal(r3.changed, false);
  assert.ok(r3.error);

  // After cooldown passes, request succeeds and B accepts
  const afterCooldown = t0 + 500 + HAND_REJECT_COOLDOWN_MS + 10;
  const r4 = transitionHandHold(state, { type: 'request', actorId: 'A' }, afterCooldown);
  assert.equal(r4.changed, true);
  assert.equal(r4.next.status, 'requested');

  const r5 = transitionHandHold(r4.next, { type: 'accept', actorId: 'B' }, afterCooldown + 200);
  assert.equal(r5.changed, true);
  assert.equal(r5.next.status, 'holding');

  // Either user can release
  const r6 = transitionHandHold(r5.next, { type: 'release', actorId: 'A' }, afterCooldown + 500);
  assert.equal(r6.changed, true);
  assert.equal(r6.next.status, 'none');
});
