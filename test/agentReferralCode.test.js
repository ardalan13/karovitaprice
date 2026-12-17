import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateRandomAgentReferralCode,
  AGENT_REFERRAL_CODE_MIN_LENGTH,
  AGENT_REFERRAL_CODE_MAX_LENGTH,
} from '../server/affiliate/agentCodeLib.ts';

describe('Random Agent Referral Code', () => {
  it('generates a random 4-digit numeric code without leading zero', () => {
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const code = generateRandomAgentReferralCode((c) => seen.has(c));
      assert.ok(code);
      assert.match(code, /^[1-9]\d{3}$/);
      seen.add(code);
    }
  });

  it('skips codes that are already taken', () => {
    const values = [1234, 5678, 4321];
    let idx = 0;
    const code = generateRandomAgentReferralCode(
      (c) => c === '1234' || c === '5678',
      () => values[idx++]
    );
    assert.equal(code, '4321');
    assert.equal(idx, 3);
  });

  it('falls back to 5 digits when 4-digit attempts keep colliding', () => {
    const fiveDigitMin = 10000;
    const code = generateRandomAgentReferralCode(
      (c) => {
        // همه کدهای ۴ رقمی گرفته شده‌اند و اولین ۵ رقمی هم گرفته است
        return c.length === 4 || c === '10000';
      },
      (min, max) => (min < fiveDigitMin ? 1234 : max === 100000 ? 10000 : 54321)
    );
    assert.equal(code, '54321');
  });

  it('supports extending up to the max length and returns null if exhausted', () => {
    const lengths = [];
    const result = generateRandomAgentReferralCode(
      () => true,
      (min, max) => {
        const len = String(max - 1).length;
        if (lengths[lengths.length - 1] !== len) lengths.push(len);
        return min;
      }
    );
    assert.equal(result, null);
    assert.deepEqual(lengths, Array.from(
      { length: AGENT_REFERRAL_CODE_MAX_LENGTH - AGENT_REFERRAL_CODE_MIN_LENGTH + 1 },
      (_, i) => AGENT_REFERRAL_CODE_MIN_LENGTH + i
    ));
  });

  it('generated codes are never reused across deletions (taken-set contract)', () => {
    const historical = new Set();
    for (let i = 0; i < 500; i++) {
      const code = generateRandomAgentReferralCode((c) => historical.has(c));
      assert.ok(code);
      assert.equal(historical.has(code), false);
      historical.add(code);
    }
    assert.equal(historical.size, 500);
  });
});
