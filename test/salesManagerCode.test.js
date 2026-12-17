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

  it('builds max-5-char candidates from the English name', () => {
    const cands = buildSalesManagerCodeCandidates('علی رضایی', 42);
    assert.equal(cands[0], 'ALIRZ');
    assert.ok(cands.includes('ALIR1'));
    assert.ok(cands.every((c) => c.length >= 3 && c.length <= 5));

    const pourya = buildSalesManagerCodeCandidates('pourya ahmadi', 101);
    assert.equal(pourya[0], 'POURY');
    assert.ok(pourya.every((c) => c.length <= 5));

    const persian = buildSalesManagerCodeCandidates('پوریا احمدی', 101);
    assert.equal(persian[0], 'PVRIA');
    assert.ok(persian.every((c) => c.length <= 5));
  });

  it('falls back to SM+id when name produces too short a code', () => {
    const cands = buildSalesManagerCodeCandidates('aa', 7);
    assert.ok(cands.includes('SM7'));
    assert.ok(cands.every((c) => c.length >= 3 && c.length <= 5));
    assert.ok(!cands.some((c) => c.startsWith('AA')));
  });

  it('normalizes manager code input: trim, case, separators, Persian/Arabic digits', () => {
    assert.equal(normalizeSalesManagerCode('  dgrgdfgdavdi  '), 'DGRGDFGDAVDI');
    assert.equal(normalizeSalesManagerCode('SM ۱۲۳'), 'SM123');
    assert.equal(normalizeSalesManagerCode('sm-١٢٣'), 'SM123');
    assert.equal(normalizeSalesManagerCode('POURYAAHMADI'), 'POURYAAHMADI');
    assert.equal(normalizeSalesManagerCode(null), '');
  });
});
