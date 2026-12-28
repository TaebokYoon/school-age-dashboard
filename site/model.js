// 화면과 분리된 계산 함수. tests/model.test.js 에서 검증한다.
export const GRADES = ['고3', '고2', '고1', '중3', '중2', '중1', '초6', '초5', '초4', '초3', '초2', '초1'];
export const CAPITAL = ['서울', '인천', '경기'];
// 서일대 관심지역: 입학홍보처 「입시 분석 결과 보고서」의 출신 고교 지역별 현황에서
// 최근 2개 학년도(2025·2026) 합격 인원 합계가 100명 이상인 시군구. 매년 보고서가 나오면 이 목록만 고친다.
export const FOCUS = [
  '서울 노원구', '서울 중랑구', '서울 강동구', '서울 동대문구', '서울 광진구', '서울 송파구', '서울 성북구', '서울 중구', '서울 도봉구',
  '경기 남양주시', '경기 의정부시', '경기 고양시', '경기 구리시',
];

/** 기준연도 y의 i번째 학년(0=고3)이 대학에 들어가는 학년도 */
export const entryYear = (y, i) => y + 1 + i;

/** 범위: 'all' | 'capital' | 'other' | 'focus' | 시도 이름, g: 시군구 이름(선택) */
export function inScope(r, scope, g = '') {
  if (scope === 'focus') return FOCUS.includes(`${r.s} ${r.g}`) && (!g || r.g === g);
  if (scope === 'capital') return CAPITAL.includes(r.s);
  if (scope === 'other') return !CAPITAL.includes(r.s);
  return (scope === 'all' || r.s === scope) && (!g || r.g === g);
}

export function total(rows, y, scope, g) {
  const t = Array(12).fill(0);
  for (const r of rows) if (r.y === y && inScope(r, scope, g)) r.v.forEach((n, i) => { t[i] += n; });
  return t;
}

/** 증감률(%). 기준이 0이면 계산할 수 없으므로 null */
export const change = (n, base) => (base ? (n / base - 1) * 100 : null);

/** 비교연도 자료를 입학 학년도 기준으로 맞춘다. 겹치지 않는 학년도는 null */
export const align = (y, compareY, compare) =>
  GRADES.map((_, i) => compare[entryYear(y, i) - compareY - 1] ?? null);

/** 표에 넣을 지역 행. unit: 'sido' | 'sgg' */
export function regions(rows, y, scope, unit) {
  const m = new Map();
  for (const r of rows) {
    if (r.y !== y || !inScope(r, scope)) continue;
    const k = unit === 'sido' ? r.s : `${r.s} ${r.g}`;
    if (!m.has(k)) m.set(k, { s: r.s, g: unit === 'sido' ? '' : r.g, name: k, v: Array(12).fill(0) });
    const t = m.get(k).v;
    r.v.forEach((n, i) => { t[i] += n; });
  }
  return [...m.values()];
}

/** 같은 개수로 나누는 경계값(중복 제거) */
export function quantiles(values, n) {
  const a = [...values].sort((x, z) => x - z);
  const q = [];
  for (let i = 1; i < n; i++) q.push(a[Math.min(a.length - 1, Math.floor((i * a.length) / n))]);
  return [...new Set(q)].filter(x => x > a[0]);
}

export const bin = (x, breaks) => breaks.filter(b => x >= b).length;

/** 색 기준점: 값들의 분위수(ps는 0~1). 항상 커지도록 맞춘다 */
export function knots(values, ps) {
  const a = [...values].sort((x, z) => x - z);
  const k = ps.map(p => a[Math.min(a.length - 1, Math.floor(p * a.length))] ?? 0);
  for (let i = 1; i < k.length; i++) if (k[i] <= k[i - 1]) k[i] = k[i - 1] + 1e-6;
  return k;
}

/** 값이 기준점 사이 어디쯤인지(0 ~ 기준점 수−1, 소수). 범위를 벗어나면 양 끝 */
export function scalePos(x, ks) {
  if (x <= ks[0]) return 0;
  for (let i = 1; i < ks.length; i++) if (x < ks[i]) return i - 1 + (x - ks[i - 1]) / (ks[i] - ks[i - 1]);
  return ks.length - 1;
}
