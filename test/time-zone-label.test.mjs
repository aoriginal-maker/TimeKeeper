import assert from 'node:assert/strict';
import test from 'node:test';
import { timeZoneLabel } from '../src/ui/dashboard/time-zone-label.mjs';

test('overview labels show the country of the first city, including multi-country Windows groups', () => {
  assert.equal(timeZoneLabel({ id: 'China Standard Time' }), '中国 · 北京');
  assert.equal(timeZoneLabel({ id: 'Tokyo Standard Time' }), '日本 · 大阪');
  assert.equal(timeZoneLabel({ id: 'Singapore Standard Time' }), '马来西亚 · 吉隆坡');
  assert.equal(timeZoneLabel({ id: 'W. Europe Standard Time' }), '荷兰 · 阿姆斯特丹');
});

test('cityless zones omit duplicated place names and unknown zones fall back to their first label', () => {
  assert.equal(timeZoneLabel({ id: 'Fiji Standard Time' }), '斐济');
  assert.equal(timeZoneLabel({ id: 'UTC+12' }), '协调世界时');
  assert.equal(timeZoneLabel({ id: 'New Windows ID', name: '(UTC+03:00) 甲城，乙城' }), '甲城');
  assert.equal(timeZoneLabel({ id: 'New Windows ID' }), 'New Windows ID');
});
