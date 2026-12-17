import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  transliterateNameToLatin,
  buildSalesManagerCodeCandidates,
  normalizeSalesManagerCode,
} from '../server/affiliate/managerCodeLib.ts';

describe('Sales Manager Invite Code Generation', () => {
  it('transliterates Persian names to compact Latin', () => {
    // علی رضایی → ALI + RZAII
    assert.equal(transliterateNameToLatin('علی رضایی'), 'ALIRZAII');
    // زهرا محمدی → ZHRA + MHMDI
    assert.equal(transliterateNameToLatin('زهرا محمدی'), 'ZHRAMHMDI');
    assert.equal(transliterateNameToLatin('Ali Rezaei'), 'ALIREZAEI');
  });

  it('drops diacritics, digits and separators', () => {
    // حسین‌زاده → HSIN + ZADH
    assert.equal(transliterateNameToLatin('حسین\u200cزاده'), 'HSINZADH');
    // امیر ۱۴ → AMIR (اعداد حذف می‌شوند)
    assert.equal(transliterateNameToLatin('امیر ۱۴'), 'AMIR');
  });

  it('caps length at 12 and uppercases', () => {
    const out = transliterateNameToLatin('محمد‌محمد‌محمد‌محمد');
    assert.equal(out.length <= 12, true);
    assert.equal(out, out.toUpperCase());
  });

  it('builds candidates: name, name+id, SM+id', () => {
    const cands = buildSalesManagerCodeCandidates('علی رضایی', 42);
    assert.ok(cands.includes('ALIRZAII'));
    assert.ok(cands.includes('ALIRZAII42'));
    assert.ok(cands.includes('SM42'));
  });

  it('falls back to SM+id when name produces too short a code', () => {
    const cands = buildSalesManagerCodeCandidates('aa', 7);
    assert.ok(!cands.some((c) => c.length >= 3 && !c.startsWith('SM')));
    assert.ok(cands.includes('SM7'));
  });

  it('normalizes manager code input: trim, case, separators, Persian/Arabic digits', () => {
    assert.equal(normalizeSalesManagerCode('  dgrgdfgdavdi  '), 'DGRGDFGDAVDI');
    assert.equal(normalizeSalesManagerCode('SM ۱۲۳'), 'SM123');
    assert.equal(normalizeSalesManagerCode('sm-١٢٣'), 'SM123');
    assert.equal(normalizeSalesManagerCode('POURYAAHMADI'), 'POURYAAHMADI');
    assert.equal(normalizeSalesManagerCode(null), '');
  });
});
