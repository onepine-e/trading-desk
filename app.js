/* Alpha Desk v3.3 — 옛 이름 '트레이딩 데스크'. 시황 · 자동매매(코인|주식) · 자산(월 1회) · 검증(코인|주식). 정적 데이터는 data/, 기록은 비공개 tsb7-paper 에서 읽음. engine.js = Claude 계좌 통계 */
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
const cfg = Object.assign({ owner: '', repo: 'tsb7-paper', branch: 'main', token: '', theme: 'system', hideLines: [], macroRange: 90, autoMkt: 'coin', labMkt: 'coin' }, LS.get('desk.cfg', {}));
const saveCfg = () => LS.set('desk.cfg', cfg);

let CL = null, BRIEFS = [], BRIEF_TXT = {}, BOT = null, MKT = null, MACRO = null, NEWS = null;
let SHARED = { live: false, t: 0 };
let BANDS = null, LAB = null, LEARN = null;
(() => { const c = LS.get('desk.shared', null); if (!c || c.v !== 3) return;
  ({ CL = null, BRIEFS = [], BOT = null, MKT = null, MACRO = null, NEWS = null } = c); SHARED.t = c.t || 0; })();
const ui = { page: 'home', brief: null, sig: '', labQ: '', labV: 'all', ncat: '증시', nmore: false, lo: 0 };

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
    root.innerHTML = `<div class="modal"><div><button class="mx" aria-label="닫기" title="닫기 (Esc)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>${html}${buttons.length ? `<div class="row" style="justify-content:flex-end">${buttons.map((b, i) => `<button class="btn2 ${b.cls || ''}" data-i="${i}">${b.label}</button>`).join('')}</div>` : ''}</div></div>`;
    const close = (v) => { root.innerHTML = ''; res(v); };
    $$('button[data-i]', root).forEach((b) => b.onclick = () => { const i = +b.dataset.i; const v = buttons[i].value?.(root); if (v === false) return; close(v ?? buttons[i].ret); });
    $('.modal', root).onclick = (e) => { if (e.target.classList.contains('modal')) close(null); };
    $('.mx', root).onclick = () => close(null);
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


// ───────────────────────────── 공유 기록 (봇 · Claude 계좌 · 시장 지표 · 뉴스)
async function loadShared() {
  if (!ghOn()) return;
  const keep = Symbol('keep');
  const j = (p) => ghJSON(p).then((x) => x.data).catch(() => keep);
  const [cl, br, mk, mc, nw, bot] = await Promise.all([
    j('desk/claude/state.json'), j('desk/briefings/index.json'), j('desk/market.json'), j('desk/macro.json'), j('desk/news.json'), loadBot().catch(() => keep)]);
  if (cl !== keep) CL = cl;
  if (br !== keep) BRIEFS = br || [];
  if (mk !== keep) MKT = mk;
  if (mc !== keep) { MACRO = mc; reapplyLive(); }
  if (nw !== keep) NEWS = nw;
  if (bot !== keep) BOT = bot;
  const fails = [cl, br, mk, mc, nw, bot].filter((x) => x === keep).length;
  SHARED = { live: true, t: now() };
  LS.set('desk.shared', { v: 3, t: SHARED.t, CL, BRIEFS, BOT, MKT, MACRO, NEWS });
  if (!lgDirty && !lgSaving) setSync(fails > 3 ? 'bad' : 'ok', fails > 3 ? '읽기 실패 — 토큰 확인' : `${ftime(SHARED.t).slice(6)} 최신`);
  renderNav();
  const sig = [MKT?.t, MACRO?.t, NEWS?.t, BRIEFS.length, CL?.updated, BOT?.rows.map((r) => r.last.time_kst).join(), SHARED.live].join('|');
  if (ui.page !== 'asset' && sig !== ui.sig && !$('#modalRoot .modal')) renderPage();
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

// ───────────────────────────── 오늘 (첫 화면): 시장 분위기 · 핵심 지표 · 뉴스 · 주요 종목 · 경제 공부 · 브리핑
const needGH = (el, what) => { el.innerHTML = `<div class="pg"><div class="empty">${what}은(는) 비공개 GitHub 저장소에서 읽어요.<br>오른쪽 위 ⚙ 설정에서 GitHub 를 연결해 주세요.</div></div>`; };
const KIND = { morning: '아침', evening: '저녁', review: '주간' };
const moodCls = (m) => m === '강세' ? 'up' : m === '약세' ? 'dn' : 'acc';
const fmtM = (x, it) => x == null || !isFinite(x) ? '–' : it.unit === '%' ? x.toFixed(2) + '%' : (it.unit === '$' ? '$' : '') + x.toLocaleString('en-US', { minimumFractionDigits: it.dec, maximumFractionDigits: it.dec }) + (it.unit === '원' || it.unit === '엔' ? it.unit : '');
const M = (k) => MACRO?.items?.find((x) => x.k === k);
// 지표 설명 (v3.2 전문판) — [정의 · 움직이는 요인 · 읽는 법]
const INFO = {
  spx: ['미국 대형주 500종목의 유동주식 시가총액 가중 지수. 미국 상장 주식 시가총액의 약 80%.', '주가 = 이익(EPS) × 밸류에이션(PER). 단기는 금리·위험 프리미엄이 PER 을, 몇 분기 단위로는 실적 전망이 EPS 를 움직여요. 상위 10종목 비중이 커서 빅테크 실적 민감도가 높아요.', '장기 추세는 200일선 위·아래로, 위험은 20일 실현 변동성과 VIX 를 같이 봐요. 고점 대비 −10% 조정 · −20% 약세장. 아래 역사 기준표는 1950년 이후 같은 위치에서의 이후 수익이에요.'],
  ndx: ['나스닥 상장 비금융 대형 100종목의 수정 시가총액 가중 지수 (기술·커뮤니케이션·경기소비재 중심).', 'AI·반도체 투자 사이클, 메가캡 실적, 실질금리(장기 성장주의 할인율).', 'S&P500 대비 베타 약 1.2. 실질금리가 빠르게 오르는 구간에 상대적으로 약해요. 비트코인과 60일 상관도 같이 보세요.'],
  dji: ['미국 우량 30종목의 가격 가중 지수 — 시가총액이 아니라 주가가 높은 종목 비중이 커요.', '산업재·금융·헬스케어 비중이 높아요.', 'S&P500·나스닥과 벌어지면 업종 순환(기술주 ↔ 경기·가치주) 신호로 봐요.'],
  sox: ['필라델피아 반도체 지수 — 미국 상장 반도체 30종목 (설계·장비·파운드리·메모리).', '반도체 재고 사이클, 클라우드 기업 설비투자(capex) 전망, 메모리 가격, 수출 규제.', '시장 대비 베타 1.5 안팎의 고변동 업종. 삼성전자·SK하이닉스의 다음 날 방향을 미리 보여주는 지표로 많이 써요.'],
  vix: ['S&P500 옵션(만기 23~37일) 가격에서 역산한 앞으로 30일 기대 변동성 (연율, %). CBOE 산출.', '헤지 수요(옵션 매수), 최근 실현 변동성, 예정된 이벤트(FOMC·CPI·실적). 평균으로 돌아가려는 힘이 강해요.', 'VIX ÷ √252 ≈ 하루 기대 변동폭. 보통 실현 변동성보다 높아요(변동성 위험 프리미엄 — 보험료). VIX ÷ VIX3M 이 1을 넘으면(역전) 단기 스트레스. 역사적으로 VIX 가 높을 때 이후 수익은 오히려 높았지만, 3개월 안 −10% 하락 확률도 같이 커졌어요.'],
  vix3m: ['S&P500 옵션으로 계산한 앞으로 3개월 기대 변동성.', 'VIX 보다 덜 출렁이고 장기 불안을 반영해요.', 'VIX ÷ VIX3M 0.9 아래 = 평온한 콘탱고, 1 위 = 단기 공포가 장기보다 큰 역전 상태.'],
  move: ['ICE BofA MOVE — 미국 국채 옵션의 1개월 기대 변동성 (bp). "채권 시장의 VIX".', '연준 금리 경로 불확실성, 재정적자·국채 공급, 인플레이션 지표 서프라이즈.', '80 아래 평온 · 100~120 긴장 · 140 위 위기 (2008·2020·2023 SVB). 주식 VIX 보다 먼저 오르는 경우가 있어요.'],
  hyief: ['하이일드 회사채 ETF(HYG) ÷ 7~10년 국채 ETF(IEF) 가격 비율 — 신용 위험 선호를 보는 대용 지표. (HY 스프레드 원자료가 GitHub 에서 막혀 2026-12 대체)', '투기등급 회사의 부도 위험, 경기 전망, 신용 시장 자금 흐름. 하이일드가 국채보다 약하면 비율이 떨어져요.', '비율 하락 = 하이일드 스프레드 확대와 같은 방향. 한 달 −2% 넘게 떨어지면 경고, 200일선 아래로 내려가면 신용 쪽 위험 회피. 주가보다 신용이 먼저 나빠지는 경우가 많아요.'],
  us3m: ['미 국채 3개월물 금리 — 앞으로 3개월 동안의 기준금리 기대를 가장 직접 반영.', '연준 회의 결과·발언, 단기 자금 수요, 국채 발행량.', '3개월 금리 − 연방기금 실효금리 ≈ 시장이 3개월 안에 반영한 금리 변화 (25bp = 1회). 10년 − 3개월이 마이너스(역전)면 뉴욕 연준이 쓰는 경기침체 신호.'],
  effr: ['연방기금 실효금리(EFFR) — 은행끼리 하룻밤 빌려주는 실제 평균 금리. 연준 목표 범위 안에서 움직여요 (뉴욕 연준 발표, 하루 늦음).', 'FOMC 결정 (6주마다), 지급준비금 이자율·역레포 금리.', '연준 정책금리 그 자체. 2년·3개월 금리와의 차이가 "시장이 연준보다 앞서 가는 정도"예요.'],
  us10y: ['미 국채 10년물 만기 수익률. 명목 금리 ≈ 실질 금리(TIPS) + 기대 인플레이션(BEI).', '연준 정책 경로 기대 + 기간 프리미엄(장기 보유 대가) + 인플레이션 기대.', '모든 위험자산 할인율의 기준. 한 달 ±0.25%p 넘는 이동이 의미 있는 크기예요. 오르는 이유가 실질 금리면 성장주·코인에 더 부담, 기대 인플레이션이면 실물자산(원자재)에 상대적으로 유리.'],
  us2y: ['미 국채 2년물 — 앞으로 2년 동안의 기준금리 기대를 가장 잘 반영하는 금리.', '연준 발언·고용·물가 지표에 가장 민감해요.', '2년 금리가 기준금리보다 낮으면 시장이 인하를 가격에 넣은 상태. 10년 − 2년(2s10s)이 마이너스(역전)면 역사적으로 1~2년 뒤 침체가 많았고, 역전이 풀리며 가팔라지는 구간에서 침체가 시작된 경우가 많아요 (시점 오차 큼).'],
  real10: ['10년 물가연동국채(TIPS) 수익률 — 인플레이션을 뺀 실질 금리 (CNBC US10YTIP).', '연준 긴축 강도, 성장 기대.', '금·성장주·코인의 진짜 할인율. 2% 위는 2008년 이후 고점권(긴축적 여건).'],
  be10: ['10년 명목 국채 − TIPS = 시장이 예상하는 앞으로 10년 평균 인플레이션 (CNBC 두 금리로 계산).', '유가, 물가 지표, 연준 신뢰도.', '2% 근처면 기대가 고정된 상태 · 2.5% 위는 인플레이션 우려 · 1.5% 아래는 디플레이션·침체 우려.'],
  dxy: ['달러 대비 6개 통화 가중 지수 (유로 57.6% · 엔 13.6% · 파운드 11.9% · 캐나다달러 9.1% · 크로나 4.2% · 스위스프랑 3.6%).', '미국과 다른 나라의 금리 차, 위험 회피 수요(달러 = 안전자산), 미국 경기 상대 강도.', '달러 강세 = 세계 금융 여건이 조여짐 (신흥국·원자재·코인 부담). 3개월 +5% 넘으면 강한 긴축 신호.'],
  usdkrw: ['달러/원 환율 (1달러 = 몇 원).', '한미 금리 차, 외국인 주식 순매매, 반도체 수출 경기, 세계 달러 흐름.', '코스피 외국인 수급과 반대로 움직이는 경향. 원화 약세 구간에는 국내 상장 미국 ETF 손실이 환율로 완충돼요 (우리 검증: TIGER 나스닥100 낙폭 −31% vs 달러 QQQ −35%).'],
  usdjpy: ['달러/엔 환율.', '미일 금리 차, 일본은행(BOJ) 정책.', '엔은 대표적인 펀딩 통화 — 엔이 1주에 3% 넘게 급강세면 엔 캐리 청산으로 세계 위험자산이 같이 빠질 수 있어요 (2024년 8월).'],
  gold: ['금 선물 (COMEX, 트로이온스당 달러).', '실질 금리(반대 방향), 달러, 중앙은행 매입, 지정학 위험.', '실질 금리와의 반대 관계가 2022년 이후 약해졌어요(중앙은행 매수). 주식과 상관이 낮아 분산 수단으로 써요.'],
  wti: ['WTI 원유 선물 (배럴당 달러).', 'OPEC+ 공급 정책, 미국 재고, 중국 수요, 중동 지정학.', '유가 급등 → 기대 인플레이션 ↑ → 금리 인하 지연. 에너지 업종과 같이 움직여요.'],
  kospi: ['유가증권시장 전 종목 시가총액 가중 지수.', '반도체 업황(삼성전자·SK하이닉스 비중 큼), 원/달러, 외국인 수급, 중국 경기.', '업종 쏠림이 커서 반도체 사이클 영향이 커요. 아래 역사 기준표는 1991년 이후 고점 대비 위치별 이후 수익이에요.'],
  kosdaq: ['코스닥 시가총액 가중 지수 — 바이오·2차전지·IT 부품 중심.', '개인 수급, 테마 쏠림, 금리.', '코스피 대비 베타 1.2~1.5. 개인 비중이 높아 테마가 꺼질 때 낙폭이 커요.'],
  nikkei: ['닛케이 225 — 가격 가중 지수 (패스트리테일링·도쿄일렉트론 등 고가주 비중 큼).', '엔화(약세 = 수출주 이익 ↑), 반도체 장비주, 일본은행 정책.', '시가총액 가중인 TOPIX 와 벌어질 수 있어요.'],
  shcomp: ['상하이 종합 — 상하이 상장 전 종목 지수.', '중국 정부 부양책, 부동산, 위안화.', '세계 증시와 상관이 낮은 편. 원자재·한국 수출주 심리에 영향.'],
  btc: ['비트코인 / 테더 (바이낸스 현물).', '세계 유동성·실질 금리, 현물 ETF 자금 흐름, 무기한 선물 레버리지(펀딩비·미결제약정).', '연 변동성 50~80%. 나스닥과 60일 상관 0.3~0.6 이 흔해요. 우리 TSB7 은 BTC 50일선 위에서만 매수. 펀딩비가 크게 + 면 롱 과열, − 면 숏 과열이에요.'],
  eth: ['이더리움 / 테더 (바이낸스 현물).', '비트코인 방향 + 이더리움 생태계 활동·ETF 흐름.', '비트코인보다 베타가 커요 (보통 1.2~1.5배).'],
  aapl: ['매출 약 절반이 아이폰, 고마진 서비스(앱스토어·구독)가 이익 성장의 축.', '아이폰 교체 주기, 중국 수요, 앱스토어 규제.', ''], msft: ['클라우드(애저)·오피스·윈도우·AI(코파일럿).', '애저 성장률이 핵심 — AI 인프라 설비투자와 수익화 속도.', ''],
  nvda: ['매출 대부분이 데이터센터 GPU·네트워킹. AI 학습·추론 인프라의 사실상 표준.', '클라우드 4사 설비투자 가이던스, TSMC 첨단 패키징(CoWoS) 공급, 대중국 수출 규제.', ''],
  googl: ['검색 광고 · 유튜브 · 구글 클라우드.', 'AI 검색 전환이 검색 광고에 주는 영향, 클라우드 성장, 반독점 소송.', ''], amzn: ['영업이익 대부분이 AWS(클라우드). 리테일은 마진 개선 중.', 'AWS 성장률, 리테일 마진, AI 설비투자.', ''],
  meta: ['페이스북·인스타그램 광고가 매출 대부분.', '광고 단가·효율 vs AI 설비투자 부담.', ''], tsla: ['전기차 + 에너지 저장 + 자율주행 기대.', '차량 마진·인도량, 로보택시·자율주행 기대가 밸류에이션 대부분.', ''],
  avgo: ['맞춤형 AI 칩(ASIC)·네트워킹 반도체 + VMware 소프트웨어.', '클라우드 기업 맞춤 칩 수주.', ''], tsm: ['세계 최대 반도체 위탁생산 (첨단 3nm·2nm 점유).', 'AI 칩 수요, 첨단 패키징, 대만 지정학 위험.', ''],
  sec: ['메모리(D램·낸드) + 파운드리 + 스마트폰·가전.', '메모리 가격 사이클, HBM 경쟁력, 파운드리 수율.', ''], skh: ['메모리 전문, HBM(AI 가속기용 고대역 메모리) 선두.', 'AI 메모리 수요, D램 가격 사이클.', ''],
};
// ───────────────────────────── 전문 분석 (v3.2): 백분위 · z-점수 · 실현 변동성 · 상관 · 역사 기준표 · 레짐
let REG = null;
const dk = (t) => Math.floor(t / 86400);
const meanOf = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const sdOf = (a) => { const m = meanOf(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1)); };
const pctOf = (arr, x) => arr.length ? arr.filter((v) => v <= x).length / arr.length : null;
function qPct(q, x) {           // 장기 분위수표(101칸) → 백분위
  if (!q || x == null) return null;
  if (x <= q[0]) return 0; if (x >= q[100]) return 1;
  for (let i = 1; i <= 100; i++) if (x <= q[i]) return (i - 1 + (x - q[i - 1]) / ((q[i] - q[i - 1]) || 1)) / 100;
  return 1;
}
const lastN = (P, days) => { const t0 = P[P.length - 1][0] - days * 86400; return P.filter((p) => p[0] >= t0); };
function smaP(P, n) { if (!P || P.length < n) return null; let s = 0; for (let i = P.length - n; i < P.length; i++) s += P[i][1]; return s / n; }
function rvP(P, n, isRate) {      // 실현 변동성 (연율) — 금리는 bp
  if (!P || P.length < n + 1) return null;
  const r = []; for (let i = P.length - n; i < P.length; i++) r.push(isRate ? (P[i][1] - P[i - 1][1]) * 100 : Math.log(P[i][1] / P[i - 1][1]));
  return sdOf(r) * Math.sqrt(252);
}
function corrK(ka, kb, n = 60) {   // 두 지표 공통 거래일 기준 일간 수익 상관
  const A = M(ka)?.pts, B = M(kb)?.pts; if (!A || !B) return null;
  const mb = new Map(B.map((p) => [dk(p[0]), p[1]])), common = A.filter((p) => mb.has(dk(p[0]))).map((p) => [p[1], mb.get(dk(p[0]))]);
  if (common.length < n + 1) return null;
  const c = common.slice(-n - 1), ra = [], rb = [];
  for (let i = 1; i < c.length; i++) { ra.push(c[i][0] / c[i - 1][0] - 1); rb.push(c[i][1] / c[i - 1][1] - 1); }
  const ma = meanOf(ra), mb2 = meanOf(rb); let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < ra.length; i++) { sxy += (ra[i] - ma) * (rb[i] - mb2); sxx += (ra[i] - ma) ** 2; syy += (rb[i] - mb2) ** 2; }
  return sxy / Math.sqrt(sxx * syy || 1);
}
function proStat(it) {             // 공통 전문 지표
  const P = it.pts; if (!P || P.length < 30) return null;
  const isR = rate(it), last = P[P.length - 1][1], y1 = lastN(P, 365).map((p) => p[1]);
  const ma200 = smaP(P, 200), ma50 = smaP(P, 50);
  return { pct1y: pctOf(y1, last), pct2y: pctOf(P.map((p) => p[1]), last), z: (last - meanOf(y1)) / (sdOf(y1) || 1), ma200, ma50,
    d200: ma200 ? (isR ? last - ma200 : last / ma200 - 1) : null, d50: ma50 ? (isR ? last - ma50 : last / ma50 - 1) : null,
    rv20: rvP(P, 20, isR), rv60: rvP(P, 60, isR), hi2: Math.max(...P.map((p) => p[1])), isR };
}
const pctTxt = (p) => p == null ? '–' : `${Math.round(p * 100)}<small>번째 백분위</small>`;
const sgn = (x, d = 1, suf = '%') => x == null || !isFinite(x) ? '–' : `<span class="${cls(x)}">${x > 0 ? '+' : ''}${(suf === '%' ? x * 100 : x).toFixed(d)}${suf}</span>`;
const bp = (x) => x == null ? '–' : `<span class="${cls(x)}">${x > 0 ? '+' : ''}${Math.round(x * 100)}bp</span>`;
// 지표별 추가 줄: [이름, 값, 해석]
function proRows(k, it, s, p) {
  const R = [], last = s.last, q = (key) => REG?.dist?.[key];
  const corr = (kb, nm) => { const c = corrK(k, kb); if (c != null) R.push([`${nm}와 60일 상관`, `<b class="num">${c.toFixed(2)}</b>`, Math.abs(c) < 0.2 ? '거의 따로 움직임' : c > 0 ? (c > 0.6 ? '강하게 같이 움직임' : '같은 방향 경향') : (c < -0.6 ? '강하게 반대로 움직임' : '반대 방향 경향')]); };
  if (['spx', 'ndx', 'dji', 'sox', 'kospi', 'kosdaq', 'nikkei', 'shcomp', 'gold', 'wti', 'btc', 'eth', 'aapl', 'msft', 'nvda', 'googl', 'amzn', 'meta', 'tsla', 'avgo', 'tsm', 'sec', 'skh'].includes(k)) {
    if (p.d200 != null) R.push(['추세', `<b class="num">${p.d200 >= 0 ? '200일선 위' : '200일선 아래'}${p.ma50 && p.ma200 ? (p.ma50 > p.ma200 ? ' · 골든' : ' · 데드') : ''}</b>`, p.d200 >= 0 ? (p.ma50 > p.ma200 ? '장기 상승 추세 유지' : '200일선 위지만 50일선이 아직 아래 — 회복 초기') : (p.ma50 > p.ma200 ? '단기 이탈 — 50일선은 아직 위 (추세 훼손 초기)' : '장기 하락 추세 — 추세 추종 기준으로는 방어 구간')]);
    if (k === 'spx' && p.rv20 != null) { const lp = qPct(q('spx_rv20')?.q, p.rv20); if (lp != null) R.push(['실현 변동성 장기 위치', `<b class="num">${Math.round(lp * 100)}</b><small> 백분위 (1950~)</small>`, `20일 ${(p.rv20 * 100).toFixed(1)}% · 60일 ${p.rv60 != null ? (p.rv60 * 100).toFixed(1) + '%' : '–'}`]); }
    R.push(['2년 고점 대비', `<b class="num">${sgn(last / p.hi2 - 1)}</b>`, '']);
  }
  if (k === 'spx') corr('us10y', '10년 금리');
  if (k === 'ndx') { corr('btc', '비트코인'); corr('real10', '실질 금리'); }
  if (k === 'kospi') { corr('usdkrw', '원/달러'); corr('sox', '반도체(SOX)'); }
  if (k === 'sox') corr('skh', 'SK하이닉스');
  if (k === 'btc' || k === 'eth') { corr('ndx', '나스닥100'); corr('gold', '금'); }
  if (k === 'gold') { corr('real10', '실질 금리'); corr('dxy', '달러'); }
  if (k === 'vix') {
    R.push(['하루 기대 변동폭', `<b class="num">±${(last / Math.sqrt(252)).toFixed(2)}%</b>`, 'VIX ÷ √252 — S&P500 이 하루에 이 정도 (1표준편차) 움직일 거라는 가격']);
    const rv = rvP(M('spx')?.pts, 20); if (rv != null) R.push(['S&P500 20일 실현 변동성', `<b class="num">${(rv * 100).toFixed(1)}</b>`, `변동성 위험 프리미엄 (VIX − 실현) <b class="num">${(last - rv * 100).toFixed(1)}</b> — ${last - rv * 100 < 0 ? '실현이 더 큼: 옵션이 싸다 · 스트레스 진행 중' : last - rv * 100 > 6 ? '보험료가 비쌈: 불안이 실제 움직임보다 앞섬' : '보통'}`]);
    const v3 = M('vix3m'), s3 = v3 && mstat(v3);
    if (s3) { const ts = last / s3.last, lp = qPct(q('vix_term')?.q, ts); R.push(['기간 구조 VIX ÷ VIX3M', `<b class="num">${ts.toFixed(2)}</b>`, `${ts >= 1 ? '역전 — 단기 공포가 장기보다 큼' : ts < 0.9 ? '가파른 콘탱고 — 평온' : '완만한 콘탱고'}${lp != null ? ` · 2006년 이후 ${Math.round(lp * 100)}번째 백분위` : ''}`]); }
    const lp = qPct(q('vix')?.q, last); if (lp != null) R.push(['장기 백분위 (1990~)', `<b class="num">${Math.round(lp * 100)}</b>`, `1990년 이후 날의 ${Math.round(lp * 100)}% 가 지금보다 낮았어요`]);
  }
  if (k === 'vix3m') { const v = M('vix') && mstat(M('vix')); if (v) R.push(['VIX ÷ VIX3M', `<b class="num">${(v.last / last).toFixed(2)}</b>`, v.last / last >= 1 ? '역전' : '콘탱고']); }
  if (k === 'move') { const v = M('vix') && mstat(M('vix')); if (v) R.push(['MOVE ÷ VIX', `<b class="num">${(last / v.last).toFixed(1)}</b>`, '채권 불안이 주식 불안보다 상대적으로 큰지 — 평소 4~6']); }
  if (k === 'us10y' || k === 'us2y') {
    const a = mstat(M('us10y') || {}), b = mstat(M('us2y') || {});
    if (a && b) { const sp = a.last - b.last, P10 = M('us10y').pts, P2 = M('us2y').pts, m2 = new Map(P2.map((x) => [dk(x[0]), x[1]]));
      const hist = P10.filter((x) => m2.has(dk(x[0]))).map((x) => [x[0], x[1] - m2.get(dk(x[0]))]), y1 = lastN(hist, 365).map((x) => x[1]);
      R.push(['10년 − 2년 (2s10s)', `<b class="num ${sp < 0 ? 'dn' : ''}">${sp > 0 ? '+' : ''}${(sp * 100).toFixed(0)}bp</b>`, `${sp < 0 ? '역전 — 침체 선행 신호 구간' : '정상 (양수)'} · 1년 범위 ${(Math.min(...y1) * 100).toFixed(0)}~${(Math.max(...y1) * 100).toFixed(0)}bp`]); }
    R.push(['한 달 변화', `<b class="num">${bp(s.pp1m)}</b>`, Math.abs(s.pp1m) >= 0.25 ? '의미 있는 이동 (±25bp 이상)' : '보통 범위']);
    if (p.rv20 != null) R.push(['20일 금리 변동성', `<b class="num">${p.rv20.toFixed(0)}bp</b><small> 연율</small>`, '하루 금리 변화의 표준편차 × √252']);
    if (k === 'us10y') { const r = M('real10') && mstat(M('real10')), e = M('be10') && mstat(M('be10'));
      if (r && e) R.push(['분해: 실질 + 기대 인플레', `<b class="num">${r.last.toFixed(2)}% + ${e.last.toFixed(2)}%</b>`, `한 달: 실질 ${bp(r.pp1m)} · 기대 인플레 ${bp(e.pp1m)} — ${Math.abs(r.pp1m) > Math.abs(e.pp1m) ? '실질 금리가 주도 (성장주·코인에 더 부담)' : '인플레이션 기대가 주도'}`]);
      const lp = qPct(q('us10y')?.q, last); if (lp != null) R.push(['장기 백분위 (1962~)', `<b class="num">${Math.round(lp * 100)}</b>`, '']); }
  }
  if (k === 'real10' || k === 'be10' || k === 'us3m' || k === 'effr') { R.push(['한 달 변화', `<b class="num">${bp(s.pp1m)}</b>`, '']); }
  if (k === 'effr' && it.range) R.push(['연준 목표 범위', `<b class="num">${it.range[0]}~${it.range[1]}%</b>`, '실효금리는 보통 범위 하단 +10~15bp 근처']);
  if (k === 'us3m') { const e = M('effr'), t = M('us10y'); if (e) R.push(['3개월 − 실효금리', `<b class="num">${bp(last - e.pts[e.pts.length - 1][1])}</b>`, '3개월 안 금리 변화 기대 근사 (25bp = 1회)']); if (t) { const sp = (mstat(t)?.last ?? 0) - last; R.push(['10년 − 3개월', `<b class="num">${bp(sp)}</b>`, sp < 0 ? '역전 — 경기침체 경고 신호' : '정상 (우상향)']); } }
  if (k === 'hyief') { R.push(['한 달 변화', `<b class="num">${sgn(s.m1)}</b>`, s.m1 <= -0.02 ? '경고: 하이일드가 국채보다 크게 약함 (스프레드 확대)' : s.m1 >= 0.01 ? '신용 위험 선호' : '보통']); if (p.d200 != null) R.push(['200일선 대비', `<b class="num">${sgn(p.d200)}</b>`, p.d200 < 0 ? '신용 쪽 위험 회피' : '신용 여건 양호']); }
  if (k === 'dxy' || k === 'usdkrw' || k === 'usdjpy') {
    const P = it.pts, m3 = P.length > 63 ? last / P[P.length - 64][1] - 1 : null;
    R.push(['3개월 변화', `<b class="num">${sgn(m3)}</b>`, k === 'dxy' && m3 > 0.05 ? '강한 달러 — 세계 금융 여건 긴축' : '']);
    if (p.rv20 != null) R.push(['20일 실현 변동성', `<b class="num">${(p.rv20 * 100).toFixed(1)}%</b>`, '']);
    R.push(['1년 z-점수', `<b class="num">${p.z.toFixed(2)}</b>`, Math.abs(p.z) > 2 ? '1년 평균에서 2표준편차 넘게 벗어남' : '']);
    if (k === 'usdkrw') corr('kospi', '코스피');
  }
  return R;
}
// 역사 기준표
const BASE_FOR = { vix: ['vix_level', 'vix_term', 'vix_jump'], spx: ['spx_dd', 'spx_200'], ndx: ['ndx_dd'], kospi: ['kospi_dd'], us10y: ['tnx_1m'] };
function baseCur(key, k, s, p) {
  if (key === 'vix_level') return s.last;
  if (key === 'vix_term') { const v3 = M('vix3m') && mstat(M('vix3m')); return v3 ? s.last / v3.last : null; }
  if (key === 'vix_jump') return s.d1;
  if (key === 'spx_dd' || key === 'ndx_dd' || key === 'kospi_dd') return s.last / p.hi2 - 1;
  if (key === 'spx_200') return p.d200;
  if (key === 'tnx_1m') return s.pp1m;
  return null;
}
function baseTable(key, cur) {
  const S = REG?.stats?.[key]; if (!S) return '';
  const H = [['f5', '1주 뒤'], ['f21', '1개월 뒤'], ['f63', '3개월 뒤'], ['f252', '1년 뒤']].filter(([c]) => S.rows.some((r) => r[c]));
  const dd = S.rows.some((r) => r.dd10_63 != null);
  const inRow = (r) => cur != null && (r.lo == null || cur >= r.lo) && (r.hi == null || cur < r.hi);
  const cell = (x) => x ? `<td class="num"><b class="${cls(x.med)}">${x.med > 0 ? '+' : ''}${(x.med * 100).toFixed(1)}%</b><small>${Math.round(x.up * 100)}% 상승</small></td>` : '<td>–</td>';
  return `<div class="brt"><div class="brh"><b>${esc(S.title)}</b><span class="note">중앙값 · 오른 비율 · 표본(일)</span></div><table><thead><tr><th>구간</th>${H.map(([, t]) => `<th>${t}</th>`).join('')}${dd ? '<th>3개월 안<br>−10% 확률</th>' : ''}<th>표본</th></tr></thead><tbody>
    ${S.rows.map((r) => `<tr class="${inRow(r) ? 'now' : ''}"><td>${inRow(r) ? '▶ ' : ''}${esc(r.label)}</td>${H.map(([c]) => cell(r[c])).join('')}${dd ? `<td class="num">${r.dd10_63 == null ? '–' : Math.round(r.dd10_63 * 100) + '%'}</td>` : ''}<td class="num mute">${r.n.toLocaleString()}</td></tr>`).join('')}
  </tbody></table></div>`;
}
// 코인: 바이낸스에서 직접 (펀딩비 · 미결제약정 · 2017년 이후 일봉으로 낙폭 구간별 이후 수익)
const BN_HIST = {};
async function coinLive(k) {
  const sym = k === 'eth' ? 'ETHUSDT' : 'BTCUSDT', out = {};
  const j = (u) => fetch(u, { cache: 'no-store', credentials: 'omit' }).then((r) => r.ok ? r.json() : null).catch(() => null);
  const [pi, oih] = await Promise.all([j(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${sym}`), j(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${sym}&period=1d&limit=31`)]);
  if (pi) { out.fund = +pi.lastFundingRate; out.basis = +pi.markPrice / +pi.indexPrice - 1; }
  if (Array.isArray(oih) && oih.length > 7) { const v = oih.map((x) => +x.sumOpenInterestValue); out.oi = v[v.length - 1]; out.oi7 = v[v.length - 1] / v[v.length - 8] - 1; out.oi30 = v[v.length - 1] / v[0] - 1; }
  if (!BN_HIST[sym]) {
    let t = Date.UTC(2017, 7, 17), all = [];
    for (let i = 0; i < 6; i++) { const r = await j(`https://api.binance.com/api/v3/klines?symbol=${sym}&interval=1d&startTime=${t}&limit=1000`); if (!r?.length) break; all = all.concat(r.map((x) => [x[0], +x[4]])); t = r[r.length - 1][0] + 864e5; if (r.length < 1000) break; }
    BN_HIST[sym] = all;
  }
  const H = BN_HIST[sym];
  if (H?.length > 800) {
    const px = H.map((x) => x[1]); let hi = 0; const dd = px.map((v) => (hi = Math.max(hi, v), v / hi - 1));
    const edges = [[-1, -0.6, '−60% 아래'], [-0.6, -0.4, '−40~−60%'], [-0.4, -0.2, '−20~−40%'], [-0.2, 0.0001, '고점~−20%']];
    out.rows = edges.map(([lo, hi2, label]) => { const r = { label, lo, hi: hi2, n: 0 };
      for (const [h, c] of [[90, 'f90'], [180, 'f180'], [365, 'f365']]) { const xs = []; for (let i = 0; i + h < px.length; i++) if (dd[i] >= lo && dd[i] < hi2) xs.push(px[i + h] / px[i] - 1);
        xs.sort((a, b) => a - b); r[c] = xs.length >= 20 ? { med: xs[Math.floor(xs.length / 2)], up: xs.filter((x) => x > 0).length / xs.length } : null; r.n = Math.max(r.n, xs.length); }
      return r; });
    out.dd = dd[dd.length - 1]; out.ath = Math.max(...px); out.from = new Date(H[0][0]).getFullYear();
  }
  return out;
}
function coinLiveHtml(k, L) {
  const rows = [];
  if (L.fund != null) rows.push(['펀딩비 (8시간)', `<b class="num ${L.fund > 0 ? 'up' : 'dn'}">${(L.fund * 100).toFixed(4)}%</b>`, `연율 ${(L.fund * 3 * 365 * 100).toFixed(1)}% · ${L.fund > 0.0003 ? '롱 과열 (레버리지 매수 쏠림)' : L.fund < -0.0001 ? '숏 쏠림 — 반등 시 숏 스퀴즈 가능' : '중립 (기본 0.01%)'}`]);
  if (L.basis != null) rows.push(['선물 − 현물 (마크 기준)', `<b class="num">${(L.basis * 100).toFixed(3)}%</b>`, '']);
  if (L.oi != null) rows.push(['미결제약정 (선물 포지션 총액)', `<b class="num">$${(L.oi / 1e9).toFixed(1)}B</b>`, `7일 ${sgn(L.oi7)} · 30일 ${sgn(L.oi30)} — ${L.oi7 > 0.1 ? '레버리지 빠르게 쌓이는 중' : L.oi7 < -0.1 ? '레버리지 청산(디레버리징) 중' : '보통'}`]);
  if (L.dd != null) rows.push(['역대 최고가 대비', `<b class="num">${sgn(L.dd)}</b>`, `최고 $${Math.round(L.ath).toLocaleString()}`]);
  const tbl = L.rows ? `<div class="brt"><div class="brh"><b>${k === 'eth' ? '이더리움' : '비트코인'} 역대 최고가 대비 위치별 이후 수익 (바이낸스 ${L.from}~)</b><span class="note">중앙값 · 오른 비율 · 표본(일)</span></div><table><thead><tr><th>구간</th><th>3개월 뒤</th><th>6개월 뒤</th><th>1년 뒤</th><th>표본</th></tr></thead><tbody>
    ${L.rows.map((r) => { const now_ = L.dd >= r.lo && L.dd < r.hi; const c = (x) => x ? `<td class="num"><b class="${cls(x.med)}">${x.med > 0 ? '+' : ''}${(x.med * 100).toFixed(0)}%</b><small>${Math.round(x.up * 100)}% 상승</small></td>` : '<td>–</td>';
      return `<tr class="${now_ ? 'now' : ''}"><td>${now_ ? '▶ ' : ''}${r.label}</td>${c(r.f90)}${c(r.f180)}${c(r.f365)}<td class="num mute">${r.n.toLocaleString()}</td></tr>`; }).join('')}</tbody></table><div class="note">코인 역사는 짧고(약 9년) 약세장이 몇 번뿐이라 표본이 서로 겹쳐요 — 방향 참고용.</div></div>` : '';
  return (rows.length ? `<div class="pro">${rows.map(([a, b, c]) => `<div><small>${a}</small>${b}${c ? `<em>${c}</em>` : ''}</div>`).join('')}</div>` : '') + tbl;
}
// 첫 화면: 크로스에셋 레짐 (일별 등락이 아니라 '지금 어떤 국면인가')
function regimeCalc() {
  const g = (k) => { const it = M(k); return it && mstat(it) ? { it, s: mstat(it), p: proStat(it) } : null; };
  const C = [];
  const spx = g('spx'); if (spx?.p?.d200 != null) C.push({ n: '미국 추세', v: `S&P500 200일선 ${sgn(spx.p.d200)}`, st: spx.p.d200 > 0.02 ? 'on' : spx.p.d200 < 0 ? 'off' : 'mid', w: '200일선 위 +2% = 위험 선호 · 아래 = 회피' });
  const vix = g('vix'), v3 = g('vix3m'); if (vix) { const ts = v3 ? vix.s.last / v3.s.last : null; C.push({ n: '변동성', v: `VIX ${vix.s.last.toFixed(1)}${ts ? ` · 기간구조 ${ts.toFixed(2)}` : ''}`, st: vix.s.last >= 25 || (ts && ts >= 1) ? 'off' : vix.s.last < 18 && (!ts || ts < 0.92) ? 'on' : 'mid', w: 'VIX 25 이상 또는 VIX÷VIX3M ≥ 1 = 회피 · VIX 18 미만 & 콘탱고 = 선호' }); }
  const hy = g('hyief'); if (hy) C.push({ n: '신용', v: `하이일드÷국채 1개월 ${sgn(hy.s.m1)}${hy.p?.d200 != null ? ` · 200일선 ${sgn(hy.p.d200)}` : ''}`, st: hy.s.m1 <= -0.02 || (hy.p?.d200 ?? 0) < -0.01 ? 'off' : hy.s.m1 >= 0 && (hy.p?.d200 ?? 0) > 0 ? 'on' : 'mid', w: 'HYG÷IEF 한 달 −2% 이하 또는 200일선 아래 = 회피 · 오르면서 200일선 위 = 선호' });
  const t = g('us10y'); if (t) C.push({ n: '금리 충격', v: `10년 ${t.s.last.toFixed(2)}% (1개월 ${Math.round(t.s.pp1m * 100)}bp)`, st: t.s.pp1m >= 0.4 ? 'off' : t.s.pp1m <= 0 ? 'on' : 'mid', w: '한 달 +40bp 이상 = 회피 · 하락 = 선호' });
  const d = g('dxy'); if (d) C.push({ n: '달러', v: `DXY 1개월 ${fpct(d.s.m1, 1)}`, st: d.s.m1 >= 0.025 ? 'off' : d.s.m1 <= -0.01 ? 'on' : 'mid', w: '한 달 +2.5% = 세계 유동성 긴축 · −1% 이하 = 완화' });
  const k = g('kospi'), kr = g('usdkrw'); if (k?.p?.d200 != null) C.push({ n: '한국', v: `코스피 200일선 ${sgn(k.p.d200)}${kr ? ` · 원/달러 1개월 ${fpct(kr.s.m1, 1)}` : ''}`, st: k.p.d200 < 0 ? 'off' : kr && kr.s.m1 > 0.03 ? 'mid' : 'on', w: '코스피 200일선 아래 = 회피 · 원화 급약세(+3%) = 주의' });
  const b = g('btc'); if (b) { const ma50 = smaP(b.it.pts, 50); if (ma50) C.push({ n: '코인', v: `BTC 50일선 ${sgn(b.s.last / ma50 - 1)} (TSB7 필터)`, st: b.s.last > ma50 ? 'on' : 'off', w: 'BTC 50일선 위 = TSB7 매수 허용' }); }
  if (!C.length) return null;
  const on = C.filter((x) => x.st === 'on').length, off = C.filter((x) => x.st === 'off').length, sc = on - off;
  const [c, face, head] = sc >= 3 ? ['on', '☀️', '위험 선호 국면'] : sc <= -3 ? ['off', '🌧️', '위험 회피 국면'] : sc > 0 ? ['', '🌤️', '선호 쪽으로 기운 중립'] : sc < 0 ? ['', '☁️', '회피 쪽으로 기운 중립'] : ['', '⛅', '중립 · 신호 엇갈림'];
  return { C, on, off, sc, c, face, head };
}
function regimeBox() {
  const R = regimeCalc(); if (!R) return '';
  const { C, on, off, c, face, head } = R;
  const day = [['spx', 'S&P'], ['ndx', '나스닥'], ['kospi', '코스피'], ['btc', 'BTC']].map(([kk, n]) => { const it = M(kk), s = it && mstat(it); return s ? `<span>${n} <em class="num ${cls(s.d1)}">${fpct(s.d1, 1)}</em></span>` : ''; }).join('');
  return `<div class="mood regime ${c}"><div class="face">${face}</div><div><b>${head}</b><p>${C.length}개 축 중 선호 ${on} · 회피 ${off} — 하루 등락이 아니라 추세·변동성·신용·금리·달러 '수준'으로 본 국면</p>
    <div class="note" style="margin-top:4px"><i class="sdot g"></i> 선호 <i class="sdot b" style="margin-left:8px"></i> 회피 <i class="sdot" style="margin-left:8px"></i> 중립 · 항목에 마우스를 올리면 기준</div>
    <div class="rg">${C.map((x) => `<div class="rgi ${x.st}" title="${esc(x.w)}"><i></i><span>${x.n}</span><em class="num">${x.v}</em></div>`).join('')}</div>
    <div class="sig" style="margin-top:8px">${day}<span class="mute" style="background:none">최근 거래일</span></div></div></div>`;
}
function moodBox() { return regimeBox(); }
// 첫 화면 맨 위: 오늘 한눈에 (v3.5) — 국면과 행동 · 오늘 밤 일정 · 크게 움직인 것 · 눈여겨볼 수준
function bigMoves(n = 3) {
  const out = [];
  for (const it of MACRO?.items || []) {
    const P = it.pts || []; if (P.length < 62) continue;
    const isR = rate(it), s = mstat(it); if (!s) continue;
    const ch = []; for (let i = P.length - 60; i < P.length; i++) ch.push(isR ? P[i][1] - P[i - 1][1] : P[i][1] / P[i - 1][1] - 1);
    const sd = sdOf(ch); if (!sd) continue;
    const v = isR ? s.pp1d : s.d1, z = v / sd;
    if (Math.abs(z) >= 1.8 && (Date.now() / 1000 - (it.q?.t ? it.q.t / 1000 : P[P.length - 1][0])) < 4 * 86400) out.push({ it, v, z, isR });
  }
  const seen = new Set();                    // 같은 묶음(미국 주식 등)은 가장 크게 움직인 하나만
  return out.sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).filter((x) => { const g = x.it.group || x.it.k; if (seen.has(g)) return false; seen.add(g); return true; }).slice(0, n);
}
function watchLevels(n = 3) {
  const out = [], K = ['vix', 'us10y', 'usdkrw', 'dxy', 'hyief', 'move', 'real10', 'gold', 'oil', 'spx', 'kospi', 'btc'];
  for (const k of K) {
    const it = M(k), s = it && mstat(it), p = it && proStat(it); if (!s || !p) continue;
    const [lv, txt] = level(it, s);
    if (p.pct1y >= 0.95) out.push({ k, t: `${it.name} 1년 최고권 (${fmtV(it, s.last)})`, w: 2 });
    else if (p.pct1y <= 0.05) out.push({ k, t: `${it.name} 1년 최저권 (${fmtV(it, s.last)})`, w: 2 });
    else if (lv === 'warn') out.push({ k, t: `${it.name} ${txt}`, w: 1 });
  }
  return out.sort((a, b) => b.w - a.w).slice(0, n);
}
function fmtV(it, v) { return it.unit === '%' ? v.toFixed(2) + '%' : v >= 1000 ? Math.round(v).toLocaleString() : v.toFixed(it.dec ?? 2); }
function todayBox() {
  if (!MACRO) return '';
  const R = regimeCalc(), nowT = now();
  const act = !R ? '' : R.sc <= -3 ? '장기 적립은 계획대로, 새 매매·추가 베팅은 쉬는 날' : R.sc < 0 ? '평소대로 적립 — 서두를 것 없음' : R.sc >= 3 ? '평소대로 — 급등 추격 매수만 조심' : '평소대로';
  const kd = new Date(nowT + KSTS * 1000), end = Date.UTC(kd.getUTCFullYear(), kd.getUTCMonth(), kd.getUTCDate() + 1, 7) - KSTS * 1000;
  const startD = Date.UTC(kd.getUTCFullYear(), kd.getUTCMonth(), kd.getUTCDate(), 0) - KSTS * 1000;
  const hm = (t) => new Date(t + KSTS * 1000).toISOString().slice(11, 16);
  const dw = (t) => { const d = new Date(t + KSTS * 1000); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${'일월화수목금토'[d.getUTCDay()]})`; };
  const E = NEWS?.cal?.econ || [];
  const surTxt = (e) => e.sur ? ` <em class="${cls(e.sur)}">예상보다 ${e.sur > 0 ? '+' : ''}${+e.sur.toFixed(3)}</em>` : e.sur === 0 ? ' <em class="mute">예상대로</em>' : '';
  // ① 총평 · 왜 (최신 브리핑)
  const bl = BRIEFS.filter((x) => x.kind !== 'review').sort((x, y) => y.t - x.t), B0 = bl[0], S = B0?.summary || {};
  const inl = (t) => md(t).replace(/^<p>|<\/p>$/g, '');
  const headB = B0 ? `<div class="tdhead"><div class="meta"><span class="tag ${B0.kind === 'morning' ? 'acc' : ''}">${KIND[B0.kind] || ''} 브리핑</span><span>${ago(B0.t)}</span>${S.mood ? `<span class="tag sm ${moodCls(S.mood)}">${esc(S.mood)}</span>` : ''}</div>
    <h3>${esc(S.headline || B0.title || '')}</h3>${(S.points || []).length ? `<ul>${S.points.slice(0, 5).map((p) => `<li>${inl(p)}</li>`).join('')}</ul>` : ''}
    ${(S.strong?.length || S.weak?.length) ? `<p class="sw">${S.strong?.length ? `<span>강함 <b class="up">${esc(S.strong.join(' · '))}</b></span>` : ''}${S.weak?.length ? `<span>약함 <b class="dn">${esc(S.weak.join(' · '))}</b></span>` : ''}</p>` : ''}
    <button class="linkbtn" data-goto-brief="${esc(B0.id)}">브리핑 전체 읽기 →</button></div>` : '';
  // ② 숫자 테이프
  const TAPE = ['spx', 'ndx', 'kospi', 'usdkrw', 'us10y', 'dxy', 'vix', 'gold', 'wti', 'btc'];
  const SHORT = { spx: 'S&P500', ndx: '나스닥100', kospi: '코스피', usdkrw: '원/달러', us10y: '미 10년', dxy: '달러지수', vix: 'VIX', gold: '금', wti: 'WTI', btc: 'BTC' };
  const tape = TAPE.map((k) => { const it = M(k), st = it && mstat(it); if (!st) return ''; const isR = rate(it); const v = isR ? st.pp1d : st.d1;
    return `<button class="tp" data-mk="${k}"><span>${esc(SHORT[k] || it.name)}</span><b class="num">${fmtM(st.last, it)}</b><em class="num ${cls(v)}">${isR ? (v > 0 ? '+' : '') + Math.round((v || 0) * 100) + 'bp' : fpct(v, 1)}</em></button>`; }).join('');
  // ③ 일정: 오늘 밤 · 이번 주 남은 것 · 이번 주 결과
  const tonight = E.filter((e) => e.imp === 'High' && e.t >= startD && e.t <= end);
  const later = E.filter((e) => e.imp === 'High' && e.t > end).slice(0, 3);
  const done = E.filter((e) => e.imp === 'High' && e.t < startD && e.act).slice(-3);
  const usDay = new Date(nowT - 5 * 3600e3).toISOString().slice(0, 10);
  const er = (NEWS?.cal?.earn || []).filter((x) => x.day === usDay).slice(0, 3);
  const evLi = (e, withDay) => `<li>${withDay ? dw(e.t) + ' ' : ''}${hm(e.t)} <b>${esc(evKo(e.title))}</b>${e.t < nowT && e.act ? ` → <b class="num">${esc(e.act)}</b>${surTxt(e)}` : e.fc ? ` <em class="mute">예상 ${esc(e.fc)}</em>` : ''}</li>`;
  const calHtml = `<div class="tdsub">오늘 밤까지</div><ul class="tdl">${tonight.length ? tonight.slice(0, 4).map((e) => evLi(e)).join('') : '<li class="mute">큰 발표 없음 — 조용한 날</li>'}${er.map((x) => `<li><b>${esc(x.sym)}</b> 실적 <em class="mute">${esc(x.when)}</em></li>`).join('')}</ul>
    ${later.length ? `<div class="tdsub">이번 주 남은 큰 발표</div><ul class="tdl">${later.map((e) => evLi(e, true)).join('')}</ul>` : ''}
    ${done.length ? `<div class="tdsub">이번 주 발표 결과</div><ul class="tdl">${done.map((e) => evLi(e, true)).join('')}</ul>` : ''}`;
  // ④ 크게 움직임 · 눈여겨볼 것
  const mv = bigMoves(), lv = watchLevels();
  const mvHtml = mv.length ? mv.map(({ it, v, z, isR }) => `<li><b>${esc(it.name)}</b> <em class="num ${cls(v)}">${isR ? (v > 0 ? '+' : '') + Math.round(v * 100) + 'bp' : fpct(v, 1)}</em> <em class="mute">평소 하루 움직임의 ${Math.abs(z).toFixed(1)}배</em></li>`).join('') : '<li class="mute">평소 범위 안 — 특별히 튄 것 없음</li>';
  const lvHtml = lv.length ? lv.map((x) => `<li>${esc(x.t)}</li>`).join('') : '<li class="mute">경고 수준인 지표 없음</li>';
  // ⑤ 구조 한 줄씩: 금리 · 섹터 · 밸류에이션 · 코인
  const lastV = (k) => { const it = M(k); return it?.pts?.length ? it.pts[it.pts.length - 1][1] : null; };
  const st = [];
  { const e = lastV('effr'), b3 = lastV('us3m'), t10 = M('us10y'), s10 = t10 && mstat(t10);
    if (e != null && b3 != null) { let ee = e; const f = E.find((x) => x.title === 'Federal Funds Rate' && x.act), ep = M('effr').pts, num = (x) => parseFloat(String(x).replace(/[^\d.-]/g, ''));
      if (f && f.prev && f.t / 1000 > ep[ep.length - 1][0]) ee += num(f.act) - num(f.prev);
      const d3 = Math.round((b3 - ee) * 100), n = Math.round(d3 / 25);
      st.push(['금리', `3개월 안 ${n ? `약 ${Math.abs(n)}회 ${n > 0 ? '인상' : '인하'}` : '변화 없음'} 반영 (${d3 > 0 ? '+' : ''}${d3}bp)${s10 ? ` · 10년 ${s10.last.toFixed(2)}% (1개월 ${s10.pp1m > 0 ? '+' : ''}${Math.round(s10.pp1m * 100)}bp)` : ''}`, 'rates']); } }
  { const SC = MACRO.sectors; if (SC?.rows?.length) { const R1 = SC.rows.slice().sort((x, y) => (y.m1 ?? -9) - (x.m1 ?? -9)), n = R1.length, a200 = R1.filter((x) => x.a200).length;
      st.push(['섹터', `1개월 강함 <b>${esc(R1[0].name)} ${fpct(R1[0].m1, 1)}</b>·${esc(R1[1].name)} · 약함 <b>${esc(R1[n - 1].name)} ${fpct(R1[n - 1].m1, 1)}</b> · 200일선 위 ${a200}/${n} ${a200 <= 3 ? '(폭 약함)' : a200 >= 8 ? '(폭 넓음)' : ''}`, 'sec']); } }
  { const V = MACRO.val; if (V?.cape) st.push(['밸류에이션', `CAPE ${V.cape.toFixed(1)} · 1881년 이후 상위 ${Math.max(1, Math.round((1 - V.pct_all) * 100))}%${V.ecy != null ? ` · 초과 수익률 ${V.ecy > 0 ? '+' : ''}${V.ecy.toFixed(1)}%p` : ''} → ${V.pct_all >= 0.9 ? '앞으로 10년 기대수익은 낮게 잡기' : V.pct_all <= 0.3 ? '장기 기대수익 넉넉한 편' : '보통'}`, 'val']); }
  { const it = M('btc'), sb = it && mstat(it), f = MKT?.btc_filter, fg = MKT?.extra?.fng;
    if (sb) st.push(['코인', `BTC ${fmtM(sb.last, it)} (<em class="${cls(sb.d1)}">${fpct(sb.d1, 1)}</em>) · ${f ? `50일선 ${pc1(f.gap)} → TSB7 ${f.on ? '<b class="up">켜짐 — 봇 매수 허용</b>' : '<b class="dn">꺼짐 — 봇 쉬는 중</b>'}` : ''}${fg ? ` · 공포탐욕 ${fg.now} ${esc(fg.label)}` : ''}`, '']); }
  return `<div class="todaybox ${R?.c || ''}">
    <div class="tdh"><b>오늘 한눈에</b>${R ? `<span class="verdict">${R.face} ${R.head} <em class="mute">선호 ${R.on} · 회피 ${R.off}</em></span>` : ''}</div>
    ${R ? `<div class="tdact">🧭 <b>${act}</b></div>` : ''}
    <div class="tdgrid">
      <div class="tdc tdc1">${headB}
        ${R ? `<details class="tdmore"><summary>국면 판단 7개 축 보기</summary>${regimeAxes(R)}</details>` : ''}</div>
      <div class="tdc tdc2"><div class="tdsub">주요 시세 <small class="mute">최근 거래일 · 누르면 상세</small></div><div class="tape">${tape}</div>
        <div class="tdsub">📈 크게 움직임</div><ul class="tdl">${mvHtml}</ul>
        <div class="tdsub">👀 눈여겨볼 것</div><ul class="tdl">${lvHtml}</ul></div>
      <div class="tdc tdc3"><div class="tdsub big">📅 일정</div>${calHtml}
        <div class="tdsub big">🧱 시장 구조</div><ul class="tdl tds">${st.map(([n, t, tab]) => `<li><span class="lab">${n}</span><span>${t}${tab ? ` <button class="linkbtn sm" data-ht2="${tab}">자세히 →</button>` : ''}</span></li>`).join('')}</ul></div>
    </div>
    <p class="note nosig">공부·위험 점검용이에요. 매매 타이밍 신호가 아니에요 — 이런 신호로 지수를 이긴 규칙은 검증에서 나오지 않았어요 (검증 탭 '주식').</p>
  </div>`;
}
function regimeAxes(R) {
  const day = [['spx', 'S&P'], ['ndx', '나스닥'], ['kospi', '코스피'], ['btc', 'BTC']].map(([kk, n]) => { const it = M(kk), s = it && mstat(it); return s ? `<span>${n} <em class="num ${cls(s.d1)}">${fpct(s.d1, 1)}</em></span>` : ''; }).join('');
  return `<p class="note" style="margin:6px 0">하루 등락이 아니라 추세·변동성·신용·금리·달러 '수준'으로 본 국면 · <i class="sdot g"></i> 선호 <i class="sdot b"></i> 회피 <i class="sdot"></i> 중립 · 항목에 마우스를 올리면 기준</p>
    <div class="rg">${R.C.map((x) => `<div class="rgi ${x.st}" title="${esc(x.w)}"><i></i><span>${x.n}</span><em class="num">${x.v}</em></div>`).join('')}</div>
    <div class="sig" style="margin-top:8px">${day}<span class="mute" style="background:none">최근 거래일</span></div>`;
}
// 숫자 계산
function mstat(it) {
  const P = it.pts || [], n = P.length;
  if (n < 2) return null;
  const last = it.q?.last ?? P[n - 1][1];
  const prev = it.q?.prev ?? P[n - 2][1];
  const d1 = it.q?.chg ?? (last / prev - 1);
  const ago = (days) => { const t = P[n - 1][0] - days * 86400; let v = P[0][1]; for (const p of P) { if (p[0] <= t) v = p[1]; else break; } return v; };
  const yr = P.filter((p) => p[0] >= P[n - 1][0] - 365 * 86400).map((p) => p[1]);
  const hi = Math.max(...yr), lo = Math.min(...yr);
  return { last, prev, d1, m1: last / ago(30) - 1, w1: last / ago(7) - 1, y1: last / ago(365) - 1, hi, lo, dd: last / hi - 1, pp1m: last - ago(30), pp1d: last - prev };
}
const rate = (it) => it.unit === '%';
function chgTxt(it, s, k = 'd1') {      // 금리는 %p, 나머지는 %
  if (!s) return '–';
  if (rate(it)) { const v = k === 'd1' ? s.pp1d : s.pp1m; return `<span class="${cls(v)}">${v > 0 ? '+' : ''}${v.toFixed(2)}%p</span>`; }
  const v = s[k]; return `<span class="${cls(v)}">${fpct(v, Math.abs(v) < 0.1 ? 2 : 1)}</span>`;
}
function level(it, s) {      // [색, 한 줄 해설]
  if (!s) return ['', ''];
  const k = it.k, pct = (x) => Math.abs(Math.round(x * 100));
  if (k === 'vix') return s.last < 15 ? ['good', '아주 차분'] : s.last < 20 ? ['', '보통'] : s.last < 30 ? ['warn', '긴장 구간'] : ['warn', '공포 구간'];
  if (k === 'vix3m') return s.last < 17 ? ['good', '평온'] : s.last < 23 ? ['', '보통'] : ['warn', '긴장'];
  if (k === 'move') return s.last < 80 ? ['good', '채권 시장 평온'] : s.last < 110 ? ['', '보통'] : s.last < 140 ? ['warn', '채권 긴장'] : ['warn', '채권 위기 수준'];
  if (k === 'hyief') return s.m1 <= -0.02 ? ['warn', `한 달 ${fpct(s.m1, 1)} — 신용 위험 확대`] : s.m1 >= 0.01 ? ['good', '신용 위험 선호'] : ['', '신용 보통'];
  if (k === 'effr') return ['', it.range ? `목표 ${it.range[0]}~${it.range[1]}%` : '연준 정책금리'];
  if (k === 'us3m') { const e = M('effr'); if (e) { const d = (s.last - e.pts[e.pts.length - 1][1]) * 100; return [Math.abs(d) >= 25 ? 'warn' : '', `실효금리 대비 ${d > 0 ? '+' : ''}${Math.round(d)}bp`]; } }
  if (k === 'be10') return s.last > 2.5 ? ['warn', '인플레이션 우려'] : s.last < 1.5 ? ['warn', '디플레이션 우려'] : ['', '기대 인플레이션 안정'];
  if (k === 'us10y' || k === 'us2y' || k === 'real10') return s.pp1m > 0.25 ? ['warn', `한 달 새 +${s.pp1m.toFixed(2)}%p — 부담`] : s.pp1m < -0.25 ? ['good', `한 달 새 ${s.pp1m.toFixed(2)}%p — 완화`] : ['', '한 달 동안 큰 변화 없음'];
  if (k === 'dxy') return s.m1 > 0.02 ? ['warn', '한 달 새 달러 강세'] : s.m1 < -0.02 ? ['good', '한 달 새 달러 약세'] : ['', '달러 보합'];
  if (k === 'usdkrw') return s.m1 > 0.02 ? ['warn', `원화 약세 (한 달 +${pct(s.m1)}%)`] : s.m1 < -0.02 ? ['good', `원화 강세 (한 달 −${pct(s.m1)}%)`] : ['', '환율 안정'];
  if (k === 'usdjpy') return s.w1 < -0.03 ? ['warn', '엔 급강세 — 주의'] : s.m1 > 0.03 ? ['', '엔 약세 흐름'] : ['', '보합'];
  if (s.dd > -0.03) return ['good', '1년 최고가 근처'];
  if (s.dd > -0.1) return ['', `1년 최고가보다 −${pct(s.dd)}%`];
  if (s.dd > -0.2) return ['warn', `조정 중 (최고가 −${pct(s.dd)}%)`];
  return ['warn', `약세장 (최고가 −${pct(s.dd)}%)`];
}
function sparkSvg(pts, days, h = 34) {
  if (!pts?.length) return '';
  const seg = pts.filter((p) => p[0] >= pts[pts.length - 1][0] - days * 86400);
  if (seg.length < 2) return '';
  const W = 200, lo = Math.min(...seg.map((p) => p[1])), hi = Math.max(...seg.map((p) => p[1]));
  const X = (i) => (i / (seg.length - 1) * W).toFixed(1), Y = (v) => (h - 3 - (v - lo) / ((hi - lo) || 1) * (h - 7)).toFixed(1);
  const line = seg.map((p, i) => `${X(i)},${Y(p[1])}`).join(' ');
  const d = seg[seg.length - 1][1] - seg[0][1], col = `var(--${d > 0 ? 'up' : d < 0 ? 'dn' : 'mute'})`;
  return `<svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,${h} ${line} ${W},${h}" fill="${col}" opacity=".09"/><polyline points="${line}" fill="none" stroke="${col}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
const ago = (t) => { if (!t) return ''; const m = Math.round((now() - t) / 60000); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 60 * 24 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
// 장 열림 (공휴일은 모름) — 다음 개장은 한국 시간으로
function sessions() {
  const P = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  const nyMin = +P.hour * 60 + +P.minute, nyDay = Date.UTC(+P.year, +P.month - 1, +P.day) / 864e5, wkd = (d) => { const w = new Date(d * 864e5).getUTCDay(); return w > 0 && w < 6; };
  const nyOff = Math.round((Date.parse(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })) - Date.parse(new Date().toLocaleString('en-US', { timeZone: 'UTC' }))) / 3600000);
  const openK = `${(9 - nyOff + 9) % 24}:30`;
  const usOpen = wkd(nyDay) && nyMin >= 570 && nyMin < 960;
  const kst = new Date(now() + KSTS * 1000), kDay = Math.floor((now() + KSTS * 1000) / 864e5), kMin = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const krOpen = wkd(kDay) && kMin >= 540 && kMin < 930;
  const dname = (d) => d === kDay ? '오늘' : d === kDay + 1 ? '내일' : '일월화수목금토'[new Date(d * 864e5).getUTCDay()] + '요일';
  let t = wkd(nyDay) && nyMin < 570 ? nyDay : nyDay + 1; while (!wkd(t)) t++;          // 미국 개장일 = 한국 날짜도 같은 날 밤
  let k = wkd(kDay) && kMin < 540 ? kDay : kDay + 1; while (!wkd(k)) k++;
  return [['미국장', usOpen, usOpen ? '열림' : `${dname(t)} ${openK} 개장`], ['한국장', krOpen, krOpen ? '열림' : `${dname(k)} 9:00 개장`]];
}
function latestBrief() {
  const list = BRIEFS.filter((x) => x.kind !== 'review').sort((a, b) => b.t - a.t), e = list[0];
  if (!e) return '';
  const S = e.summary || {};
  const pts = (S.points || []).slice(0, 3);
  const inl = (t) => md(t).replace(/^<p>|<\/p>$/g, '');
  return `<div class="brief1"><div class="meta"><span class="tag ${e.kind === 'morning' ? 'acc' : ''}">${KIND[e.kind] || ''} 브리핑</span><span>${ago(e.t)}</span>${S.mood ? `<span class="tag sm ${moodCls(S.mood)}">${esc(S.mood)}</span>` : ''}</div>
    <h3>${esc(S.headline || e.title || '')}</h3>${pts.length ? `<ul>${pts.map((p) => `<li>${inl(p)}</li>`).join('')}</ul>` : ''}
    <button class="linkbtn" data-goto-brief="${esc(e.id)}">브리핑 전체 읽기 →</button></div>`;
}
const KEYS = ['spx', 'ndx', 'kospi', 'usdkrw', 'us10y', 'vix', 'btc', 'gold'];
function keyCard(k) {
  const it = M(k), s = it && mstat(it); if (!s) return '';
  const [lc, lt] = level(it, s);
  return `<button class="kc${it.stale ? ' stale' : ''}" data-mk="${k}"><span class="kn"><span>${esc(it.name)}</span>${liveDot(it)}</span><span class="kv num">${fmtM(s.last, it)}</span><span class="kd num">${chgTxt(it, s)}</span>${sparkSvg(it.pts, 30)}<span class="kl ${lc}">${esc(lt)}</span></button>`;
}
function newsBox() {
  if (!NEWS?.cats) return '<div class="empty">뉴스는 다음 갱신(2시간마다) 때 들어와요.</div>';
  const cats = ['증시', '경제', '세계', '코인', '해외'].filter((c) => NEWS.cats[c]?.length);
  if (!cats.includes(ui.ncat)) ui.ncat = cats[0];
  const L = NEWS.cats[ui.ncat] || [], n = ui.nmore ? 30 : 8;
  return `<div class="ntabs"><div class="seg">${cats.map((c) => `<button data-nc="${c}" class="${c === ui.ncat ? 'on' : ''}">${c === '해외' ? '해외 (영문)' : c}</button>`).join('')}</div></div>
    <div class="nlist">${L.slice(0, n).map(newsItem).join('')}</div>${L.length > 8 ? `<div class="more"><button class="btn2 ghost" id="nMore">${ui.nmore ? '접기' : `더 보기 (${L.length - 8})`}</button></div>` : ''}`;
}
const newsItem = (x) => `<a class="ni${now() - x.t < 3 * 3600e3 ? ' new' : ''}" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer"><span class="nt">${esc(x.title)}</span>${x.d ? `<span class="nd">${esc(x.d)}</span>` : ''}<span class="nm">${esc(x.src)} · ${ago(x.t)}</span></a>`;
function hotBox() {
  const H = NEWS?.hot || [];
  if (!H.length) return '<div class="empty">아직 여러 언론이 함께 다룬 뉴스가 없어요.</div>';
  return `<div class="nlist">${H.map((x) => `<a class="ni" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer"><span class="nt">${esc(x.title)}</span><span class="nm"><span class="cnt">${x.srcs}곳 · ${x.n}건</span>${esc(x.src)} · ${ago(x.t)}</span></a>`).join('')}</div>`;
}
// ───────────────────────────── 실시간 시세 — 브라우저가 직접 받음 (미국 주식·지수·금리·환율·원자재 = CNBC, 코인 = 바이낸스)
// 장이 열려 있으면 15초, 아니면 60초마다. 시황 탭을 보고 있을 때만. 받은 값은 LIVEQ 에 두고, 4시간·2시간 스냅샷을 다시 읽어도 더 새 값이면 그대로 얹음.
const LIVEQ = {};
let LIVE_T = 0, LIVE_BUSY = false, LIVE_ERR = 0;
const CNBC_Q = 'https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol';
const nnum = (x) => { const v = parseFloat(String(x ?? '').replace(/[,%+]/g, '')); return isFinite(v) ? v : null; };
function cnbcMs(s) {        // "2026-12-04T16:45:25.000-0500" → ms
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d+)?([+-]\d{2})(\d{2})$/.exec(s || '');
  return m ? Date.parse(`${m[1]}${m[2]}:${m[3]}`) : null;
}
function applyQ(it, q) {    // 일봉 마지막 칸(같은 날)을 지금 값으로 바꾸거나, 새 날이면 한 칸 추가 → 위·아래 몇 틱 움직였는지 돌려줌
  const old = it.q?.last;
  it.q = { ...(it.q || {}), ...q };
  const P = it.pts;
  if (P?.length && q.day != null) {
    const d = Math.floor(q.day / 86400), ld = Math.floor(P[P.length - 1][0] / 86400);
    if (d === ld) P[P.length - 1] = [P[P.length - 1][0], q.last];
    else if (d > ld) P.push([q.day, q.last]);
  }
  LIVEQ[it.k] = q;
  return old != null && old !== q.last ? (q.last > old ? 1 : -1) : 0;
}
function reapplyLive() {
  for (const it of MACRO?.items || []) { const q = LIVEQ[it.k]; if (q && (!it.q?.t || q.t > it.q.t)) applyQ(it, q); }
}
const liveOn = (it) => !!LIVEQ[it.k] && now() - LIVEQ[it.k].t < 20 * 60000 && /REG|24/.test(LIVEQ[it.k].st || '');
const liveDot = (it) => liveOn(it) ? '<i class="ldot" title="장중 실시간"></i>' : '';
function anyOpen() { return sessions().some((x) => x[1]); }
function liveTxt(upd) {
  if (LIVE_T && now() - LIVE_T < 3 * 60000) return `<span class="lv ${anyOpen() ? 'on' : ''}"><i></i>${anyOpen() ? '실시간' : '장 마감'} · ${new Date(LIVE_T).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>`;
  return upd ? `${ago(upd)} 받은 값` : '';
}
async function liveTick() {
  if (LIVE_BUSY || document.visibilityState !== 'visible' || ui.page !== 'home' || !MACRO?.items?.length) return;
  LIVE_BUSY = true;
  const moved = {};
  let ok = false;
  try {
    const cn = MACRO.items.filter((x) => x.src === 'CNBC' && !/-KR$/.test(x.sym));     // 한국 개별 종목은 CNBC 지금 시세가 없음
    for (let i = 0; i < cn.length; i += 15) {
      const part = cn.slice(i, i + 15);
      const r = await fetch(`${CNBC_Q}?symbols=${encodeURIComponent(part.map((x) => x.sym).join('|'))}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1`, { cache: 'no-store', credentials: 'omit' }).catch(() => null);
      if (!r?.ok) continue;
      let L = (await r.json().catch(() => null))?.FormattedQuoteResult?.FormattedQuote || [];
      if (!Array.isArray(L)) L = [L];
      for (const q of L) {
        const it = part.find((x) => x.sym === q.symbol), last = nnum(q.last);
        if (!it || last == null || !q.last_time) continue;
        const prev = nnum(q.previous_day_closing), cp = nnum(q.change_pct), lt = String(q.last_time);
        const day = Date.UTC(+lt.slice(0, 4), +lt.slice(5, 7) - 1, +lt.slice(8, 10)) / 1000;
        moved[it.k] = applyQ(it, { last, prev, chg: it.unit === '%' ? null : cp != null ? cp / 100 : prev ? last / prev - 1 : null, t: cnbcMs(lt) || now(), st: q.curmktstatus || '', day: isFinite(day) ? day : null });
        ok = true;
      }
    }
    // 한국 개별 종목: 지금 시세가 없어서 CNBC 차트의 1분봉 마지막 값 (국장 시간 + 마감 뒤 1시간)
    const kst = new Date(now() + KSTS * 1000), kMin = kst.getUTCHours() * 60 + kst.getUTCMinutes(), kWk = kst.getUTCDay() > 0 && kst.getUTCDay() < 6;
    if (kWk && kMin >= 535 && kMin < 990) {
      const ymd = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
      const from = ymd(now() + KSTS * 1000 - 864e5), to = ymd(now() + KSTS * 1000 + 864e5);
      for (const it of MACRO.items.filter((x) => /-KR$/.test(x.sym))) {
        const r = await fetch(`https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(it.sym)}/1M/${from}000000/${to}000000/adjusted/EST5EDT.json`, { cache: 'no-store', credentials: 'omit' }).catch(() => null);
        const B = r?.ok ? (await r.json().catch(() => null))?.barData?.priceBars || [] : [];
        const b = B[B.length - 1], last = nnum(b?.close), t = +b?.tradeTimeinMills;
        if (last == null || !t) continue;
        const day = Math.floor((t / 1000 + KSTS) / 86400) * 86400, P = it.pts;
        const prev = P.length && Math.floor(P[P.length - 1][0] / 86400) === day / 86400 ? P[P.length - 2]?.[1] : P[P.length - 1]?.[1];
        moved[it.k] = applyQ(it, { last, prev, chg: prev ? last / prev - 1 : null, t, st: kMin < 930 ? 'REG_MKT' : 'POST_MKT', day });
        ok = true;
      }
    }
    const bn = MACRO.items.filter((x) => x.src === '바이낸스');
    if (bn.length) {
      const r = await fetch(`https://api.binance.com/api/v3/ticker/price?symbols=${encodeURIComponent(JSON.stringify(bn.map((x) => x.sym)))}`, { cache: 'no-store', credentials: 'omit' }).catch(() => null);
      const L = r?.ok ? await r.json().catch(() => []) : [];
      for (const q of L) {
        const it = bn.find((x) => x.sym === q.symbol), last = nnum(q.price);
        if (!it || last == null) continue;
        const prev = it.q?.prev ?? it.pts[it.pts.length - 2]?.[1];
        moved[it.k] = applyQ(it, { last, prev, chg: prev ? last / prev - 1 : null, t: now(), st: '24시간', day: Math.floor(now() / 864e5) * 86400 });
        ok = true;
      }
    }
    if (ok) { LIVE_T = now(); LIVE_ERR = 0; refreshLive(moved); } else LIVE_ERR++;
  } finally { LIVE_BUSY = false; }
}
function liveLoop() {
  const wait = LIVE_ERR > 3 ? 120000 : anyOpen() ? 15000 : 60000;
  liveTick().finally(() => setTimeout(liveLoop, wait));
}
function refreshLive(moved) {      // 화면 전체를 다시 그리지 않고 숫자 칸만 바꿈 (스크롤·열어 둔 뉴스 그대로)
  const el = $('#pg-home'); if (!el || el.hidden || !el.querySelector('.home')) return;
  const days = cfg.macroRange || 90;
  const swap = (n, html) => {
    if (!html) return;
    const t = document.createElement('template'); t.innerHTML = html.trim();
    const nn = t.content.firstElementChild; if (!nn) return;
    n.replaceWith(nn);
    const dir = moved[nn.dataset.mk];
    if (dir) { nn.classList.add(dir > 0 ? 'tick-up' : 'tick-dn'); setTimeout(() => nn.classList.remove('tick-up', 'tick-dn'), 1200); }
    if (nn.dataset.mk) nn.onclick = (e) => { e.preventDefault(); macroBig(nn.dataset.mk); };
  };
  $$('.kc[data-mk]', el).forEach((n) => swap(n, keyCard(n.dataset.mk)));
  $$('tr[data-mk]', el).forEach((n) => { const it = M(n.dataset.mk); if (it) swap(n, stockRow(it)); });
  $$('.mcard[data-mk]', el).forEach((n) => { const it = M(n.dataset.mk); if (it) swap(n, macroCard(it, days)); });
  const mb = $('.todaybox', el); if (mb) { const open = $('.tdmore', mb)?.open; const h = todayBox(); if (h) { const t = document.createElement('template'); t.innerHTML = h.trim(); const nn = t.content.firstElementChild; if (open) $('.tdmore', nn).open = true; mb.replaceWith(nn); } }
  const ls = $('#liveStat'); if (ls) ls.innerHTML = liveTxt(Math.max(MACRO?.t || 0, NEWS?.t || 0));
}
function stockBox() {
  const xs = (MACRO?.items || []).filter((x) => x.group === '주요 종목');
  if (!xs.length) return '<div class="empty">주요 종목은 다음 갱신 때 들어와요.</div>';
  return `<table class="stk"><tbody>${xs.map(stockRow).join('')}</tbody></table>`;
}
function stockRow(it) {
  const s = mstat(it); if (!s) return '';
  const c = s.d1 > 0 ? 'up' : s.d1 < 0 ? 'dn' : 'z';
  return `<tr data-mk="${it.k}"><td class="sn">${esc(it.name)}<small>${esc(it.sym.replace(/-KR$/, ''))}${liveDot(it)}</small></td><td class="r num">${fmtM(s.last, it)}</td><td class="r"><span class="chip ${c} num ${c === 'z' ? '' : c}">${fpct(s.d1, 1)}</span></td><td class="r num hide-s">${chgTxt(it, s, 'm1')}<div class="note" style="font-size:11px">1개월</div></td><td class="hide-s" style="width:110px">${sparkSvg(it.pts, 30, 28)}</td></tr>`;
}
function learnBox() {
  const L = LEARN?.items || [];
  if (!L.length) return '<div class="empty">불러오는 중…</div>';
  const day = Math.floor((now() + KSTS * 1000) / 864e5), i = (((day + (ui.lo || 0)) % L.length) + L.length) % L.length, x = L[i];
  const it = x.k && M(x.k), s = it && mstat(it);
  return `<div class="note">${ui.lo ? `${i + 1} / ${L.length}` : '오늘의 개념'} </div><div class="lt">${esc(x.t)}</div><p>${esc(x.b)}</p>
    ${x.see || s ? `<div class="see">${s ? `<b>지금 ${esc(it.name)}: ${fmtM(s.last, it)} (${chgTxt(it, s)})</b><br>` : ''}${esc(x.see || '')}${s ? ` <button class="linkbtn" data-mk="${it.k}" style="padding:0">차트 보기</button>` : ''}</div>` : ''}
    <div class="lnav"><button class="btn2 sm" data-lo="-1">‹ 이전</button>${ui.lo ? '<button class="btn2 sm ghost" data-lo="0">오늘 것</button>' : ''}<button class="btn2 sm" data-lo="1">다음 ›</button></div>`;
}
function macroCard(it, days) {
  const s = mstat(it); if (!s) return '';
  const ld = new Date((it.q?.t ?? it.pts[it.pts.length - 1][0] * 1000));
  return `<button class="mcard${it.stale ? ' stale' : ''}" data-mk="${it.k}"><div class="mh"><b>${esc(it.name)}</b><span class="num">${chgTxt(it, s)}</span></div>
    <div class="mv num">${fmtM(s.last, it)}</div>${sparkSvg(it.pts, days, 42)}
    <div class="mf"><span class="mute">${ld.getMonth() + 1}/${ld.getDate()}</span><span class="num">${days >= 365 ? '1년' : days >= 90 ? '3개월' : '1개월'} ${pc1(s.last / ((it.pts.filter((p) => p[0] >= it.pts[it.pts.length - 1][0] - days * 86400)[0] || it.pts[0])[1]) - 1)}</span></div></button>`;
}
function macroBlock() {
  if (!MACRO?.items?.length) return '<div class="empty">세계 시장 지표가 아직 없어요.</div>';
  const days = cfg.macroRange || 90;
  const groups = [...new Set(MACRO.items.map((x) => x.group))].filter((g) => g !== '주요 종목');
  const seg = [[30, '1개월'], [90, '3개월'], [365, '1년']].map(([d, t]) => `<button data-mr="${d}" class="${days === d ? 'on' : ''}">${t}</button>`).join('');
  return `<div class="mbar"><div class="seg">${seg}</div><span class="note">카드를 누르면 설명과 큰 차트 · 빨강 = 올랐음, 파랑 = 내렸음</span></div>
    ${groups.map((g) => `<h3 class="mg">${esc(g)}</h3><div class="mgrid">${MACRO.items.filter((x) => x.group === g).map((x) => macroCard(x, days)).join('')}</div>`).join('')}
    ${Object.keys(MACRO.errors || {}).length ? `<p class="note">이번에 못 받은 지표: ${Object.keys(MACRO.errors).map((k) => M(k)?.name || k).join(', ')} (지난 값 표시)</p>` : ''}`;
}
async function macroBig(k) {
  const it = M(k); if (!it) return;
  const s = mstat(it), p = proStat(it), [lc, lt] = level(it, s), inf = INFO[k] || ['', '', ''];
  let ch = null;
  const q = it.q, st = q?.st === 'REG_MKT' ? (now() - q.t < 20 * 60000 ? '장중' : '') : q?.st === 'POST_MKT' ? '장 마감 후' : q?.st === 'PRE_MKT' ? '장 시작 전' : q?.st === '24시간' ? '24시간 거래' : '';
  const rows = p ? proRows(k, it, s, p) : [];
  const bases = p ? (BASE_FOR[k] || []).map((key) => baseTable(key, baseCur(key, k, s, p))).join('') : '';
  const coin = k === 'btc' || k === 'eth';
  const y1chg = rate(it) ? (() => { const v = s.last - (it.pts.find((x) => x[0] >= it.pts[it.pts.length - 1][0] - 365 * 86400) || it.pts[0])[1]; return `<span class="${cls(v)}">${v > 0 ? '+' : ''}${(v * 100).toFixed(0)}bp</span>`; })() : pc1(s.y1);
  await modal(`<div class="bigm" style="display:flex;flex-direction:column;gap:12px"><div><b style="font-size:19px">${esc(it.name)}</b> <span class="note">${esc(it.sym)} · ${esc(it.src)}${q ? ` · ${ftime(q.t)} ${st}` : ''}</span>
      <div style="display:flex;align-items:baseline;gap:10px;margin-top:2px"><span class="bigv num" style="font-size:28px">${fmtM(s.last, it)}</span><b class="num">${chgTxt(it, s)}</b></div>${lt ? `<span class="tag ${lc === 'warn' ? 'acc' : lc === 'good' ? 'ok' : ''}">${esc(lt)}</span>` : ''}</div>
    ${inf[0] ? `<div class="info"><p><b>정의</b> ${esc(inf[0])}</p>${inf[1] ? `<p><b>움직이는 요인</b> ${esc(inf[1])}</p>` : ''}${inf[2] ? `<p><b>읽는 법</b> ${esc(inf[2])}</p>` : ''}</div>` : ''}
    <div class="stats"><div><small>1주</small><b class="num">${chgTxt(it, s, 'w1')}</b></div><div><small>1개월</small><b class="num">${chgTxt(it, s, 'm1')}</b></div><div><small>1년</small><b class="num">${y1chg}</b></div><div><small>1년 최고 · 최저</small><b class="num" style="font-size:13px">${fmtM(s.hi, it)} · ${fmtM(s.lo, it)}</b></div>
      ${p ? `<div><small>1년 백분위</small><b class="num">${Math.round(p.pct1y * 100)}</b></div><div><small>1년 z-점수</small><b class="num">${p.z.toFixed(2)}</b></div><div><small>200일선 대비</small><b class="num">${p.d200 == null ? '–' : p.isR ? bp(p.d200) : sgn(p.d200)}</b></div><div><small>${['vix', 'vix3m', 'move'].includes(k) ? '자체 변동성 (vol of vol)' : '20일 변동성 (연율)'}</small><b class="num">${p.rv20 == null ? '–' : p.isR ? p.rv20.toFixed(0) + 'bp' : (p.rv20 * 100).toFixed(1) + '%'}</b></div>` : ''}</div>
    ${rows.length ? `<div class="pro">${rows.map(([a, b, c]) => `<div><small>${a}</small>${b}${c ? `<em>${c}</em>` : ''}</div>`).join('')}</div>` : ''}
    ${coin ? '<div id="coinLive"><div class="note">바이낸스 선물(펀딩비·미결제약정)·2017년 이후 일봉 불러오는 중…</div></div>' : ''}
    ${bases}
    <div id="bigM" style="height:min(320px,45vh)"></div><div class="note">일봉 종가 2년 · 점선 = 200일 이동평균 · 오늘 값은 ${q ? '지금 시세' : '마지막 종가'}${bases && REG ? ` · 역사 기준표는 ${esc(REG.note)} (${esc(REG.data_to)} 까지) — 과거 분포이지 예측이 아니에요` : ''}</div></div>`, [], (root) => {
    if (coin) coinLive(k).then((L) => { const box = $('#coinLive', root); if (box) box.innerHTML = coinLiveHtml(k, L) || '<div class="note">바이낸스에서 받지 못했어요</div>'; });
    if (!LC) return;
    ch = LC.createChart($('#bigM', root), { autoSize: true, layout: { background: { type: 'solid', color: cssv('--panel') }, textColor: cssv('--mute'), fontFamily: cssv('--ui'), fontSize: 11, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: cssv('--line') } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false },
      localization: { locale: 'ko-KR', priceFormatter: (v) => fmtM(v, it) } });
    const up = s.y1 >= 0, col = cssv(up ? '--up' : '--dn');
    const ser = ch.addSeries(LC.AreaSeries, { lineColor: col, topColor: col + '33', bottomColor: col + '00', lineWidth: 2, priceLineVisible: false });
    ser.setData(it.pts.map(([t, v]) => ({ time: t + KSTS, value: v })));
    if (it.pts.length > 220) {
      const P = it.pts, ma = []; let sum = 0;
      for (let i = 0; i < P.length; i++) { sum += P[i][1]; if (i >= 200) sum -= P[i - 200][1]; if (i >= 199) ma.push({ time: P[i][0] + KSTS, value: sum / 200 }); }
      ch.addSeries(LC.LineSeries, { color: cssv('--mute'), lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }).setData(ma);
    }
    ch.timeScale().setVisibleLogicalRange({ from: Math.max(0, it.pts.length - 260), to: it.pts.length + 2 });
  });
  ch?.remove();
}
function coinTiles() {
  if (!MKT) return '<div class="empty">코인 숫자는 다음 봇 실행 때 들어와요.</div>';
  const x = MKT.extra || {}, b = MKT.coins?.BTC || {}, f = MKT.btc_filter, T = [];
  if (x.fng) T.push(`<div class="tile"><small>공포·탐욕 (코인)</small><b>${x.fng.now} <em>${esc(x.fng.label)}</em></b><div class="gauge"><i style="left:calc(${x.fng.now}% - 2px)"></i></div><em>어제 ${x.fng.yday}${x.fng.week ? ' · 1주 전 ' + x.fng.week : ''}</em></div>`);
  if (f) T.push(`<div class="tile"><small>BTC 50일선</small><b class="${f.on ? 'up' : 'dn'}">${f.on ? '위 (켜짐)' : '아래 (꺼짐)'}</b><em>50일선 대비 ${pc1(f.gap)}</em></div>`);
  if (x.global) T.push(`<div class="tile"><small>BTC 점유율</small><b class="num">${(x.global.btcDom * 100).toFixed(1)}%</b><em>전체 ${usdShort(x.global.mcap)}</em></div>`);
  if (x.kimp && b.usd && x.kimp.coins.BTC) { const kp = x.kimp.coins.BTC / (b.usd * x.kimp.fx) - 1; T.push(`<div class="tile"><small>김치 프리미엄</small><b class="num">${pc1(kp)}</b><em>테더 ${Math.round(x.kimp.usdt).toLocaleString('ko-KR')}원</em></div>`); }
  return `<div class="tiles" style="grid-template-columns:repeat(2,minmax(0,1fr))">${T.join('')}</div><p class="note" style="margin:8px 0 0">${ftime(MKT.t)} 기준 · 4시간마다</p>
    <details class="sec in coinmore"><summary>코인 자세히 — 메이저 · 등락 상위 · 코인 섹터 · 펀딩</summary>${numTables()}</details>`;
}
function numTables() {
  if (!MKT) return '<div class="empty">숫자 시황이 아직 없어요.</div>';
  const x = MKT.extra; if (!x) return `<div class="md">${md(MKT.brief_md || '')}</div>`;
  const perp = x.perp?.majors || {}, out = [];
  out.push(`<h3>메이저</h3><div class="tbody"><table class="t"><thead><tr><th class="l">종목</th><th>가격 ($)</th><th>24시간</th><th>7일</th><th title="TSB7 진입선 = 직전 20일 최고가">20일 고점까지</th><th>펀딩 (8h)</th><th>미결제약정</th></tr></thead><tbody>${Object.entries(MKT.coins || {}).map(([s, c]) => c.error ? `<tr><td class="l"><b>${s}</b></td><td colspan="6" class="mute">못 가져옴</td></tr>` :
    `<tr><td class="l"><b>${s}</b></td><td class="num">${fpx(c.usd)}</td><td class="num">${pc1(c.chg24h)}</td><td class="num">${pc1(c.chg7d)}</td><td class="num">${c.tsb7.gap_to_entry <= 0 ? '<span class="tag up sm">돌파</span>' : (c.tsb7.gap_to_entry * 100).toFixed(1) + '%'}</td><td class="num">${perp[s] ? (perp[s].f8 * 100).toFixed(3) + '%' : '–'}</td><td class="num">${perp[s] ? usdShort(perp[s].oi) : '–'}</td></tr>`).join('')}</tbody></table></div>`);
  if (x.movers) {
    const li = (a) => a.map((d) => `<tr><td class="l"><b>${esc(d.sym)}</b></td><td class="num">${pc1(d.chg)}</td><td class="num mute">${usdShort(d.vol)}</td></tr>`).join('');
    out.push(`<h3>24시간 등락 상위 <small class="mute">바이낸스 현물, 거래대금 5백만$ 이상 · 오른 종목 ${Math.round(x.movers.breadth * 100)}%</small></h3><div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))"><table class="t"><thead><tr><th class="l">상승</th><th>24시간</th><th>거래대금</th></tr></thead><tbody>${li(x.movers.up.slice(0, 8))}</tbody></table><table class="t"><thead><tr><th class="l">하락</th><th>24시간</th><th>거래대금</th></tr></thead><tbody>${li(x.movers.down.slice(0, 8))}</tbody></table></div>`);
  }
  const T = MKT.sectorTrend;
  if (T) {
    const st = (n) => !n ? '–' : `<span class="${n > 0 ? 'up' : 'dn'}">${n > 0 ? '▲' : '▼'}${Math.abs(n)}일</span>`;
    const tb = (a, lab) => `<table class="t"><thead><tr><th class="l">${lab}</th><th>24시간</th><th>3일</th><th>7일</th><th>연속</th><th>시총</th></tr></thead><tbody>${a.map((r) => `<tr><td class="l">${esc(r.name)}</td><td class="num">${pc1(r.c1)}</td><td class="num">${pc1(r.c3)}</td><td class="num">${pc1(r.c7)}</td><td class="num">${st(r.streak)}</td><td class="num mute">${usdShort(r.mcap)}</td></tr>`).join('')}</tbody></table>`;
    out.push(`<h3>섹터 <small class="mute">CoinGecko 테마</small></h3><div class="tbody">${tb(T.up.slice(0, 6), '강한 섹터')}</div><div class="tbody" style="margin-top:8px">${tb(T.down.slice(0, 6), '약한 섹터')}</div>`);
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
  const S = e.summary || {};
  return `<button data-b="${esc(e.id)}" class="${on ? 'on' : ''}"><div class="when"><span class="tag kind k-${esc(e.kind || '')}">${fday(e.t)} ${KIND[e.kind] || '글'}</span><span class="hm">${fhm(e.t)}</span>${S.mood ? `<span class="tag sm ${moodCls(S.mood)}">${esc(S.mood)}</span>` : ''}</div><div class="hl">${esc(S.headline || e.title || '')}</div></button>`;
}

// ───────────────────────────── 시장 구조 (v3.4, 2026-12-11): 이번 주 일정 · 금리 기대 · 섹터 지도 · 밸류에이션
const EV_KO = { 'CPI m/m': '소비자물가 (전월비)', 'CPI y/y': '소비자물가 (전년비)', 'Core CPI m/m': '근원 소비자물가 (전월비)', 'Core CPI y/y': '근원 소비자물가 (전년비)',
  'PPI m/m': '생산자물가 (전월비)', 'Core PPI m/m': '근원 생산자물가 (전월비)', 'Federal Funds Rate': '연준 기준금리 결정', 'FOMC Statement': 'FOMC 성명', 'FOMC Press Conference': '파월 기자회견',
  'FOMC Economic Projections': 'FOMC 경제전망 (점도표)', 'FOMC Meeting Minutes': 'FOMC 의사록', 'Unemployment Claims': '신규 실업수당 청구', 'Non-Farm Employment Change': '비농업 고용 (만 명)',
  'Unemployment Rate': '실업률', 'Average Hourly Earnings m/m': '시간당 임금 (전월비)', 'Retail Sales m/m': '소매판매 (전월비)', 'Core Retail Sales m/m': '근원 소매판매',
  'Core PCE Price Index m/m': '근원 PCE 물가 (전월비)', 'ISM Manufacturing PMI': 'ISM 제조업 지수', 'ISM Services PMI': 'ISM 서비스업 지수', 'JOLTS Job Openings': '구인 건수 (JOLTS)',
  'Prelim UoM Consumer Sentiment': '미시간 소비자심리 (예비)', 'Prelim UoM Inflation Expectations': '미시간 기대 인플레 (예비)', 'Advance GDP q/q': 'GDP 속보치', 'ADP Non-Farm Employment Change': 'ADP 민간 고용',
  'BOJ Policy Rate': '일본은행 기준금리', 'Main Refinancing Rate': 'ECB 기준금리', 'Monetary Policy Statement': '통화정책 성명', 'CB Consumer Confidence': '콘퍼런스보드 소비자신뢰', 'Empire State Manufacturing Index': '뉴욕 제조업 지수', 'Philly Fed Manufacturing Index': '필라델피아 제조업 지수' };
const evKo = (t) => EV_KO[t] || EV_KO[String(t).replace(/^(Prelim|Flash|Final|Revised) /, '')] || t;
function calBox() {
  const C = NEWS?.cal;
  if (!C || (!C.econ?.length && !C.earn?.length)) return '<div class="empty">이번 주 일정을 아직 받지 못했어요 (4시간마다 갱신).</div>';
  const nowT = now(), kd = (t) => new Date(t + KSTS * 1000), wd = '일월화수목금토', today = kday();
  const byDay = {};
  for (const e of C.econ || []) { const d = kd(e.t).toISOString().slice(0, 10); (byDay[d] ||= []).push(e); }
  const day = (d) => { const x = new Date(d + 'T00:00:00Z'); return `${x.getUTCMonth() + 1}/${x.getUTCDate()} (${wd[x.getUTCDay()]})`; };
  const row = (e) => {
    const past = e.t < nowT, hm = kd(e.t).toISOString().slice(11, 16), sur = e.sur;
    return `<li class="${past ? 'past' : ''} ${e.imp === 'High' ? 'hi' : ''}"><time class="num">${hm}</time><span class="cur">${esc(e.cur)}</span><div><b>${e.imp === 'High' ? '★ ' : ''}${esc(evKo(e.title))}</b>
      <small>${e.act ? `실제 <b class="num">${esc(e.act)}</b> · ` : ''}예상 <span class="num">${esc(e.fc || '–')}</span> · 이전 <span class="num">${esc(e.prev || '–')}</span>${sur ? ` · <em class="${cls(sur)}">예상보다 ${sur > 0 ? '+' : ''}${+sur.toFixed(3)}</em>` : sur === 0 ? ' · <em>예상과 같음</em>' : ''}</small></div></li>`;
  };
  const allDays = Object.keys(byDay).sort(), days = ui.calPast ? allDays : allDays.filter((d) => d >= today), nPast = allDays.length - days.length;
  const econ = days.map((d) => `<div class="cday${d === today ? ' today' : ''}"><h4>${day(d)}${d === today ? ' <span class="tag sm">오늘</span>' : ''}</h4><ul>${byDay[d].map(row).join('')}</ul></div>`).join('');
  const EA = (C.earn || []).filter((x) => x.day >= new Date(now() - 5 * 3600e3).toISOString().slice(0, 10)), eMore = ui.earnMore ? EA : EA.slice(0, 6);
  const earn = EA.length ? `<div class="cday"><h4>미국 대형주 실적 <small class="mute">미국 날짜 · 장 전 = 한국 밤 22:30 전 · 장 후 = 한국 새벽</small></h4><ul>${eMore.map((x) => `<li><time class="num">${x.day.slice(5).replace('-', '/')}</time><span class="cur">${esc(x.when)}</span><div><b>${esc(x.sym)}</b> <span class="mute">${esc(x.name)}</span><small>시가총액 ${(x.cap * 10).toLocaleString()}억 달러 · EPS 예상 ${esc(x.eps || '–')}</small></div></li>`).join('')}</ul>${EA.length > 6 ? `<button class="linkbtn sm" data-earnmore>${ui.earnMore ? '접기' : `실적 ${EA.length - 6}개 더 보기`}</button>` : ''}</div>` : '';
  const tog = (ui.calPast || nPast) ? `<button class="btn2 sm" data-calpast style="margin-bottom:8px">${ui.calPast ? '지난 발표 숨기기' : `지난 발표 보기 (${nPast}일)`}</button>` : '';
  return `${tog}<div class="cal">${econ || '<div class="empty">이번 주 남은 중요 발표가 없어요.</div>'}${earn}</div><p class="note" style="margin-top:6px">한국 시간 · ★ = 시장을 크게 움직이는 발표 · 실제값은 발표 뒤 다음 갱신 때 채워져요 · 출처 ForexFactory·나스닥${C.errors && Object.keys(C.errors).length ? ` · 못 받음: ${esc(Object.keys(C.errors).join(', '))}` : ''}</p>`;
}
function ratesBox() {
  const v = (k) => { const it = M(k); return it?.pts?.length ? it.pts[it.pts.length - 1][1] : null; };
  let e = v('effr'), rg = M('effr')?.range, adj = '';
  const b3 = v('us3m'), b2 = v('us2y'), b10 = v('us10y');
  if (e == null || b3 == null) return '<div class="empty">금리 자료를 기다리는 중</div>';
  { // 이번 주 FOMC 결정이 실효금리(하루 늦게 발표)보다 나중이면 결정 폭만큼 옮겨서 봄
    const f = (NEWS?.cal?.econ || []).find((x) => x.title === 'Federal Funds Rate' && x.act), ep = M('effr').pts, num = (x) => parseFloat(String(x).replace(/[^\d.-]/g, ''));
    if (f && f.prev && f.t / 1000 > ep[ep.length - 1][0]) { const dlt = num(f.act) - num(f.prev); if (isFinite(dlt) && dlt) { e += dlt; if (rg) rg = rg.map((x) => +(x + dlt).toFixed(2)); adj = ` · 이번 FOMC ${dlt > 0 ? '+' : ''}${Math.round(dlt * 100)}bp 반영한 추정`; } }
  }
  const d3 = (b3 - e) * 100, d2 = b2 != null ? (b2 - e) * 100 : null, sp = b10 != null ? (b10 - b3) * 100 : null;
  const fomc = (NEWS?.cal?.econ || []).find((x) => x.title === 'Federal Funds Rate');
  const n3 = Math.round(d3 / 25), lab = (n) => n === 0 ? '변화 없음' : `${Math.abs(n)}회 ${n > 0 ? '인상' : '인하'}`;
  const bars = [['실효', e], ['3개월', b3], ['2년', b2], ['10년', b10]].filter((x) => x[1] != null);
  const mx = Math.max(...bars.map((x) => x[1])), mn = Math.min(...bars.map((x) => x[1])) - 0.5;
  return `<div class="rates">
    <div class="curve">${bars.map(([n, x]) => `<div><i style="height:${Math.max(6, (x - mn) / (mx - mn) * 100)}%"></i><b class="num">${x.toFixed(2)}</b><small>${n}</small></div>`).join('')}</div>
    <div class="pro">
      <div><small>연준 목표 범위 · 실효금리</small><b class="num">${rg ? `${rg[0]}~${rg[1]}%` : '–'} · ${e.toFixed(2)}%</b><em>뉴욕 연준 발표 (하루 늦음)${adj}</em></div>
      <div><small>3개월 안 반영된 변화 (근사)</small><b class="num ${cls(d3)}">${d3 > 0 ? '+' : ''}${Math.round(d3)}bp ≈ ${lab(n3)}</b><em>3개월 국채 − 실효금리 · 국채가 실효금리보다 보통 몇 bp 낮게 거래돼 근사치</em></div>
      ${d2 != null ? `<div><small>2년 − 실효금리</small><b class="num ${cls(d2)}">${d2 > 0 ? '+' : ''}${Math.round(d2)}bp</b><em>${d2 > 25 ? '2년 안에 금리가 더 오를 거라는 쪽' : d2 < -25 ? '2년 안에 내릴 거라는 쪽' : '대체로 지금 수준 유지'} (기간 프리미엄 포함)</em></div>` : ''}
      ${sp != null ? `<div><small>10년 − 3개월 (곡선 기울기)</small><b class="num ${sp < 0 ? 'dn' : ''}">${sp > 0 ? '+' : ''}${Math.round(sp)}bp</b><em>${sp < 0 ? '역전 — 뉴욕 연준이 쓰는 경기침체 경고' : '정상 (우상향)'}</em></div>` : ''}
      ${fomc ? `<div style="grid-column:1/-1"><small>이번 주 FOMC</small><b class="num">${fomc.act ? `결정 ${esc(fomc.act)}` : '발표 전'} · 예상 ${esc(fomc.fc || '–')} · 이전 ${esc(fomc.prev || '–')}</b><em>${new Date(fomc.t + KSTS * 1000).toISOString().slice(5, 16).replace('T', ' ').replace('-', '/')} 한국 시간</em></div>` : ''}
    </div>
    <p class="note">회의별 인상·인하 확률(CME FedWatch)은 유료 선물 자료라 대신 국채 금리 차로 근사해요.</p></div>`;
}
function sectorBox() {
  const S = MACRO?.sectors;
  if (!S?.rows?.length) return '<div class="empty">섹터 자료를 기다리는 중</div>';
  const h = ui.secH || 'm1', H = [['d1', '오늘'], ['w1', '1주'], ['m1', '1개월'], ['m3', '3개월'], ['ytd', '올해']];
  const R = S.rows.slice().sort((a, b) => (b[h] ?? -9) - (a[h] ?? -9));
  const mx = Math.max(0.01, ...R.map((x) => Math.abs(x[h] || 0)));
  const a50 = R.filter((x) => x.a50).length, a200 = R.filter((x) => x.a200).length, n = R.length;
  const rr = S.rsp || [], r3 = rr.length > 64 ? rr[rr.length - 1][1] / rr[rr.length - 64][1] - 1 : null, r1 = rr.length > 22 ? rr[rr.length - 1][1] / rr[rr.length - 22][1] - 1 : null;
  return `<div class="seg sm" style="margin-bottom:8px">${H.map(([k, t]) => `<button data-sech="${k}" class="${h === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="secs">${R.map((x) => { const v = x[h] || 0, a = Math.min(1, Math.abs(v) / mx); return `<div class="sec ${cls(v)}" style="--a:${(0.12 + a * 0.55).toFixed(2)}" title="${esc(x.sym)} · 50일선 ${x.a50 ? '위' : '아래'} · 200일선 ${x.a200 ? '위' : '아래'}"><span>${esc(x.name)}</span><b class="num">${fpct(v, 1)}</b><small>${x.a200 ? '200일선 위' : '200일선 아래'}</small></div>`; }).join('')}</div>
    <div class="pro" style="margin-top:8px">
      <div><small>시장 폭 — 섹터 50일선 · 200일선 위</small><b class="num">${a50}/${n} · ${a200}/${n}</b><em>${a200 >= 8 ? '넓게 오르는 건강한 장' : a200 <= 3 ? '대부분 섹터가 장기 추세 아래 — 약세 폭' : '섞여 있음'}</em></div>
      <div><small>동일가중 ÷ 시총가중 (RSP/SPY)</small><b class="num">1개월 ${sgn(r1)} · 3개월 ${sgn(r3)}</b><em>${r3 == null ? '' : r3 < -0.03 ? '소수 대형주만 오르는 좁은 장' : r3 > 0.03 ? '대형주보다 나머지가 강함 — 폭이 넓어지는 중' : '쏠림 변화 작음'}</em></div>
    </div><p class="note">S&P500 11개 섹터 ETF (SPDR) · 빨강 = 오름 · 종목 단위 '200일선 위 종목 비율' 대신 섹터로 본 폭</p>`;
}
function valBox() {
  const V = MACRO?.val;
  if (!V?.cape) return '<div class="empty">밸류에이션 자료를 기다리는 중</div>';
  const top = (p) => Math.max(1, Math.round((1 - p) * 100)), nr = V.near || {};
  const pts = (V.series || []).map(([d, v]) => [Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, 1) / 1000, v]);
  const B = V.buckets || [];
  const cur = B.findIndex((b) => V.cape >= b.lo && V.cape <= b.hi + 1e-9);
  return `<div class="val">
    <div class="vhead"><div><small>실러 CAPE (경기조정 PER) · ${esc(V.month)}</small><b class="num big">${V.cape.toFixed(1)}</b><em>1881년 이후 상위 <b>${top(V.pct_all)}%</b> · 1990년 이후 상위 <b>${top(V.pct_90)}%</b> · 역대 최고 ${V.max_all.toFixed(1)} · 중앙값 ${V.med_all.toFixed(1)} (1990~ ${V.med_90.toFixed(1)})</em></div>
      <div class="vsp">${sparkSvg(pts, 365 * 40, 54)}<small class="mute">1990~</small></div></div>
    <div class="pro">
      ${V.ecy != null ? `<div><small>초과 CAPE 수익률</small><b class="num ${V.ecy < 1 ? 'dn' : ''}">${V.ecy > 0 ? '+' : ''}${V.ecy.toFixed(2)}%p</b><em>1/CAPE ${(100 / V.cape).toFixed(2)}% − 10년 실질금리 ${V.real10?.toFixed(2)}% · 주식이 물가연동국채보다 더 줄 것으로 보이는 몫. ${V.ecy < 1 ? '거의 없음 — 역사적으로 드문 수준' : V.ecy > 4 ? '넉넉함' : '보통'}</em></div>` : ''}
      ${V.pe ? `<div><small>확정 실적 기준 PER</small><b class="num">${V.pe}</b><em>${esc(V.pe_month)} 기준 (실적 발표가 몇 달 늦음)</em></div>` : ''}
    </div>
    <div class="brt" style="margin-top:8px"><div class="brh"><b>CAPE 구간별 이후 10년 실질 연수익 (S&P500, 배당 재투자, 1881~${esc(V.fut_until || '')})</b><span class="note">중앙값 · 하위 10%</span></div>
      <table><thead><tr><th>CAPE 구간</th><th>중앙값</th><th>하위 10%</th><th>표본(월)</th></tr></thead><tbody>
      ${B.map((b, i) => `<tr class="${i === cur ? 'now' : ''}"><td>${i === cur ? '▶ ' : ''}${b.lo} ~ ${b.hi}</td><td class="num ${cls(b.med)}">${fpct(b.med, 1)}</td><td class="num ${cls(b.p10)}">${fpct(b.p10, 1)}</td><td class="num mute">${b.n}</td></tr>`).join('')}
      ${nr.n ? `<tr class="now"><td>지금과 비슷 (${nr.lo}~${nr.hi})</td><td class="num ${cls(nr.med)}">${fpct(nr.med, 1)}</td><td class="num ${cls(nr.worst)}">최악 ${fpct(nr.worst, 1)}</td><td class="num mute">${nr.n}</td></tr>` : ''}
      </tbody></table>
      <div class="note">${nr.n ? `지금과 비슷한 CAPE 는 ${esc(nr.years[0])}~${esc(nr.years[nr.years.length - 1])}년 한 시기뿐이라 표본이 작아요 (2017년 이후 고평가 구간은 아직 10년이 안 지남). ` : ''}밸류에이션은 1~2년 타이밍에는 거의 쓸모없고, 10년 기대수익과 관련이 있어요. 높다고 팔 신호가 아니라 '앞으로의 기대치를 낮춰 잡을 근거'로 써요. <b>매매 타이밍 신호 아님.</b></div></div>
    <p class="note">자료: 실러 CAPE (datahub s-and-p-500, 월별) · 하루 한 번 갱신</p></div>`;
}

const isWide = () => window.matchMedia('(min-width: 1280px)').matches;
const wideCols = () => window.matchMedia('(min-width: 1700px)').matches ? 3 : 2;
const layoutKey = () => isWide() ? 'w' + wideCols() : 'n';
let lastWide = null;
window.addEventListener('resize', () => { clearTimeout(window.__rz); window.__rz = setTimeout(() => { const w = layoutKey(); if (lastWide !== null && w !== lastWide && ui.page === 'home') renderPage(); lastWide = w; }, 250); });
async function pageHome(el) {
  lastWide = layoutKey();
  if (!ghOn()) return needGH(el, '시장 지표·뉴스·브리핑');
  if (!MACRO && !NEWS && !SHARED.live) { el.innerHTML = '<div class="pg"><div class="empty">불러오는 중…</div></div>'; return; }
  const d = new Date(now() + KSTS * 1000), wd = '일월화수목금토'[d.getUTCDay()];
  const list = BRIEFS.filter((x) => x.kind !== 'review').sort((a, b) => b.t - a.t);
  if (!ui.brief || !list.some((x) => x.id === ui.brief)) ui.brief = list[0]?.id || '';
  const upd = Math.max(MACRO?.t || 0, NEWS?.t || 0);
  const pro = cfg.homeMode === 'pro', tab = ui.homeTab || 'keys';
  const TABS = [['keys', '핵심 지표', () => `<p class="sub">누르면 설명과 큰 차트 · 오늘 변화 · 최근 1개월 · 지금 수준</p><div class="keys">${KEYS.map(keyCard).join('')}</div>`],
    ['cal', '일정', () => calBox()], ['rates', '금리 기대', () => `<p class="sub">기준금리 · 3개월 · 2년 · 10년 국채 금리로 본 근사치</p>${ratesBox()}`],
    ['sec', '섹터·시장 폭', () => sectorBox()], ['val', '밸류에이션', () => valBox()], ['hot', '뉴스', () => `<h3 class="h3s">여러 언론이 함께 다룬 뉴스 <small class="mute">지난 24시간</small></h3><div class="hot">${hotBox()}</div><div class="news" style="margin-top:12px">${newsBox()}</div>`]];
  const L3 = [['주요 종목 <small>미국 빅테크 · 반도체 · 한국 대표주</small>', () => stockBox()], ['세계 시장 전체 <small>지표 36개</small>', () => macroBlock()],
    ['경제 공부 <small>하루 한 개념</small>', () => `<div class="learn">${learnBox()}</div>`], ['코인 시장', () => coinTiles()]];
  const wide = isWide(); $('.app')?.classList.toggle('wide', wide);
  const dateRow = `<div class="today"><span class="date">${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${wd}요일</span>${sessions().map(([n, o, t]) => `<span class="pill ${o ? 'open' : ''}"><i></i>${n} ${t}</span>`).join('')}<span class="grow"></span><span class="note" id="liveStat">${liveTxt(upd)}</span><span class="seg sm modeseg" title="간편: 핵심만 · 프로: 모든 카드 펼침"><button data-hm="simple" class="${pro ? '' : 'on'}">간편</button><button data-hm="pro" class="${pro ? 'on' : ''}">프로</button></span></div>`;
  const briefHtml = `<section class="pg s12" id="briefSec"><h2 class="pt">브리핑 <small>Claude 가 매일 09:20 아침 · 21:20 저녁에 정리</small></h2><div class="mk" style="margin-top:12px"><div class="blist2" id="blist">${list.slice(0, 61).map((x) => listItem(x, x.id === ui.brief)).join('')}<div id="barch" class="barch"><button class="btn2 sm" id="barchBtn">지난 달 요약 보기 (30일 지난 브리핑)</button></div></div><div id="bview" style="min-width:0;max-width:1400px"></div></div></section>`;
  if (wide) {
    // 줄 맞춤 격자 대신 '세로 열' 배치: 카드 높이가 달라도 빈칸이 안 생김 (가로 1700px 이상 3열, 그 아래 2열)
    const card = (k) => { const t = TABS.find((x) => x[0] === k); return `<section class="pg" id="sec-${k}"><h2 class="pt">${t[1]}</h2>${t[2]()}</section>`; };
    const fold = (i) => `<section class="pg l3w"><details class="l3d" data-l3="${i}"${pro ? ' open' : ''}><summary>${L3[i][0]}</summary><div class="l3b">${pro ? L3[i][1]() : ''}</div></details></section>`;
    const COLS = wideCols() === 3 ? [['cal', 'sec', 'l3:2'], ['rates', 'val', 'l3:3'], ['hot', 'l3:0']] : [['cal', 'rates', 'sec', 'l3:2'], ['val', 'hot', 'l3:0', 'l3:3']];
    const put = (x) => x.startsWith('l3:') ? fold(+x.slice(3)) : card(x);
    el.innerHTML = `<div class="dgrid">
      <section class="pg s12">${dateRow}${todayBox()}</section>
      ${card('keys').replace('class="pg"', 'class="pg s12"')}
      <div class="dcols s12">${COLS.map((c) => `<div class="dcol">${c.map(put).join('')}</div>`).join('')}</div>
      ${fold(1).replace('class="pg l3w"', 'class="pg l3w s12"')}
      ${briefHtml}</div>`;
  } else
  el.innerHTML = `<div class="home1">
    <section class="pg" style="--o:1"><div class="today"><span class="date">${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${wd}요일</span>${sessions().map(([n, o, t]) => `<span class="pill ${o ? 'open' : ''}"><i></i>${n} ${t}</span>`).join('')}<span class="grow"></span><span class="note" id="liveStat">${liveTxt(upd)}</span><span class="seg sm modeseg" title="간편: 핵심만 · 프로: 모든 카드 펼침"><button data-hm="simple" class="${pro ? '' : 'on'}">간편</button><button data-hm="pro" class="${pro ? 'on' : ''}">프로</button></span></div>
      ${todayBox()}</section>
    ${pro ? TABS.map(([k, t, f]) => `<section class="pg" id="sec-${k}"><h2 class="pt">${t}</h2>${f()}</section>`).join('')
      : `<section class="pg" id="deep"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2 class="pt" style="margin:0">시장 깊이 <small>필요할 때 하나씩</small></h2><div class="seg sm tabseg">${TABS.map(([k, t]) => `<button data-ht="${k}" class="${tab === k ? 'on' : ''}">${t}</button>`).join('')}</div></div><div id="deepBody" style="margin-top:12px">${TABS.find((x) => x[0] === tab)[2]()}</div></section>`}
    <section class="pg l3">${L3.map(([t, f], i) => `<details class="l3d"${pro ? ' open' : ''}><summary>${t}</summary><div class="l3b">${pro ? f() : ''}</div></details>`).join('')}</section>
  </div>
  <section class="pg" id="briefSec"><h2 class="pt">브리핑 <small>Claude 가 매일 09:20 아침 · 21:20 저녁에 정리</small></h2><div class="mk" style="margin-top:12px"><div class="blist2" id="blist">${list.slice(0, 61).map((x) => listItem(x, x.id === ui.brief)).join('')}<div id="barch" class="barch"><button class="btn2 sm" id="barchBtn">지난 달 요약 보기 (30일 지난 브리핑)</button></div></div><div id="bview" style="min-width:0;max-width:820px"></div></div></section>`;
  const bindDeep = (root) => {
    $$('[data-mk]', root).forEach((b) => b.onclick = (e) => { e.preventDefault(); macroBig(b.dataset.mk); });
    $$('[data-mr]', root).forEach((b) => b.onclick = () => { cfg.macroRange = +b.dataset.mr; saveCfg(); pageHome(el); });
    $$('.news', root).forEach((n) => bindNews(n));
    $$('.learn', root).forEach((n) => bindLearn(n));
    $$('[data-sech]', root).forEach((b) => b.onclick = () => { ui.secH = b.dataset.sech; const box = b.closest('#deepBody, #sec-sec'); const keepH = box.id === 'sec-sec' ? '<h2 class="pt">섹터·시장 폭</h2>' : ''; box.innerHTML = keepH + sectorBox(); bindDeep(box); });
    $$('[data-earnmore]', root).forEach((b) => b.onclick = () => { ui.earnMore = !ui.earnMore; const box = b.closest('#deepBody, #sec-cal'); box.innerHTML = (box.id === 'sec-cal' ? '<h2 class="pt">일정</h2>' : '') + calBox(); bindDeep(box); });
    $$('[data-calpast]', root).forEach((b) => b.onclick = () => { ui.calPast = !ui.calPast; const box = b.closest('#deepBody, #sec-cal'); box.innerHTML = (box.id === 'sec-cal' ? '<h2 class="pt">일정</h2>' : '') + calBox(); bindDeep(box); });
  };
  bindDeep(el);
  $$('[data-hm]', el).forEach((b) => b.onclick = () => { cfg.homeMode = b.dataset.hm; saveCfg(); pageHome(el); });
  $$('[data-ht]', el).forEach((b) => b.onclick = () => { ui.homeTab = b.dataset.ht; $$('[data-ht]', el).forEach((x) => x.classList.toggle('on', x === b)); const box = $('#deepBody', el); box.innerHTML = TABS.find((x) => x[0] === ui.homeTab)[2](); bindDeep(box); });
  $$('.l3d', el).forEach((dd, i) => dd.addEventListener('toggle', () => { const body = $('.l3b', dd); const j = dd.dataset.l3 != null ? +dd.dataset.l3 : i; if (dd.open && !body.innerHTML) { body.innerHTML = L3[j][1](); bindDeep(body); } }));
  $$('[data-ht2]', el).forEach((b) => b.onclick = () => { const k = b.dataset.ht2; if (wide) { $(`#sec-${k}`, el)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (cfg.homeMode === 'pro') { $(`#sec-${k}`, el)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    ui.homeTab = k; $$('[data-ht]', el).forEach((x) => x.classList.toggle('on', x.dataset.ht === k)); const box = $('#deepBody', el); if (box) { box.innerHTML = TABS.find((x) => x[0] === k)[2](); bindDeep(box); $('#deep', el).scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
  $$('.tape [data-mk]', el).forEach((b) => b.onclick = () => macroBig(b.dataset.mk));
  $$('[data-goto-brief]', el).forEach((b) => b.onclick = () => { ui.brief = b.dataset.gotoBrief; showBrief(); $('#briefSec').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $$('#blist [data-b]').forEach((b) => b.onclick = () => { ui.brief = b.dataset.b; $$('#blist [data-b]').forEach((x) => x.classList.toggle('on', x === b)); showBrief(); });
  showBrief();
  $('#barchBtn', el) && ($('#barchBtn', el).onclick = async () => {
    const box = $('#barch', el); box.innerHTML = '<span class="note">불러오는 중…</span>';
    const A = (await ghJSON('desk/briefings/archive/index.json').catch(() => null))?.data || [];
    box.innerHTML = A.length ? A.slice().reverse().map((a) => `<button class="bitem" data-arch="${esc(a.path)}"><b>${esc(a.month)} 월별 요약</b><small>${a.n}개 브리핑 · 한 줄 요약</small></button>`).join('') : '<span class="note">아직 월별 요약이 없어요.</span>';
    $$('[data-arch]', box).forEach((b) => b.onclick = async () => {
      ui.brief = 'arch'; $$('#blist [data-b]').forEach((x) => x.classList.remove('on')); $$('[data-arch]', box).forEach((x) => x.classList.toggle('on', x === b));
      const v = $('#bview'); v.innerHTML = '<div class="empty">불러오는 중…</div>';
      const t = await ghText(b.dataset.arch).catch(() => null);
      v.innerHTML = t == null ? '<div class="empty">불러오지 못했어요</div>' : `<div class="doc md">${md(t.replace(/ <!-- [^>]+ -->/g, ''))}</div>`;
    });
  });
  function bindNews(box) {
    $$('[data-nc]', box).forEach((b) => b.onclick = () => { ui.ncat = b.dataset.nc; ui.nmore = false; renderNews(box); });
    const m = $('#nMore', box); if (m) m.onclick = () => { ui.nmore = !ui.nmore; renderNews(box); };
  }
  function renderNews(box) { box.innerHTML = `<h2 class="pt">뉴스 <small>${NEWS?.t ? ago(NEWS.t) + ' 받음 · 2시간마다' : ''}</small></h2>${newsBox()}`; bindNews(box); }
  function bindLearn(box) {
    $$('[data-lo]', box).forEach((b) => b.onclick = () => { ui.lo = +b.dataset.lo ? (ui.lo || 0) + +b.dataset.lo : 0; box.innerHTML = '<h2 class="pt">경제 공부 <small>하루 한 개념</small></h2>' + learnBox(); bindLearn(box); });
    $$('[data-mk]', box).forEach((b) => b.onclick = () => macroBig(b.dataset.mk));
  }
}
async function showBrief() {
  const v = $('#bview'); if (!v) return;
  $$('#blist [data-b]').forEach((x) => x.classList.toggle('on', x.dataset.b === ui.brief));
  const e = BRIEFS.find((x) => x.id === ui.brief);
  if (!e) { v.innerHTML = '<div class="empty">브리핑이 아직 없어요.</div>'; return; }
  v.innerHTML = '<div class="empty">불러오는 중…</div>';
  if (BRIEF_TXT[e.id] == null) BRIEF_TXT[e.id] = await ghText(e.path).catch(() => null);
  if (ui.brief !== e.id || !$('#bview')) return;
  $('#bview').innerHTML = BRIEF_TXT[e.id] == null ? '<div class="empty">불러오지 못했어요</div>' : docHtml(e, BRIEF_TXT[e.id]);
}

// ───────────────────────────── 코인 / 주식 나누기 (자동매매 · 검증)
function mktBar(key, sub, cnt) {
  const v = cfg[key] || 'coin';
  return `<div class="mktbar"><div class="seg big">${[['coin', '코인'], ['stock', '주식']].map(([k, t]) => `<button data-mkt="${k}" class="${v === k ? 'on' : ''}">${t}${cnt ? ` <span class="num mute">${cnt[k]}</span>` : ''}</button>`).join('')}</div><span class="note">${esc(sub)}</span></div>`;
}
function bindMkt(el, key, redraw) {
  $$('[data-mkt]', el).forEach((b) => b.onclick = () => { if (cfg[key] === b.dataset.mkt) return; cfg[key] = b.dataset.mkt; saveCfg(); if (autoChart) { autoChart.remove(); autoChart = null; } redraw(); });
}
function stockAutoPlan() {
  return `<div class="pg"><h2 class="pt">주식 <small>매매 봇 대신 적립 + 자산배분</small></h2><p class="sub">주말 연구(규칙·팩터 약 1,700개) → 매매로 지수를 이기는 규칙은 없음. 원화 기준 자산배분 검증(12-06) → 아래 구성. 자세한 건 검증 탭 '주식'</p>
    <div class="tiles">
      <div class="tile"><small>중심 · 70~80%</small><b style="font-size:16px">S&P500 환노출 ETF</b><em>이름에 (H) 붙은 환헤지형은 피하기 — 위기 때 원/달러가 뛰어 낙폭을 반으로 줄여 줌 (달러 −51% → 원화 −22%)</em></div>
      <div class="tile"><small>보험 · 10~20%</small><b style="font-size:16px">금현물 ETF</b><em>수익 기대 X · 낙폭과 회복 기간을 줄이는 몫 (회복 29 → 15개월)</em></div>
      <div class="tile"><small>선택 · 0~15%</small><b style="font-size:16px">국고채 10년</b><em>S&P 와 상관 0.03 · 낙폭 −17% → −14% · 미국채보다 원화 투자자에게 나음</em></div>
      <div class="tile"><small>코인 칸 · 10% 안쪽</small><b style="font-size:16px">TSB7 계좌</b><em>실전 이행을 정하면 · 수익을 1/4 로 깎아도 전체 낙폭은 줄었음</em></div>
    </div>
    <div class="concl" style="margin-top:12px"><b>담는 곳 · 규칙</b>연금저축(연 600만 · 세액공제 13.2~16.5%) → ISA → 일반 계좌 순서 · 리밸런싱 연 1회 · 1~3년 안에 쓸 돈(결혼·정착)은 주식 말고 예금·CMA·단기채 · 폭락에 팔지 않기</div>
    <p class="note" style="margin-top:8px">대기: K8 변동성 맞춤(보류) 관찰 여부 · 국장 종목 팩터(KRX 잠금 해제 뒤)</p></div>`;
}

// ───────────────────────────── 자동매매: 요약 · 계좌 (묶음별) · 수익률 그래프 · TSB7 대기 · 규칙
let autoChart = null;
const BOT_GROUPS = [['TSB7 추세 (4시간봉 20일 고점 돌파)', ['A', 'B', 'C', 'D']], ['급락 매수 · 저점 반등', ['E', 'F', 'G']], ['B-Xtrender', ['H', 'I']], ['Claude 연습 계좌', ['CL']], ['비교 기준선', ['BH', 'BF']]];
function pageAuto(el) {
  if (cfg.autoMkt === 'stock') { el.innerHTML = mktBar('autoMkt', '주식 (미장·국장)') + stockAutoPlan(); bindMkt(el, 'autoMkt', () => pageAuto(el)); return; }
  if (!ghOn()) return needGH(el, '자동매매 기록');
  if (!BOT) { el.innerHTML = `<div class="pg"><div class="empty">${SHARED.live ? '봇 기록을 읽지 못했어요 — 5분 뒤 다시 시도해요.' : '봇 기록 불러오는 중…'}</div></div>`; return; }
  if (autoChart) { autoChart.remove(); autoChart = null; }
  const rec = Object.fromEntries((BOT.rec || []).map((r) => [r.acct, r]));
  const cl = clRow();
  const all = BOT.rows.concat(cl ? [cl] : []), byA = Object.fromEntries(all.map((r) => [r.a, r]));
  const live = all.filter((r) => !BOT_BENCH.has(r.a));
  const holding = live.filter((r) => r.last.holdings).length;
  const best = live.slice().sort((a, b) => +b.last.ret - +a.last.ret)[0];
  const x0 = BOT.rows[0]?.last || {};
  const bh = byA.BH;
  const fOn = x0.btc_filter_4h === 'True';
  const tp = (v) => v == null || !isFinite(v) ? '–' : Math.round(v * 100) + '%';
  const span = Math.max(0.05, ...all.map((r) => Math.abs(+r.last.ret) || 0));
  const row = (r) => {
    const x = r.last, c = rec[r.a], dip = BOT_DIP.has(r.a), col = BC()[r.a], ret = +x.ret;
    const w = Math.min(50, Math.abs(ret) / span * 50);
    const ontime = !r.cl && !dip && c && Math.abs(+c.ontime_ret - ret) > 0.0005 ? `<small class="mute" title="하루 한 번 대조 실행이 놓친 매수·늦은 매도를 반영한 값">제때 ${fpct(+c.ontime_ret, 1)}</small>` : '';
    const eq = r.cl ? (+x.equity).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' $' : fman(+x.equity) + '원';
    const dd = pc1(mdd([r.base || 1e7, ...r.hist])), trades = `${r.n ?? 0}회${r.win != null ? ' · ' + tp(r.win) : ''}`;
    return `<div class="brow${BOT_BENCH.has(r.a) ? ' bench' : ''}">
      <div class="bn"><i class="sw" style="background:${col}"></i><div style="min-width:0"><div><b>${r.cl ? 'Claude' : r.a}</b>${botTags(r.a)}</div><div class="bd" title="${esc(r.cl ? BOT_SHORT.CL : BOT_NAME[r.a])}">${esc(r.cl ? BOT_SHORT.CL : BOT_NAME[r.a])}</div></div></div>
      <div class="rbar"><b class="num ${cls(ret)}">${fpct(ret, 1)}</b><div class="rt"><i style="${ret >= 0 ? `left:50%;width:${w}%` : `right:50%;width:${w}%`};background:var(--${ret >= 0 ? 'up' : 'dn'})"></i></div>${ontime}</div>
      <div class="num dsk">${eq}</div><div class="num dsk">${dd}</div><div class="num dsk">${trades}</div>
      <div class="hold">${x.holdings ? holdTxt(x.holdings) : '<span class="mute dsk">현금</span>'}</div>
      <div class="dsk">${spark(r.hist)}</div><div class="dsk">${r.cl ? '<span class="mute">–</span>' : bandCell(r)}</div>
      <div class="mob"><span>평가 <b class="num">${eq}</b></span><span>최대 낙폭 <b class="num">${dd}</b></span><span>거래 <b class="num">${trades}</b></span>${r.cl ? '' : `<span>${bandCell(r)}</span>`}</div></div>`;
  };
  el.innerHTML = mktBar('autoMkt', '코인 (업비트·바이낸스)') + `<div class="pg"><h2 class="pt">자동매매 <small>${esc(String(x0.time_kst || '').slice(5))} 갱신 · 4시간봉 마감마다${SHARED.live ? '' : SHARED.t ? ` · <span class="acc">${ftime(SHARED.t)} 에 읽은 기록 — 새로 읽는 중…</span>` : ''}</small></h2><p class="sub">업비트 원화 가상매매 봇 (각 1천만원 시작) + Claude 연습 계좌 (2만 USDT)</p>
      <div class="tiles">
        <div class="tile"><small>BTC 50일선 필터</small><b class="${fOn ? 'up' : 'dn'}">${fOn ? '켜짐' : '꺼짐'}</b><em>${fOn ? '추세 봇들이 새로 살 수 있어요' : '하락장 — 대부분 현금으로 대기'}</em></div>
        <div class="tile"><small>보유 중인 계좌</small><b class="num">${holding} <em>/ ${live.length}</em></b><em>${holding ? '아래 보유 칸 참고' : '모두 현금'}</em></div>
        <div class="tile"><small>가장 좋은 계좌</small>${best && +best.last.ret !== 0 ? `<b class="num ${cls(+best.last.ret)}">${(best.cl ? 'Claude' : best.a) + ' ' + fpct(+best.last.ret, 1)}</b><em>${esc(best.cl ? BOT_SHORT.CL : BOT_NAME[best.a])}</em>` : '<b class="num">–</b><em>아직 거래한 계좌가 없어요</em>'}</div>
        <div class="tile"><small>비교: BTC 그냥 보유</small><b class="num ${cls(+bh?.last.ret)}">${bh ? fpct(+bh.last.ret, 1) : '–'}</b><em>봇이 이걸 이겨야 의미가 있어요</em></div>
      </div></div>
    <div class="pg"><h2 class="pt">계좌별 성적 <small>수익률 = 시작 자금 대비</small></h2>
      <div class="bhead"><span>계좌</span><span>수익률</span><span>평가액</span><span>최대 낙폭</span><span>거래 · 승률</span><span>보유</span><span>추이</span><span title="과거 같은 날수 동안의 수익률 범위 (2019~, 봇 규칙 그대로 계산)">정상 범위</span></div>
      <div class="bots">${BOT_GROUPS.map(([g, xs]) => { const rs = xs.map((a) => byA[a]).filter(Boolean), miss = xs.filter((a) => !byA[a] && (BOT.missing || []).includes(a));
        return rs.length || miss.length ? `<div class="bgrp">${esc(g)}</div>${rs.map(row).join('')}${miss.map((a) => `<div class="brow"><div class="bn"><b>${a}</b>${botTags(a)}</div><div class="note" style="grid-column:2/-1">첫 실행 대기 — 다음 4시간 확인 때 기록 시작</div></div>`).join('')}` : ''; }).join('')}</div></div>
    <div class="pg"><h2 class="pt">수익률 그래프 <small>시작 대비 %</small></h2><p class="sub">아래 이름을 누르면 숨기기/보이기</p><div id="autoChart"></div><div class="legend lgclick" id="autoLeg"></div></div>
    <div class="pg">${waitBoard(BOT.watch) || '<div class="empty">TSB7 대기판은 봇이 다음에 돌 때 만들어져요.</div>'}</div>
    <div class="pg rules"><details class="sec in"><summary>봇 규칙 · 칸 설명</summary>
      <p><span class="tag mdl m-tsb7">TSB7</span> A~D 는 4시간봉이 20일 고점 위에서 마감하고 거래대금이 20일 평균의 1.5배를 넘으면 매수. BTC 50일선 필터가 꺼지면 새로 사지 않아요.</p>
      <p><span class="tag mdl m-dip">급락</span> E·F 는 1시간 −2% 급락 중 BTC·코인 50일선 위 · 공포탐욕 ≥ 50 · 펀딩 3일 ≥ 0.01% 인 것만 −1% 지정가(12시간) → 24시간 보유.</p>
      <p><span class="tag mdl m-low">저점</span> G 는 4시간봉 저점 반등 점수 상위 2% 가 나오면 1/4 → 3일 뒤 매도. BTC 필터가 꺼지면 사지 않아요.</p>
      <p><span class="tag mdl m-bx">BX</span> H 는 매일 9시 일봉 B-Xtrender 단기·장기선이 둘 다 0 위인 코인을 1/5 씩 보유. I 는 4h BX(둘 다 &gt; 5 켜짐 · &lt; 0 꺼짐) + 일봉 BX + BTC 일봉 50일선 위일 때 1/3 씩.</p>
      <p><span class="tag mdl m-cl">Claude</span> 아침(09:20)·저녁(21:20) 브리핑 때 Claude 가 판단하는 연습 계좌 (바이낸스 현물·선물 USDT).</p>
      <p><span class="tag mdl m-bench">기준</span> BH·BF 는 비교용 기준선.</p>
      <p><b>제때</b> = 하루 한 번 대조 실행이 놓친 매수·늦은 매도를 다음 봉 시가로 반영한 값 (실제와 다를 때만 표시). <b>정상 범위</b> = 2019년부터 아무 날에 시작했다고 치고, 지금과 같은 날수가 지났을 때의 수익률. 띠 밖이면 '평소와 다름'.</p></details></div>`;
  bindMkt(el, 'autoMkt', () => pageAuto(el));
  if (LC) {
    const rows = BOT_GROUPS.flatMap(([, xs]) => xs).map((a) => byA[a]).filter(Boolean);
    autoChart = LC.createChart($('#autoChart'), { autoSize: true, layout: { background: { type: 'solid', color: cssv('--panel') }, textColor: cssv('--mute'), fontFamily: cssv('--ui'), fontSize: 11, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: cssv('--line') } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: true },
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
      leg.push(`<button data-ln="${nm}" class="${hide.has(nm) ? 'off' : ''}"><i style="background:${col}"></i>${nm}</button>`);
    }
    autoChart.timeScale().fitContent();
    $('#autoLeg').innerHTML = leg.join('');
    $$('#autoLeg [data-ln]').forEach((b) => b.onclick = () => { const k = b.dataset.ln, s = new Set(cfg.hideLines || []); s.has(k) ? s.delete(k) : s.add(k); cfg.hideLines = [...s]; saveCfg(); pageAuto(el); });
  }
}


// ───────────────────────────── 자산 (월 1회 점검) — 비공개 저장소의 desk-ledger 브랜치 desk/ledger.json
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
    if (lgDirty) lgPush('가계부 (이 기기 변경 올림)'); else setSync('ok', '최신');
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

// 잔액 직접 넣기 (계좌 하나 — 이름·종류·날짜 바꾸기, 지우기)
async function editBal(id) {
  const a = LG.accts.find((x) => x.id === id); if (!a) return;
  const cur = acctBal(a);
  const r = await modal(`<b>${esc(a.name)}</b><div class="note">${a.kind === 'loan' ? '갚아야 할 금액(빌린 돈)을 양수로 넣어요.' : '지금 잔액(평가액)을 넣어요.'} 날짜를 바꾸면 지난달 기록도 넣을 수 있어요.</div>
    <div class="row"><div class="field" style="flex:1"><input id="bD" type="date" value="${kday()}"></div><div class="field" style="flex:1.4"><input id="bV" inputmode="numeric" value="${cur.known ? Math.round(cur.v).toLocaleString('ko-KR') : ''}"><span>원</span></div></div>
    <div class="lbl">이름 · 종류</div><div class="row"><div class="field" style="flex:1.4"><input id="bN" value="${esc(a.name)}" style="text-align:left"></div><div class="field" style="flex:1"><select id="bK">${Object.entries(AKIND).map(([k, v]) => `<option value="${k}" ${a.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
    ${(a.hist || []).length ? `<div class="note">지난 기록: ${a.hist.slice(-6).reverse().map((h) => `${h.d.slice(2).replace(/-/g, '.')} ${fman(h.v)}`).join(' · ')}</div>` : ''}`,
  [{ label: '계좌 지우기', cls: 'danger', ret: 'del' }, { label: '취소', ret: null }, { label: '저장', cls: 'pri', value: (root) => ({ d: $('#bD', root).value, raw: $('#bV', root).value.replace(/[^\d.-]/g, ''), name: $('#bN', root).value.trim(), kind: $('#bK', root).value }) }],
  (root) => { const i = $('#bV', root); i.oninput = () => { const v = i.value.replace(/[^\d]/g, ''); i.value = v ? (+v).toLocaleString('ko-KR') : ''; }; });
  if (!r) return;
  if (r === 'del') {
    if (!(await modal(`<b>${esc(a.name)} 계좌를 지울까요?</b><div class="note">이 계좌의 잔액 기록이 지워져요.</div>`, [{ label: '취소', ret: false }, { label: '지우기', cls: 'danger', ret: true }]))) return;
    LG.accts = LG.accts.filter((x) => x.id !== id); LG.del.push(id); lgSave('자산: 계좌 지움'); renderPage(); return;
  }
  if (r.name) a.name = r.name; a.kind = r.kind;
  if (r.raw !== '' && isFinite(+r.raw) && /^\d{4}-\d{2}-\d{2}$/.test(r.d)) a.hist = (a.hist || []).filter((h) => h.d !== r.d).concat({ d: r.d, v: +r.raw }).sort((u, v) => u.d.localeCompare(v.d));
  lgSave('자산: 잔액'); renderPage();
}
// 한 달에 한 번: 모든 계좌 잔액을 한 화면에서
async function balAll() {
  const A = LG.accts;
  const r = await modal(`<b>이번 달 잔액 넣기</b><div class="note">은행 앱을 보면서 계좌별 지금 잔액을 넣어요. 비워 두면 그 계좌는 그대로 둬요. 마통은 갚아야 할 금액을 양수로.</div>
    <div class="field" style="max-width:200px"><input id="baD" type="date" value="${kday()}" style="text-align:left"></div>
    <div class="balf">${A.map((a) => { const b = acctBal(a); return `<div class="br"><div><b>${esc(a.name)}</b><small>${AKIND[a.kind]}${b.known ? ` · 지난번 ${fman(b.v)} (${b.d.slice(5).replace('-', '/')})` : ''}</small></div><div class="field"><input data-ba="${a.id}" inputmode="numeric" placeholder="${b.known ? Math.round(b.v).toLocaleString('ko-KR') : '잔액'}"><span>원</span></div></div>`; }).join('')}</div>`,
  [{ label: '취소', ret: null }, { label: '저장', cls: 'pri', value: (root) => ({ d: $('#baD', root).value, v: Object.fromEntries($$('[data-ba]', root).map((i) => [i.dataset.ba, i.value.replace(/[^\d]/g, '')]).filter(([, v]) => v !== '')) }) }],
  (root) => { $$('[data-ba]', root).forEach((i) => i.oninput = () => { const v = i.value.replace(/[^\d]/g, ''); i.value = v ? (+v).toLocaleString('ko-KR') : ''; }); setTimeout(() => $('[data-ba]', root)?.focus(), 40); });
  if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(r.d)) return;
  const ids = Object.keys(r.v); if (!ids.length) return toast('넣은 잔액이 없어요');
  for (const id of ids) { const a = LG.accts.find((x) => x.id === id); if (a) a.hist = (a.hist || []).filter((h) => h.d !== r.d).concat({ d: r.d, v: +r.v[id] }).sort((u, v) => u.d.localeCompare(v.d)); }
  lgSave(`자산: ${r.d} 잔액 ${ids.length}개`); toast(`${ids.length}개 계좌 잔액을 저장했어요`); renderPage();
}
let assetChart = null;
function pageAsset(el) {
  if (!lgLoaded) { el.innerHTML = '<div class="pg"><div class="empty">불러오는 중…</div></div>'; return; }
  if (assetChart) { assetChart.remove(); assetChart = null; }
  const today = kday(), eom = (y, m) => new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  const loans = LG.accts.filter((a) => a.kind === 'loan'), loanAt = (d) => loans.reduce((s, a) => s + acctBal(a, d).v, 0);
  const dates = [...new Set(LG.accts.flatMap((a) => (a.hist || []).map((h) => h.d)))].sort();
  const lastD = dates[dates.length - 1], gap = lastD ? Math.round((Date.parse(today) - Date.parse(lastD)) / 864e5) : null;
  const nw = netWorth(today), t0 = new Date(Date.parse(today));
  const pmEnd = eom(t0.getUTCFullYear(), t0.getUTCMonth() - 1), nwPrev = dates.some((d) => d <= pmEnd) ? netWorth(pmEnd) : null;
  // 마통 상환
  const loanNow = loanAt(today), loanStart = loans.length ? Math.max(loanNow, ...dates.map(loanAt)) : 0, paid = loanStart - loanNow;
  const ends = []; for (let k = 3; k >= 0; k--) ends.push(k ? eom(t0.getUTCFullYear(), t0.getUTCMonth() - k) : today);
  const drops = ends.slice(1).map((d, i) => dates.some((x) => x <= ends[i]) ? loanAt(ends[i]) - loanAt(d) : null).filter((x) => x != null && x > 0);
  const pace = drops.length ? drops.reduce((a, b) => a + b, 0) / drops.length : 0, left = pace > 0 ? Math.ceil(loanNow / pace) : null;
  const doneAt = left != null ? (() => { const d = new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth() + left, 1)); return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월`; })() : null;
  const pct = loanStart > 0 ? paid / loanStart : 0;
  const legacy = (LG.tx || []).length;
  // 계획 숫자 (비공개 기록에만): 마통 금리 · 매달 상환액 → 이자까지 넣은 끝나는 달
  const plan = LG.plan || {}, rate = +plan.rate || 0, pay = +plan.pay || 0;
  let pLeft = null, pInt = null;
  if (loanNow > 0 && pay > 0) {
    const r = rate / 1200;
    if (!r) pLeft = Math.ceil(loanNow / pay);
    else if (pay > loanNow * r) { pLeft = Math.ceil(-Math.log(1 - r * loanNow / pay) / Math.log(1 + r)); pInt = Math.max(0, pLeft * pay - loanNow); }
  }
  const mAt = (n) => { const d = new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth() + n, 1)); return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월`; };
  const stage = loanNow > 0 ? 0 : 1;
  const ROAD = [
    ['마통 갚기', loanNow > 0 ? (pLeft != null ? `매달 ${fman(pay)} → 약 ${pLeft}개월 뒤 (${mAt(pLeft)}) 끝${pInt != null ? ` · 남은 이자 약 ${fman(pInt)}` : ''}` : '오른쪽 위 \'계획 숫자\'에 금리·매달 상환액을 넣으면 끝나는 달을 계산해요') : '완료 🎉', '이자율만큼 확정 수익 — 어떤 투자보다 먼저'],
    ['단기 칸 — 결혼·정착·비상금', '1~3년 안에 쓸 돈은 예금·CMA·단기채', '주식 코어도 최악 12개월 −10~−14% 라 이 돈을 넣는 자리가 아님'],
    ['장기 칸 — 10년 넘게 묻어 둘 돈', '연금저축 월 50 (연 600 · 세액공제 13.2~16.5%) → ISA → 일반 계좌', 'S&P500 환노출 70~80 · 금현물 10~20 · 국고채10년 0~15 · 연 1회 리밸런싱'],
    ['코인 칸', '실전 이행을 정하면 TSB7 계좌로, 장기 칸의 10% 안쪽', '검증 탭 \'주식\' 요약의 전체 포트폴리오 결과'],
  ];
  const dec = t0.getUTCMonth() === 11;
  el.innerHTML = `${!lastD || gap > 25 ? `<div class="nudge"><div><b>${lastD ? `잔액을 넣은 지 ${gap}일 지났어요` : '처음이에요 — 계좌 잔액을 한 번 넣어 주세요'}</b><div class="note" style="color:var(--fg2)">한 달에 한 번, 월급날 즈음 5분이면 충분해요.</div></div><button class="btn2 pri" id="balAll">잔액 한 번에 넣기</button></div>` : ''}
    <div class="nwhero">
      <div class="pg"><h2 class="pt">순자산</h2><p class="sub">모든 계좌 − 마통</p><div class="bigv num">${dates.length ? (nw < 0 ? '−' : '') + fkrw(Math.abs(nw)) + '원' : '–'}</div>
        <div class="note">${nwPrev != null ? `지난달 말보다 <b class="${nw - nwPrev > 0 ? 'up' : nw - nwPrev < 0 ? 'dn' : ''}">${nw - nwPrev > 0 ? '+' : nw - nwPrev < 0 ? '−' : ''}${fman(Math.abs(nw - nwPrev))}</b>` : '다음 달부터 변화가 보여요'}${lastD ? ` · ${lastD.slice(5).replace('-', '/')} 기준` : ''}</div>
        <p class="note" style="margin:10px 0 0">지금은 마이너스여도 괜찮아요. 매달 이 숫자가 <b>올라가는지</b>만 보면 돼요.</p></div>
      <div class="pg payoff"><h2 class="pt">마이너스통장 상환</h2>${loans.length && loanStart > 0 ? `<p class="sub">처음 기록 ${fman(loanStart)} 중</p>
        <div class="bigv num">${Math.round(pct * 100)}% <span style="font-size:17px;font-weight:600" class="mute">갚음</span></div>
        <div class="prog"><i style="width:${Math.max(2, pct * 100).toFixed(1)}%"></i></div>
        <div class="pr"><span>갚은 돈 <b class="num" style="color:var(--fg)">${fman(paid)}</b></span><span>남은 돈 <b class="num" style="color:var(--fg)">${fman(loanNow)}</b></span></div>
        <p class="note" style="margin:10px 0 0">${loanNow <= 0 ? '다 갚았어요 🎉 이제 비상금 → 연금저축·ISA 순서로 넘어가요.' : pLeft != null ? `계획 숫자(매달 ${fman(pay)}${rate ? ` · 금리 ${rate}%` : ''})대로면 약 <b>${pLeft}개월</b> 뒤 (${mAt(pLeft)}) 끝나요${left != null ? ` · 최근 속도로는 ${left}개월` : ''}.` : left != null ? `최근 한 달 평균 ${fman(pace)}씩 줄었어요 → 이 속도면 약 <b>${left}개월</b> 뒤 (${doneAt}) 끝나요.` : '두 달 이상 잔액을 넣으면 끝나는 시점을 계산해 드려요.'}</p>`
        : `<p class="sub">마통 잔액을 넣으면 얼마나 갚았는지 보여 드려요.</p>${loans.length ? '' : '<button class="btn2" id="addLoan">마통 계좌 추가</button>'}`}</div>
    </div>
    ${dec ? `<div class="nudge" style="margin-bottom:14px"><div><b>연금저축 올해분은 12월 31일 입금까지</b><div class="note" style="color:var(--fg2)">연 600만 원 한도 · 세액공제 13.2~16.5% · 작년 원천징수영수증의 결정세액이 환급액보다 커야 다 돌려받아요 · 55세 전에 빼면 16.5% 를 도로 냄</div></div></div>` : ''}
    <div class="pg"><div class="row" style="justify-content:space-between;flex-wrap:wrap;margin-bottom:4px"><h2 class="pt" style="margin:0">돈 계획 <small>12-06 정함 · 검증 결과 바탕</small></h2><button class="btn2 sm" id="planNum">계획 숫자</button></div>
      <ol class="road">${ROAD.map(([t, a, b], i) => `<li class="${i === stage ? 'now' : i < stage ? 'done' : ''}"><i>${i < stage ? '✓' : i + 1}</i><div><b>${esc(t)}</b><p>${esc(a)}</p><p class="mute">${esc(b)}</p></div></li>`).join('')}</ol>
      <p class="note" style="margin:8px 0 0">하지 말 것: 뒤처졌다는 조급함으로 몰빵·레버리지 · 폭락에 팔기. 꾸준히 넣고 덜 건드리는 쪽이 이겨요.</p></div>
    <div class="pg"><h2 class="pt">순자산 흐름 <small>월말 기준</small></h2><div id="assetChart"></div><div class="legend"><span><i style="background:var(--accent)"></i>순자산</span>${loans.length ? '<span><i style="background:var(--dn)"></i>마통 남은 돈</span>' : ''}</div></div>
    <div class="pg"><div class="row" style="justify-content:space-between;flex-wrap:wrap;margin-bottom:4px"><h2 class="pt" style="margin:0">계좌</h2><div class="row"><button class="btn2 sm" id="addAcct">+ 계좌</button>${lastD && gap <= 25 ? '<button class="btn2 sm pri" id="balAll2">잔액 한 번에 넣기</button>' : ''}</div></div>
      <p class="sub">누르면 이름·종류를 바꾸거나 날짜를 골라 잔액을 넣을 수 있어요</p>
      <div class="alist">${LG.accts.map((a) => { const b = acctBal(a), h = a.hist || [], p = h.length > 1 ? h[h.length - 2].v : null, ch = b.known && p != null ? b.v - p : null;
        return `<button class="arow" data-bal="${a.id}"><div><b>${esc(a.name)}</b><small>${AKIND[a.kind]}${b.d ? ` · ${b.d.slice(2).replace(/-/g, '.')}` : ''}</small></div><span class="v num">${b.known ? (a.kind === 'loan' ? '−' : '') + fkrw(b.v) + '원' : '<span class="mute" style="font-weight:500">안 넣음</span>'}${ch ? `<small class="${(a.kind === 'loan' ? -ch : ch) > 0 ? 'ok' : 'mute'}">지난번보다 ${ch > 0 ? '+' : '−'}${fman(Math.abs(ch))}</small>` : ''}</span><span class="mute">›</span></button>`; }).join('')}</div></div>
    <div class="pg"><details class="sec in"><summary>이 탭은 어떻게 써요?</summary><div class="note md" style="max-width:none;margin-top:8px">
      <p>하루하루 지출은 은행 앱이 자동으로 정리해 주니 여기서는 따로 적지 않아요. 여기는 <b>한 달에 한 번 돈이 잘 가고 있는지</b>만 확인하는 곳이에요.</p>
      <p>월급날 즈음 '잔액 한 번에 넣기'로 계좌별 잔액만 넣으면 순자산 흐름과 마통 상환 진행이 자동으로 그려져요.</p>
      <p>기록은 이 공개 사이트가 아니라 비공개 저장소 ${esc(cfg.repo)} 의 ${LG_BR} 브랜치에만 저장돼요.${legacy ? ` 예전에 넣은 가계부 기록 ${legacy}건도 그대로 남아 있어요 (설정 → 자산 기록 내려받기).` : ''}</p></div></details></div>`;
  $$('[data-bal]', el).forEach((b) => b.onclick = () => editBal(b.dataset.bal));
  $('#balAll') && ($('#balAll').onclick = balAll); $('#balAll2') && ($('#balAll2').onclick = balAll);
  $('#planNum').onclick = async () => {
    const r = await modal(`<b>계획 숫자</b><div class="note">비공개 저장소에만 저장돼요. 마통 끝나는 달을 이자까지 넣어 계산할 때 써요.</div>
      <div class="lbl">마통 금리 (연 %)</div><div class="field"><input id="pR" inputmode="decimal" value="${rate || ''}" placeholder="예: 5.7"><span>%</span></div>
      <div class="lbl">매달 갚는 금액</div><div class="field"><input id="pP" inputmode="numeric" value="${pay ? Math.round(pay).toLocaleString('ko-KR') : ''}"><span>원</span></div>`,
      [{ label: '취소', ret: null }, { label: '저장', cls: 'pri', value: (root) => ({ rate: +$('#pR', root).value.replace(/[^\d.]/g, '') || 0, pay: +$('#pP', root).value.replace(/[^\d]/g, '') || 0 }) }],
      (root) => { const i = $('#pP', root); i.oninput = () => { const v = i.value.replace(/[^\d]/g, ''); i.value = v ? (+v).toLocaleString('ko-KR') : ''; }; });
    if (!r) return; LG.plan = { ...(LG.plan || {}), ...r }; lgSave('자산: 계획 숫자'); renderPage();
  };
  $('#addAcct').onclick = () => { const a = { id: uid(), name: '새 계좌', kind: 'saving', hist: [] }; LG.accts.push(a); lgSave('자산: 계좌'); editBal(a.id); };
  $('#addLoan') && ($('#addLoan').onclick = () => { const a = { id: uid(), name: '마이너스통장', kind: 'loan', hist: [] }; LG.accts.push(a); lgSave('자산: 계좌'); editBal(a.id); });
  if (LC && dates.length) {
    const pts = []; let d = new Date(Date.UTC(+dates[0].slice(0, 4), +dates[0].slice(5, 7) - 1, 1));
    while (true) { const end = eom(d.getUTCFullYear(), d.getUTCMonth()), e2 = end > today ? today : end; pts.push({ d: e2, nw: netWorth(e2), loan: loanAt(e2) }); if (end >= today) break; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); }
    assetChart = LC.createChart($('#assetChart'), { autoSize: true, layout: { background: { type: 'solid', color: cssv('--panel') }, textColor: cssv('--mute'), fontFamily: cssv('--ui'), fontSize: 11, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: cssv('--line') } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false }, localization: { locale: 'ko-KR', priceFormatter: (v) => fman(v) } });
    const T = (s) => Date.parse(s) / 1000;
    const nwS = assetChart.addSeries(LC.LineSeries, { color: cssv('--accent'), lineWidth: 3, priceLineVisible: false, pointMarkersVisible: true, title: '순자산' });
    nwS.setData(pts.map((p) => ({ time: T(p.d), value: p.nw })));
    if (loans.length) assetChart.addSeries(LC.LineSeries, { color: cssv('--dn'), lineWidth: 2, lineStyle: 2, priceLineVisible: false, pointMarkersVisible: true, title: '마통' }).setData(pts.map((p) => ({ time: T(p.d), value: p.loan })));
    nwS.createPriceLine({ price: 0, color: cssv('--faint'), lineWidth: 1, lineStyle: 0, axisLabelVisible: false });
    assetChart.timeScale().fitContent();
  } else { const c = $('#assetChart'); c.style.height = 'auto'; c.innerHTML = '<div class="empty">잔액을 한 번 넣으면 그래프가 생겨요.</div>'; }
}


// ───────────────────────────── 검증 지도 (공개 research.json)
const LAB_ORDER = ['run', 'keep', 'hold', 'no'];
function stockJourney() {
  const J = [
    ['12-05', '코인 전략 그대로 옮기기 (stock_lab v1)', 'TSB7 · B-Xtrender · 켈트너 · 급락 매수를 미장·국장 ETF 에 → 미장은 전부 그냥 보유(샤프 0.94)보다 나쁨. 진짜 신호는 RSI2 단기 반등 하나 (무작위 98%) · 노출 6% 라 수익은 작음.'],
    ['12-05', '데이터 다시 받기 (stock_fetch v2.2)', '국장은 네이버로 상장 이후 전체 (FinanceDataReader 3,000일 한계 해결) · 야후 공휴일 행이 섞여 생긴 가짜 급등락 제거 · 1h·4h 추가.'],
    ['12-05', '주식용 가설 48개 통합 검증 (lab2)', '흔한 조합 · 트레이딩뷰 · 유튜브(변동성 돌파·무한매수법 등) · 논문 → 매매로 지수를 이긴 것 없음. 통과는 "큰 하락 줄이기" 계열(변동성 맞춤 D10 · 200일선 월말)뿐.'],
    ['12-05', '심층 검증 (lab3) → 마지막 점검 (설정 162개)', 'K8 변동성 맞춤(목표 = 자기 3년 변동성) 채택 → 마지막 점검에서 보류: 낙폭 줄이기는 162개 설정 모두 확실 (지수 −51% → −32%), 수익 개선은 설정·시장 따라 갈림. 국장 변동성 돌파의 높은 성적은 얇은 ETF 데이터 착시로 확인.'],
    ['12-06', '규칙 무에서 찾기 (TSB7 찾던 방식, 1,632 규칙 × 6 묶음)', '해마다 작년까지 기록으로 고른 규칙 → 6묶음 중 2곳만 무작위보다 나음 → 찾기가 통하지 않음. 그럴듯했던 두 단서는 우연히 걸린 설정(이웃 3%)과 생존 편향(대형주 목록)이었음.'],
    ['12-06', '팩터 투자 (미장: Ken French 1963~ + 실제 팩터 ETF 28개)', '1963~2006 은 가치·모멘텀·수익성이 시장보다 연 2~7%p 높았지만 2007년 뒤엔 대부분 뒤처짐. 실제 ETF 는 2015년 뒤 4/28 만 SPY 초과 (그것도 성장·기술주). 국장 종목 단위 팩터는 KRX 로그인 잠금으로 대기.'],
    ['12-06', '자산배분 (원화 기준, 2006~ · 10개 조합)', '원화 투자자에겐 달러가 이미 보험 (S&P 낙폭 달러 −51% → 원화 −22%) → 채권을 섞으면 수익만 1.3~2.8%p 깎임. 금 10~20% 는 수익을 거의 안 깎고 회복 기간을 29 → 15개월로. 국장·미장 반반 · 현금 30% 상시는 S&P 단독보다 못함.'],
    ['12-06', '국내 ETF 상품판 + 코인 칸 (전체 포트폴리오)', '국내 S&P ETF 는 원 지수보다 연 0.4~0.6%p 낮음 · 국고채 10년은 S&P 와 상관 0.03 (미국채보다 좋은 완충재). TSB7 계좌(봇 엔진 그대로 2017~) 10% 를 섞으면 낙폭 −16.6% → −14.0% · 수익을 1/4 로 깎아도 낙폭은 줄어듦 (대부분 현금 · 하락장 쉼).'],
  ];
  return `<section class="pg" style="margin-bottom:14px"><h2 class="pt">주식 연구 요약 <small>2026-12-05 ~ 06 · 규칙 약 1,700개 + 자산배분</small></h2>
    <ol class="journey">${J.map(([d, t, b]) => `<li><time class="num">${d}</time><div><b>${esc(t)}</b><p>${esc(b)}</p></div></li>`).join('')}</ol>
    <div class="concl"><b>결론</b>주식(대형·유동 종목)에서 공개 데이터로 만든 매매 규칙·팩터로 지수를 꾸준히 이기는 방법은 찾지 못했어요. 전문 펀드의 대부분도 15년 기준 S&P500 에 집니다.
      → <b style="display:inline">주식 = S&P500 환노출 70~80 · 금현물 10~20 · (국고채 10년 0~15) 를 연금저축·ISA 로 적립, 연 1회 리밸런싱, 폭락에 팔지 않기</b> · <b style="display:inline">코인 = 검증된 규칙(TSB7 등)으로 매매</b> · 한탕은 정해 둔 소액만.</div>
    <p class="note" style="margin-top:8px">남은 문: 국장 종목 단위 팩터 (KRX 잠금 해제 뒤) · 가격이 아닌 데이터 (외국인·기관 수급, 실적 발표) · K8 관찰용 가상매매 여부 · 일 기준 낙폭·세금 반영</p></section>`;
}
function pageLab(el) {
  if (!LAB) { el.innerHTML = '<div class="pg"><div class="empty">불러오는 중…</div></div>'; return; }
  const q = (ui.labQ || '').trim().toLowerCase(), f = ui.labV || 'all';
  const hit = (x) => !q || [x.name, x.why, x.cat, x.how, x.rule].some((t) => t && String(t).toLowerCase().includes(q));
  const body = (x) => (x.how || x.rule)
    ? `${x.how ? `<p class="lr"><em>전략</em><span>${esc(x.how)}</span></p>` : ''}${x.rule ? `<p class="lr"><em>조건</em><span>${esc(x.rule)}</span></p>` : ''}<p class="lr"><em>결과</em><span>${esc(x.why)}</span></p>`
    : `<p>${esc(x.why)}</p>`;
  const mk = cfg.labMkt || 'coin', inMk = LAB.items.filter((x) => (x.mkt || 'coin') === mk);
  const items = inMk.filter(hit);
  const cnt = (v) => items.filter((x) => x.v === v).length;
  const seg = [['all', '전체', items.length], ...LAB_ORDER.map((v) => [v, LAB.verdicts[v], cnt(v)])]
    .map(([k, t, n]) => `<button data-labv="${k}" class="${f === k ? 'on' : ''}">${t} <span class="num mute">${n}</span></button>`).join('');
  const sec = (v) => {
    const xs = items.filter((x) => x.v === v);
    if (!xs.length || (f !== 'all' && f !== v)) return '';
    return `<section class="labsec lv-${v}"><h3>${LAB.verdicts[v]}</h3><ul>${xs.map((x) => `<li><span class="tag sm">${esc(x.cat)}</span><div><b>${esc(x.name)}</b>${body(x)}</div><time class="num mute">${esc(String(x.date).slice(5))}</time></li>`).join('')}</ul></section>`;
  };
  el.innerHTML = mktBar('labMkt', mk === 'coin' ? '코인 전략' : '주식 전략', { coin: LAB.items.filter((x) => (x.mkt || 'coin') === 'coin').length, stock: LAB.items.filter((x) => x.mkt === 'stock').length }) + (mk === 'stock' && !q ? stockJourney() : '') + `<div class="pg"><h2 class="pt">검증 지도 <small>${inMk.length}개 · ${esc(LAB.updated)}</small></h2>
    <div class="labbar"><input id="labQ" type="search" placeholder="찾기 — 예: 엘리어트, RSI, 숏" value="${esc(ui.labQ || '')}"><div class="seg">${seg}</div></div>
    ${LAB_ORDER.map(sec).join('') || `<div class="empty">${inMk.length ? '맞는 항목이 없어요.' : '주식 전략 검증은 아직 없어요. 미장·국장 연구를 시작하면 여기에 쌓여요.'}</div>`}</div>`;
  bindMkt(el, 'labMkt', () => pageLab(el));
  const inp = $('#labQ');
  inp.oninput = () => { ui.labQ = inp.value; const p = inp.selectionStart; pageLab(el); const n = $('#labQ'); n.focus(); n.setSelectionRange(p, p); };
  $$('[data-labv]', el).forEach((b) => b.onclick = () => { ui.labV = b.dataset.labv; pageLab(el); });
}

// ───────────────────────────── 설정
function setPanel(body) {
  body.innerHTML = `<div class="set">
    <section><h3>GitHub 연결 (봇 기록 · 시장 지표 · 뉴스 · 자산)</h3>
      <div class="lbl">저장소 주인 (GitHub 아이디)</div><div class="field"><input id="sOwner" value="${esc(cfg.owner)}" style="text-align:left" autocomplete="off"></div>
      <div class="row"><div style="flex:2"><div class="lbl">저장소 (비공개)</div><div class="field"><input id="sRepo" value="${esc(cfg.repo)}" style="text-align:left"></div></div><div style="flex:1"><div class="lbl">브랜치</div><div class="field"><input id="sBranch" value="${esc(cfg.branch)}" style="text-align:left"></div></div></div>
      <div class="lbl">토큰 (Fine-grained · 이 저장소만 · Contents 읽기·쓰기)</div><div class="field"><input id="sToken" type="password" value="${esc(cfg.token)}" style="text-align:left" autocomplete="off"></div>
      <div class="note">토큰은 이 기기의 브라우저에만 저장돼요. 공용 PC 에서는 넣지 마세요.</div>
      <div class="row"><button class="btn2 pri" id="sSave">저장하고 연결</button><span class="note" id="sMsg"></span></div></section>
    <section><h3>화면</h3>
      <div class="lbl">테마</div><div class="seg" id="sTheme">${[['system', '시스템'], ['light', '밝게'], ['dark', '어둡게']].map(([k, v]) => `<button data-th="${k}" class="${cfg.theme === k ? 'on' : ''}">${v}</button>`).join('')}</div></section>
    <section><h3>자산</h3><div class="row"><button class="btn2" id="sLgExport">자산 기록 내려받기 (JSON)</button></div><div class="note">예전 가계부 기록까지 모두 들어 있어요.</div></section>
    <section><h3>연결 점검</h3><div class="row"><button class="btn2" id="sDiag">점검</button><button class="btn2" id="sReload">지금 새로 읽기</button></div><div id="diag" class="note num"></div></section></div>`;
  $('#sSave').onclick = async () => {
    Object.assign(cfg, { owner: $('#sOwner').value.trim(), repo: $('#sRepo').value.trim(), branch: $('#sBranch').value.trim() || 'main', token: $('#sToken').value.trim() });
    saveCfg(); $('#sMsg').textContent = '확인 중…';
    try { const r = await gh(''); $('#sMsg').textContent = r.ok ? '연결됨' : `실패 (${r.status}) — 아이디·저장소·토큰 권한 확인`; if (r.ok) { await Promise.all([loadShared(), lgPull()]); renderPage(); } }
    catch (e) { $('#sMsg').textContent = '실패: ' + e.message; }
  };
  $$('#sTheme button').forEach((b) => b.onclick = () => { cfg.theme = b.dataset.th; saveCfg(); applyTheme(); setPanel(body); renderPage(); });
  $('#sLgExport').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(LG, null, 1)], { type: 'application/json' })); a.download = `ledger-${kday()}.json`; a.click(); };
  $('#sReload').onclick = async () => { $('#diag').textContent = '읽는 중…'; ui.sig = ''; await loadShared(); $('#diag').textContent = '새로 읽었어요'; };
  $('#sDiag').onclick = async () => {
    const out = [], ok = (b) => b ? '✔' : '✘';
    out.push(`${ok(ghOn() && (await gh('').then((r) => r.ok).catch(() => false)))} GitHub 저장소 ${esc(cfg.owner)}/${esc(cfg.repo)}`);
    out.push(`${ok(ghOn() && (await ghApi(`git/ref/heads/${LG_BR}`).then((r) => r.ok).catch(() => false)))} 자산 브랜치 ${LG_BR} ${lgDirty ? '(올리지 못한 변경 있음)' : ''}`);
    out.push(`${ok(!!MACRO)} 시장 지표 ${MACRO ? `(${MACRO.items.length}개 · ${ago(MACRO.t)})` : ''} · ${ok(!!NEWS)} 뉴스 ${NEWS ? `(${ago(NEWS.t)})` : ''}`);
    out.push(`${ok(!!BOT)} 봇 기록 · ${ok(!!MKT)} 코인 숫자 · ${ok(!!CL)} Claude 계좌 · ${ok(!!LEARN)} 경제 공부`);
    $('#diag').innerHTML = out.join('<br>');
  };
}

// ───────────────────────────── 페이지 (오늘 · 자동매매 · 자산 · 검증)
const PAGES = ['home', 'auto', 'asset', 'lab'];
const OLD = { mkt: 'home', market: 'home', trade: 'auto', bot: 'auto', perf: 'auto' };
const ICON = {
  home: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18"/>',
  auto: '<path d="M3 17l5-5 4 4 8-8"/><path d="M15 8h5v5"/>',
  asset: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="16" cy="14.5" r="1.3"/>',
  lab: '<path d="M9 3h6"/><path d="M10 3v6L4.5 18.5A1.6 1.6 0 0 0 5.9 21h12.2a1.6 1.6 0 0 0 1.4-2.5L14 9V3"/><path d="M7.5 15h9"/>',
};
const PNAME = { home: '시황', auto: '자동매매', asset: '자산', lab: '검증' };
function setPage(p) {
  p = OLD[p] || p;
  if (!PAGES.includes(p)) p = 'home';
  ui.page = p;
  for (const k of PAGES) $('#pg-' + k).hidden = k !== p;
  if (p === 'home' && BRIEFS.length) { cfg.seenBrief = Math.max(...BRIEFS.map((x) => x.t)); saveCfg(); }
  renderNav(); renderPage(); window.scrollTo({ top: 0 });
}
function renderNav() {
  const nb = BRIEFS.filter((x) => x.kind !== 'review' && x.t > (cfg.seenBrief || 0)).length, cnt = { home: ui.page === 'home' ? 0 : nb };
  const btn = (k, mob) => `<button data-page="${k}" class="${k === ui.page ? 'on' : ''}" aria-current="${k === ui.page ? 'page' : 'false'}">${mob ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>` : ''}${PNAME[k]}${cnt[k] ? `<span class="badge" title="새 브리핑">${cnt[k]}</span>` : ''}</button>`;
  $('#tabs').innerHTML = PAGES.map((k) => btn(k, false)).join('');
  $('#bnav').innerHTML = PAGES.map((k) => btn(k, true)).join('');
  $$('#tabs [data-page], #bnav [data-page]').forEach((b) => b.onclick = () => { const p = b.dataset.page; if (p === ui.page) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; } history.pushState(null, '', '#' + p); setPage(p); });
}
function renderPage() {
  if (ui.page !== 'home') $('.app')?.classList.remove('wide');
  if (ui.page === 'home') pageHome($('#pg-home'));
  else if (ui.page === 'auto') pageAuto($('#pg-auto'));
  else if (ui.page === 'asset') pageAsset($('#pg-asset'));
  else if (ui.page === 'lab') pageLab($('#pg-lab'));
}
function applyTheme() { if (cfg.theme === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = cfg.theme; }
function bind() {
  const openSet = () => { $('#setDrawer').hidden = false; setPanel($('#setBody')); $('#setClose').focus(); };
  const closeSet = () => { $('#setDrawer').hidden = true; };
  $('#gearBtn').onclick = openSet; $('#setClose').onclick = closeSet;
  $('#setDrawer').addEventListener('pointerdown', (e) => { if (e.target.id === 'setDrawer') closeSet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSet(); const m = $('#modalRoot .modal'); if (m) m.click(); } });
  window.addEventListener('popstate', () => setPage(location.hash.slice(1) || 'home'));
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (cfg.theme === 'system') renderPage(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ghOn()) { loadShared(); if (!lgDirty && ui.page === 'asset') lgPull().then(() => ui.page === 'asset' && renderPage()); } });
}
async function loadStatic() {
  const get = (f) => fetch(f, { cache: 'no-cache' }).then((r) => r.ok ? r.json() : null).catch(() => null);
  const [b, l, n, r] = await Promise.all([get('data/bands.json'), get('data/research.json'), get('data/learn.json'), get('data/regime.json')]);
  if (r) REG = r;
  if (b) BANDS = b;
  if (l) LAB = l;
  if (n) LEARN = n;
  if (ui.page !== 'asset') renderPage();
}
async function start() {
  applyTheme(); bind();
  setPage(location.hash.slice(1) || 'home');
  setSync(ghOn() ? 'wait' : '', ghOn() ? '읽는 중' : '⚙ 에서 GitHub 연결');
  if (!ghOn()) setTimeout(() => toast('오른쪽 위 ⚙ 설정에서 GitHub 를 연결하면 시장 지표·뉴스·봇 기록이 보여요', 7000), 1200);
  loadStatic(); loadShared();
  await lgPull(); if (ui.page === 'asset' || ui.page === 'home') renderPage();
  setInterval(loadShared, 5 * 60000);
  liveLoop();
}
start();
