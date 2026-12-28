import { GRADES, FOCUS, entryYear, inScope, total, change, align, regions, knots, scalePos } from './model.js';

const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => n.toLocaleString('ko-KR');
const pct = p => (p === null ? '–' : `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}%`);
const KEY = 'school-age-dashboard';
const STEPS = 11;
const DIVERGE = [-40, -25, -10, 0, 10, 25, 40];
const SCOPES = { all: '전국', capital: '수도권', other: '비수도권', focus: '서일대 관심지역' };

async function load(name) {
  const r = await fetch(name);
  if (!r.ok) throw new Error(`${name} ${r.status}`);
  return r.json();
}

function start(rows, shapes) {
  const years = [...new Set(rows.map(r => r.y))].sort((a, b) => b - a);
  const sidos = [...new Set(rows.map(r => r.s))];
  const areas = shapes.filter(s => s.g), outlines = shapes.filter(s => !s.g);
  const first = { year: years[0], compare: years.at(-1), scope: 'all', sgg: '', grade: 0, metric: 'count', unit: 'sido', sort: 'n', desc: true, q: '' };
  let st = { ...first };
  let raf = 0, pos = null; // 재생 중이면 raf≠0, pos는 학년 위치(0=고3 … 11=초1, 소수)
  try { st = clean({ ...first, ...JSON.parse(localStorage.getItem(KEY)) }); } catch { /* 저장값 없음 */ }

  // 저장된 값이 지금 자료에 없으면 기본값으로 되돌린다
  function clean(s) {
    if (!years.includes(s.year)) s.year = first.year;
    if (!(s.compare < s.year && years.includes(s.compare))) s.compare = 0;
    if (!SCOPES[s.scope] && !sidos.includes(s.scope)) s.scope = 'all';
    if (!rows.some(r => r.s === s.scope && r.g === s.sgg)) s.sgg = '';
    if (!(s.grade >= 0 && s.grade < 12)) s.grade = 0;
    if (!['count', 'change'].includes(s.metric)) s.metric = 'count';
    if (!['sido', 'sgg'].includes(s.unit)) s.unit = 'sido';
    if (!['name', 'n', 'p', 'share'].includes(s.sort)) s.sort = 'n';
    s.q = String(s.q ?? '');
    return s;
  }
  function set(patch) {
    st = clean({ ...st, ...patch });
    try { localStorage.setItem(KEY, JSON.stringify({ ...st, q: '' })); } catch { /* 저장 불가 환경 */ }
    draw();
  }
  const isSido = () => sidos.includes(st.scope);
  // 고3을 고르면 '고3 대비'는 모두 0%이므로 학생 수만 보여준다
  const metric = () => (st.grade || raf ? st.metric : 'count');
  const place = () => (st.sgg && st.sgg !== st.scope ? `${st.scope} ${st.sgg}` : SCOPES[st.scope] ?? st.scope);
  const options = (list, now) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(now) ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const cohort = () => `${GRADES[st.grade]}(${entryYear(st.year, st.grade)}학년도)`;

  function drawFilters() {
    $('year').innerHTML = options(years.map(y => [y, `${y}년`]), st.year);
    $('compare').innerHTML = options([[0, '비교 안 함'], ...years.filter(y => y < st.year).map(y => [y, `${y}년`])], st.compare);
    $('scope').innerHTML = options([...Object.entries(SCOPES), ...sidos.map(s => [s, s])], st.scope);
    const list = rows.filter(r => r.y === st.year && r.s === st.scope).map(r => [r.g, r.g]);
    $('sgg').innerHTML = options([['', isSido() ? '전체' : '시도를 먼저 선택'], ...list], st.sgg);
    $('sgg').disabled = !isSido();
    for (const b of document.querySelectorAll('[data-metric]')) b.setAttribute('aria-pressed', b.dataset.metric === metric());
    $('m-change').disabled = !st.grade && !raf;
    for (const b of document.querySelectorAll('[data-unit]')) b.setAttribute('aria-pressed', b.dataset.unit === st.unit);
    if ($('q').value !== st.q) $('q').value = st.q;
    $('focus').setAttribute('aria-pressed', st.scope === 'focus');
  }

  function drawCohort() {
    const t = total(rows, st.year, st.scope, st.sgg);
    const old = st.compare ? align(st.year, st.compare, total(rows, st.compare, st.scope, st.sgg)) : Array(12).fill(null);
    const max = Math.max(...t, ...old.map(x => x ?? 0), 1) * 1.02;
    const last = change(t[11], t[0]);
    $('finding').textContent = last === null ? `${place()}에는 고3 학생이 없습니다.`
      : `${place()} 입학자원은 ${entryYear(st.year, 0)}학년도 ${num(t[0])}명에서 ${entryYear(st.year, 11)}학년도 ${num(t[11])}명으로 ${Math.abs(last).toFixed(1)}% ${last < 0 ? '줄어듭니다' : '늘어납니다'}`;
    $('cohortTitle').textContent = `${place()} 입학 학년도별 학생 수`;
    $('cohortKey').innerHTML = `<span><i></i>${st.year}년 자료(%는 고3 대비)</span>${st.compare ? `<span><i class="cmp"></i>${st.compare}년 자료로 본 같은 학년도</span>` : ''}`;
    $('bars').innerHTML = GRADES.map((g, i) => {
      const o = old[i], h = (t[i] / max) * 100;
      const label = `${entryYear(st.year, i)}학년도, 현재 ${g}, ${num(t[i])}명, 고3 대비 ${pct(change(t[i], t[0]))}${o === null ? '' : `, ${st.compare}년 자료로는 ${num(o)}명`}`;
      return `<button type="button" class="col" id="g${i}" data-grade="${i}" aria-pressed="${i === st.grade}" aria-label="${label}">
        <span class="val"><span class="n">${num(t[i])}</span> <span class="p">${i ? pct(change(t[i], t[0])) : '기준'}</span></span>
        <span class="plot" style="--w:${h}%;--c:${((o ?? 0) / max) * 100}%"><b style="height:${h}%"></b>${o === null ? '' : `<i style="bottom:${(o / max) * 100}%"></i>`}</span>
        <span class="x">${entryYear(st.year, i)}<span>${g}</span></span></button>`;
    }).join('');
    const c = $('check');
    c.hidden = !st.compare || !old[0];
    if (!c.hidden) {
      const was = GRADES[st.year - st.compare];
      c.textContent = `${st.compare}년에 ${was}였던 ${entryYear(st.year, 0)}학년도 입학자원은 당시 ${num(old[0])}명이었고, 고3이 된 ${st.year}년에는 ${num(t[0])}명입니다(${pct(change(t[0], old[0]))}). 단순 진급으로 본 수치는 이만큼 달라질 수 있습니다.`;
    }
    return t;
  }

  let tips = new Map(), paint = () => {};
  function drawMap() {
    const data = regions(rows, st.year, 'all', 'sgg');
    const count = metric() === 'count', ramp = count ? 's' : 'd';
    const inside = data.filter(r => inScope(r, st.scope));
    // 색 기준점은 12개 학년 전체로 정한다. 학년도를 넘겨도 같은 색이 같은 인원을 뜻한다
    // 학생 수는 11단계로 나눈다. 지역 간 규모 차이가 커서 이어진 색으로는 학년도별 변화가 보이지 않기 때문이다.
    // 단계를 넘는 지역만 색이 바뀌고(CSS로 서서히), 증감률은 이어진 색으로 칠한다
    const ks = count ? knots(inside.flatMap(r => r.v), Array.from({ length: STEPS }, (_, i) => i / STEPS)) : DIVERGE;
    const step = c => `color-mix(in oklab, var(--s${c >> 1}), var(--s${Math.min(5, (c >> 1) + 1)}) ${c % 2 * 50}%)`;
    // 기준점 사이 값은 두 단계 색을 섞는다. 그래서 인원이 조금 변하면 색도 조금 변한다
    const color = x => {
      if (x === null) return 'var(--none)';
      if (count) return step(Math.floor(scalePos(x, ks)));
      const p = scalePos(x, ks), i = Math.min(Math.floor(p), ks.length - 2);
      return `color-mix(in oklab, var(--${ramp}${i}), var(--${ramp}${i + 1}) ${((p - i) * 100).toFixed(1)}%)`;
    };
    const by = new Map(data.map(r => [`${r.s}|${r.g}`, r]));
    const svg = $('map');
    svg.classList.toggle('steps', count);
    if (!svg.firstChild) svg.innerHTML = `<g id="areas">${areas.map((a, i) => `<path class="a" data-i="${i}" d="${a.d}"/>`).join('')}</g><g id="over"></g>`;
    const els = $('areas').children, list = areas.map(a => by.get(`${a.s}|${a.g}`));
    tips = new Map();
    list.forEach((r, i) => {
      if (r) tips.set(String(i), r);
      els[i].classList.toggle('out', !(r && inScope(r, st.scope)));
    });
    const totals = total(rows, st.year, st.scope, st.sgg);
    // 학년 위치 p에 맞춰 색과 숫자만 바꾼다. 재생 중에는 매 화면마다 불린다
    paint = p => {
      const i = Math.min(Math.floor(p), 10), f = p - i, g = Math.round(p);
      const mix = v => v[i] + (v[i + 1] - v[i]) * f;
      list.forEach((r, k) => { els[k].style.fill = r ? color(count ? mix(r.v) : change(mix(r.v), r.v[0])) : 'var(--none)'; });
      $('nowYear').textContent = `${entryYear(st.year, g)}학년도`;
      $('nowCount').textContent = `현재 ${GRADES[g]} · ${num(totals[g])}명`;
      $('seek').value = p;
      $('seek').setAttribute('aria-valuetext', `${entryYear(st.year, g)}학년도, 현재 ${GRADES[g]}`);
      $('mapTitle').textContent = `${cohort()} ${count ? '학생 수' : '고3 대비 증감률'}`;
    };
    paint(pos ?? st.grade);
    // 지도 범위: 시도를 고르면 확대, 전국·권역은 전체
    const mine = FOCUS.map(n => areas.find(a => `${a.s} ${a.g}` === n)).filter(Boolean); // 이름표는 목록 순서대로 먼저 붙인다
    const o = isSido() ? outlines.find(x => x.s === st.scope).b
      : st.scope === 'focus' ? [0, 1].map(k => Math.min(...mine.map(a => a.b[k]))).concat([2, 3].map(k => Math.max(...mine.map(a => a.b[k]))))
      : [0, 0, Math.max(...outlines.map(x => x.b[2])), 1000];
    // 인천은 먼 섬을 빼고 확대한다
    const x0 = st.scope === '인천' ? Math.max(o[0], 170) : o[0];
    const w = o[2] - x0, h = o[3] - o[1], pad = Math.max(w, h) * 0.04;
    svg.setAttribute('viewBox', `${x0 - pad} ${o[1] - pad} ${w + pad * 2} ${h + pad * 2}`);
    const px = Math.max((w + pad * 2) / svg.clientWidth, (h + pad * 2) / svg.clientHeight) || 1;
    const named = st.scope === 'focus' ? mine.map(a => [a.g, a.c]) : !isSido() ? outlines.map(x => [x.s, center(x.s)]) : areas.filter(a => a.s === st.scope && a.b[2] - a.b[0] > 40 * px).map(a => [a.g, a.c]);
    const sel = areas.find(a => a.s === st.scope && a.g === st.sgg);
    $('over').innerHTML = outlines.map(x => `<path class="sido" d="${x.d}"/>`).join('') + (sel ? `<path class="sel" d="${sel.d}"/>` : '')
      + spread(named, 15 * px).map(([t, [x, y]]) => `<text x="${x}" y="${y}" font-size="${13 * px}" stroke-width="${3 * px}">${esc(t)}</text>`).join('');
    $('back').hidden = !isSido() && st.scope !== 'focus';
    $('play').textContent = raf ? '■ 정지' : '▶ 연도별 재생';
    $('play').setAttribute('aria-pressed', !!raf);
    const f = count ? x => num(Math.round(x)) : x => pct(x).replace('.0', '');
    $('legend').innerHTML = count
      ? `<div class="sw">${ks.map((_, c) => `<i style="background:${step(c)}"></i>`).join('')}</div><div class="sw">${ks.map((k, c) => `<span>${c % 2 ? '' : f(k) + (c === STEPS - 1 ? '~' : '')}</span>`).join('')}</div>`
      : `<i style="background:linear-gradient(to right,${ks.map((_, i) => `var(--d${i})`).join(',')})"></i><div>${ks.map((k, i) => `<span>${f(k)}${i === ks.length - 1 ? ' 이상' : !i ? ' 이하' : ''}</span>`).join('')}</div>`;
  }
  const center = s => {
    const fix = { 경기: [330, 262], 충남: [255, 440], 전남: [235, 745], 인천: [205, 235] }[s];
    if (fix) return fix;
    const own = areas.filter(a => a.s === s && a.g !== '울릉군');
    return [0, 1].map(k => own.reduce((t, a) => t + a.c[k], 0) / own.length);
  };
  // 이름표가 겹치면 뒤의 것을 뺀다. 지역 이름은 지도 위 설명과 표에서 볼 수 있다
  function spread(list, size) {
    const kept = [];
    for (const [t, c] of list) {
      const w = t.length * size * 0.95;
      if (kept.every(([k, p]) => Math.abs(p[1] - c[1]) > size * 1.1 || Math.abs(p[0] - c[0]) > (w + k.length * size * 0.95) / 2)) kept.push([t, c]);
    }
    return kept;
  }

  let shown = [];
  function drawTable() {
    const unit = isSido() || st.scope === 'focus' ? 'sgg' : st.unit;
    const list = regions(rows, st.year, st.scope, unit), sum = list.reduce((t, r) => t + r.v[st.grade], 0);
    for (const r of list) { r.n = r.v[st.grade]; r.p = change(r.n, r.v[0]); r.share = sum ? (r.n / sum) * 100 : 0; if (isSido()) r.name = r.g; }
    shown = list.filter(r => r.name.includes(st.q.trim()));
    const k = st.sort === 'p' && !st.grade ? 'n' : st.sort, d = st.desc ? -1 : 1;
    shown.sort((a, b) => (k === 'name' ? a.name.localeCompare(b.name, 'ko') * d : ((a[k] ?? -Infinity) - (b[k] ?? -Infinity)) * d) || a.name.localeCompare(b.name, 'ko'));
    $('tableTitle').textContent = `${SCOPES[st.scope] ?? st.scope} ${unit === 'sido' ? '시도' : '시군구'}별 ${cohort()}`;
    $('u-sido').parentElement.hidden = unit === 'sgg' && (isSido() || st.scope === 'focus');
    $('thead').innerHTML = [['name', '지역'], ['n', '학생 수'], ['p', '고3 대비'], ['share', '비중']].filter(c => st.grade || c[0] !== 'p').map(([key, t]) =>
      `<th scope="col" aria-sort="${k !== key ? 'none' : st.desc ? 'descending' : 'ascending'}"><button type="button" id="s-${key}" data-sort="${key}">${t}${k === key ? (st.desc ? ' ▼' : ' ▲') : ''}</button></th>`).join('');
    $('tbody').innerHTML = shown.map((r, i) => `<tr class="${st.sgg && r.g === st.sgg ? 'on' : ''}"><td><button type="button" data-row="${i}">${esc(r.name)}</button></td><td>${num(r.n)}</td>${st.grade ? `<td>${pct(r.p)}</td>` : ''}<td>${r.share.toFixed(1)}%</td></tr>`).join('')
      || '<tr><td colspan="4" style="padding:16px 8px">검색 결과가 없습니다.</td></tr>';
    $('tableNote').textContent = `${shown.length}개 지역. 이름을 누르면 해당 지역으로 전환됩니다.`;
  }

  function draw() {
    const f = document.activeElement?.id;
    drawFilters(); drawCohort(); drawMap(); drawTable();
    if (f && document.activeElement?.id !== f) $(f)?.focus({ preventScroll: true });
  }
  // 재생: 고3(가장 가까운 학년도)부터 초1까지 끊김 없이 흘러가며, 학년도 사이는 인원을 이어서 계산한다
  function stop() {
    if (!raf) return;
    cancelAnimationFrame(raf); raf = 0;
    $('map').classList.remove('playing');
    const g = Math.round(pos); pos = null;
    set({ grade: g });
  }
  function moveTo(p) { // 막대와 표는 학년이 바뀔 때만 다시 그린다
    pos = p;
    const g = Math.round(p);
    if (g !== st.grade) { st.grade = g; drawCohort(); drawTable(); }
  }
  function play() {
    if (raf) return stop();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches; // 움직임 줄이기 설정이면 한 해씩 넘긴다
    pos = st.grade >= 11 ? 0 : st.grade; st.grade = pos;
    let last = performance.now();
    const step = now => {
      moveTo(Math.min(11, pos + Math.min(now - last, 100) / 1100)); last = now;
      paint(still ? Math.round(pos) : pos);
      if (pos >= 11) return stop();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    $('map').classList.add('playing');
    draw();
  }
  const pick = (s, g) => (st.scope === s ? set({ sgg: st.sgg === g ? '' : g }) : set({ scope: s, sgg: '', q: '' }));

  $('filters').addEventListener('submit', e => e.preventDefault());
  $('year').onchange = e => { const y = +e.target.value; set({ year: y, compare: st.compare && st.compare < y ? st.compare : years.filter(x => x < y).at(-1) ?? 0 }); };
  $('compare').onchange = e => set({ compare: +e.target.value });
  $('scope').onchange = e => set({ scope: e.target.value, sgg: '', q: '' });
  $('sgg').onchange = e => set({ sgg: e.target.value });
  $('reset').onclick = () => { stop(); set({ ...first }); };
  $('play').onclick = play;
  // 관심지역 버튼: 해당 지역으로 좁히고 2027학년도부터 변화를 바로 재생한다
  $('focus').onclick = () => {
    stop();
    if (st.scope === 'focus') return set({ scope: 'all', sgg: '', q: '' });
    set({ scope: 'focus', sgg: '', q: '', grade: 11 });
    play();
  };
  $('seek').oninput = e => { // 끌어서 원하는 학년도로
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    $('map').classList.add('playing');
    moveTo(+e.target.value); paint(pos);
  };
  $('seek').onchange = () => { $('map').classList.remove('playing'); const g = Math.round(pos ?? st.grade); pos = null; set({ grade: g }); };
  $('seek').onkeydown = e => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); stop(); set({ grade: Math.max(0, Math.min(11, st.grade + d)) });
  };
  $('back').onclick = () => set({ scope: 'all', sgg: '', q: '' });
  $('q').oninput = e => set({ q: e.target.value });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-grade],[data-metric],[data-unit],[data-sort],[data-row],[data-i]');
    if (!b) return;
    const d = b.dataset;
    if (d.grade) { stop(); set({ grade: +d.grade }); }
    else if (d.metric) set({ metric: d.metric });
    else if (d.unit) set({ unit: d.unit });
    else if (d.sort) set({ sort: d.sort, desc: st.sort === d.sort ? !st.desc : d.sort !== 'name' });
    else if (d.i) pick(areas[+d.i].s, areas[+d.i].g);
    else if (d.row) { const r = shown[+d.row]; if (r.g) set(isSido() ? { sgg: st.sgg === r.g ? '' : r.g } : { scope: r.s, sgg: r.g, q: '' }); else set({ scope: r.s, sgg: '', q: '' }); }
  });
  $('copy').onclick = async () => {
    const text = [['시도', '시군구', ...GRADES.map((g, i) => `${g}(${entryYear(st.year, i)})`)], ...shown.map(r => [r.s, r.g, ...r.v])].map(r => r.join('\t')).join('\n');
    try { await navigator.clipboard.writeText(text); $('copy').textContent = '복사됨'; } catch { $('copy').textContent = '복사 실패'; }
    setTimeout(() => { $('copy').textContent = '표 복사'; }, 1800);
  };
  const tip = $('tip');
  $('map').addEventListener('pointermove', e => {
    const r = tips.get(e.target.dataset?.i);
    tip.hidden = !r;
    if (!r) return;
    tip.innerHTML = `<b>${esc(r.name)}</b>${cohort()} ${num(r.v[st.grade])}명<br>고3 대비 ${pct(change(r.v[st.grade], r.v[0]))}`;
    tip.style.left = `${Math.max(8, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${e.clientY + 18 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 18}px`;
  });
  $('map').addEventListener('pointerleave', () => { tip.hidden = true; });
  let width = 0;
  const resize = new ResizeObserver(() => { const w = $('map').clientWidth; if (w !== width) { width = w; drawMap(); } });
  draw();
  resize.observe($('map'));
}

Promise.all([load('students.json'), load('map.json')]).then(([r, m]) => start(r, m)).catch(e => {
  console.error(e);
  $('finding').textContent = '자료를 불러오지 못했습니다. 새로고침해 주세요.';
});
