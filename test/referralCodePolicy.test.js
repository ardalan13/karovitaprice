import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCollaborationReferralCodeDisabled } from '../server/affiliate/referralCodePolicy.ts';

test('collaboration code is active for normal users', () => {
  assert.equal(isCollaborationReferralCodeDisabled({ affiliate_role: 'user' }), false);
  assert.equal(isCollaborationReferralCodeDisabled({ affiliate_role: 'pending_agent' }), false);
  assert.equal(isCollaborationReferralCodeDisabled(null), false);
});

test('collaboration code is disabled after becoming agent or manager', () => {
  assert.equal(isCollaborationReferralCodeDisabled({ affiliate_role: 'agent' }), true);
  assert.equal(isCollaborationReferralCodeDisabled({ affiliate_role: 'manager' }), true);
});

test('explicit disabled flag disables collaboration code even for other roles', () => {
  assert.equal(isCollaborationReferralCodeDisabled({ affiliate_role: 'user', referral_code_disabled: true }), true);
  assert.equal(
    isCollaborationReferralCodeDisabled({ affiliate_role: 'user', referral_code_disabled_at: '2026-01-01T00:00:00.000Z' }),
    true
  );
});
