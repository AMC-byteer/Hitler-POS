import test from 'node:test';
import assert from 'node:assert/strict';
import {purchaseDateKey,purchaseMatchesRange,purchaseCalendarIndex,purchaseMonthDays} from './src/lib/purchase-calendar.ts';

test('calendar indexes the entire purchase archive across years and months, grouping duplicate dates',()=>{
  const archive=purchaseCalendarIndex([
    {date:'2021-07-14',quantity:4},{date:'2021-07-14',quantity:6},
    {date:'2024-02-29',quantity:3},{date:'2026-12-08',quantity:12},
    {date:'not a date',quantity:99},
  ]);
  assert.deepEqual(archive.years,['2026','2024','2021']);
  assert.deepEqual(archive.months,['2021-07','2024-02','2026-12']);
  assert.deepEqual(archive.dates.get('2021-07-14'),{entries:2,quantity:10});
  assert.equal(archive.dates.has('2021-07-15'),false);
  assert.equal(archive.dates.size,3);
});
test('month grid handles leap years, weekday offsets and empty/invalid months',()=>{
  assert.equal(purchaseMonthDays('2024-02').days.length,29);
  assert.equal(purchaseMonthDays('2023-02').days.length,28);
  assert.equal(purchaseMonthDays('2026-12').offset,2);
  assert.deepEqual(purchaseMonthDays('').days,[]);
  assert.deepEqual(purchaseMonthDays('2026-13').days,[]);
});
test('selecting an old purchase date filters that exact local day regardless of the current week',()=>{
  assert.equal(purchaseMatchesRange('2021-07-14','2021-07-14','2021-07-14'),true);
  assert.equal(purchaseMatchesRange('2026-12-08','2021-07-14','2021-07-14'),false);
  const justAfterMidnight=new Date(2026,11,8,0,30).toISOString();
  const lateNight=new Date(2026,11,8,23,59).toISOString();
  assert.equal(purchaseDateKey(justAfterMidnight),'2026-12-08');
  assert.equal(purchaseMatchesRange(justAfterMidnight,'2026-12-08','2026-12-08'),true);
  assert.equal(purchaseMatchesRange(lateNight,'2026-12-08','2026-12-08'),true);
});
test('date-only records retain their business date and invalid dates cannot become calendar buttons',()=>{
  assert.equal(purchaseDateKey('2024-02-29'),'2024-02-29');
  assert.equal(purchaseDateKey('2023-02-29'),'');
  assert.equal(purchaseDateKey(''),'');
  assert.equal(purchaseMatchesRange('invalid','',''),false);
  assert.equal(purchaseCalendarIndex([]).months.length,0);
});
