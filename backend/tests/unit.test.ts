import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLateFee, daysBetween, utcDateTimeToLibraryDate, isDateOnly, libraryToday } from '../src/utils/dates.ts';
import { generateTemporaryPassword, safeEqual, sha256Hex } from '../src/utils/crypto.ts';
import { detectFileType, detectImageType } from '../src/utils/files.ts';
import { escapeLike } from '../src/utils/sql.ts';
import { computeAvailability } from '../src/services/bookQueries.ts';

test('late fee is 25 THB per overdue day', () => {
  assert.deepEqual(calculateLateFee('2026-01-10', '2026-01-10'), { lateDays: 0, lateFee: 0 });
  assert.deepEqual(calculateLateFee('2026-01-10', '2026-01-11'), { lateDays: 1, lateFee: 25 });
  assert.deepEqual(calculateLateFee('2026-01-10', '2026-01-15'), { lateDays: 5, lateFee: 125 });
});

test('early return has no late fee', () => {
  assert.deepEqual(calculateLateFee('2026-01-10', '2026-01-08'), { lateDays: 0, lateFee: 0 });
});

test('dates are compared on the Bangkok calendar day', () => {
  // 2026-01-10 18:30 UTC is 2026-01-11 01:30 in Bangkok.
  assert.equal(utcDateTimeToLibraryDate('2026-01-10 18:30:00'), '2026-01-11');
  assert.equal(utcDateTimeToLibraryDate('2026-01-10 16:59:59'), '2026-01-10');
  assert.equal(daysBetween('2026-01-01', '2026-01-08'), 7);
  assert.equal(isDateOnly('2026-02-29'), false);
  assert.equal(isDateOnly('2024-02-29'), true);
  assert.match(libraryToday(new Date('2026-01-10T18:30:00Z')), /^2026-01-11$/);
});

test('temporary passwords are strong and non-repeating', () => {
  const password = generateTemporaryPassword(16);
  assert.equal(password.length, 16);
  assert.match(password, /[A-Z]/);
  assert.match(password, /[a-z]/);
  assert.match(password, /\d/);
  assert.match(password, /[^A-Za-z0-9]/);
  const second = generateTemporaryPassword(16);
  assert.notEqual(password, second);
});

test('token hashing and constant-time compare', () => {
  assert.equal(sha256Hex('abc').length, 64);
  assert.equal(safeEqual('token', 'token'), true);
  assert.equal(safeEqual('token', 'token2'), false);
});

test('file type detection uses magic bytes, not extensions', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(8)]);
  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0]);
  const exe = Buffer.from('MZ\x90\x00', 'latin1');

  assert.equal(detectFileType(png)?.mime, 'image/png');
  assert.equal(detectFileType(jpeg)?.kind, 'IMAGE');
  assert.equal(detectFileType(mp4)?.kind, 'VIDEO');
  assert.equal(detectFileType(webm)?.mime, 'video/webm');
  assert.equal(detectFileType(exe), null);
  assert.equal(detectImageType(mp4), null);
});

test('LIKE escaping neutralises wildcards', () => {
  assert.equal(escapeLike('100%_done\\'), '100\\%\\_done\\\\');
});

test('availability reflects copy states', () => {
  assert.equal(computeAvailability(2, 0, 0), 'AVAILABLE');
  assert.equal(computeAvailability(0, 1, 1), 'RESERVED');
  assert.equal(computeAvailability(0, 0, 1), 'BORROWED');
  assert.equal(computeAvailability(0, 0, 0), 'UNAVAILABLE');
});
