import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { total, align, change, regions, quantiles, bin, entryYear, knots, scalePos, FOCUS } from '../site/model.js';

const read = f => JSON.parse(readFileSync(new URL(`../site/${f}`, import.meta.url)));
const rows = read('students.json'), map = read('map.json');
const sum = a => a.reduce((x, y) => x + y, 0);

test('2023년 전국 합계가 기존 Data Studio 보고서와 같다', () => {
  assert.deepEqual(total(rows, 2023, 'all'), [394940, 415183, 468146, 445558, 428014, 453259, 457674, 469860, 423680, 423154, 427809, 401752]);
});
test('2026년 합계가 교육부 발표(초 2,219,370 / 고 1,279,392)와 같다', () => {
  const t = total(rows, 2026, 'all');
  assert.equal(sum(t.slice(6)), 2219370);
  assert.equal(sum(t.slice(0, 3)), 1279392);
});
test('모든 연도에 같은 229개 시군구가 있고 지도와 일치한다', () => {
  const geo = map.filter(m => m.g).map(m => `${m.s} ${m.g}`).sort();
  assert.equal(geo.length, 229);
  for (const y of [2023, 2024, 2025, 2026]) assert.deepEqual(regions(rows, y, 'all', 'sgg').map(r => r.name).sort(), geo);
});
test('이름이 같은 구를 합치지 않는다', () => {
  assert.equal(regions(rows, 2023, 'all', 'sgg').filter(r => r.g === '서구').length, 5);
  assert.equal(total(rows, 2023, '인천', '서구')[1], 4877);
});
test('시도 합과 권역 합은 전국과 같다', () => {
  const all = total(rows, 2026, 'all'), c = total(rows, 2026, 'capital'), o = total(rows, 2026, 'other');
  assert.deepEqual(c.map((n, i) => n + o[i]), all);
  assert.equal(sum(regions(rows, 2026, 'all', 'sido').map(r => r.v[0])), all[0]);
});
test('비교연도는 입학 학년도로 맞춘다', () => {
  const a = align(2026, 2023, total(rows, 2023, 'all'));
  assert.equal(entryYear(2026, 0), 2027);
  assert.equal(a[0], 445558); // 2023년 중3
  assert.deepEqual(a.slice(9), [null, null, null]);
});
test('증감률과 구간', () => {
  assert.equal(change(5, 0), null);
  assert.equal(bin(10, [5, 10]), 2);
  assert.deepEqual(quantiles([1, 1, 1, 1], 4), []);
});
test('색 기준점과 위치', () => {
  assert.deepEqual(knots([5, 1, 3, 2, 4], [0, 0.5, 0.99]), [1, 3, 5]);
  const flat = knots([7, 7, 7], [0, 0.5, 0.9]);
  assert.ok(flat[0] < flat[1] && flat[1] < flat[2]);
  assert.equal(scalePos(0, [1, 3, 5]), 0);
  assert.equal(scalePos(2, [1, 3, 5]), 0.5);
  assert.equal(scalePos(4, [1, 3, 5]), 1.5);
  assert.equal(scalePos(99, [1, 3, 5]), 2);
});
test('서일대 관심지역 13곳이 모두 자료에 있다', () => {
  const names = regions(rows, 2026, 'focus', 'sgg').map(r => r.name).sort();
  assert.deepEqual(names, [...FOCUS].sort());
  assert.equal(names.length, 13);
  assert.equal(sum(names.map(n => total(rows, 2026, n.split(' ')[0], n.split(' ')[1])[0])), total(rows, 2026, 'focus')[0]);
});
