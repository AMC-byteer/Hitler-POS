import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDefaultDailyCode,
  generateRandomDailyCode,
  getEffectiveDailyCode,
  matchesSecretCode,
  needsMorningDailyCode,
} from './src/lib/access-codes.ts';

test('computeDefaultDailyCode is deterministic per store and changes each morning', () => {
  const codeDay1 = computeDefaultDailyCode('own-1', '2026-12-15');
  const codeDay1Repeat = computeDefaultDailyCode('own-1', '2026-12-15');
  const codeDay2 = computeDefaultDailyCode('own-1', '2026-12-16');

  assert.match(codeDay1, /^\d{4}$/);
  assert.equal(codeDay1, codeDay1Repeat);
  assert.notEqual(codeDay1, codeDay2);
});

test('getEffectiveDailyCode prefers Owner-generated code for today and rolls over next day', () => {
  const customToday = getEffectiveDailyCode(
    { dailyStaffCode: '7412', dailyStaffCodeDate: '2026-12-15' },
    'own-1',
    '2026-12-15',
  );
  assert.equal(customToday, '7412');

  const nextDayFallback = getEffectiveDailyCode(
    { dailyStaffCode: '7412', dailyStaffCodeDate: '2026-12-15' },
    'own-1',
    '2026-12-16',
  );
  assert.equal(nextDayFallback, computeDefaultDailyCode('own-1', '2026-12-16'));
});

test('needsMorningDailyCode enforces daily morning verification after Face ID', () => {
  const todayCode = '4829';
  assert.equal(needsMorningDailyCode(null, 'st-1', todayCode, '2026-12-15'), true);
  assert.equal(
    needsMorningDailyCode(
      { staffId: 'st-1', date: '2026-12-14', code: todayCode },
      'st-1',
      todayCode,
      '2026-12-15',
    ),
    true,
  );
  assert.equal(
    needsMorningDailyCode(
      { staffId: 'st-1', date: '2026-12-15', code: todayCode },
      'st-1',
      todayCode,
      '2026-12-15',
    ),
    false,
  );
  assert.equal(
    needsMorningDailyCode(
      { staffId: 'st-1', date: '2026-12-15', code: todayCode },
      'st-2',
      todayCode,
      '2026-12-15',
    ),
    true,
  );
  assert.equal(
    needsMorningDailyCode(
      { staffId: 'st-1', date: '2026-12-15', code: todayCode },
      'st-1',
      '9999',
      '2026-12-15',
    ),
    true,
  );
});

test('matchesSecretCode validates permanent owner code accurately', () => {
  assert.equal(matchesSecretCode(' 2580 ', '2580'), true);
  assert.equal(matchesSecretCode('1111', '2580'), false);
  assert.equal(matchesSecretCode('', ''), false);
  const next = generateRandomDailyCode('4829');
  assert.match(next, /^\d{4}$/);
  assert.notEqual(next, '4829');
});
