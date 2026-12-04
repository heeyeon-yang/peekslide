// 함께 발표: 한 세션에 접속한 사람들이 같은 페이지를 보고, 파트별 발표자가 직접 넘긴다.
// 링크(?live=방&k=키)로 들어오면 자동 참가. 세션이 없으면 아무것도 바뀌지 않는다.
(() => {
  const PS = window.PS;
  if (!PS) return;
  const LIVE_URL = 'wss://k1dr9su6q6.execute-api.ap-northeast-2.amazonaws.com/prod'; // 배포 후 API Gateway WebSocket 주소 (wss://xxxx.execute-api.ap-northeast-2.amazonaws.com/prod)
  const DEV = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const URL_ = DEV ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/__live` : LIVE_URL;
  const { $, body, toast } = PS;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const read = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  if (DEV) body.classList.add('dev');

  let ws = null, S = null, ping = 0, retry = 0, lastDeny = 0, onCreated = null, waitT = 0;
  // S: { room, k, me, info:{deck,parts,owners,hostName}, state, rev, myRev, people, user, keys, ended }

  const send = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const ctlAt = p => {
    if (!S || !S.info) return '';
    const part = S.info.parts.find(x => p >= x.range[0] && p <= x.range[1]);
    return (part && S.info.owners[part.id]) || S.info.hostName;
  };
  const linkFor = k => `${location.origin}${location.pathname}?live=${S.room}${k ? '&k=' + k : ''}#/d/${S.info?.deck || PS.deckId}/all`;
  const copy = async t => { try { await navigator.clipboard.writeText(t); toast('링크를 복사했어요'); } catch (e) { prompt('링크를 복사하세요', t); } };

  function connect() {
    if (!URL_) { toast('실시간 서버 주소가 아직 없어요. js/live.js 의 LIVE_URL 을 채워 주세요.'); return false; }
    try { ws = new WebSocket(URL_); } catch (e) { toast('실시간 서버에 연결하지 못했어요.'); return false; }
    ws.onopen = () => {
      retry = 0;
      clearInterval(ping); ping = setInterval(() => send({ a: 'ping' }), 240000);
      if (S && S.room) send({ a: 'join', room: S.room, k: S.k });
      else if (onCreated) onCreated.open();
    };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } on(m); };
    ws.onclose = () => {
      clearInterval(ping);
      if (!S || S.ended) return;
      bar();
      setTimeout(() => { if (S && !S.ended) connect(); }, Math.min(8000, 1000 * ++retry));
    };
    return true;
  }

  function apply() {
    if (!S || !S.state) return;
    if (PS.deckId !== S.info.deck) { location.hash = `#/d/${S.info.deck}/all`; return; } // hashchange 뒤에 다시 apply
    S.user = false;
    PS.goto(S.state.p, S.state.f, S.state.s);
    bar();
  }
  // 호스트가 카드나 바로가기로 페이지를 옮긴 것도 이동으로 보낸다 (받은 이동과 같으면 moved에서 걸러짐)
  addEventListener('hashchange', () => { if (S && S.me && S.me.host) S.user = true; });
  addEventListener('hashchange', () => setTimeout(() => {
    if (S && S.state && S.me && !S.me.host && PS.deckId === S.info?.deck && !body.classList.contains('viewing')) apply(); // 참가자는 목록으로 나가도 발표 화면으로 돌아옴
    else bar();
  }, 0));

  function on(m) {
    if (m.t === 'created') {
      clearTimeout(waitT);
      S = { room: m.room, k: m.host, keys: m.keys, people: [] };
      try { sessionStorage.setItem('peek:live:' + m.room, JSON.stringify(m.keys)); } catch (e) {}
      if (PS.deckId) save('peek:live:' + PS.deckId, { ...(read('peek:live:' + PS.deckId) || {}), room: m.room, host: m.host, keys: m.keys });
      history.replaceState(null, '', linkFor(m.host).replace(location.origin, '').replace(/#.*$/, '') + location.hash);
      send({ a: 'join', room: S.room, k: S.k });
      onCreated?.done(); onCreated = null;
    } else if (m.t === 'joined') {
      Object.assign(S, { me: m.me, info: m.room, state: m.state, rev: m.rev, myRev: -1, waiting: false });
      if (!S.keys) { try { S.keys = JSON.parse(sessionStorage.getItem('peek:live:' + S.room) || 'null'); } catch (e) {} }
      body.classList.add('live'); PS.remode();
      apply();
    } else if (m.t === 'state') {
      if (!S) return;
      if (m.deny && Date.now() - lastDeny > 1500) { lastDeny = Date.now(); toast(`지금은 ${m.deny}님 차례예요`); }
      if (m.by && S.me && m.by === S.me.name && m.rev <= S.myRev) return; // 내가 보낸 이동이 돌아온 것
      S.state = m.state; S.rev = m.rev; S.myRev = -1;
      if (m.by && S.me && m.by !== S.me.name && ctlAt(m.state.p) !== ctlAt(PS.pos.p) && ctlAt(m.state.p) === S.me.name) toast('이제 내 차례예요. 직접 넘겨 주세요');
      apply();
    } else if (m.t === 'wait') {
      // 고정 링크로 먼저 들어온 경우: 호스트가 세션을 열 때까지 기다렸다가 자동 참가
      if (!S) return;
      S.waiting = true; bar();
      clearTimeout(waitT); waitT = setTimeout(() => { if (S && S.waiting) send({ a: 'join', room: S.room, k: S.k }); }, 8000);
    } else if (m.t === 'info') {
      if (S && S.info) { S.info = m.room; bar(); }
    } else if (m.t === 'people') {
      if (S) { S.people = m.list; bar(); }
    } else if (m.t === 'error') {
      toast(m.m || '오류가 났어요.');
      if (!S || !S.me) { const w = S && S.waiting; leave(true); if (w) toast(m.m || '링크가 더 이상 유효하지 않아요.'); }
    } else if (m.t === 'end') {
      toast('발표가 끝났어요. 같은 링크로 다음 발표에도 들어올 수 있어요.'); leave(true);
    }
  }

  function leave(quiet) {
    if (S) S.ended = true;
    clearInterval(ping); clearTimeout(waitT);
    try { ws && ws.close(); } catch (e) {}
    ws = null; S = null;
    body.classList.remove('live'); PS.remode();
    if (/[?&]live=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
    bar();
    if (!quiet) toast('세션에서 나왔어요.');
  }

  // 하단 상태 막대 (발표 모드 전체화면에서는 숨김)
  const el = document.createElement('div');
  el.id = 'live'; el.hidden = true; document.body.appendChild(el);
  function bar() {
    if (S && !S.me && S.waiting) {
      el.hidden = false;
      el.innerHTML = `<span class="dot wait"></span><b>함께 발표</b><span>대기 중 · 호스트가 세션을 열면 자동으로 시작돼요</span><button data-l="leave">나가기</button>`;
      return;
    }
    if (!S || !S.me) { el.innerHTML = ''; el.hidden = true; return; }
    el.hidden = false;
    const ctl = ctlAt(PS.pos.p), mine = S.me.host || ctl === S.me.name, off = !ws || ws.readyState !== 1;
    el.innerHTML = `<span class="dot${off ? ' off' : ''}"></span><b>함께 발표</b>` +
      `<span>지금 <b class="${mine ? 'me' : ''}">${esc(ctl)}</b>${mine ? ' · 넘길 수 있어요' : ''}</span>` +
      `<span class="who" title="${esc((S.people || []).map(p => p.name).join(', '))}">${(S.people || []).length}명</span>` +
      (S.me.host ? `<button data-l="links">링크</button><button data-l="end">종료</button>` : `<button data-l="leave">나가기</button>`);
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-l]'); if (!b) return;
    if (b.dataset.l === 'links') showLinks();
    else if (b.dataset.l === 'leave') leave();
    else if (b.dataset.l === 'end' && confirm('세션을 끝낼까요? 모든 참가자의 연결이 끊어집니다.')) { send({ a: 'end' }); setTimeout(() => leave(true), 300); }
  });

  // 세션 만들기 / 링크 창
  const dlg = html => {
    const d = document.createElement('dialog'); d.className = 'adm live-d'; d.innerHTML = html;
    document.body.appendChild(d); d.addEventListener('close', () => d.remove()); d.showModal(); return d;
  };
  function openCreate() {
    const D = PS.D;
    if (!D) return;
    if (S && S.me) return S.me.host ? showLinks() : toast('이미 세션에 참가 중이에요.');
    if (S && S.waiting) leave(true);
    const parts = D.parts && D.parts.length ? D.parts : [{ id: 'all', title: '전체', range: [1, D.total] }];
    const mem = read('peek:live:' + D.id) || {};
    const d = dlg(`<form><h3>함께 발표</h3><p class="sub">파트마다 발표자를 적으면 그 사람이 자기 파트를 넘깁니다. 비워 둔 파트는 호스트가 넘겨요. 링크는 이 프로젝트에 고정되어 다음 발표에도 그대로 쓸 수 있어요.</p>` +
      `<label class="lr"><span>내 이름 (호스트)</span><input name="me" maxlength="20" value="${esc(mem.me || '')}" placeholder="예: Jade" required></label>` +
      parts.map(p => `<label class="lr"><span>${esc(p.title)} <small>p.${p.range[0]}–${p.range[1]}</small></span><input data-part="${esc(p.id)}" maxlength="20" value="${esc((mem.names || {})[p.id] || '')}" placeholder="발표자 이름"></label>`).join('') +
      (mem.room ? `<label class="tg2"><input type="checkbox" name="reset"><span>링크 새로 만들기 <small>(이전에 보낸 링크는 더 이상 안 돼요)</small></span></label>` : '') +
      `<p class="err" role="alert"></p><div class="row"><button class="btn" type="button" data-x>취소</button><button class="btn solid" type="submit"><span>세션 열기</span></button></div></form>`);
    const f = d.querySelector('form'), err = f.querySelector('.err');
    d.querySelector('[data-x]').onclick = () => d.close();
    f.onsubmit = e => {
      e.preventDefault();
      const me = f.me.value.trim(), names = {};
      f.querySelectorAll('[data-part]').forEach(i => { if (i.value.trim()) names[i.dataset.part] = i.value.trim(); });
      if (!me) return;
      save('peek:live:' + D.id, { ...(read('peek:live:' + D.id) || {}), me, names });
      err.textContent = '연결 중…';
      const msg = { a: 'open', deck: D.id, me, state: PS.pos, reset: !!(f.reset && f.reset.checked), token: PS.admin?.token?.() || '', parts: parts.map(p => ({ id: p.id, title: p.title, range: p.range, name: names[p.id] || '' })) };
      onCreated = { open: () => send(msg), done: () => { d.close(); showLinks(); } };
      if (ws && ws.readyState === 1) send(msg);
      else if (!connect()) { err.textContent = ''; onCreated = null; }
      setTimeout(() => { if (onCreated) { err.textContent = '서버에 연결하지 못했어요.'; onCreated = null; } }, 6000);
    };
  }
  function showLinks() {
    if (!S || !S.room) return;
    const keys = S.keys || {};
    const rows = Object.entries(keys).map(([n, k]) => `<div class="lk"><span>${esc(n)}</span><button class="btn" type="button" data-c="${esc(linkFor(k))}">링크 복사</button></div>`).join('');
    const d = dlg(`<h3>링크 보내기</h3><p class="sub">발표자에게 각자 링크를 보내 주세요. 링크를 열면 자동으로 그 사람으로 들어옵니다. 같은 링크를 다음 발표에도 쓸 수 있어요.</p>` +
      (rows || '<p class="sub">지정한 발표자가 없어요. 호스트만 넘길 수 있어요.</p>') +
      `<div class="lk"><span>보기 전용 <small>(넘길 수 없음)</small></span><button class="btn" type="button" data-c="${esc(linkFor(''))}">링크 복사</button></div>` +
      `<div class="row"><button class="btn" type="button" data-x>닫기</button><button class="btn solid" type="button" data-p><span>발표 모드 시작</span></button></div>`);
    d.addEventListener('click', e => {
      const c = e.target.closest('[data-c]'); if (c) return copy(c.dataset.c);
      if (e.target.closest('[data-x]')) d.close();
      if (e.target.closest('[data-p]')) { d.close(); document.getElementById('bP').click(); }
    });
  }

  // 헤더 버튼: 관리자 로그인(또는 로컬 개발) + 프로젝트를 연 상태에서만 보임
  const lb = document.createElement('button');
  lb.id = 'bL'; lb.className = 'btn'; lb.textContent = '함께 발표';
  $('.tools').insertBefore(lb, $('#bP'));
  lb.onclick = openCreate;
  const showBtn = () => { lb.hidden = !PS.D; };
  addEventListener('hashchange', showBtn); showBtn();

  PS.live = {
    can() {
      if (!S || !S.me || S.me.host) return true;
      if (ctlAt(PS.pos.p) === S.me.name) return true;
      if (Date.now() - lastDeny > 1500) { lastDeny = Date.now(); toast(`지금은 ${ctlAt(PS.pos.p)}님 차례예요`); }
      return false;
    },
    user() { if (S) S.user = true; },
    moved(pos) {
      if (!S || !S.me || PS.edit?.active()) return;
      if (!S.user) { bar(); return; }
      S.user = false;
      const o = S.state;
      if (o && o.p === pos.p && o.f === pos.f && o.s === pos.s) return;
      send({ a: 'nav', to: pos, rev: S.rev });
      S.state = { ...pos }; S.rev += 1; S.myRev = S.rev;
      bar();
    },
    active: () => !!(S && S.me),
  };

  // 링크로 들어온 경우 자동 참가
  const q = new URLSearchParams(location.search);
  if (q.get('live')) { S = { room: q.get('live'), k: q.get('k') || '', people: [] }; connect(); }
})();
