/* 트레이딩 데스크 v2 — 자동매매 · 시황 · 자산 · 검증 (engine.js 의 DeskEngine 은 Claude 계좌 통계에만 사용) */
'use strict';
const E = window.DeskEngine;
const LC = window.LightweightCharts;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now();
const KSTS = 9 * 3600;

// ───────────────────────────── 저장 (로컬) · 설정
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 불가 (사생활 보호 모드 등) */ } },
};
const cfg = Object.assign({ owner: '', repo: 'tsb7-paper', branch: 'main', token: '', theme: 'system', taxRate: 0.165, hideLines: [], macroRange: 90 }, LS.get('desk.cfg', {}));
const saveCfg = () => LS.set('desk.cfg', cfg);

let CL = null, BRIEFS = [], BRIEF_TXT = {}, BOT = null, MKT = null, MACRO = null;
let SHARED = { live: false, t: 0 };
let BANDS = null, LAB = null;
(() => { const c = LS.get('desk.shared', null); if (!c || c.v !== 2) return;
  ({ CL = null, BRIEFS = [], BOT = null, MKT = null, MACRO = null } = c); SHARED.t = c.t || 0; })();
const ui = { page: 'auto', brief: null, sig: '', month: null, labQ: '', labV: 'all' };

// ───────────────────────────── 형식
function fpx(x) {
  if (x == null || !isFinite(x)) return '–';
  const a = Math.abs(x);
  return a >= 100 ? x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : a >= 1 ? x.toFixed(4) : x.toFixed(5);
}
const fkrw = (x) => x == null || !isFinite(x) ? '–' : Math.round(x).toLocaleString('ko-KR');
const fman = (x) => {      // 원 → 만원 (짧게)
  if (x == null || !isFinite(x)) return '–';
  const a = Math.abs(x), s = x < 0 ? '−' : '';
  if (a >= 1e8) return s + (a / 1e8).toFixed(a >= 1e9 ? 1 : 2).replace(/\.?0+$/, '') + '억';
  if (a >= 1e4) return s + Math.round(a / 1e4).toLocaleString('ko-KR') + '만';
  return s + Math.round(a).toLocaleString('ko-KR') + '원';
};
const fpct = (x, d = 2) => x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : '') + (x * 100).toFixed(d) + '%';
const pc1 = (v) => v == null || !isFinite(v) ? '–' : `<span class="${cls(v)}">${(v > 0 ? '+' : '') + (v * 100).toFixed(1)}%</span>`;
const cls = (x) => x > 0 ? 'up' : x < 0 ? 'dn' : '';
const ftime = (t) => { if (!t) return '–'; const d = new Date(t); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const cssv = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
const usdShort = (v) => v == null || !isFinite(v) ? '–' : v >= 1e12 ? (v / 1e12).toFixed(2) + '조$' : v >= 1e8 ? Math.round(v / 1e8).toLocaleString('ko-KR') + '억$' : v >= 1e6 ? Math.round(v / 1e6) + '백만$' : Math.round(v) + '$';
const kday = (t = now()) => new Date(t + KSTS * 1000).toISOString().slice(0, 10);       // 한국 날짜 'YYYY-MM-DD'
const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 7);

// ───────────────────────────── 알림 · 모달
function toast(msg, ms = 5000) {
  const d = document.createElement('div'); d.innerHTML = msg; $('#toast').appendChild(d);
  setTimeout(() => d.remove(), ms);
}
function modal(html, buttons, onOpen) {
  return new Promise((res) => {
    const root = $('#modalRoot');
    root.innerHTML = `<div class="modal"><div>${html}${buttons.length ? `<div class="row" style="justify-content:flex-end">${buttons.map((b, i) => `<button class="btn2 ${b.cls || ''}" data-i="${i}">${b.label}</button>`).join('')}</div>` : ''}</div></div>`;
    const close = (v) => { root.innerHTML = ''; res(v); };
    $$('button[data-i]', root).forEach((b) => b.onclick = () => { const i = +b.dataset.i; const v = buttons[i].value?.(root); if (v === false) return; close(v ?? buttons[i].ret); });
    $('.modal', root).onclick = (e) => { if (e.target.classList.contains('modal')) close(null); };
    onOpen?.(root, close);
  });
}

// ───────────────────────────── GitHub (비공개 tsb7-paper 저장소)
const b64e = (str) => { const b = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
const ghOn = () => !!(cfg.token && cfg.owner && cfg.repo);
async function gh(path, opt = {}) {
  const ref = opt.ref || cfg.branch;
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}` + (opt.method ? '' : `?ref=${encodeURIComponent(ref)}`);
  return fetch(url, { method: opt.method || 'GET', headers: { Authorization: `Bearer ${cfg.token}`, Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body: opt.body, cache: 'no-store' });
}
async function ghApi(path, opt = {}) {
  return fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/${path}`, { method: opt.method || 'GET', headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body: opt.body ? JSON.stringify(opt.body) : undefined, cache: 'no-store' });
}
async function ghJSON(path, ref) {
  const r = await gh(path, { ref });
  if (r.status === 404) return { data: null, sha: null };
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const j = await r.json();
  if (j.content) return { data: JSON.parse(b64d(j.content)), sha: j.sha };
  const raw = await gh(path, { raw: true, ref });
  return { data: JSON.parse(await raw.text()), sha: j.sha };
}
async function ghText(path, ref) {
  const r = await gh(path, { raw: true, ref });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  return r.text();
}
async function ghPut(path, data, sha, msg, branch) {
  const body = JSON.stringify({ message: msg, content: b64e(JSON.stringify(data, null, 1)), branch: branch || cfg.branch, ...(sha ? { sha } : {}) });
  const r = await gh(path, { method: 'PUT', body });
  if (!r.ok) { const e = new Error(`GitHub ${r.status}`); e.status = r.status; throw e; }
  return (await r.json()).content.sha;
}
async function ensureBranch(name) {      // 없으면 main 에서 갈라 만듦 (기록 커밋이 봇 기록과 섞이지 않게)
  const r = await ghApi(`git/ref/heads/${name}`);
  if (r.ok) return true;
  if (r.status !== 404) throw new Error(`GitHub ${r.status}`);
  const m = await ghApi(`git/ref/heads/${encodeURIComponent(cfg.branch)}`);
  if (!m.ok) throw new Error(`GitHub ${m.status}`);
  const c = await ghApi('git/refs', { method: 'POST', body: { ref: `refs/heads/${name}`, sha: (await m.json()).object.sha } });
  if (!c.ok && c.status !== 422) throw new Error(`브랜치 만들기 실패 ${c.status}`);
  return true;
}
function setSync(state, text) { const s = $('#syncStat'); s.querySelector('.dot').className = 'dot ' + state; s.querySelector('span:last-child').textContent = text; }

// ───────────────────────────── 공유 기록 (봇 · Claude 계좌 · 시황 · 지표)
async function loadShared() {
  if (!ghOn()) return;
  const keep = Symbol('keep');
  const j = (p) => ghJSON(p).then((x) => x.data).catch(() => keep);
  const [cl, br, mk, mc, bot] = await Promise.all([
    j('desk/claude/state.json'), j('desk/briefings/index.json'), j('desk/market.json'), j('desk/macro.json'), loadBot().catch(() => keep)]);
  if (cl !== keep) CL = cl;
  if (br !== keep) BRIEFS = br || [];
  if (mk !== keep) MKT = mk;
  if (mc !== keep) MACRO = mc;
  if (bot !== keep) BOT = bot;
  SHARED = { live: true, t: now() };
  LS.set('desk.shared', { v: 2, t: SHARED.t, CL, BRIEFS, BOT, MKT, MACRO });
  renderNav(); renderTop();
  const sig = [MKT?.t, MACRO?.t, BRIEFS.length, CL?.updated, BOT?.rows.map((r) => r.last.time_kst).join(), SHARED.live].join('|');
  if (ui.page !== 'asset' && sig !== ui.sig) renderPage();
  ui.sig = sig;
}

// ───────────────────────────── 봇 계좌
const BOT_ORDER = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'BH', 'BF'];
const BOT_NAME = { A: 'TSB7 1/5 (최적 크기)', B: 'TSB7 1/5 + 노출 상한 80%', C: 'TSB7 1/4', D: 'TSB7 + BB20 1/6', E: '급락 매수 1/8 (단독)', F: 'TSB7 + 급락 매수 1/16', G: '저점 반등 4h 1/4 · 3일 보유', H: 'B-Xtrender 일봉 1/5', I: 'B-Xtrender 4h 안전형 1/3 (일봉 BX + BTC 50일선)', BH: 'BTC 보유', BF: 'BTC 50일선 필터' };
const BOT_BENCH = new Set(['BH', 'BF']), BOT_DIP = new Set(['E', 'F', 'G', 'H', 'I']);
const BOT_MODEL = { A: ['tsb7'], B: ['tsb7'], C: ['tsb7'], D: ['tsb7', 'bb'], E: ['dip'], F: ['tsb7', 'dip'], G: ['low'], H: ['bx'], I: ['bx'], BH: ['bench'], BF: ['bench'], CL: [] };
const BOT_SHORT = { A: '1/5', B: '1/5 · 노출 상한 80%', C: '1/4', D: '각 1/6', E: '1/8 단독', F: 'TSB7 1/6 · 급락 1/16', G: '1/4 · 3일 보유', H: '일봉 · 1/5', I: '4h 안전형 · 1/3', BH: 'BTC 보유', BF: 'BTC 50일선 필터', CL: '하루 2번 판단 · 바이낸스 USDT' };
const MODEL_TAG = { tsb7: ['TSB7', 'TSB7 추세 (4시간봉)'], dip: ['급락', '급락 매수 · 제때 했다면 방식'], low: ['저점', '4시간봉 저점 반등 · 그해 로지스틱 상위 2% · 3일 보유'], bb: ['BB20', '볼린저 20 추가 전략'], bx: ['BX', 'B-Xtrender · 단기·장기선 둘 다 0 위면 보유 · 제때 했다면 방식'], bench: ['기준', '비교용 기준선'], cl: ['Claude', '아침·저녁 시황 브리핑 때 Claude 가 판단하는 연습 계좌 (현물·선물)'] };
const BC = () => ({ A: cssv('--ok'), B: '#2a9d8f', C: '#94a3b8', D: '#c2a36b', E: '#b0476f', F: '#c77d1a', G: cssv('--low'), H: '#845ef7', I: '#4dabf7', BH: cssv('--mute'), BF: '#a3a3a3', CL: cssv('--accent') });
const botTags = (a) => (BOT_MODEL[a] || []).map((m) => `<span class="tag mdl m-${m}" title="${MODEL_TAG[m][1]}">${MODEL_TAG[m][0]}</span>`).join('');
const botLabel = (a) => `<span class="bl">${botTags(a)}<span class="mute">${esc(BOT_SHORT[a] || '')}</span></span>`;
async function loadBot() {
  const out = { rows: [], rec: [], missing: [] };
  const parse = (txt) => { const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/); const h = L[0].split(','); return L.slice(1).map((l) => { const v = l.split(','); return Object.fromEntries(h.map((k, i) => [k, v[i]])); }); };
  const files = [...BOT_ORDER.flatMap((a) => [`paper/${a}/equity.csv`, `paper/${a}/trades.csv`]), 'paper/reconcile.csv', 'paper/watch.json'];
  let err = null;
  const got = await Promise.all(files.map((p) => ghText(p).catch((e) => { err = e; return null; })));
  if (err) throw err;
  const T = Object.fromEntries(files.map((p, i) => [p, got[i]]));
  const tt = (r) => Date.parse(String(r.time_utc || '').replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1'));
  for (const a of BOT_ORDER) {
    const t = T[`paper/${a}/equity.csv`];
    if (!t) { out.missing.push(a); continue; }
    const rows = parse(t); const last = rows[rows.length - 1];
    const tr = T[`paper/${a}/trades.csv`], sells = tr ? parse(tr).filter((x) => x.side === '매도') : [];
    out.rows.push({ a, last, hist: rows.map((r) => +r.equity).filter(isFinite), pts: rows.map((r) => ({ t: tt(r), v: +r.equity })).filter((x) => isFinite(x.t) && isFinite(x.v)),
      n: sells.length, win: sells.length ? sells.filter((x) => +x.pnl > 0).length / sells.length : null });
  }
  const rec = T['paper/reconcile.csv'];
  if (rec) { const rr = parse(rec); const lastT = rr.length ? rr[rr.length - 1].time_kst : null; out.rec = rr.filter((r) => r.time_kst === lastT); }
  try { out.watch = T['paper/watch.json'] ? JSON.parse(T['paper/watch.json']) : null; } catch { out.watch = null; }
  return out;
}
function mdd(vals) { let pk = -Infinity, m = 0; for (const v of vals) { if (v == null) continue; pk = Math.max(pk, v); if (pk > 0) m = Math.min(m, Math.max(-1, v / pk - 1)); } return m; }
function clRow() {      // Claude 계좌 (현물+선물 USDT) — 봇이 4시간마다 계산해 둔 하루 기록
  if (!CL) return null;
  const init = (CL.init?.spot ?? 0) + (CL.init?.usdt ?? 0);
  const H = (CL.equityHist || []).filter((r) => isFinite(r.spot + r.fut));
  const extra = (t) => (E ? E.deposited(CL, 'spot', t) + E.deposited(CL, 'fut', t) - init : 0);
  const pts = [{ t: CL.created, v: init }].concat(H.map((r) => ({ t: r.t, v: r.spot + r.fut - extra(r.t) }))).filter((p) => isFinite(p.t) && isFinite(p.v));
  const cur = pts[pts.length - 1]?.v ?? init;
  const st = E ? E.stats(CL).all : {};
  const hold = [...Object.keys(CL.spot?.hold || {}).map((s) => `현물:${s}`), ...Object.entries(CL.fut?.pos || {}).map(([s, p]) => `${p.side === 'short' ? '숏' : '롱'}:${s}`)].join(', ');
  return { a: 'CL', cl: true, last: { equity: cur, ret: cur / init - 1, holdings: hold, time_kst: ftime(CL.updated) }, hist: pts.map((p) => p.v), pts, base: init, n: st.n ?? 0, win: st.win ?? null, ccy: 'USDT' };
}
function bandCell(r) {
  if (!BANDS || !r.pts?.length) return '<span class="mute">–</span>';
  const key = BANDS.acct[r.a] ? r.a : BANDS.alias?.[r.a];
  const Q = key && BANDS.acct[key];
  if (!Q) return '<span class="mute">–</span>';
  const days = Math.max(1, Math.min(Q.length, Math.round((Date.now() - r.pts[0].t) / 864e5)));
  const [p10, p25, , p75, p90] = Q[days - 1], cur = +r.last.ret;
  if (!isFinite(cur)) return '<span class="mute">–</span>';
  const lo = Math.min(p10, cur, 0), hi = Math.max(p90, cur, 0), pad = (hi - lo) * 0.12 || 0.01;
  const W = 96, H = 14, X = (v) => ((v - lo + pad) / (hi - lo + 2 * pad) * W).toFixed(1);
  const st = cur < p10 ? ['dn', '나쁨'] : cur > p90 ? ['up', '좋음'] : ['mute', '보통'];
  const tip = `${days}일째 · 과거 같은 기간 80%가 ${fpct(p10, 1)} ~ ${fpct(p90, 1)} (가운데 50% ${fpct(p25, 1)} ~ ${fpct(p75, 1)})`;
  return `<span class="band" title="${tip}"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-label="${tip}"><rect x="${X(p10)}" y="4" width="${Math.max(1, X(p90) - X(p10))}" height="6" rx="3" fill="var(--line)"/><rect x="${X(p25)}" y="4" width="${Math.max(1, X(p75) - X(p25))}" height="6" rx="3" fill="var(--mute)" opacity=".45"/><line x1="${X(0)}" x2="${X(0)}" y1="1" y2="13" stroke="var(--mute)" stroke-width="1" opacity=".6"/><circle cx="${X(cur)}" cy="7" r="3.5" fill="var(--${st[0] === 'mute' ? 'fg' : st[0]})"/></svg><span class="${st[0]}">${st[1]}</span></span>`;
}
function holdTxt(h) {
  if (!h) return '–';
  return String(h).split(/,\s*/).map((x) => { const [st, c] = x.includes(':') ? x.split(':') : ['', x]; return `${esc(c)}${st && !/보유/.test(st) ? ` <span class="mute" style="font-size:11px">${esc(st)}</span>` : ''}`; }).join(', ');
}
function spark(v) {
  if (!v || v.length < 2) return '';
  const w = 90, h = 22, lo = Math.min(...v), hi = Math.max(...v);
  const pts = v.map((y, i) => `${(i / (v.length - 1) * w).toFixed(1)},${(h - 2 - (y - lo) / ((hi - lo) || 1) * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="var(--${v[v.length - 1] > v[0] ? 'up' : v[v.length - 1] < v[0] ? 'dn' : 'mute'})" stroke-width="1.5"/></svg>`;
}
function waitBoard(W) {
  if (!W || !W.btc || !W.coins?.length) return '';
  const b = W.btc, days = b.since ? Math.floor((W.t - b.since) / 864e11) + 1 : null;
  const need = -b.gap / (1 + b.gap);
  const pos = Math.max(-0.1, Math.min(0.1, b.gap)), gx = ((pos + 0.1) / 0.2 * 100).toFixed(1);
  const hold = W.hold || [], held = Object.fromEntries(hold.filter((h) => h.strat === 'TSB7').map((h) => [h.coin, h]));
  const rows = W.coins.filter((c) => c.ready !== false).slice().sort((a, c) => (held[c.coin] ? 1 : 0) - (held[a.coin] ? 1 : 0) || a.gap - c.gap);
  const row = (c) => {
    const h = held[c.coin];
    const near = c.gap <= 0.02, fill = Math.max(0.03, 1 - Math.min(Math.max(c.gap, 0), 0.15) / 0.15);
    const dist = c.gap <= 0 ? '<span class="tag sm up">위</span>' : `<span class="num${near ? ' acc' : ''}">${fpct(c.gap, 1)}</span>`;
    const vr = c.vr == null ? '–' : `<span class="num ${c.vr >= 1.5 ? 'up' : 'mute'}">${c.vr.toFixed(1)}배</span>`;
    const sub = h ? `<div class="wsub"><span class="tag sm acc">${h.accts.join('·')} 보유</span><span class="num ${cls(h.ret)}">${fpct(h.ret, 1)}</span><span class="mute">청산선 <span class="num">${fpct(c.exit_gap, 1)}</span></span>${h.left_days != null ? `<span class="mute"><span class="num">${h.left_days.toFixed(1)}</span>일 남음</span>` : ''}</div>` : '';
    return `<div class="wrow${h ? ' held' : ''}"><b>${esc(c.coin)}</b><div class="wtrack" title="20일 고점 ${fpx(c.line)} · 지금 ${fpx(c.px)}"><i style="width:${(fill * 100).toFixed(0)}%"${near ? ' class="near"' : ''}></i></div>${dist}${vr}${sub}</div>`;
  };
  const grp = (k, tag, lab) => { const xs = hold.filter((h) => k.includes(h.strat)); return xs.length ? `<div class="wsub" style="margin-top:6px"><span class="tag mdl ${tag}">${lab}</span>${xs.map((h) => `<span>${esc(h.coin)} <span class="num ${cls(h.ret)}">${fpct(h.ret, 1)}</span> <span class="mute">${h.accts.join('·')}${h.left_days != null ? ` · ${h.left_days.toFixed(1)}일 남음` : h.days != null ? ` · ${h.days.toFixed(1)}일째` : ''}</span></span>`).join('')}</div>` : ''; };
  return `<section class="wait${b.on ? '' : ' off'}">
    <h3>TSB7 대기 <small class="mute">${esc(String(W.bar || '').replace(/^\d{4}-/, ''))} 봉</small></h3>
    <div class="wbtc"><b>BTC 50일선</b><span class="tag sm ${b.on ? 'up' : 'dn'}">${b.on ? '켜짐' : '꺼짐'}</span>${days ? `<span class="mute">${days}일째</span>` : ''}
      <div class="wg" title="50일선 ${fpx(b.ma)} · BTC ${fpx(b.px)}"><span class="wg0"></span><i style="left:${gx}%" class="${b.on ? 'up' : 'dn'}"></i></div>
      <span class="num ${b.on ? 'up' : 'mute'}">${b.on ? `위 ${fpct(b.gap, 1)}` : `${fpct(need, 1)} 오르면 켜짐`}</span></div>
    <div class="whead"><span></span><span>20일 고점까지</span><span>거래대금</span></div>
    <div class="wlist">${rows.map(row).join('')}</div>
    ${grp(['급락'], 'm-dip', '급락')}${grp(['저점'], 'm-low', '저점')}${grp(['BX', 'BX4h'], 'm-bx', 'BX')}
  </section>`;
}

// ── 자동매매 페이지: 계좌 표 + 수익률 그래프 + TSB7 대기 + 규칙
let autoChart = null;
function pageAuto(el) {
  if (!ghOn()) return needGH(el, '자동매매 기록');
  if (!BOT) { el.innerHTML = `<div class="pg"><div class="empty">${SHARED.live ? '봇 기록을 읽지 못했어요 — 5분 뒤 다시 시도해요.' : '봇 기록 불러오는 중…'}</div></div>`; return; }
  if (autoChart) { autoChart.remove(); autoChart = null; }
  const rec = Object.fromEntries((BOT.rec || []).map((r) => [r.acct, r]));
  const cl = clRow();
  const rows = BOT.rows.filter((r) => !BOT_BENCH.has(r.a)).concat(cl ? [cl] : [], BOT.rows.filter((r) => BOT_BENCH.has(r.a)));
  const live = rows.filter((r) => !BOT_BENCH.has(r.a));
  const holding = live.filter((r) => r.last.holdings).length;
  const best = live.slice().sort((a, b) => +b.last.ret - +a.last.ret)[0];
  const x0 = BOT.rows[0]?.last || {};
  const bh = BOT.rows.find((r) => r.a === 'BH');
  const fOn = x0.btc_filter_4h === 'True';
  const tp = (v) => v == null || !isFinite(v) ? '–' : Math.round(v * 100) + '%';
  el.innerHTML = `<div class="pg"><h2 class="pt">자동매매 <small>업비트 원화 가상매매 봇 (4시간봉 마감마다) + Claude 계좌 · ${esc(String(x0.time_kst || '').slice(5))} 갱신${SHARED.live ? '' : SHARED.t ? ` · <span class="acc">${ftime(SHARED.t)} 에 읽은 기록 — 새로 읽는 중…</span>` : ''}</small></h2>
      <div class="tiles">
        <div class="tile"><small>BTC 50일선 필터</small><b class="${fOn ? 'up' : 'dn'}">${fOn ? '켜짐' : '꺼짐'}</b><em>${fOn ? 'TSB7 계열이 새로 살 수 있어요' : '하락장 — 대부분의 봇이 현금으로 대기'}</em></div>
        <div class="tile"><small>보유 중인 계좌</small><b class="num">${holding} <em>/ ${live.length}</em></b><em>${holding ? '아래 표의 보유 칸 참고' : '모두 현금'}</em></div>
        <div class="tile"><small>가장 좋은 계좌</small>${best && +best.last.ret !== 0 ? `<b class="num ${cls(+best.last.ret)}">${(best.cl ? 'Claude' : best.a) + ' ' + fpct(+best.last.ret, 1)}</b><em>${esc(best.cl ? BOT_SHORT.CL : BOT_NAME[best.a])}</em>` : '<b class="num">–</b><em>아직 거래한 계좌가 없어요</em>'}</div>
        <div class="tile"><small>비교: BTC 그냥 보유 (BH)</small><b class="num ${cls(+bh?.last.ret)}">${bh ? fpct(+bh.last.ret, 1) : '–'}</b><em>봇이 이걸 이겨야 의미가 있어요</em></div>
      </div></div>
    <div class="pg"><h2 class="pt">계좌 <small>수익률 = 시작 자금 대비 · 봇 1천만원 (원화) · Claude 2만 USDT</small></h2>
      <div class="tbody" style="padding:0"><table class="t"><thead><tr><th class="l">계좌</th><th>평가액</th><th>수익률</th><th title="하루 한 번 대조 실행이 놓친 매수·늦은 매도를 반영한 값">제때 했다면</th><th>최대 낙폭</th><th>끝난 거래</th><th>승률</th><th class="l">보유</th><th>추이</th><th class="l" title="과거 같은 날수 동안의 수익률 범위 (2019~, 봇 규칙 그대로 계산)">정상 범위</th></tr></thead><tbody>${rows.map((r) => {
        const x = r.last, c = rec[r.a], dip = BOT_DIP.has(r.a), col = BC()[r.a];
        const ontime = r.cl ? '<span class="mute">–</span>' : dip ? '<span class="mute" title="처음부터 제때 했다면 방식으로 계산">= 같음</span>' : c ? `<span class="${cls(+c.ontime_ret)}" title="놓친 거래 ${c.ontime_only}">${fpct(+c.ontime_ret)}</span>` : '–';
        return `<tr${BOT_BENCH.has(r.a) ? ' class="mute"' : ''}><td class="l"><i class="sw" style="background:${col}"></i><b class="ba">${r.cl ? 'Claude' : r.a}</b>${botLabel(r.a)}</td><td class="num">${r.cl ? (+x.equity).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' $' : fkrw(+x.equity)}</td><td class="num ${cls(+x.ret)}">${fpct(+x.ret)}</td>
          <td class="num">${ontime}</td><td class="num">${pc1(mdd([r.base || 1e7, ...r.hist]))}</td><td class="num">${r.n ?? '–'}</td><td class="num">${tp(r.win)}</td><td class="l">${holdTxt(x.holdings)}</td><td>${spark(r.hist)}</td><td class="l">${r.cl ? '<span class="mute">–</span>' : bandCell(r)}</td></tr>`;
      }).join('')}${(BOT.missing || []).filter((a) => !BOT_BENCH.has(a)).map((a) => `<tr class="mute"><td class="l"><b class="ba">${a}</b>${botLabel(a)}</td><td colspan="9" class="l">첫 실행 대기 — 다음 4시간 확인(01·05·09·13·17·21시 2분) 때 기록 시작</td></tr>`).join('')}</tbody></table></div></div>
    <div class="pg"><h2 class="pt">수익률 그래프 <small>시작 대비 % · 아래 이름을 누르면 숨기기/보이기</small></h2><div id="autoChart"></div><div class="legend lgclick" id="autoLeg"></div></div>
    <div class="pg">${waitBoard(BOT.watch) || '<div class="empty">TSB7 대기판은 봇이 다음에 돌 때 만들어져요.</div>'}
      <details class="sec in"><summary>규칙</summary><p class="note">'제때 했다면' = 하루 한 번 대조 실행이 놓친 매수·늦은 매도를 다음 봉 시가로 반영한 값.
      <span class="tag mdl m-tsb7">TSB7</span> A~D 는 4시간봉이 20일 고점 위에서 마감하고 거래대금이 20일 평균의 1.5배를 넘으면 매수, BTC 50일선 필터가 꺼지면 새로 사지 않음.
      <span class="tag mdl m-dip">급락</span> E·F 는 1시간 −2% 급락 중 BTC·코인 50일선 위 · 공포탐욕 ≥ 50 · 펀딩 3일 ≥ 0.01% 인 것만 −1% 지정가(12시간) → 24시간 보유.
      <span class="tag mdl m-low">저점</span> G 는 4시간봉 저점 반등 점수 상위 2% 가 나오면 1/4 → 3일 뒤 매도. BTC 필터가 꺼지면 사지 않음.
      <span class="tag mdl m-bx">BX</span> H 는 매일 9시 일봉 B-Xtrender 단기·장기선이 둘 다 0 위인 코인을 1/5 씩 보유. I 는 4h BX(둘 다 &gt; 5 켜짐 · &lt; 0 꺼짐) + 일봉 BX + BTC 일봉 50일선 위일 때 1/3 씩.
      <span class="tag mdl m-cl">Claude</span> 아침(09:20)·저녁(21:20) 시황 브리핑 때 Claude 가 판단하는 연습 계좌 (바이낸스 현물·선물 USDT). 판단 이유는 시황 탭 브리핑에.
      <span class="tag mdl m-bench">기준</span> BH·BF 는 비교용 기준선.</p>
      <p class="note"><b>정상 범위</b> = 2019년부터 아무 날에 시작했다고 치고, 지금과 같은 날수가 지났을 때의 수익률. 띠 밖이면 '평소와 다름'.</p></details></div>`;
  // 수익률 곡선
  if (LC) {
    const box = $('#autoChart');
    autoChart = LC.createChart(box, { autoSize: true, layout: { background: { type: 'solid', color: cssv('--panel') }, textColor: cssv('--mute'), fontFamily: cssv('--num'), fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: cssv('--line') } }, rightPriceScale: { borderColor: cssv('--line') }, timeScale: { borderColor: cssv('--line'), timeVisible: true },
      localization: { locale: 'ko-KR', priceFormatter: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + '%' } });
    const hide = new Set(cfg.hideLines || []), leg = [];
    for (const r of rows) {
      const pts = [{ t: r.pts[0]?.t, v: r.base || 1e7 }, ...r.pts].filter((p) => isFinite(p.t));
      if (pts.length < 2) continue;
      const nm = r.cl ? 'Claude' : r.a, col = BC()[r.a] || cssv('--mute');
      if (!hide.has(nm)) {
        const ser = autoChart.addSeries(LC.LineSeries, { color: col, lineWidth: r.cl || r.a === 'BH' ? 2 : 1.5, lineStyle: BOT_BENCH.has(r.a) ? 2 : 0, priceLineVisible: false, lastValueVisible: true, title: nm });
        const m = new Map(); for (const p of pts) m.set(Math.floor(p.t / 1000) + KSTS, (p.v / (r.base || 1e7) - 1) * 100);
        ser.setData([...m.entries()].sort((a, b) => a[0] - b[0]).map(([time, value]) => ({ time, value })));
      }
      leg.push(`<button data-ln="${nm}" class="${hide.has(nm) ? 'off' : ''}"><i style="background:${col}"></i>${nm}${r.cl ? '' : ' ' + esc(BOT_SHORT[r.a] || '')}</button>`);
    }
    autoChart.timeScale().fitContent();
    $('#autoLeg').innerHTML = leg.join('');
    $$('#autoLeg [data-ln]').forEach((b) => b.onclick = () => { const k = b.dataset.ln, s = new Set(cfg.hideLines || []); s.has(k) ? s.delete(k) : s.add(k); cfg.hideLines = [...s]; saveCfg(); pageAuto(el); });
  }
}

// ───────────────────────────── 시황: 세계 시장 지표 + 코인 숫자 + 브리핑
const needGH = (el, what) => { el.innerHTML = `<div class="pg"><div class="empty">${what}은(는) GitHub 저장소에서 읽어요. 오른쪽 위 ⚙ 설정에서 GitHub 를 연결해 주세요.</div></div>`; };
const KIND = { morning: '아침', evening: '저녁', review: '주간' };
const moodCls = (m) => m === '강세' ? 'up' : m === '약세' ? 'dn' : 'acc';
const MACRO_HINT = { vix: '높을수록 불안 (20 넘으면 긴장)', us10y: '오르면 위험자산에 부담', dxy: '달러가 강하면 코인·신흥국에 부담', usdkrw: '오르면 원화 약세', usdjpy: '엔 약세(오름) · 엔 강세(내림)', gold: '불안할 때 몰리는 자산', btc: '' };
const fmtM = (x, it) => x == null || !isFinite(x) ? '–' : it.unit === '%' ? x.toFixed(2) + '%' : (it.unit === '$' ? '$' : '') + x.toLocaleString('en-US', { minimumFractionDigits: it.dec, maximumFractionDigits: it.dec }) + (it.unit === '원' || it.unit === '엔' ? it.unit : '');
function macroCard(it, days) {
  const P = it.pts || [];
  if (P.length < 2) return '';
  const last = P[P.length - 1], prev = P[P.length - 2];
  const from = last[0] - days * 86400, seg = P.filter((p) => p[0] >= from);
  const first = seg[0] || P[0];
  const d1 = last[1] / prev[1] - 1, dn = last[1] / first[1] - 1;
  const inv = it.k === 'vix' || it.k === 'us10y' || it.k === 'dxy' || it.k === 'usdkrw';      // 오르면 위험자산엔 나쁜 쪽
  const W = 260, H = 64, lo = Math.min(...seg.map((p) => p[1])), hi = Math.max(...seg.map((p) => p[1]));
  const X = (i) => (i / (seg.length - 1) * W).toFixed(1), Y = (v) => (H - 4 - (v - lo) / ((hi - lo) || 1) * (H - 10)).toFixed(1);
  const line = seg.map((p, i) => `${X(i)},${Y(p[1])}`).join(' ');
  const col = `var(--${dn > 0 ? 'up' : dn < 0 ? 'dn' : 'mute'})`;
  const ld = new Date(last[0] * 1000);
  return `<button class="mcard${it.stale ? ' stale' : ''}" data-mk="${it.k}" title="${esc(MACRO_HINT[it.k] || '')}${it.stale ? ' · 이번엔 못 받아 지난 값' : ''}">
    <div class="mh"><b>${esc(it.name)}</b><span class="num ${cls(d1)}">${fpct(d1, 1)}</span></div>
    <div class="mv num">${fmtM(last[1], it)}</div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polygon points="0,${H} ${line} ${W},${H}" fill="${col}" opacity=".10"/><polyline points="${line}" fill="none" stroke="${col}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>
    <div class="mf"><span class="mute">${ld.getMonth() + 1}/${ld.getDate()} 종가</span><span class="num ${inv ? 'mute' : ''}">${days >= 365 ? '1년' : days >= 90 ? '3개월' : '1개월'} ${pc1(dn)}</span></div></button>`;
}
function macroBlock() {
  if (!MACRO?.items?.length) return '<div class="empty">세계 시장 지표가 아직 없어요. 봇이 다음에 돌 때(4시간마다) 만들어져요.</div>';
  const days = cfg.macroRange || 90;
  const groups = [...new Set(MACRO.items.map((x) => x.group))];
  const seg = [[30, '1개월'], [90, '3개월'], [365, '1년']].map(([d, t]) => `<button data-mr="${d}" class="${days === d ? 'on' : ''}">${t}</button>`).join('');
  return `<div class="mbar"><div class="seg">${seg}</div><span class="note">${ftime(MACRO.t)} 받음 · 카드를 누르면 크게 · 빨강 = 올랐음, 파랑 = 내렸음</span></div>
    ${groups.map((g) => `<h3 class="mg">${esc(g)}</h3><div class="mgrid">${MACRO.items.filter((x) => x.group === g).map((x) => macroCard(x, days)).join('')}</div>`).join('')}
    ${Object.keys(MACRO.errors || {}).length ? `<p class="note">이번에 못 받은 지표: ${Object.keys(MACRO.errors).map((k) => MACRO.items.find((x) => x.k === k)?.name || k).join(', ')} (지난 값 표시)</p>` : ''}`;
}
async function macroBig(k) {
  const it = MACRO.items.find((x) => x.k === k); if (!it || !LC) return;
  let ch = null;
  await modal(`<div class="row" style="justify-content:space-between"><b>${esc(it.name)}</b><span class="note">${esc(it.sym)} · 일봉 종가 2년 · ${esc(MACRO_HINT[it.k] || '')}</span></div><div id="bigM" style="height:min(360px,55vh)"></div>`, [{ label: '닫기', ret: null }], (root) => {
    ch = LC.createChart($('#bigM', root), { autoSize: true, layout: { background: { type: 'solid', color: cssv('--panel') }, textColor: cssv('--mute'), fontFamily: cssv('--num'), fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: cssv('--line') } }, rightPriceScale: { borderColor: cssv('--line') }, timeScale: { borderColor: cssv('--line') },
      localization: { locale: 'ko-KR', priceFormatter: (v) => fmtM(v, it) } });
    const s = ch.addSeries(LC.AreaSeries, { lineColor: cssv('--accent'), topColor: 'rgba(240,180,60,.25)', bottomColor: 'rgba(240,180,60,0)', lineWidth: 1.5, priceLineVisible: false });
    s.setData(it.pts.map(([t, v]) => ({ time: t + KSTS, value: v })));
    ch.timeScale().fitContent();
  });
  ch?.remove();
}
function numTiles() {
  if (!MKT) return '';
  const x = MKT.extra || {}, b = MKT.coins?.BTC || {}, f = MKT.btc_filter, T = [];
  if (x.fng) T.push(`<div class="tile"><small>공포·탐욕</small><b>${x.fng.now} <em>${esc(x.fng.label)}</em></b><div class="gauge"><i style="left:calc(${x.fng.now}% - 1px)"></i></div><em>어제 ${x.fng.yday}${x.fng.week ? ' · 1주 전 ' + x.fng.week : ''}</em></div>`);
  if (b.usd) T.push(`<div class="tile"><small>BTC</small><b class="num">${fpx(b.usd)}</b><em>24시간 ${pc1(b.chg24h)} · 7일 ${pc1(b.chg7d)}</em></div>`);
  if (f) T.push(`<div class="tile"><small>BTC 50일선 필터</small><b class="${f.on ? 'up' : 'dn'}">${f.on ? '켜짐' : '꺼짐'}</b><em>50일선 대비 ${pc1(f.gap)}</em></div>`);
  if (x.global) T.push(`<div class="tile"><small>BTC 점유율</small><b class="num">${(x.global.btcDom * 100).toFixed(1)}%</b><em>전체 ${usdShort(x.global.mcap)} ${pc1(x.global.chg24h)}</em></div>`);
  if (x.movers) T.push(`<div class="tile"><small>오른 종목 비율</small><b class="num ${x.movers.breadth >= 0.5 ? 'up' : 'dn'}">${Math.round(x.movers.breadth * 100)}%</b><em>바이낸스 ${x.movers.n}개 중</em></div>`);
  if (x.kimp && b.usd && x.kimp.coins.BTC) { const k = x.kimp.coins.BTC / (b.usd * x.kimp.fx) - 1; T.push(`<div class="tile"><small>김프 (BTC)</small><b class="num">${pc1(k)}</b><em>테더 ${Math.round(x.kimp.usdt).toLocaleString('ko-KR')}원</em></div>`); }
  return `<div class="tiles">${T.join('')}</div>`;
}
function numTables() {
  if (!MKT) return '<div class="empty">숫자 시황이 아직 없어요.</div>';
  const x = MKT.extra; if (!x) return `<div class="md">${md(MKT.brief_md || '')}</div>`;
  const perp = x.perp?.majors || {}, out = [];
  out.push(`<h3>메이저</h3><div class="tbody" style="padding:0"><table class="t"><thead><tr><th class="l">종목</th><th>가격 ($)</th><th>24시간</th><th>7일</th><th title="TSB7 진입선 = 직전 20일 최고가">20일 고점까지</th><th>펀딩 (8h)</th><th>미결제약정</th></tr></thead><tbody>${Object.entries(MKT.coins || {}).map(([s, c]) => c.error ? `<tr><td class="l"><b>${s}</b></td><td colspan="6" class="mute">못 가져옴</td></tr>` :
    `<tr><td class="l"><b>${s}</b></td><td class="num">${fpx(c.usd)}</td><td class="num">${pc1(c.chg24h)}</td><td class="num">${pc1(c.chg7d)}</td><td class="num">${c.tsb7.gap_to_entry <= 0 ? '<span class="tag up sm">돌파</span>' : (c.tsb7.gap_to_entry * 100).toFixed(1) + '%'}</td><td class="num">${perp[s] ? (perp[s].f8 * 100).toFixed(3) + '%' : '–'}</td><td class="num">${perp[s] ? usdShort(perp[s].oi) : '–'}</td></tr>`).join('')}</tbody></table></div>`);
  if (x.movers) {
    const li = (a) => a.map((d) => `<tr><td class="l"><b>${esc(d.sym)}</b></td><td class="num">${pc1(d.chg)}</td><td class="num mute">${usdShort(d.vol)}</td></tr>`).join('');
    out.push(`<h3>24시간 등락 상위 <small class="mute">바이낸스 현물, 거래대금 5백만$ 이상</small></h3><div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))"><table class="t"><thead><tr><th class="l">상승</th><th>24시간</th><th>거래대금</th></tr></thead><tbody>${li(x.movers.up.slice(0, 8))}</tbody></table><table class="t"><thead><tr><th class="l">하락</th><th>24시간</th><th>거래대금</th></tr></thead><tbody>${li(x.movers.down.slice(0, 8))}</tbody></table></div>`);
  }
  const T = MKT.sectorTrend;
  if (T) {
    const st = (n) => !n ? '–' : `<span class="${n > 0 ? 'up' : 'dn'}">${n > 0 ? '▲' : '▼'}${Math.abs(n)}일</span>`;
    const tb = (a, lab) => `<table class="t"><thead><tr><th class="l">${lab}</th><th>24시간</th><th>3일</th><th>7일</th><th>연속</th><th>시총</th></tr></thead><tbody>${a.map((r) => `<tr><td class="l">${esc(r.name)}</td><td class="num">${pc1(r.c1)}</td><td class="num">${pc1(r.c3)}</td><td class="num">${pc1(r.c7)}</td><td class="num">${st(r.streak)}</td><td class="num mute">${usdShort(r.mcap)}</td></tr>`).join('')}</tbody></table>`;
    out.push(`<h3>섹터 <small class="mute">CoinGecko 테마</small></h3><div class="tbody" style="padding:0">${tb(T.up.slice(0, 6), '강한 섹터')}</div><div class="tbody" style="padding:0;margin-top:8px">${tb(T.down.slice(0, 6), '약한 섹터')}</div>`);
  }
  if (x.perp) out.push(`<h3>펀딩 쏠림 <small class="mute">Hyperliquid, 8시간 환산</small></h3><p>${x.perp.hot.map((d) => `<span class="tag up">${esc(d.sym)} ${(d.f8 * 100).toFixed(3)}%</span>`).join('')}</p><p>${x.perp.cold.map((d) => `<span class="tag dn">${esc(d.sym)} ${(d.f8 * 100).toFixed(3)}%</span>`).join('')}</p><p class="note">빨강 = 롱 과열, 파랑 = 숏 과열</p>`);
  return `<div class="md" style="max-width:none">${out.join('')}</div>`;
}
function md(t) {
  const lines = String(t).replace(/\r/g, '').split('\n'); let out = '', inT = false, inL = false;
  const inl = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  for (const l of lines) {
    if (/^\|/.test(l)) { if (/^\|[\s:|-]+\|$/.test(l)) continue; if (!inT) { out += '<div class="tw"><table>'; inT = true; } out += '<tr>' + l.split('|').slice(1, -1).map((c) => `<td>${inl(c.trim())}</td>`).join('') + '</tr>'; continue; }
    if (inT) { out += '</table></div>'; inT = false; }
    if (/^\s*[-*] /.test(l)) { if (!inL) { out += '<ul>'; inL = true; } const it = l.replace(/^\s*[-*] /, ''); out += /^→ ?정리/.test(it) ? `<li class="sum">${inl(it.replace(/^→ ?정리:?\s*/, ''))}</li>` : `<li>${inl(it)}</li>`; continue; }
    if (inL) { out += '</ul>'; inL = false; }
    const m = l.match(/^(#{1,3}) (.*)/);
    if (m) out += `<h${m[1].length}>${inl(m[2])}</h${m[1].length}>`; else if (l.trim()) out += `<p>${inl(l)}</p>`;
  }
  return out + (inT ? '</table></div>' : '') + (inL ? '</ul>' : '');
}
function splitMd(txt) {
  const L = String(txt || '').replace(/\r/g, '').split('\n'), secs = []; let title = '', cur = null;
  for (const l of L) {
    const h1 = l.match(/^# (.+)/), h2 = l.match(/^## (.+)/);
    if (h1 && !title) { title = h1[1]; continue; }
    if (h2) { cur = { h: h2[1].trim(), body: [] }; secs.push(cur); continue; }
    if (cur) cur.body.push(l); else if (l.trim()) (secs[0]?.h === '' ? secs[0] : (secs.unshift({ h: '', body: [] }), secs[0])).body.push(l);
  }
  return { title, secs: secs.map((x) => ({ h: x.h, body: x.body.join('\n').trim() })) };
}
function heroHtml(e, doc) {
  const S = e.summary || {}, glance = doc.secs.find((x) => /한눈에/.test(x.h));
  const pts = S.points?.length ? S.points : glance ? glance.body.split('\n').filter((l) => /^\s*[-*] /.test(l)).map((l) => l.replace(/^\s*[-*] /, '')) : [];
  const inl = (t) => md(t).replace(/^<p>|<\/p>$/g, '');
  const rows = [];
  if (S.mood) rows.push(['분위기', `<span class="tag ${moodCls(S.mood)}">${esc(S.mood)}</span>`]);
  if (S.strong?.length) rows.push(['강한 쪽', S.strong.map((x) => `<span class="tag up">${esc(x)}</span>`).join('')]);
  if (S.weak?.length) rows.push(['약한 쪽', S.weak.map((x) => `<span class="tag dn">${esc(x)}</span>`).join('')]);
  if (S.watch?.length) rows.push(['볼 것', S.watch.map((x) => `<div>· ${esc(x)}</div>`).join('')]);
  if (S.claude) rows.push(['Claude 계좌', `<span class="tag acc">${esc(S.claude)}</span> ${esc(S.claude_note || '')}`]);
  return `<div class="hero ${S.mood ? 'm-' + moodCls(S.mood) : ''}"><div class="note">${KIND[e.kind] || ''} · ${ftime(e.t)}</div><h2>${esc(S.headline || doc.title || e.title || '')}</h2>
    ${pts.length ? `<ul>${pts.map((p) => `<li>${inl(p)}</li>`).join('')}</ul>` : ''}
    ${rows.length ? `<div class="hrow">${rows.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('')}</div>` : ''}</div>`;
}
function docHtml(e, txt) {
  const doc = splitMd(txt);
  const pre = doc.secs.find((x) => x.h === ''), secs = doc.secs.filter((x) => x.h && x.body && !/한눈에/.test(x.h));
  return heroHtml(e, doc) + (pre && pre.body ? `<div class="md note" style="margin:4px 2px 8px">${md(pre.body)}</div>` : '') + secs.map((x) => `<details class="sec" ${/출처/.test(x.h) ? '' : 'open'}><summary>${esc(x.h || '본문')}</summary><div class="md">${md(x.body)}</div></details>`).join('');
}
const fday = (t) => t ? ftime(t).slice(0, 5) : '';
const fhm = (t) => t ? ftime(t).slice(6) : '';
function listItem(e, on) {
  if (e.id === 'num') return `<button data-b="num" class="${on ? 'on' : ''}"><div class="when"><span class="tag acc kind">${MKT ? fday(MKT.t) + ' ' : ''}코인 숫자</span><span class="hm">${MKT ? fhm(MKT.t) : ''}</span></div><div class="hl">메이저·등락·섹터·펀딩</div></button>`;
  const S = e.summary || {};
  return `<button data-b="${esc(e.id)}" class="${on ? 'on' : ''}"><div class="when"><span class="tag kind k-${esc(e.kind || '')}">${fday(e.t)} ${KIND[e.kind] || '글'}</span><span class="hm">${fhm(e.t)}</span>${S.mood ? `<span class="tag sm ${moodCls(S.mood)}">${esc(S.mood)}</span>` : ''}</div><div class="hl">${esc(S.headline || e.title || '')}</div></button>`;
}
async function pageMkt(el) {
  if (!ghOn()) return needGH(el, '시황');
  const list = BRIEFS.filter((x) => x.kind !== 'review').sort((a, b) => b.t - a.t);
  if (!ui.brief || (ui.brief !== 'num' && !list.some((x) => x.id === ui.brief))) ui.brief = list[0]?.id || 'num';
  el.innerHTML = `<div class="pg"><h2 class="pt">세계 시장 <small>미국 주식 · 금리 · 달러 · 원자재 · 아시아 · 코인 — 일봉 종가</small></h2>${macroBlock()}</div>
    <div class="pg"><h2 class="pt">코인 <small>${MKT ? ftime(MKT.t) + ' 기준 · 4시간마다 자동' : ''}</small></h2>${numTiles()}</div>
    <div class="pg"><h2 class="pt">브리핑 <small>매일 09:20 아침 · 21:20 저녁</small></h2><div class="mk"><div class="blist2" id="blist">${[{ id: 'num' }].concat(list).slice(0, 61).map((x) => listItem(x, x.id === ui.brief)).join('')}</div><div id="bview" style="min-width:0;max-width:820px"></div></div></div>`;
  $$('[data-mr]', el).forEach((b) => b.onclick = () => { cfg.macroRange = +b.dataset.mr; saveCfg(); pageMkt(el); });
  $$('[data-mk]', el).forEach((b) => b.onclick = () => macroBig(b.dataset.mk));
  $$('#blist [data-b]').forEach((b) => b.onclick = () => { ui.brief = b.dataset.b; pageMkt(el); });
  const v = $('#bview');
  if (ui.brief === 'num') { v.innerHTML = numTables(); return; }
  const e = list.find((x) => x.id === ui.brief);
  v.innerHTML = '<div class="empty">불러오는 중…</div>';
  if (BRIEF_TXT[e.id] == null) BRIEF_TXT[e.id] = await ghText(e.path).catch(() => null);
  if (ui.brief !== e.id || !$('#bview')) return;
  $('#bview').innerHTML = BRIEF_TXT[e.id] == null ? '<div class="empty">불러오지 못했어요</div>' : docHtml(e, BRIEF_TXT[e.id]);
}

// ───────────────────────────── 자산 (가계부 · 잔액) — 비공개 저장소의 desk-ledger 브랜치 desk/ledger.json
const LG_BR = 'desk-ledger', LG_PATH = 'desk/ledger.json';
const AKIND = { bank: '입출금', loan: '대출 (마통)', saving: '적금·예금', pension: '연금 (연금저축·IRP)', invest: '투자 (주식·코인)', other: '기타 자산' };
const DEF_CATS = { exp: ['식비', '카페·간식', '교통', '주거·관리비', '통신', '쇼핑', '의료', '여가·취미', '경조사·선물', '교육·도서', '구독', '데이트', '기타 지출'], inc: ['월급', '당직 알바', '이자·환급', '기타 수입'] };
function newLedger() {
  return { v: 1, updated: 0, cats: JSON.parse(JSON.stringify(DEF_CATS)), del: [], tx: [], fixed: [],
    accts: [{ id: 'a_bank', name: '하나은행 입출금', kind: 'bank', hist: [] }, { id: 'a_loan', name: '마이너스통장', kind: 'loan', hist: [] },
      { id: 'a_save', name: '적금', kind: 'saving', hist: [] }, { id: 'a_pen', name: '연금저축', kind: 'pension', hist: [] }],
    rules: [] };
}
let LG = LS.get('desk.ledger', null), LG_SHA = LS.get('desk.ledger.sha', null), lgDirty = LS.get('desk.ledger.dirty', false), lgLoaded = false, lgTimer = 0, lgSaving = false;
function lgMerge(a, b) {      // 두 기기 기록 합치기 — 항목은 id 로 합치고, 지운 것(del)은 양쪽 모두에서 뺌
  if (!a) return b; if (!b) return a;
  const del = new Set([...(a.del || []), ...(b.del || [])]);
  const byId = (xs, ys) => { const m = new Map(); for (const x of [...(ys || []), ...(xs || [])]) if (!del.has(x.id)) m.set(x.id, x); return [...m.values()]; };
  const out = { ...b, ...a, del: [...del].slice(-2000), tx: byId(a.tx, b.tx), fixed: byId(a.fixed, b.fixed), rules: byId(a.rules, b.rules), updated: Math.max(a.updated || 0, b.updated || 0) };
  const am = new Map();
  for (const x of [...(b.accts || []), ...(a.accts || [])]) {
    if (del.has(x.id)) continue;
    const p = am.get(x.id), h = new Map();
    for (const r of [...(p?.hist || []), ...(x.hist || [])]) h.set(r.d, r);
    am.set(x.id, { ...(p || {}), ...x, hist: [...h.values()].sort((u, v) => u.d.localeCompare(v.d)) });
  }
  out.accts = [...am.values()];
  out.cats = { exp: [...new Set([...(b.cats?.exp || []), ...(a.cats?.exp || [])])], inc: [...new Set([...(b.cats?.inc || []), ...(a.cats?.inc || [])])] };
  return out;
}
function lgSave(msg = '가계부') {
  LG.updated = now(); LS.set('desk.ledger', LG); lgDirty = true; LS.set('desk.ledger.dirty', true);
  setSync('wait', '저장 대기');
  clearTimeout(lgTimer); lgTimer = setTimeout(() => lgPush(msg), 1200);
}
async function lgPush(msg) {
  if (!ghOn()) { setSync('', '이 기기에만 저장'); return; }
  if (lgSaving) { clearTimeout(lgTimer); lgTimer = setTimeout(() => lgPush(msg), 1500); return; }
  lgSaving = true;
  try {
    await ensureBranch(LG_BR);
    for (let k = 0; k < 3; k++) {
      try { LG_SHA = await ghPut(LG_PATH, LG, LG_SHA, msg, LG_BR); break; }
      catch (e) {
        if (e.status !== 409 && e.status !== 422 && !(e.status === 404 && LG_SHA)) throw e;
        const r = await ghJSON(LG_PATH, LG_BR); LG = lgMerge(LG, r.data); LG_SHA = r.sha;      // 다른 기기가 먼저 씀 → 합쳐서 다시
        if (k === 2) throw e;
      }
    }
    LS.set('desk.ledger', LG); LS.set('desk.ledger.sha', LG_SHA); lgDirty = false; LS.set('desk.ledger.dirty', false);
    setSync('ok', '저장됨 (비공개 저장소)');
  } catch (e) { setSync('bad', `저장 실패 — 다시 시도 (${e.message})`); clearTimeout(lgTimer); lgTimer = setTimeout(() => lgPush(msg), 20000); }
  finally { lgSaving = false; }
}
async function lgPull() {
  if (!ghOn()) { LG ||= newLedger(); lgLoaded = true; return; }
  try {
    const r = await ghJSON(LG_PATH, LG_BR).catch((e) => { if (/404|409|422/.test(e.message)) return { data: null, sha: null }; throw e; });
    if (r.data) { LG = lgDirty ? lgMerge(LG, r.data) : r.data; LG_SHA = r.sha; }
    LG ||= newLedger();
    LS.set('desk.ledger', LG); LS.set('desk.ledger.sha', LG_SHA);
    lgLoaded = true;
    if (lgDirty) lgPush('가계부 (이 기기 변경 올림)'); else setSync('ok', '맞춤');
  } catch (e) { LG ||= newLedger(); lgLoaded = true; setSync('bad', `가계부 읽기 실패 (${e.message})`); }
}
// 잔액: 마지막으로 직접 넣은 잔액 + 그 뒤 이 계좌로 옮긴 돈 (마통은 갚은 만큼 줄어듦)
function acctBal(a, day = kday()) {
  const h = (a.hist || []).filter((r) => r.d <= day);
  const base = h[h.length - 1] || { d: '0000-00-00', v: 0 };
  let v = base.v;
  if (a.kind !== 'bank') for (const t of LG.tx) if (t.type === 'move' && t.to === a.id && t.d > base.d && t.d <= day) v += a.kind === 'loan' ? -t.amt : t.amt;
  return { v, d: base.d === '0000-00-00' ? null : base.d, known: !!h.length };
}
const signed = (a, v) => a.kind === 'loan' ? -v : v;
function netWorth(day) { return LG.accts.reduce((s, a) => s + signed(a, acctBal(a, day).v), 0); }
const monthOf = (d) => d.slice(0, 7);
function monthSum(m) {
  const xs = LG.tx.filter((t) => monthOf(t.d) === m);
  const inc = xs.filter((t) => t.type === 'inc').reduce((s, t) => s + t.amt, 0), exp = xs.filter((t) => t.type === 'exp').reduce((s, t) => s + t.amt, 0), mv = xs.filter((t) => t.type === 'move').reduce((s, t) => s + t.amt, 0);
  const cats = {}; for (const t of xs.filter((t) => t.type === 'exp')) cats[t.cat] = (cats[t.cat] || 0) + t.amt;
  return { inc, exp, mv, cats, n: xs.length };
}
function txLine(t) {
  const a = LG.accts.find((x) => x.id === t.to);
  const amt = t.type === 'inc' ? `<span class="num inc">+${fkrw(t.amt)}</span>` : t.type === 'exp' ? `<span class="num">−${fkrw(t.amt)}</span>` : `<span class="num acc">→ ${fkrw(t.amt)}</span>`;
  return `<div class="txl"><span class="tag sm ${t.type === 'move' ? 'acc' : ''}">${esc(t.type === 'move' ? (a ? a.name : '이체') : t.cat)}</span><span class="txm">${esc(t.memo || '')}${t.src === 'csv' ? ' <span class="mute" title="은행 내역에서 가져옴">⇣</span>' : t.fixed ? ' <span class="mute" title="고정 항목">↻</span>' : ''}</span>${amt}<button class="btn2 sm" data-edit="${t.id}">고치기</button></div>`;
}
function txForm(t, day) {
  const type = t?.type || 'exp';
  const cats = (ty) => (LG.cats[ty] || []).map((c) => `<option ${t?.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
  const tos = LG.accts.filter((a) => a.kind !== 'bank').map((a) => `<option value="${a.id}" ${t?.to === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
  return `<div class="txf"><div class="seg" id="tfType">${[['exp', '지출'], ['inc', '수입'], ['move', '저축·상환']].map(([k, v]) => `<button data-ty="${k}" class="${type === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div class="row"><div class="field" style="flex:1"><input id="tfD" type="date" value="${esc(t?.d || day || kday())}"></div><div class="field" style="flex:1.4"><input id="tfAmt" inputmode="numeric" placeholder="금액" value="${t ? t.amt : ''}"><span>원</span></div></div>
    <div class="row"><div class="field" style="flex:1" id="tfCatW" ${type === 'move' ? 'hidden' : ''}><select id="tfCat">${cats(type === 'move' ? 'exp' : type)}</select></div><div class="field" style="flex:1" id="tfToW" ${type === 'move' ? '' : 'hidden'}><select id="tfTo">${tos}</select></div><div class="field" style="flex:1.4"><input id="tfMemo" placeholder="메모 (선택)" value="${esc(t?.memo || '')}" style="text-align:left"></div></div>
    <div class="note" id="tfHint">${type === 'move' ? '내 다른 계좌로 옮긴 돈 — 지출로 세지 않고, 마통이면 잔액이 줄고 적금·연금이면 늘어요.' : ''}</div></div>`;
}
function bindTxForm(root) {
  let type = $('#tfType .on', root).dataset.ty;
  $$('#tfType [data-ty]', root).forEach((b) => b.onclick = () => {
    type = b.dataset.ty; $$('#tfType button', root).forEach((x) => x.classList.toggle('on', x === b));
    $('#tfCatW', root).hidden = type === 'move'; $('#tfToW', root).hidden = type !== 'move';
    if (type !== 'move') $('#tfCat', root).innerHTML = (LG.cats[type] || []).map((c) => `<option>${esc(c)}</option>`).join('');
    $('#tfHint', root).textContent = type === 'move' ? '내 다른 계좌로 옮긴 돈 — 지출로 세지 않고, 마통이면 잔액이 줄고 적금·연금이면 늘어요.' : '';
  });
  const amt = $('#tfAmt', root); amt.oninput = () => { const v = amt.value.replace(/[^\d]/g, ''); amt.value = v ? (+v).toLocaleString('ko-KR') : ''; };
  if (amt.value) amt.oninput();
  return () => {
    const v = +amt.value.replace(/[^\d]/g, ''), d = $('#tfD', root).value;
    if (!(v > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) { toast('날짜와 금액을 넣어 주세요'); return null; }
    return { type, d, amt: v, cat: type === 'move' ? '저축·상환' : $('#tfCat', root).value, to: type === 'move' ? $('#tfTo', root).value : undefined, memo: $('#tfMemo', root).value.trim() };
  };
}
async function editTx(id, day) {
  const t = id ? LG.tx.find((x) => x.id === id) : null;
  let get = null;
  const btns = [{ label: '취소', ret: null }];
  if (t) btns.push({ label: '지우기', cls: 'danger', ret: 'del' });
  btns.push({ label: t ? '고치기' : '넣기', value: () => { const v = get(); return v || false; } });
  const r = await modal(`<b>${t ? '기록 고치기' : '기록 넣기'}</b>${txForm(t, day)}`, btns, (root) => { get = bindTxForm(root); setTimeout(() => $('#tfAmt', root)?.focus(), 30); });
  if (!r) return;
  if (r === 'del') { LG.tx = LG.tx.filter((x) => x.id !== id); LG.del.push(id); lgSave('가계부: 지움'); }
  else if (t) { Object.assign(t, r); lgSave('가계부: 고침'); }
  else { LG.tx.push({ id: uid(), ...r }); lgSave('가계부: 넣음'); }
  renderPage();
}
async function dayModal(d) {
  const xs = LG.tx.filter((t) => t.d === d);
  const r = await modal(`<b>${d.slice(5).replace('-', '월 ')}일</b><div class="txlist">${xs.length ? xs.map(txLine).join('') : '<div class="note">기록 없음</div>'}</div>`, [{ label: '닫기', ret: null }, { label: '+ 넣기', ret: 'add' }],
    (root, close) => $$('[data-edit]', root).forEach((b) => b.onclick = () => { close(null); editTx(b.dataset.edit); }));
  if (r === 'add') editTx(null, d);
}
async function editBal(id) {
  const a = LG.accts.find((x) => x.id === id); if (!a) return;
  const cur = acctBal(a);
  const r = await modal(`<b>${esc(a.name)} 잔액 넣기</b><div class="note">${a.kind === 'loan' ? '빌린 돈(갚아야 할 금액)을 양수로 넣어요. 이후 "저축·상환"으로 이 계좌에 넣은 돈만큼 자동으로 줄어요.' : a.kind === 'bank' ? '통장 잔액을 그대로 넣어요. 은행 내역을 가져오면 마지막 잔액이 자동으로 들어가요.' : '지금 잔액(평가액)을 넣어요. 이후 "저축·상환"으로 넣은 돈만큼 자동으로 늘어요.'}</div>
    <div class="row"><div class="field" style="flex:1"><input id="bD" type="date" value="${kday()}"></div><div class="field" style="flex:1.4"><input id="bV" inputmode="numeric" value="${cur.known ? Math.round(cur.v).toLocaleString('ko-KR') : ''}"><span>원</span></div></div>
    <div class="lbl">이름 · 종류</div><div class="row"><div class="field" style="flex:1.4"><input id="bN" value="${esc(a.name)}" style="text-align:left"></div><div class="field" style="flex:1"><select id="bK">${Object.entries(AKIND).map(([k, v]) => `<option value="${k}" ${a.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
    ${(a.hist || []).length ? `<div class="note">지난 기록: ${a.hist.slice(-5).reverse().map((h) => `${h.d.slice(2)} ${fman(h.v)}`).join(' · ')}</div>` : ''}`,
  [{ label: '계좌 지우기', cls: 'danger', ret: 'del' }, { label: '취소', ret: null }, { label: '저장', value: (root) => ({ d: $('#bD', root).value, raw: $('#bV', root).value.replace(/[^\d.-]/g, ''), name: $('#bN', root).value.trim(), kind: $('#bK', root).value }) }],
  (root) => { const i = $('#bV', root); i.oninput = () => { const v = i.value.replace(/[^\d]/g, ''); i.value = v ? (+v).toLocaleString('ko-KR') : ''; }; });
  if (!r) return;
  if (r === 'del') {
    if (!(await modal(`<b>${esc(a.name)} 계좌를 지울까요?</b><div class="note">잔액 기록이 지워져요. 가계부 기록은 남아요.</div>`, [{ label: '취소', ret: false }, { label: '지우기', cls: 'danger', ret: true }]))) return;
    LG.accts = LG.accts.filter((x) => x.id !== id); LG.del.push(id); lgSave('자산: 계좌 지움'); renderPage(); return;
  }
  if (r.name) a.name = r.name; a.kind = r.kind;
  if (r.raw !== '' && isFinite(+r.raw) && /^\d{4}-\d{2}-\d{2}$/.test(r.d)) a.hist = (a.hist || []).filter((h) => h.d !== r.d).concat({ d: r.d, v: +r.raw }).sort((u, v) => u.d.localeCompare(v.d));
  lgSave('자산: 잔액'); renderPage();
}
async function editFixed(id) {
  const f = id ? LG.fixed.find((x) => x.id === id) : null;
  let get = null;
  const r = await modal(`<b>${f ? '고정 항목 고치기' : '매달 고정 항목 넣기'}</b><div class="note">매달 같은 날 생기는 돈 — 월급, 적금·연금 자동이체, 통신비 등. '이번 달 고정 항목 넣기' 를 누르면 한 번에 들어가요.</div>
    ${txForm(f, kday().slice(0, 8) + String(f?.day || 25).padStart(2, '0'))}<div class="lbl">매달 몇 일</div><div class="field" style="max-width:120px"><input id="fxDay" inputmode="numeric" value="${f?.day || 25}"><span>일</span></div>`,
  [...(f ? [{ label: '지우기', cls: 'danger', ret: 'del' }] : []), { label: '취소', ret: null }, { label: '저장', value: (root) => { const v = get(); if (!v) return false; return { ...v, day: Math.min(28, Math.max(1, +$('#fxDay', root).value || 1)) }; } }],
  (root) => { get = bindTxForm(root); $('#tfD', root).closest('.field').hidden = true; });
  if (!r) return;
  if (r === 'del') { LG.fixed = LG.fixed.filter((x) => x.id !== id); LG.del.push(id); }
  else { const { d, ...rest } = r; if (f) Object.assign(f, rest); else LG.fixed.push({ id: uid(), ...rest }); }
  lgSave('가계부: 고정 항목'); renderPage();
}
function applyFixed(m) {
  let n = 0;
  for (const f of LG.fixed) {
    const key = `${f.id}@${m}`;
    if (LG.tx.some((t) => t.fixed === key)) continue;
    LG.tx.push({ id: uid(), type: f.type, d: `${m}-${String(f.day).padStart(2, '0')}`, amt: f.amt, cat: f.cat, to: f.to, memo: f.memo || '', fixed: key }); n++;
  }
  if (n) lgSave(`가계부: ${m} 고정 항목 ${n}개`);
  toast(n ? `${m.replace('-', '년 ')}월 고정 항목 ${n}개를 넣었어요` : '이번 달 고정 항목은 이미 다 들어가 있어요');
  renderPage();
}
// ── 은행 내역 가져오기 (CSV · 엑셀). 하나은행 '거래내역 조회 → 엑셀 저장' 등. 열 이름으로 날짜·입금·출금·내용·잔액을 찾음
let XLSX_P = null;
const loadXLSX = () => XLSX_P ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => { XLSX_P = null; rej(new Error('엑셀 읽기 도구를 못 불러옴 — CSV 로 저장해서 다시')); }; document.head.appendChild(s); });
function csvRows(txt) {
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"' && txt[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; continue; }
    if (c === '"') q = true; else if (c === ',' || c === '\t') { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); out.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out;
}
const numOf = (s) => { const v = parseFloat(String(s ?? '').replace(/[^\d.-]/g, '')); return isFinite(v) ? v : 0; };
function dateOf(s) {
  if (s instanceof Date) { const p = (n) => String(n).padStart(2, '0'); return `${s.getFullYear()}-${p(s.getMonth() + 1)}-${p(s.getDate())}`; }
  if (typeof s === 'number' && s > 30000 && s < 80000) return new Date(Date.UTC(1899, 11, 30) + s * 864e5).toISOString().slice(0, 10);     // 엑셀 날짜 숫자
  const m = String(s || '').match(/(\d{4})[.\-/년 ]\s*(\d{1,2})[.\-/월 ]\s*(\d{1,2})/) || String(s || '').match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
}
function parseBank(rows) {
  const has = (h, ks) => ks.some((k) => h.includes(k));
  let hi = -1;
  for (let i = 0; i < Math.min(rows.length, 40); i++) { const h = rows[i].map((x) => String(x ?? '').replace(/\s/g, '')); if (h.some((x) => has(x, ['거래일', '일자', '날짜', '일시'])) && h.some((x) => has(x, ['출금', '입금', '찾으신', '맡기신', '금액', '지급']))) { hi = i; break; } }
  if (hi < 0) throw new Error('날짜·금액 열을 찾지 못했어요');
  const H = rows[hi].map((x) => String(x ?? '').replace(/\s/g, ''));
  const col = (ks, not = []) => H.findIndex((x) => has(x, ks) && !has(x, not));
  const cD = col(['거래일시', '거래일자', '거래일', '일자', '날짜', '일시']), cOut = col(['출금', '찾으신', '지급'], ['후', '잔액']), cIn = col(['입금', '맡기신'], ['후', '잔액']);
  const cAmt = cOut < 0 && cIn < 0 ? col(['거래금액', '금액']) : -1, cKind = col(['구분', '입출']), cBal = col(['잔액']);
  const cMemo = [col(['적요', '거래내용', '내용', '기재내용']), col(['의뢰인', '수취인', '받는분', '보낸분', '거래처', '메모'])].filter((i) => i >= 0);
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const d = dateOf(r[cD]); if (!d) continue;
    let inc = cIn >= 0 ? numOf(r[cIn]) : 0, exp = cOut >= 0 ? numOf(r[cOut]) : 0;
    if (cAmt >= 0) { const v = numOf(r[cAmt]), k = String(r[cKind] ?? ''); if (/입금|입/.test(k) || (!k && v > 0)) inc = Math.abs(v); else exp = Math.abs(v); }
    const memo = cMemo.map((i) => String(r[i] ?? '').trim()).filter(Boolean).join(' · ').slice(0, 80);
    const bal = cBal >= 0 && String(r[cBal] ?? '').trim() !== '' ? numOf(r[cBal]) : null;
    if (inc > 0) out.push({ d, type: 'inc', amt: Math.round(inc), memo, bal });
    if (exp > 0) out.push({ d, type: 'exp', amt: Math.round(exp), memo, bal });
  }
  return out;
}
const AUTO_CAT = [[/급여|봉급|월급|국군재정|재정관리/, 'inc', '월급'], [/이자|환급|캐시백/, 'inc', '이자·환급'],
  [/스타벅스|커피|카페|투썸|메가|이디야|빽다방|베이커리|빵|디저트/, 'exp', '카페·간식'], [/배달|요기요|쿠팡이츠|식당|김밥|치킨|피자|맥도|버거|편의점|GS25|CU|세븐일레븐|이마트24|마트/, 'exp', '식비'],
  [/택시|카카오T|티머니|코레일|KTX|SRT|버스|지하철|주유|하이패스|고속도로/, 'exp', '교통'], [/SKT|KT|LGU|통신|알뜰폰/, 'exp', '통신'], [/관리비|전기|가스|수도/, 'exp', '주거·관리비'],
  [/넷플릭스|유튜브|쿠팡와우|멜론|스포티|애플|구글|구독|Claude|OpenAI|ChatGPT/, 'exp', '구독'], [/병원|약국|의원|치과/, 'exp', '의료'], [/쿠팡|무신사|11번가|G마켓|옥션|네이버페이|올리브영|다이소/, 'exp', '쇼핑']];
function autoCat(x) {
  for (const r of LG.rules || []) if (r.kw && x.memo.includes(r.kw) && r.type === x.type) return r;
  for (const [re, ty, cat] of AUTO_CAT) if (ty === x.type && re.test(x.memo)) return { cat };
  return { cat: x.type === 'inc' ? '기타 수입' : '기타 지출' };
}
async function importBank(file) {
  let rows;
  try {
    if (/\.(xlsx?|xlsm)$/i.test(file.name)) { const X = await loadXLSX(); const wb = X.read(await file.arrayBuffer(), { cellDates: true }); rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }); }
    else { const buf = await file.arrayBuffer(); let txt = new TextDecoder('utf-8').decode(buf); if (txt.includes('�')) txt = new TextDecoder('euc-kr').decode(buf); rows = csvRows(txt.replace(/^﻿/, '')); }
  } catch (e) { toast(`파일을 읽지 못했어요: ${esc(e.message)}`, 8000); return; }
  let items;
  try { items = parseBank(rows); } catch (e) { toast(`${esc(e.message)} — 은행 앱의 '거래내역 → 엑셀/CSV 저장' 파일인지 확인해 주세요`, 9000); return; }
  if (!items.length) return toast('가져올 거래가 없어요');
  const key = (x) => `${x.d}|${x.type}|${x.amt}|${x.memo}`;
  const have = new Set(LG.tx.filter((t) => t.src === 'csv').map((t) => t.key));
  const fresh = items.filter((x) => !have.has(key(x)));
  const bank = LG.accts.find((a) => a.kind === 'bank');
  const lastBal = items.slice().sort((a, b) => a.d.localeCompare(b.d)).filter((x) => x.bal != null).pop();
  const d0 = items.reduce((m, x) => x.d < m ? x.d : m, '9999'), d1 = items.reduce((m, x) => x.d > m ? x.d : m, '0000');
  const ok = await modal(`<b>은행 내역 가져오기</b><div class="note">${esc(file.name)} · ${d0} ~ ${d1}<br>거래 ${items.length}건 중 새 거래 <b>${fresh.length}건</b> (이미 가져온 ${items.length - fresh.length}건은 건너뜀)<br>
    분류는 내용(가게 이름 등)으로 자동으로 붙이고, 모르는 건 '기타' 로 둬요. 나중에 날짜를 눌러 고칠 수 있어요.<br>
    마통 상환·적금 이체처럼 내 계좌로 옮긴 돈은 '지출' 로 들어가니, 그 거래만 '저축·상환' 으로 바꿔 주세요.${lastBal && bank ? `<br>${esc(bank.name)} 잔액도 ${lastBal.d} 기준 ${fkrw(lastBal.bal)}원으로 넣어요.` : ''}</div>`, [{ label: '취소', ret: false }, { label: `${fresh.length}건 넣기`, ret: true }]);
  if (!ok) return;
  for (const x of fresh) { const c = autoCat(x); LG.tx.push({ id: uid(), type: x.type, d: x.d, amt: x.amt, cat: c.cat, memo: x.memo, src: 'csv', key: key(x) }); }
  if (lastBal && bank) bank.hist = (bank.hist || []).filter((h) => h.d !== lastBal.d).concat({ d: lastBal.d, v: lastBal.bal }).sort((u, v) => u.d.localeCompare(v.d));
  lgSave(`가계부: 은행 내역 ${fresh.length}건`); ui.month = monthOf(d1); renderPage();
}
let assetChart = null;
function pageAsset(el) {
  if (!lgLoaded) { el.innerHTML = '<div class="pg"><div class="empty">가계부 불러오는 중…</div></div>'; return; }
  if (assetChart) { assetChart.remove(); assetChart = null; }
  const today = kday(), m = ui.month || monthOf(today), ms = monthSum(m), pm = monthOf(new Date(Date.parse(m + '-01') - 864e5).toISOString().slice(0, 10)), pms = monthSum(pm);
  const loans = LG.accts.filter((a) => a.kind === 'loan'), loan = loans.reduce((s, a) => s + acctBal(a).v, 0);
  const loanMonthStart = loans.reduce((s, a) => s + acctBal(a, `${m}-00`).v, 0);
  const pay3 = [0, 1, 2].map((k) => { const d = new Date(Date.parse(today.slice(0, 7) + '-01') - k * 28 * 864e5); const mm = d.toISOString().slice(0, 7); return LG.tx.filter((t) => t.type === 'move' && monthOf(t.d) === mm && loans.some((a) => a.id === t.to)).reduce((s, t) => s + t.amt, 0); });
  const pace = pay3.filter((x) => x > 0).length ? pay3.reduce((a, b) => a + b, 0) / pay3.filter((x) => x > 0).length : 0;
  const yr = today.slice(0, 4), pens = LG.accts.filter((a) => a.kind === 'pension');
  const penY = LG.tx.filter((t) => t.type === 'move' && t.d.startsWith(yr) && pens.some((a) => a.id === t.to)).reduce((s, t) => s + t.amt, 0);
  const nw = netWorth(today), saveRate = ms.inc > 0 ? ms.mv / ms.inc : null;
  // 달력
  const y = +m.slice(0, 4), mo = +m.slice(5, 7), first = new Date(Date.UTC(y, mo - 1, 1)), days = new Date(Date.UTC(y, mo, 0)).getUTCDate(), lead = first.getUTCDay();
  const byDay = {}; for (const t of LG.tx) if (monthOf(t.d) === m) { const k = +t.d.slice(8); (byDay[k] ||= { inc: 0, exp: 0, mv: 0 })[t.type === 'move' ? 'mv' : t.type] += t.amt; }
  const cells = []; for (let i = 0; i < lead; i++) cells.push('<div class="cd emp"></div>');
  for (let d = 1; d <= days; d++) {
    const ds = `${m}-${String(d).padStart(2, '0')}`, x = byDay[d], dow = (lead + d - 1) % 7;
    cells.push(`<button class="cd${ds === today ? ' today' : ''}${dow === 0 ? ' sun' : dow === 6 ? ' sat' : ''}" data-day="${ds}"><span class="dn">${d}</span>${x?.inc ? `<span class="num inc">+${fman(x.inc)}</span>` : ''}${x?.exp ? `<span class="num">−${fman(x.exp)}</span>` : ''}${x?.mv ? `<span class="num acc">→${fman(x.mv)}</span>` : ''}</button>`);
  }
  const catRows = Object.entries(ms.cats).sort((a, b) => b[1] - a[1]);
  const catMax = catRows[0]?.[1] || 1;
  const noBal = LG.accts.filter((a) => !acctBal(a).known);
  el.innerHTML = `<div class="pg"><h2 class="pt">자산 <small>가계부 · 계좌 잔액 · 비공개 저장소(${esc(cfg.repo)})의 ${LG_BR} 브랜치에 저장${ghOn() ? '' : ' — 지금은 이 기기에만'}</small></h2>
      <div class="tiles">
        <div class="tile"><small>순자산</small><b class="num ${cls(nw)}">${fman(nw)}</b><em>${noBal.length ? `잔액 안 넣은 계좌 ${noBal.length}개` : '자산 − 대출'}</em></div>
        <div class="tile"><small>마이너스통장 남은 돈</small><b class="num">${loans.length ? fman(loan) : '–'}</b><em>${loans.length ? `이번 달 ${loanMonthStart - loan > 0 ? '−' + fman(loanMonthStart - loan) : '변화 없음'}${pace > 0 && loan > 0 ? ` · 지금 속도면 약 ${Math.ceil(loan / pace)}개월` : ''}` : ''}</em>${loans.length && loan > 0 && pace > 0 ? `<div class="prog" style="margin-top:6px"><i style="width:${Math.min(100, (loanMonthStart - loan) / pace * 100).toFixed(0)}%"></i></div>` : ''}</div>
        <div class="tile"><small>${mo}월 수입 · 지출</small><b class="num"><span class="inc">+${fman(ms.inc)}</span> <span style="font-size:15px">−${fman(ms.exp)}</span></b><em>지난달 지출 ${fman(pms.exp)}${pms.exp ? ' (' + fpct(ms.exp / pms.exp - 1, 0) + ')' : ''}</em></div>
        <div class="tile"><small>${mo}월 저축·상환</small><b class="num acc">${fman(ms.mv)}</b><em>${saveRate == null ? '수입을 넣으면 비율이 나와요' : saveRate <= 1 ? `수입의 ${Math.round(saveRate * 100)}%` : '이번 달 수입보다 많아요 (월급 전이면 정상)'}</em></div>
        <div class="tile"><small>${yr}년 연금 납입 (세액공제)</small><b class="num">${fman(penY)} <em>/ 600만</em></b><div class="prog" style="margin-top:6px"><i style="width:${Math.min(100, penY / 6e6 * 100).toFixed(0)}%"></i></div><em>예상 환급 ${fman(Math.min(penY, 6e6) * cfg.taxRate)} (${(cfg.taxRate * 100).toFixed(1)}%) · 12/31 입금분까지</em></div>
      </div></div>
    <div class="pg"><div class="calhead"><button class="btn2" data-mm="-1">‹</button><h2 class="pt" style="margin:0">${y}년 ${mo}월</h2><button class="btn2" data-mm="1">›</button>${m !== today.slice(0, 7) ? '<button class="btn2" data-mm="0">이번 달</button>' : ''}<span class="grow"></span>
        <button class="btn2" id="addTx">+ 기록</button>${LG.fixed.length ? `<button class="btn2" id="fixApply" title="고정 항목을 이 달에 넣기">↻ ${mo}월 고정 항목 넣기</button>` : ''}<label class="btn2 file">⇣ 은행 내역 가져오기<input type="file" id="bankFile" accept=".csv,.xls,.xlsx,.txt" hidden></label></div>
      <div class="cal"><div class="cw">일</div><div class="cw">월</div><div class="cw">화</div><div class="cw">수</div><div class="cw">목</div><div class="cw">금</div><div class="cw">토</div>${cells.join('')}</div>
      <div class="legend"><span><b class="inc">+ 수입</b></span><span><b>− 지출</b></span><span><b class="acc">→ 저축·상환</b> (마통·적금·연금으로 옮긴 돈 — 지출 아님)</span></div></div>
    <div class="pg asplit"><div><h2 class="pt">${mo}월 지출 분류 <small>${fkrw(ms.exp)}원</small></h2>${catRows.length ? catRows.map(([c, v]) => `<div class="cbar"><span>${esc(c)}</span><div><i style="width:${(v / catMax * 100).toFixed(1)}%"></i></div><span class="num">${fman(v)}</span></div>`).join('') : '<div class="empty">이 달 지출 기록이 없어요</div>'}</div>
      <div><h2 class="pt">매달 고정 항목 <small>월급 · 적금 · 연금 · 고정비</small><button class="btn2 sm" id="addFix" style="margin-left:auto">+ 넣기</button></h2>${LG.fixed.length ? LG.fixed.slice().sort((a, b) => a.day - b.day).map((f) => { const a = LG.accts.find((x) => x.id === f.to); return `<button class="fxrow" data-fx="${f.id}"><span class="num mute">${f.day}일</span><span>${esc(f.type === 'move' ? (a ? a.name : '이체') : f.cat)}${f.memo ? ` <span class="mute">${esc(f.memo)}</span>` : ''}</span><span class="num ${f.type === 'inc' ? 'inc' : f.type === 'move' ? 'acc' : ''}">${f.type === 'inc' ? '+' : f.type === 'move' ? '→' : '−'}${fman(f.amt)}</span></button>`; }).join('') : '<div class="note">예: 25일 월급 · 26일 적금 10만 · 26일 연금저축 10만 · 마통 상환</div>'}</div></div>
    <div class="pg"><h2 class="pt">계좌 잔액 <small>잔액은 직접 넣고, 그 뒤 '저축·상환' 기록만큼 자동으로 움직여요</small><button class="btn2 sm" id="addAcct" style="margin-left:auto">+ 계좌</button></h2>
      <div class="tbody" style="padding:0"><table class="t"><thead><tr><th class="l">계좌</th><th class="l">종류</th><th>잔액</th><th class="l">직접 넣은 날</th><th>이번 달 변화</th><th></th></tr></thead><tbody>${LG.accts.map((a) => { const b = acctBal(a), s = acctBal(a, `${m}-00`); const ch = b.v - s.v;
        return `<tr><td class="l"><b>${esc(a.name)}</b></td><td class="l mute">${AKIND[a.kind]}</td><td class="num">${b.known ? (a.kind === 'loan' ? '<span class="dn">−</span>' : '') + fkrw(b.v) : '<span class="mute">안 넣음</span>'}</td><td class="l num mute">${b.d || '–'}</td><td class="num">${b.known && s.known && ch ? `<span class="${(a.kind === 'loan' ? -ch : ch) > 0 ? 'inc' : ''}">${ch > 0 ? '+' : '−'}${fman(Math.abs(ch))}</span>` : '–'}</td><td><button class="btn2 sm" data-bal="${a.id}">${b.known ? '잔액 갱신' : '잔액 넣기'}</button></td></tr>`; }).join('')}</tbody></table></div>
      <div id="assetChart"></div><div class="legend"><span><i style="background:var(--accent)"></i>순자산</span><span><i style="background:var(--dn)"></i>마통 남은 돈</span><span class="mute">월말 기준 · 잔액을 넣은 달부터</span></div></div>
    <div class="pg"><details class="sec in"><summary>쓰는 법 · 은행 연결</summary><div class="note md" style="max-width:none">
      <p><b>하루 기록</b> — 달력의 날짜를 누르거나 '+ 기록'. 지출 · 수입 · 저축·상환 중 하나로 넣어요. 마통 상환이나 적금·연금 납입은 '저축·상환' 으로 넣어야 지출로 세지 않고 그 계좌 잔액이 움직여요.</p>
      <p><b>은행 내역</b> — 하나은행 앱·인터넷뱅킹의 '거래내역 조회 → 엑셀(또는 CSV) 저장' 파일을 '은행 내역 가져오기' 로 넣으면 한 번에 들어가요. 같은 거래는 두 번 들어가지 않아요. 개인이 자기 계좌를 프로그램으로 바로 읽는 은행 API 는 사업자용(오픈뱅킹·마이데이터)이라 쓸 수 없어서, 한 달에 한 번 파일로 가져오는 방식이에요.</p>
      <p><b>저장</b> — 이 기록은 공개 페이지(이 사이트)가 아니라 비공개 저장소 ${esc(cfg.repo)} 의 ${LG_BR} 브랜치에만 저장돼요. 토큰은 이 기기 브라우저에만 있어요.</p>
      <p><b>세액공제율</b> — 총급여 5,500만원 이하 16.5%, 초과 13.2%. 설정(⚙)에서 바꿀 수 있어요.</p></div></details></div>`;
  $$('[data-mm]', el).forEach((b) => b.onclick = () => { const k = +b.dataset.mm; if (!k) ui.month = null; else { const d = new Date(Date.UTC(y, mo - 1 + k, 1)); ui.month = d.toISOString().slice(0, 7); } pageAsset(el); });
  $$('[data-day]', el).forEach((b) => b.onclick = () => dayModal(b.dataset.day));
  $$('[data-bal]', el).forEach((b) => b.onclick = () => editBal(b.dataset.bal));
  $$('[data-fx]', el).forEach((b) => b.onclick = () => editFixed(b.dataset.fx));
  $('#addTx').onclick = () => editTx(null, m === today.slice(0, 7) ? today : `${m}-01`);
  $('#addFix').onclick = () => editFixed(null);
  $('#fixApply') && ($('#fixApply').onclick = () => applyFixed(m));
  $('#bankFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importBank(f); };
  $('#addAcct').onclick = () => { const a = { id: uid(), name: '새 계좌', kind: 'saving', hist: [] }; LG.accts.push(a); lgSave('자산: 계좌'); editBal(a.id); };
  // 순자산 · 마통 그래프 (월말)
  const firstD = LG.accts.flatMap((a) => (a.hist || []).map((h) => h.d)).sort()[0];
  if (LC && firstD) {
    const pts = []; let d = new Date(Date.UTC(+firstD.slice(0, 4), +firstD.slice(5, 7) - 1, 1));
    while (true) { const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10), e2 = end > today ? today : end; pts.push({ d: e2, nw: netWorth(e2), loan: loans.reduce((s, a) => s + acctBal(a, e2).v, 0) }); if (end >= today) break; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); }
    assetChart = LC.createChart($('#assetChart'), { autoSize: true, layout: { background: { type: 'solid', color: cssv('--panel') }, textColor: cssv('--mute'), fontFamily: cssv('--num'), fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: cssv('--line') } }, rightPriceScale: { borderColor: cssv('--line') }, timeScale: { borderColor: cssv('--line') }, localization: { locale: 'ko-KR', priceFormatter: (v) => fman(v) } });
    const T = (s) => Date.parse(s) / 1000;
    assetChart.addSeries(LC.LineSeries, { color: cssv('--accent'), lineWidth: 2, priceLineVisible: false, title: '순자산' }).setData(pts.map((p) => ({ time: T(p.d), value: p.nw })));
    if (loans.length) assetChart.addSeries(LC.LineSeries, { color: cssv('--dn'), lineWidth: 2, priceLineVisible: false, title: '마통' }).setData(pts.map((p) => ({ time: T(p.d), value: p.loan })));
    assetChart.timeScale().fitContent();
  } else { const c = $('#assetChart'); c.style.height = 'auto'; c.innerHTML = '<div class="empty">계좌 잔액을 한 번 넣으면 순자산·마통 그래프가 생겨요.</div>'; }
}

// ───────────────────────────── 검증 지도 (공개 research.json)
const LAB_ORDER = ['run', 'keep', 'hold', 'no'];
function pageLab(el) {
  if (!LAB) { el.innerHTML = '<div class="pg"><div class="empty">불러오는 중…</div></div>'; return; }
  const q = (ui.labQ || '').trim().toLowerCase(), f = ui.labV || 'all';
  const hit = (x) => !q || [x.name, x.why, x.cat, x.how, x.rule].some((t) => t && String(t).toLowerCase().includes(q));
  const body = (x) => (x.how || x.rule)
    ? `${x.how ? `<p class="lr"><em>전략</em><span>${esc(x.how)}</span></p>` : ''}${x.rule ? `<p class="lr"><em>조건</em><span>${esc(x.rule)}</span></p>` : ''}<p class="lr"><em>결과</em><span>${esc(x.why)}</span></p>`
    : `<p>${esc(x.why)}</p>`;
  const items = LAB.items.filter(hit);
  const cnt = (v) => items.filter((x) => x.v === v).length;
  const seg = [['all', '전체', items.length], ...LAB_ORDER.map((v) => [v, LAB.verdicts[v], cnt(v)])]
    .map(([k, t, n]) => `<button data-labv="${k}" class="${f === k ? 'on' : ''}">${t} <span class="num mute">${n}</span></button>`).join('');
  const sec = (v) => {
    const xs = items.filter((x) => x.v === v);
    if (!xs.length || (f !== 'all' && f !== v)) return '';
    return `<section class="labsec lv-${v}"><h3>${LAB.verdicts[v]}</h3><ul>${xs.map((x) => `<li><span class="tag sm">${esc(x.cat)}</span><div><b>${esc(x.name)}</b>${body(x)}</div><time class="num mute">${esc(String(x.date).slice(5))}</time></li>`).join('')}</ul></section>`;
  };
  el.innerHTML = `<div class="pg"><h2 class="pt">검증 지도 <small>${LAB.items.length}개 · ${esc(LAB.updated)}</small></h2>
    <div class="labbar"><input id="labQ" type="search" placeholder="찾기 — 예: 엘리어트, RSI, 숏" value="${esc(ui.labQ || '')}"><div class="seg">${seg}</div></div>
    ${LAB_ORDER.map(sec).join('') || '<div class="empty">맞는 항목이 없어요.</div>'}</div>`;
  const inp = $('#labQ');
  inp.oninput = () => { ui.labQ = inp.value; const p = inp.selectionStart; pageLab(el); const n = $('#labQ'); n.focus(); n.setSelectionRange(p, p); };
  $$('[data-labv]', el).forEach((b) => b.onclick = () => { ui.labV = b.dataset.labv; pageLab(el); });
}

// ───────────────────────────── 설정
function setPanel(body) {
  body.innerHTML = `<div class="set">
    <section><h3>GitHub 연결 (봇 기록 · 시황 · 가계부)</h3>
      <div class="lbl">저장소 주인 (GitHub 아이디)</div><div class="field"><input id="sOwner" value="${esc(cfg.owner)}" style="text-align:left" autocomplete="off"></div>
      <div class="row"><div style="flex:2"><div class="lbl">저장소 (비공개)</div><div class="field"><input id="sRepo" value="${esc(cfg.repo)}" style="text-align:left"></div></div><div style="flex:1"><div class="lbl">브랜치</div><div class="field"><input id="sBranch" value="${esc(cfg.branch)}" style="text-align:left"></div></div></div>
      <div class="lbl">토큰 (Fine-grained · 이 저장소만 · Contents 읽기·쓰기)</div><div class="field"><input id="sToken" type="password" value="${esc(cfg.token)}" style="text-align:left" autocomplete="off"></div>
      <div class="note">토큰은 이 기기의 브라우저에만 저장돼요. 공용 PC 에서는 넣지 마세요.</div>
      <div class="row"><button class="btn2" id="sSave">저장하고 연결</button><span class="note" id="sMsg"></span></div></section>
    <section><h3>화면</h3>
      <div class="lbl">테마</div><div class="seg" id="sTheme">${[['system', '시스템'], ['light', '밝게'], ['dark', '어둡게']].map(([k, v]) => `<button data-th="${k}" class="${cfg.theme === k ? 'on' : ''}">${v}</button>`).join('')}</div></section>
    <section><h3>자산</h3>
      <div class="lbl">연금 세액공제율 (작년 총급여 5,500만원 이하 16.5% · 초과 13.2%)</div><div class="seg" id="sTax">${[[0.165, '16.5%'], [0.132, '13.2%']].map(([k, v]) => `<button data-tax="${k}" class="${cfg.taxRate === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div class="lbl">분류 (쉼표로 구분)</div><div class="lbl">지출</div><textarea id="sCatE">${esc((LG?.cats.exp || DEF_CATS.exp).join(', '))}</textarea><div class="lbl">수입</div><textarea id="sCatI">${esc((LG?.cats.inc || DEF_CATS.inc).join(', '))}</textarea>
      <div class="row"><button class="btn2" id="sCatSave">분류 저장</button><button class="btn2" id="sLgExport">가계부 내려받기 (JSON)</button></div></section>
    <section><h3>연결 점검</h3><button class="btn2" id="sDiag">점검</button><div id="diag" class="note num"></div></section></div>`;
  $('#sSave').onclick = async () => {
    Object.assign(cfg, { owner: $('#sOwner').value.trim(), repo: $('#sRepo').value.trim(), branch: $('#sBranch').value.trim() || 'main', token: $('#sToken').value.trim() });
    saveCfg(); $('#sMsg').textContent = '확인 중…';
    try { const r = await gh(''); $('#sMsg').textContent = r.ok ? '연결됨' : `실패 (${r.status}) — 아이디·저장소·토큰 권한 확인`; if (r.ok) { await Promise.all([loadShared(), lgPull()]); renderPage(); } }
    catch (e) { $('#sMsg').textContent = '실패: ' + e.message; }
  };
  $$('#sTheme button').forEach((b) => b.onclick = () => { cfg.theme = b.dataset.th; saveCfg(); applyTheme(); setPanel(body); renderPage(); });
  $$('#sTax button').forEach((b) => b.onclick = () => { cfg.taxRate = +b.dataset.tax; saveCfg(); setPanel(body); renderPage(); });
  $('#sCatSave').onclick = () => { if (!LG) return; const sp = (s) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))]; LG.cats = { exp: sp($('#sCatE').value), inc: sp($('#sCatI').value) }; lgSave('가계부: 분류'); toast('분류를 저장했어요'); renderPage(); };
  $('#sLgExport').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(LG, null, 1)], { type: 'application/json' })); a.download = `ledger-${kday()}.json`; a.click(); };
  $('#sDiag').onclick = async () => {
    const out = [], ok = (b) => b ? '✔' : '✘';
    out.push(`${ok(ghOn() && (await gh('').then((r) => r.ok).catch(() => false)))} GitHub 저장소 ${esc(cfg.owner)}/${esc(cfg.repo)}`);
    out.push(`${ok(ghOn() && (await ghApi(`git/ref/heads/${LG_BR}`).then((r) => r.ok).catch(() => false)))} 가계부 브랜치 ${LG_BR} ${lgDirty ? '(올리지 못한 변경 있음)' : ''}`);
    out.push(`${ok(!!BOT)} 봇 기록 · ${ok(!!MACRO)} 세계 시장 지표 · ${ok(!!MKT)} 코인 숫자 · ${ok(!!CL)} Claude 계좌`);
    $('#diag').innerHTML = out.join('<br>');
  };
}

// ───────────────────────────── 페이지 (자동매매 · 시황 · 자산 · 검증)
const PAGES = ['auto', 'mkt', 'asset', 'lab'];
const OLD = { trade: 'auto', bot: 'auto', perf: 'auto' };
function setPage(p) {
  p = OLD[p] || p;
  if (!PAGES.includes(p)) p = 'auto';
  ui.page = p;
  for (const k of PAGES) $('#pg-' + k).hidden = k !== p;
  if (p === 'mkt' && BRIEFS.length) { cfg.seenBrief = Math.max(...BRIEFS.map((x) => x.t)); saveCfg(); }
  renderNav(); renderPage(); window.scrollTo({ top: 0 });
}
function renderNav() {
  const nb = BRIEFS.filter((x) => x.kind !== 'review' && x.t > (cfg.seenBrief || 0)).length;
  const lab = { auto: '자동매매', mkt: '시황', asset: '자산', lab: '검증' }, cnt = { mkt: ui.page === 'mkt' ? 0 : nb };
  $$('#pnav button').forEach((b) => { const k = b.dataset.page; b.classList.toggle('on', k === ui.page); b.innerHTML = lab[k] + (cnt[k] ? `<span class="badge" title="새 글">${cnt[k]}</span>` : ''); });
}
function renderTop() {
  const x0 = BOT?.rows?.[0]?.last;
  $('#btcF').innerHTML = x0 ? (x0.btc_filter_4h === 'True' ? '<span class="up">켜짐</span>' : '<span class="dn">꺼짐</span>') : MKT?.btc_filter ? (MKT.btc_filter.on ? '<span class="up">켜짐</span>' : '<span class="dn">꺼짐</span>') : '–';
}
function renderPage() {
  if (ui.page === 'auto') pageAuto($('#pg-auto'));
  else if (ui.page === 'mkt') pageMkt($('#pg-mkt'));
  else if (ui.page === 'asset') pageAsset($('#pg-asset'));
  else if (ui.page === 'lab') pageLab($('#pg-lab'));
}
function applyTheme() { if (cfg.theme === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = cfg.theme; }
function bind() {
  const openSet = () => { $('#setDrawer').hidden = false; setPanel($('#setBody')); $('#setClose').focus(); };
  const closeSet = () => { $('#setDrawer').hidden = true; };
  $('#gearBtn').onclick = openSet; $('#setClose').onclick = closeSet;
  $('#setDrawer').addEventListener('pointerdown', (e) => { if (e.target.id === 'setDrawer') closeSet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSet(); });
  $$('#pnav button').forEach((b) => b.onclick = () => { const p = b.dataset.page; if (p === ui.page) return; history.pushState(null, '', '#' + p); setPage(p); });
  window.addEventListener('popstate', () => setPage(location.hash.slice(1) || 'auto'));
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (cfg.theme === 'system') renderPage(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ghOn()) { loadShared(); if (!lgDirty && ui.page === 'asset') lgPull().then(() => ui.page === 'asset' && renderPage()); } });
}
async function loadStatic() {
  const get = (f) => fetch(f, { cache: 'no-cache' }).then((r) => r.ok ? r.json() : null).catch(() => null);
  const [b, l] = await Promise.all([get('bands.json'), get('research.json')]);
  if (b) BANDS = b;
  if (l) LAB = l;
  if (ui.page === 'auto' || ui.page === 'lab') renderPage();
}
async function start() {
  applyTheme(); bind();
  setPage(location.hash.slice(1) || 'auto');
  setSync(ghOn() ? 'wait' : '', ghOn() ? '저장소 확인 중' : '⚙ 설정에서 GitHub 연결');
  if (!ghOn()) setTimeout(() => toast('봇 기록·시황·가계부를 보려면 오른쪽 위 ⚙ 설정에서 GitHub 를 연결하세요', 7000), 1200);
  loadStatic(); loadShared();
  await lgPull(); if (ui.page === 'asset') renderPage();
  setInterval(loadShared, 5 * 60000);
}
start();
