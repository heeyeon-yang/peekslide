(() => {
  const DECKS = window.DECKS || {}, $ = s => document.querySelector(s), root = document.documentElement, body = document.body;
  const rng = ([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  let D = null, deckId = null, SL = [], scope = 'all', cur = 1, fi = 0, st = 0, pendingLast = false, pendingAt = null, tok = 0;
  let sp = [], spA = 0, raf = 0;
  const EDEF = { dim: .62, round: 14, ringW: 3, w: 3, dash: 10, gap: 8, r: 0, dotR: 5, dots: 1, dur: 2.2 };
  const H = (...a) => '#/d/' + [deckId, ...a].join('/');
  // 실시간 세션(body.live)도 발표 모드와 같은 슬라이드 구성을 쓴다. 그래야 접속자마다 페이지와 단계가 어긋나지 않는다.
  const isPres = () => body.classList.contains('present') || body.classList.contains('live');
  // pages[n].present: 발표 모드에서만 덮어쓰는 설정 (img, layers, steps, skip 등)
  const pinfo = n => { const p = D.pages[n] || {}; return { title: `${n}페이지`, ...p, ...(isPres() && p.present || {}) }; };
  const slideOf = id => SL.find(s => s.id === id);
  const frameOf = n => SL.find(s => s.frames.includes(n));
  const lastOf = s => s.frames[s.frames.length - 1];
  const partById = id => D.parts.find(p => p.id === String(id));
  const within = (r, list = SL) => list.filter(s => s.id >= r[0] && s.id <= r[1]);
  const slides = () => scope === 'all' ? SL : within(partById(scope).range);
  /* ---- pan: 가로로 긴 이미지 ---- */
  const dims = {};
  const loadDim = n => dims[n] ? Promise.resolve(dims[n]) : new Promise(res => { const im = new Image(); im.onload = () => res(dims[n] = { w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => res(null); im.src = imgOf(n); });
  const panStops = n => {
    const p = pinfo(n).pan; if (!p) return null;
    if (Array.isArray(p.stops)) return p.stops;
    const d = dims[n]; if (!d || !d.h) return [0];
    const max = Math.max(0, Math.round(d.w * 1080 / d.h - 1920)), gap = p.gap || 1920, s = [];
    for (let x = 0; x < max; x += gap) s.push(x);
    s.push(max);
    return s;
  };
  const steps = n => { const i = pinfo(n); return i.pan && !i.steps ? panStops(n).slice(1).map(x => ({ pan: x })) : (i.steps || []); };
  const panAt = (n, k) => { if (!pinfo(n).pan) return null; let x = 0; steps(n).slice(0, k).forEach(s => { if (typeof s.pan === 'number') x = s.pan; }); return x; };
  const imgOf = n => { const i = pinfo(n).img; return i ? fileOf(i) : D.img.replace('{n}', n); };
  const curPage = () => slideOf(cur).frames[fi];
  const buildSlides = d => {
    const grp = new Map();
    (d.groups || []).forEach(g => { if (Array.isArray(g)) g.forEach(p => { if (!grp.has(p)) grp.set(p, g); }); });
    const out = [];
    for (let p = 1; p <= d.total; p++) {
      if (pinfo(p).skip) continue;
      const g = grp.get(p);
      if (g && g[0] !== p) continue;
      const fr = g ? g.filter(x => x >= 1 && x <= d.total) : [p];
      out.push({ id: p, frames: fr.length ? fr : [p] });
    }
    return out;
  };
  const card = (s, i) => `<a class="card" style="--i:${Math.min(i, 24)}" href="${H('p', s.id)}"><div class="th"${D.pages[lastOf(s)]?.pan ? ' data-pan' : ''}><span>${s.id}</span><img loading="lazy" alt="" src="${D.img.replace('{n}', lastOf(s))}" onerror="this.remove()"></div><div class="cap"><b>p.${s.id}${s.frames.length > 1 ? '–' + lastOf(s) : ''}</b>${D.pages[s.id]?.title || ''}</div></a>`;
  const name = p => p.title.replace(/^\d+\.\s*/, '');
  const num = p => `<i class="no">${p.id}</i>`;
  const sec = p => `<div class="sec-row"><h2>${num(p)}${name(p)}</h2>${p.desc ? `<span class="desc">${p.desc}</span>` : ''}<span class="tag">p.${p.range[0]}–${p.range[1]}</span></div>`;
  const list = p => `<div class="cards">${within(p.range).map(card).join('')}</div>`;
  const chips = $('#chips');
  const homeChip = '<a class="chip" data-id="home" href="#/">목록</a>';

  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const sread = k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
  const ssave = (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} };

  const accentStyle = document.head.appendChild(document.createElement('style'));
  const applyAccent = hex => {
    accentStyle.textContent = /^#[0-9a-f]{6}$/i.test(hex || '')
      ? `:root:not([data-accent]){--accent:${hex};--accent-num:color-mix(in srgb,${hex} 82%,#000);--on-accent:#fff}:root:not([data-accent])[data-theme="dark"]{--accent:color-mix(in srgb,${hex} 78%,#fff);--accent-num:color-mix(in srgb,${hex} 55%,#fff);--on-accent:#111}`
      : '';
  };
  const bindBtn = b => {
    const at = e => { const r = b.getBoundingClientRect(); b.style.setProperty('--x', e.clientX - r.left + 'px'); b.style.setProperty('--y', e.clientY - r.top + 'px'); };
    b.addEventListener('pointerenter', at); b.addEventListener('pointerleave', at);
  };
  const clearStage = () => { tok++; PS.edit?.off(); cancelAnimationFrame(raf); sp = []; spA = 0; $('#stage').innerHTML = ''; };
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const unlocked = d => !d.lock || sread('peek:' + d.id) === d.lock.hash;

  function buildChips() {
    chips.innerHTML = '<i id="ink"></i>' + homeChip +
      [['all', '전체보기'], ...D.parts.map(p => [p.id, name(p)])]
        .map(([id, t]) => `<a class="chip" data-id="${id}" href="${id === 'all' ? H('all') : H('part', id)}">${t}</a>`).join('');
  }
  function markChip() {
    const ink = $('#ink');
    if (!ink) return;
    chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.id === scope));
    const on = chips.querySelector('.chip.on');
    ink.style.opacity = on ? 1 : 0;
    if (!on) return;
    ink.style.width = on.offsetWidth + 'px';
    ink.style.transform = `translateX(${on.offsetLeft}px)`;
    requestAnimationFrame(() => ink.classList.add('ready'));
  }
  function grid() {
    markChip();
    const p = scope === 'all' ? null : partById(scope);
    $('#grid').innerHTML = !p
      ? `<div class="main-header"><h1 class="main-title">${D.title}</h1>${D.desc ? `<p class="main-desc">${D.desc}</p>` : ''}</div>` +
        (D.parts.length ? D.parts.map(q => sec(q) + list(q)).join('') : `<div class="cards">${SL.map(card).join('')}</div>`)
      : `<div class="sec-row single"><h1>${num(p)}${name(p)}</h1>${p.desc ? `<span class="desc">${p.desc}</span>` : ''}<span class="tag">p.${p.range[0]}–${p.range[1]}</span></div>` + list(p);
  }
  function home() {
    deckId = null; D = null; SL = []; clearStage();
    body.classList.remove('viewing', 'present');
    chips.innerHTML = ''; applyAccent(''); document.title = 'PeekSlide';
    $('#bP').style.display = 'none';
    const ds = Object.values(DECKS);
    const tile = (d, i) => `<a class="card" style="--i:${Math.min(i, 24)}" href="#/d/${d.id}/all"><div class="th"><span>${d.title.slice(0, 1)}</span>${d.lock ? '' : `<img loading="lazy" alt="" src="${d.img.replace('{n}', 1)}" onerror="this.remove()">`}</div><div class="cap"><b>${d.total}p</b>${d.title}${d.publish ? '' : ' (비공개)'}${d.lock ? ' · 잠금' : ''}</div></a>`;
    $('#grid').innerHTML = `<div class="main-header"><h1 class="main-title">PeekSlide</h1><p class="main-desc">프로젝트를 선택하세요.</p></div>` +
      (ds.length
        ? `<div class="cards">${ds.map(tile).join('')}</div>`
        : `<p class="main-desc">프로젝트가 없습니다. npm run convert -- 이름 으로 만든 뒤 npm run sync 를 실행하세요.</p>`);
    if (document.fullscreenElement) document.exitFullscreen();
  }
  function gate() {
    clearStage();
    body.classList.remove('viewing', 'present');
    $('#bP').style.display = 'none';
    chips.innerHTML = '<i id="ink"></i>' + homeChip;
    $('#grid').innerHTML = `<form class="gate" autocomplete="off"><h2>${D.title}</h2><p>비밀번호를 입력하세요.</p><div class="row"><input type="password" name="pw" aria-label="비밀번호" autofocus><button class="btn solid" type="submit"><span>열기</span></button></div><p class="err" role="alert"></p></form>`;
    const f = $('#grid .gate'), d = D;
    bindBtn(f.querySelector('.btn'));
    f.pw.focus();
    f.onsubmit = async e => {
      e.preventDefault();
      const err = f.querySelector('.err');
      if (!window.crypto || !crypto.subtle) { err.textContent = 'https 또는 localhost 주소로 열어 주세요.'; return; }
      if (await sha(d.lock.salt + f.pw.value) === d.lock.hash) { ssave('peek:' + d.id, d.lock.hash); deckId = null; route(); }
      else { err.textContent = '비밀번호가 맞지 않습니다.'; f.pw.select(); }
    };
  }
  function useDeck(id) {
    $('#bP').style.display = '';
    if (deckId === id) return;
    deckId = id; D = DECKS[id]; SL = buildSlides(D); scope = 'all'; cur = 1; fi = 0; st = 0;
    buildChips(); applyAccent(D.accent); document.title = `${D.title} · PeekSlide`;
    Object.keys(D.pages).filter(n => D.pages[n].pan).forEach(loadDim);
  }

  const fit = () => {
    const a = $('#area'), k = Math.min(a.clientWidth / 1920, a.clientHeight / 1080);
    $('#stage').style.transform = `translate(-50%,-50%) scale(${k})`;
  };
  const fileOf = s => /^(https?:|\/|projects\/)/.test(s || '') ? s : D.base + (s || '');
  const media = n => {
    const i = pinfo(n), v = i.video;
    const ph = `<div class="ph"><h1>${n}. ${i.title}</h1>${(i.mock || []).map(([x, y, w, h, t]) => `<div class="box" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${t}</div>`).join('')}</div>`;
    let vid = '';
    if (v) {
      const [x, y, w, h] = v.rect || [160, 200, 1600, 760], pos = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
      vid = v.kind === 'youtube'
        ? `<iframe class="vid" style="${pos}" src="https://www.youtube-nocookie.com/embed/${v.id}?rel=0" allow="autoplay;fullscreen;encrypted-media" allowfullscreen></iframe>`
        : v.expand
          ? `<video class="vid xv"${v.next ? ' data-next="1"' : ''} style="${pos};border-radius:${v.round ?? 20}px" src="${fileOf(v.src)}" preload="auto" playsinline${v.muted === false ? '' : ' muted'}></video>`
          : `<video class="vid" style="${pos}" src="${fileOf(v.src)}" controls playsinline></video>`;
    }
    const img = `<img alt="${i.title}" src="${imgOf(n)}" onerror="this.remove()">`;
    return `${ph}${i.pan ? `<div class="pan">${img}</div>` : img}${vid}`;
  };
  const layerHtml = (n, vis) => (pinfo(n).layers || []).map(L => {
    const [x, y, w, h] = L.rect || [0, 0, 1920, 1080];
    const tag = ['shine', 'iris'].includes(L.anim) ? 'div' : 'img', mk = tag === 'div' ? `;-webkit-mask-image:url(${fileOf(L.src)});mask-image:url(${fileOf(L.src)})` : '';
    return `<${tag} class="lyr${vis.has(L.id) && !L.auto ? ' on' : ''}" data-id="${L.id}"${L.auto ? ' data-auto="1"' : ''}${L.focus ? ` data-fz="${x},${y},${w},${h}"` : ''} data-a="${L.anim || 'fade'}" alt="" src="${fileOf(L.src)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${L.round || 0}px;--z:${L.zoom ?? 1};--d:${L.delay || 0}s${L.css ? ';' + L.css : ''}${mk}">${tag === 'div' ? '</div>' : ''}`;
  }).join('');
  const visAt = (n, k) => {
    const v = new Set();
    steps(n).slice(0, k).forEach(s => { (s.show || []).forEach(x => v.add(x)); (s.hide || []).forEach(x => v.delete(x)); });
    return v;
  };

  // 등장(pop): 슬라이드 이미지의 한 영역을 단계에 맞춰 나타나게 한다.
  // 그 영역은 처음에 주변 배경색(.pcv)으로 가려 두고, 같은 이미지를 잘라 낸 조각(.ppc)이 효과와 함께 올라온다.
  const POPA = ['fade', 'up', 'down', 'left', 'right', 'zoom', 'wipe', 'rise', 'pop'];
  let bgc = { src: '', ctx: null };
  const bgCtx = (src, im) => {
    if (bgc.src === src) return bgc.ctx;
    if (!im || !im.naturalWidth) return null;
    try {
      const c = document.createElement('canvas'); c.width = 1920; c.height = 1080;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(im, 0, 0, 1920, 1080); x.getImageData(0, 0, 1, 1);
      bgc = { src, ctx: x }; return x;
    } catch (e) { return null; }
  };
  // 박스 바로 바깥 3px 띠의 색 중앙값 = 가림막 색
  const edgeColor = (x, [bx, by, bw, bh]) => {
    const px = [], m = 3;
    const take = (X, Y, W, Hh) => {
      const x0 = Math.max(0, Math.round(X)), y0 = Math.max(0, Math.round(Y)), x1 = Math.min(1920, Math.round(X + W)), y1 = Math.min(1080, Math.round(Y + Hh));
      if (x1 <= x0 || y1 <= y0) return;
      const d = x.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      for (let i = 0; i < d.length; i += 12) px.push([d[i], d[i + 1], d[i + 2]]);
    };
    take(bx - m, by - m, bw + 2 * m, m); take(bx - m, by + bh, bw + 2 * m, m); take(bx - m, by, m, bh); take(bx + bw, by, m, bh);
    if (!px.length) return '#ffffff';
    const med = k => { const v = px.map(p => p[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
    return '#' + [0, 1, 2].map(k => med(k).toString(16).padStart(2, '0')).join('');
  };
  const popList = pn => steps(pn).flatMap((s, j) => (s.pop || []).filter(o => Array.isArray(o.r)).map(o => ({ ...o, k: j + 1 })));
  const popRender = (pn, k, im) => {
    const w = $('#pops'); if (!w) return;
    const L = pinfo(pn).pan ? [] : popList(pn);
    if (!L.length) { w.innerHTML = ''; return; }
    const src = imgOf(pn), ctx = bgCtx(src, im);
    if (!ctx && !im) { const i2 = new Image(); i2.onload = () => { if (curPage() === pn) popRender(pn, st, i2); }; i2.src = src; }
    w.innerHTML = L.map(o => {
      const [x, y, ww, h] = o.r, pos = `left:${x}px;top:${y}px;width:${ww}px;height:${h}px`;
      const c = o.c || (ctx ? edgeColor(ctx, o.r) : '#ffffff');
      return (o.c === 'none' ? '' : `<i class="pcv" style="${pos};background:${c}"></i>`) +
        `<i class="lyr ppc${o.k <= k ? ' on' : ''}" data-k="${o.k}" data-a="${POPA.includes(o.a) ? o.a : 'fade'}" style="${pos};background-image:url('${src}');background-size:1920px 1080px;background-position:${-x}px ${-y}px"></i>`;
    }).join('');
  };
  const popToggle = (k, anim) => {
    const w = $('#pops'); if (!w) return;
    w.classList.toggle('still', !anim);
    w.querySelectorAll('.ppc').forEach(el => el.classList.toggle('on', +el.dataset.k <= k));
    if (!anim) void w.offsetWidth;
  };

  const FXSVG = '<svg viewBox="0 0 1920 1080"><defs><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080"><rect width="1920" height="1080" fill="#fff"/><g id="mh"></g></mask></defs><rect id="dimr" class="dim" width="1920" height="1080" mask="url(#m)" opacity="0"/><g id="rings"></g></svg>';
  const lerp = (a, b, t) => a + (b - a) * t, ease = t => 1 - Math.pow(1 - t, 3);
  function spot(to, instant, ring, alpha, round, ringW) {
    const mh = $('#mh'), rg = $('#rings'), dm = $('#dimr');
    if (!mh) return;
    cancelAnimationFrame(raf);
    const a0 = spA, a1 = to.length ? (typeof alpha === 'number' ? alpha : EDEF.dim) : 0, n = Math.max(sp.length, to.length);
    const rx = typeof round === 'number' ? round : EDEF.round, rw = typeof ringW === 'number' ? ringW : EDEF.ringW;
    const ctr = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, w: 0, h: 0 });
    const from = [], tgt = [];
    for (let i = 0; i < n; i++) { from.push(sp[i] || ctr(to[i])); tgt.push(to[i] || ctr(sp[i])); }
    const draw = t => {
      const e = ease(t);
      const hs = from.map((a, i) => { const b = tgt[i]; return `x="${lerp(a.x, b.x, e)}" y="${lerp(a.y, b.y, e)}" width="${Math.max(0, lerp(a.w, b.w, e))}" height="${Math.max(0, lerp(a.h, b.h, e))}"`; });
      mh.innerHTML = hs.map(s => `<rect ${s} rx="${rx}"/>`).join('');
      rg.innerHTML = ring ? hs.map(s => `<rect class="ring" style="stroke-width:${rw}px" ${s} rx="${rx}"/>`).join('') : '';
      dm.setAttribute('opacity', lerp(a0, a1, e));
    };
    sp = to; spA = a1;
    if (instant || matchMedia('(prefers-reduced-motion:reduce)').matches) return draw(1);
    const t0 = performance.now();
    const tick = now => { const t = Math.min(1, (now - t0) / 480); draw(t); if (t < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  }
  const pathD = (p, r) => {
    if (!r || p.length < 3) return 'M' + p.map(q => q.join(' ')).join(' L');
    const f = n => Math.round(n * 10) / 10;
    let d = `M${p[0][0]} ${p[0][1]}`;
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1], b = p[i], c = p[i + 1];
      const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(r, l1 / 2, l2 / 2);
      if (k < 0.5) { d += ` L${b[0]} ${b[1]}`; continue; }
      d += ` L${f(b[0] + (a[0] - b[0]) * k / l1)} ${f(b[1] + (a[1] - b[1]) * k / l1)} Q${b[0]} ${b[1]} ${f(b[0] + (c[0] - b[0]) * k / l2)} ${f(b[1] + (c[1] - b[1]) * k / l2)}`;
    }
    const e = p[p.length - 1];
    return d + ` L${e[0]} ${e[1]}`;
  };
  const flowHtml = (f, i) => {
    // glow: 아이콘 강조 [x,y,w,h]
    if (f.glow) { const [x, y, w, h] = f.glow; return `<rect class="fpk" x="${x}" y="${y}" width="${w}" height="${h}" rx="${f.r ?? 10}" data-k="gl" data-a="${f.delay || 0}" data-d="${f.dur || 1}" data-t="${f.cycle || 0}" style="fill:${f.color || 'var(--accent)'};fill-opacity:.06;stroke:${f.color || 'var(--accent)'};stroke-width:2px;filter:drop-shadow(0 0 6px ${f.color || 'var(--accent)'})"/>`; }
    const p = f.points;
    if (!Array.isArray(p) || p.length < 2) return '';
    // pk: 혜성(머리 캡슐 + 흐린 꼬리)이 경로를 지나감 / zap: 선이 방향대로 켜졌다 꺼짐. 주기 cycle 중 delay~delay+dur 구간에만 동작
    const pl = () => p.reduce((a, q, k) => k ? a + Math.hypot(q[0] - p[k - 1][0], q[1] - p[k - 1][1]) : 0, 0);
    const tm = `data-a="${f.delay || 0}" data-d="${f.dur || 1}" data-t="${f.cycle || 0}"`, col = f.color || 'var(--accent)';
    if (f.pk) {
      const L = pl(), h = f.len ?? 18, t = f.tail ?? 34, d = pathD(p, 0);
      return `<path class="fpk" d="${d}" data-k="pk" ${tm} data-s="${t}" data-e="${-L - h + t}" style="stroke:${col};stroke-opacity:.4;stroke-width:${(f.w ?? 9) * .8}px;stroke-dasharray:${t} ${L + t * 2};stroke-dashoffset:${t}"/>`
        + `<path class="fpk" d="${d}" data-k="pk" ${tm} data-s="${h}" data-e="${-L}" style="stroke:${col};stroke-width:${f.w ?? 9}px;stroke-dasharray:${h} ${L + h * 2};stroke-dashoffset:${h}"/>`;
    }
    if (f.zap) {
      const L = pl();
      return `<path class="fpk" d="${pathD(p, 0)}" data-k="zp" ${tm} data-w="${f.draw || .3}" data-l="${L}" style="stroke:${col};stroke-width:${f.w ?? 6}px;stroke-dasharray:${L} ${L + 2};stroke-dashoffset:${L}"/>`;
    }
    const o = k => f[k] ?? EDEF[k], d = pathD(p, o('r')), w = o('w'), da = o('dash'), ga = o('gap'), n = Math.max(1, Math.round(o('dots')));
    const line = f.line === false ? '' :
      `<mask id="fm${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080"><path class="fdraw" pathLength="1" style="stroke-width:${w + 24}px" d="${d}"/></mask>` +
      `<path class="fline" mask="url(#fm${i})" style="${f.color ? `stroke:${f.color};` : ''}stroke-width:${w}px;${da > 0 ? `stroke-dasharray:${da} ${ga};--fp:${da + ga}px;animation-duration:${(da + ga) / 24}s` : 'stroke-dasharray:none;animation:none'}" d="${d}"/>`;
    const dots = f.dot ? Array.from({ length: n }, (_, j) => `<circle class="fdot" r="${o('dotR')}" style="${f.color ? `fill:${f.color};` : ''}animation-delay:${f.line === false ? .1 : .8}s"><animateMotion dur="${o('dur')}s" begin="${-j * o('dur') / n}s" repeatCount="indefinite" path="${d}"/></circle>`).join('') : '';
    return line + dots;
  };
  // 혜성: 하나의 캡슐(뒤쪽만 투명해지는 그라데이션)이 offset-path로 경로를 따라 이동, 꺾이는 곳에서 방향 회전
  const cometHtml = f => {
    const p = f.points; if (!Array.isArray(p) || p.length < 2) return '';
    const col = f.color || 'var(--accent)', len = f.len ?? 40, w = f.w ?? 9, tm = `data-k="cm" data-a="${f.delay || 0}" data-d="${f.dur || 1}" data-t="${f.cycle || 0}"`;
    // icon: 캡슐 대신 아이콘 이미지가 똑바로 선 채 경로를 따라감
    if (f.icon) { const z = f.isz ?? 26; return `<div class="fpk fcm fic" ${tm} style="offset-path:path('${pathD(p, 0)}');offset-rotate:0deg;width:${z + 16}px;height:${z + 16}px;border-color:${f.ibd || col};background:${f.ibg || '#fff'}"><img alt="" src="${fileOf(f.icon)}" style="width:${z}px;height:${z}px;object-fit:contain"></div>`; }
    return `<div class="fpk fcm" data-k="cm" data-a="${f.delay || 0}" data-d="${f.dur || 1}" data-t="${f.cycle || 0}" style="offset-path:path('${pathD(p, 0)}');width:${len}px;height:${w}px;border-radius:${w / 2}px;background:linear-gradient(90deg,transparent,${col} 42%,${col})"></div>`;
  };
  // pk 캡슐 반복 재생 (Web Animations): 주기 T 중 [a, a+d] 구간에서만 이동
  const runPk = fl => {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    fl.querySelectorAll('.fpk').forEach(el => {
      const k = el.dataset.k, a0 = +el.dataset.a, d = +el.dataset.d, T = Math.max(+el.dataset.t || 0, a0 + d);
      const a = a0 / T, b = Math.min(1, (a0 + d) / T), o = { duration: T * 1000, iterations: Infinity }, E = 'cubic-bezier(.45,0,.4,1)';
      const fade = (fi, fo) => el.animate([{ offset: 0, opacity: 0 }, { offset: a, opacity: 0 }, { offset: Math.min(b, a + fi), opacity: 1 }, { offset: Math.max(a + fi, b - fo), opacity: 1 }, { offset: b, opacity: 0 }, { offset: 1, opacity: 0 }], o);
      if (k === 'pk') {
        const f = Math.min(.15 * (b - a), .2 / T);
        el.animate([{ offset: 0, strokeDashoffset: el.dataset.s }, { offset: a, strokeDashoffset: el.dataset.s, easing: E }, { offset: b, strokeDashoffset: el.dataset.e }, { offset: 1, strokeDashoffset: el.dataset.e }], o);
        fade(f, f);
      } else if (k === 'cm') {
        const f = Math.min(.12 * (b - a), .15 / T);
        el.animate([{ offset: 0, offsetDistance: '0%' }, { offset: a, offsetDistance: '0%', easing: E }, { offset: b, offsetDistance: '100%' }, { offset: 1, offsetDistance: '100%' }], o);
        fade(f, f);
      } else if (k === 'zp') {
        const w = Math.min(b, a + (+el.dataset.w) / T);
        el.animate([{ offset: 0, strokeDashoffset: el.dataset.l }, { offset: a, strokeDashoffset: el.dataset.l, easing: 'cubic-bezier(.3,0,.2,1)' }, { offset: w, strokeDashoffset: 0 }, { offset: 1, strokeDashoffset: 0 }], o);
        fade(.02 / T, Math.max(.02 / T, b - w));
      } else fade(.2 / T, .25 / T);
    });
  };
  function fx(anim) {
    const s = slideOf(cur), pn = s.frames[fi], h = st > 0 ? steps(pn)[st - 1] : null;
    const px = panAt(pn, st);
    if (px !== null) {
      const pe = [...document.querySelectorAll('#stage > .sl')].pop()?.querySelector('.pan');
      if (pe) { pe.style.transition = anim ? '' : 'none'; pe.style.transform = `translateX(${-px}px)`; if (!anim) void pe.offsetWidth; }
    }
    spot((h?.box || []).map(([x, y, w, ht]) => ({ x, y, w, h: ht })), !anim, !!h?.ring, h?.dim, h?.round, h?.ringW);
    const fl = $('#flows');
    const fa = h?.flow || [], pkw = $('#pks');
    if (fl) { fl.classList.toggle('still', !anim); fl.innerHTML = fa.filter(f => !f.pk || !pkw).map(flowHtml).join(''); fl.ownerSVGElement?.setCurrentTime?.(0); runPk(fl); }
    if (pkw) { pkw.innerHTML = fa.filter(f => f.pk).map(cometHtml).join(''); runPk(pkw); }
    popToggle(st, anim);
    const vis = visAt(pn, st);
    document.querySelectorAll('#lyrs .lyr').forEach(el => el.classList.toggle('on', vis.has(el.dataset.id) || !!el.dataset.auto));
    // focus 레이어: 현재 단계 하이라이트(box) 안이면 .focus(움직임), 밖이면 .out(어둡게)
    const fb = h?.box || [], fdim = 1 - (h?.dim ?? EDEF.dim);
    document.querySelectorAll('#lyrs .lyr[data-fz]').forEach(el => {
      const [x, y, w, hh] = el.dataset.fz.split(',').map(Number), cx = x + w / 2, cy = y + hh / 2;
      const inn = fb.some(([X, Y, W, H]) => cx >= X && cx <= X + W && cy >= Y && cy <= Y + H);
      el.style.setProperty('--fb', fdim); el.classList.toggle('focus', fb.length > 0 && inn); el.classList.toggle('out', fb.length > 0 && !inn);
    });
    const l = slides();
    const total = s.frames.reduce((a, p) => a + steps(p).length, 0) + s.frames.length - 1;
    const k = s.frames.slice(0, fi).reduce((a, p) => a + steps(p).length + 1, 0) + st;
    $('#pos').textContent = `${l.findIndex(x => x.id === cur) + 1} / ${l.length}` + (total ? ` · 단계 ${k}/${total}` : '');
    PS.live?.moved({ p: cur, f: fi, s: st });
  }
  const qa = id => {
    const s = slideOf(id), i = pinfo(id);
    const q = s.frames.flatMap(p => D.pages[p]?.qa || []), lk = s.frames.flatMap(p => D.pages[p]?.links || []);
    const b = q.map(x => `<details><summary>${x.q}</summary><p>${x.a}</p></details>`).join('') +
      (lk.length ? `<h4>링크</h4>` + lk.map(l => `<a href="${l.url}" target="_blank" rel="noopener">${l.label}</a>`).join('') : '');
    $('#qa').innerHTML = `<h3>${id}. ${i.title}</h3>` + (b || `<p>이 페이지에는 Q&A가 없습니다.</p>`);
  };
  // 바로가기(jump): 발표 모드에서 pages[n].present.jump 버튼 표시. 이동하면 돌아가기 버튼(R 키)이 생김
  let retTo = 0;
  const renderNav = pn => {
    const el = $('#nav2'); if (!el) return;
    const pres = isPres();
    if (!pres || cur === retTo) retTo = 0;
    const j = pres ? (pinfo(pn).jump || []) : [];
    el.innerHTML = (j.length ? `<div class="jbar">${j.map(x => `<button class="jb" data-go="${x.page}">${x.label}</button>`).join('')}</div>` : '')
      + (retTo ? `<button class="jb ret" data-go="${retTo}" data-ret="1">↩ ${pinfo(retTo).retLabel || '돌아가기'}</button>` : '');
  };
  function show(slideSwap, anim) {
    const s = slideOf(cur), pn = s.frames[fi], t = ++tok, stage = $('#stage'), im = new Image();
    im.src = imgOf(pn);
    (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => {
      if (t !== tok) return;
      if (pinfo(pn).pan && im.naturalWidth) dims[pn] = { w: im.naturalWidth, h: im.naturalHeight };
      st = Math.min(st, steps(pn).length);
      if (!$('#fxwrap')) { stage.innerHTML = `<div id="pops"></div><div id="fxwrap">${FXSVG}</div><div id="lyrs"></div><div id="flowwrap"><svg viewBox="0 0 1920 1080"><g id="flows"></g></svg><div id="pks"></div></div><div id="nav2"></div><div id="edit"></div>`; sp = []; spA = 0; }
      if (slideSwap) spot([], true);
      const olds = [...stage.querySelectorAll('.sl')];
      const el = document.createElement('div');
      el.className = 'sl' + (olds.length ? ' in' : '');
      el.innerHTML = media(pn);
      stage.insertBefore(el, $('#pops'));
      $('#lyrs').innerHTML = layerHtml(pn, visAt(pn, st));
      popRender(pn, st, im);
      renderNav(pn);
      void $('#lyrs').offsetWidth; // auto 레이어가 처음부터 애니메이션되도록 스타일 확정
      setTimeout(() => olds.forEach(o => o.remove()), 220);
      fx(anim); qa(cur); requestAnimationFrame(fit);
      [pn + 1, pn - 1].forEach(m => { if (m >= 1 && m <= D.total) new Image().src = imgOf(m); });
    });
  }
  function view(id, f = 0, s2 = 0) {
    const s = slideOf(id);
    if (!slides().some(x => x.id === id)) scope = 'all';
    PS.edit?.off();
    cur = id; fi = Math.min(f, s.frames.length - 1); st = s2;
    show(true, false);
  }

  // expand 영상: 다음(클릭/키) → 슬라이드 전체로 커지며 재생, 끝나면 다음 페이지(next) 또는 원위치
  const xv = () => [...document.querySelectorAll('#stage .sl')].pop()?.querySelector('.xv');
  const xPlay = v => { v.classList.add('play'); v.controls = true; v.currentTime = 0; const p = v.play(); if (p) p.catch(() => { v.muted = true; v.play(); }); };
  const xStop = v => { v.pause(); v.controls = false; v.classList.remove('play'); v.dataset.done = '1'; };
  // 끝나면 전체 화면(마지막 장면)에 머묾 → Space/클릭/PageDown으로 다음 페이지
  document.addEventListener('ended', e => { const v = e.target; if (v.classList?.contains('xv')) v.dataset.ended = '1'; }, true);
  document.addEventListener('play', e => { const v = e.target; if (v.classList?.contains('xv')) delete v.dataset.ended; }, true);
  const step = d => {
    if (PS.live && !PS.live.can()) return;
    PS.live?.user();
    const v = xv();
    if (v) {
      if (v.classList.contains('play')) { if (d < 0) { xStop(v); return; } v.pause(); v.dataset.done = '1'; } // 다음: 줄어들지 않고 전체 화면에서 바로 다음 페이지로
      else if (d > 0 && !v.dataset.done && !v.error) { xPlay(v); return; }
    }
    const l = slides(), s = slideOf(cur), i = l.findIndex(x => x.id === cur), pn = s.frames[fi];
    if (d > 0) {
      if (st < steps(pn).length) { st++; fx(true); }
      else if (fi < s.frames.length - 1) { fi++; st = 0; show(false, true); }
      else if (i < l.length - 1) location.hash = H('p', l[i + 1].id);
    } else {
      if (st > 0) { st--; fx(true); }
      else if (fi > 0) { fi--; st = 1e6; show(false, true); }
      else if (i > 0) { pendingLast = true; location.hash = H('p', l[i - 1].id); }
    }
  };
  function route() {
    const h = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    if (h[0] !== 'd' || !DECKS[h[1]]) return home();
    useDeck(h[1]);
    if (!unlocked(D)) return gate();
    if (h[2] === 'p') {
      const s = frameOf(+h[3]);
      if (!s) { location.hash = H('all'); return; }
      if (s.id !== +h[3]) { location.hash = H('p', s.id); return; }
      body.classList.add('viewing');
      if (pendingAt) { const a = pendingAt; pendingAt = null; pendingLast = false; view(s.id, a.f, a.s); return; }
      const f = pendingLast ? s.frames.length - 1 : 0;
      view(s.id, f, pendingLast ? 1e6 : 0); pendingLast = false;
    } else {
      clearStage();
      body.classList.remove('viewing', 'present'); remode();
      scope = h[2] === 'part' && partById(h[3]) ? h[3] : 'all'; grid();
      if (document.fullscreenElement) document.exitFullscreen();
    }
  }
  const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 3200); };
  // 발표 모드 전환 시 슬라이드 목록(skip)과 현재 페이지(present 설정)를 다시 계산
  let modeP = false;
  const remode = () => {
    const p = isPres();
    if (!D || p === modeP) return;
    modeP = p; SL = buildSlides(D);
    if (!body.classList.contains('viewing')) return;
    const s = frameOf(cur) || [...SL].reverse().find(x => x.id <= cur) || SL[0];
    if (s.id !== cur) location.hash = H('p', s.id); else view(cur, 0, 0);
  };
  // 발표 모드 진입 시 덱 전체 이미지(슬라이드, 레이어, 발표용 배경)를 미리 받아 둠. 영상은 앞부분만.
  const warmed = new Set();
  const warmAll = () => {
    if (!D || warmed.has(deckId)) return; warmed.add(deckId);
    const urls = new Set(), add = u => u && urls.add(u);
    for (let n = 1; n <= D.total; n++) {
      add(D.img.replace('{n}', n));
      const pg = D.pages[n] || {}, pr = pg.present || {};
      [pg, pr].forEach(x => { if (x.img) add(fileOf(x.img)); (x.layers || []).forEach(L => add(fileOf(L.src))); (x.steps || []).forEach(st => (st.flow || []).forEach(f => f.icon && add(fileOf(f.icon)))); });
    }
    const list = [...urls]; let i = 0;
    const next = () => { if (i >= list.length) return; const im = new Image(); im.onload = im.onerror = next; im.src = list[i++]; };
    for (let k = 0; k < 4; k++) next();
    for (let n = 1; n <= D.total; n++) { const v = (D.pages[n] || {}).video; if (v && v.kind === 'file') { const el = document.createElement('video'); el.preload = 'auto'; el.muted = true; el.src = fileOf(v.src); } }
  };
  function present() {
    if (!D) return;
    warmAll();
    if (!body.classList.contains('viewing')) location.hash = H('p', slides()[0].id);
    body.classList.add('present'); remode(); requestAnimationFrame(fit);
    (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : Promise.reject()).catch(() => toast('전체화면이 막혔어요. F11을 눌러주세요 (Esc로 종료)'));
  }
  const endPresent = () => { body.classList.remove('present'); remode(); if (document.fullscreenElement) document.exitFullscreen(); requestAnimationFrame(fit); };
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) { body.classList.remove('present'); remode(); requestAnimationFrame(fit); } });
  const ACCENTS = [{ id: 'blue', label: 'Blue' }];
  const icon = () => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 14c-1.66 0-3 1.34-3 3 0 1.31-1.16 2-2 2 .92 1.22 2.49 2 4 2 2.21 0 4-1.79 4-4 0-1.66-1.34-3-3-3zm13.71-9.37l-1.34-1.34c-.39-.39-1.02-.39-1.41 0L9 12.25 11.75 15l8.96-8.96c.39-.39.39-1.02 0-1.41z"/></svg>`;
  let modes = $('#modes');
  if (!modes) {
    const old = $('#bB'); if (old) old.remove();
    modes = Object.assign(document.createElement('div'), { id: 'modes' });
    $('.tools').insertBefore(modes, $('#bT'));
  }
  modes.innerHTML = ACCENTS.map(a => `<button class="btn swatch" data-mode="${a.id}" aria-pressed="false" aria-label="${a.label} 색상 모드">${icon()}<span class="lbl">${a.label}</span></button>`).join('');
  const current = () => root.dataset.accent || '';
  const setTheme = t => { root.dataset.theme = t; save('theme', t); };
  const setAccent = id => {
    id = ACCENTS.some(a => a.id === id) ? id : '';
    if (id) root.dataset.accent = id; else delete root.dataset.accent;
    save('accent', id);
    modes.querySelectorAll('.swatch').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === id)));
  };
  const transition = (apply, el) => {
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion:reduce)').matches) return apply();
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(apply).ready.then(() => root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`] },
      { duration: 600, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' }));
  };
  const toggleTheme = () => transition(() => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'), $('#bT'));
  const cycleAccent = () => {
    const ids = ['', ...ACCENTS.map(a => a.id)];
    transition(() => setAccent(ids[(ids.indexOf(current()) + 1) % ids.length]), modes.querySelector('.swatch') || $('#bT'));
  };
  modes.addEventListener('click', e => {
    const b = e.target.closest('.swatch');
    if (b) transition(() => setAccent(current() === b.dataset.mode ? '' : b.dataset.mode), b);
  });
  const savedTheme = read('theme'), savedAccent = read('accent');
  setTheme(['light', 'dark'].includes(savedTheme) ? savedTheme : (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'));
  setAccent(savedAccent !== null ? savedAccent : (savedTheme === 'blue' ? 'blue' : ''));

  document.querySelectorAll('.btn').forEach(bindBtn);

  $('#bT').onclick = toggleTheme; $('#bP').onclick = present;
  $('#bA').onclick = () => PS.admin ? PS.admin.open() : toast('관리자 로그인은 준비 중입니다.');
  const toggleQA = () => { body.classList.toggle('qa-on'); requestAnimationFrame(fit); };
  const back = () => { location.hash = scope === 'all' ? H('all') : H('part', scope); };
  $('#bQ').onclick = toggleQA;
  $('#bPrev').onclick = e => { e.stopPropagation(); e.currentTarget.blur(); step(-1); };
  $('#bNext').onclick = e => { e.stopPropagation(); e.currentTarget.blur(); step(1); };
  $('#stage').addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) { e.stopPropagation(); if (PS.live && !PS.live.can()) return; PS.live?.user(); const to = +g.dataset.go; retTo = g.dataset.ret ? 0 : cur; location.hash = H('p', to); return; }
    if (PS.edit?.active() || e.target.closest('.vid:not(.xv)')) return;
    const v = xv();
    if (v?.classList.contains('play')) { if (v.dataset.ended || v.ended) step(1); else if (e.target !== v) v.paused ? v.play() : v.pause(); return; }
    step(1);
  });
  // 확대 재생 중 키: 영상 플레이어보다 먼저 받기 위해 capture 단계에서 처리
  addEventListener('keydown', e => {
    // 확대 재생 중: Space 재생/정지, ←→ 5초 이동, ↑↓ 볼륨, Esc·PageUp 원위치, PageDown·Enter 다음 페이지
    const pv = xv();
    if (pv?.classList.contains('play') && !PS.edit?.active()) {
      const k = e.key, ctl = {
        ' ': () => (pv.dataset.ended || pv.ended) ? step(1) : pv.paused ? pv.play() : pv.pause(),
        ArrowLeft: () => { pv.currentTime = Math.max(0, pv.currentTime - 5); },
        ArrowRight: () => { pv.currentTime = Math.min(pv.duration || 0, pv.currentTime + 5); },
        ArrowUp: () => { pv.muted = false; pv.volume = Math.min(1, +(pv.volume + .1).toFixed(2)); toast(`볼륨 ${Math.round(pv.volume * 100)}%`); },
        ArrowDown: () => { pv.volume = Math.max(0, +(pv.volume - .1).toFixed(2)); toast(`볼륨 ${Math.round(pv.volume * 100)}%`); },
        Escape: () => xStop(pv), PageUp: () => xStop(pv), Backspace: () => xStop(pv),
        PageDown: () => step(1), Enter: () => step(1),
      }[k];
      if (ctl) { e.preventDefault(); e.stopPropagation(); ctl(); return; }
    }
  }, true);
  addEventListener('keydown', e => {
    if (['VIDEO', 'INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (PS.edit?.active()) return PS.edit.key(e);
    const k = e.key, viewing = body.classList.contains('viewing');
    if (/^t$/i.test(k)) toggleTheme();
    else if (/^b$/i.test(k)) cycleAccent();
    else if (!viewing) return;
    else if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) { e.preventDefault(); step(1); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); step(-1); }
    else if (/^p$/i.test(k)) body.classList.contains('present') ? endPresent() : present();
    else if (/^r$/i.test(k) && retTo && !(PS.live && !PS.live.can())) { PS.live?.user(); const t = retTo; retTo = 0; location.hash = H('p', t); }
    else if (/^q$/i.test(k)) toggleQA();
    else if (/^e$/i.test(k)) PS.edit?.on();
    else if (k === 'Escape') body.classList.contains('present') ? endPresent() : back();
  });
  addEventListener('hashchange', route);
  new ResizeObserver(fit).observe($('#area'));
  addEventListener('resize', markChip);
  document.fonts?.ready.then(markChip);
  // 실시간 세션에서 받은 위치로 이동 (p: 슬라이드 id, f: 묶음 안 프레임, s: 단계)
  const goto = (p, f, s) => {
    if (!D) return;
    const sl = slideOf(p); if (!sl) return;
    if (!slides().some(x => x.id === p)) scope = 'all';
    if (body.classList.contains('viewing') && cur === p && !PS.edit?.active()) {
      if (fi === f) { if (st !== s) { st = Math.min(s, steps(sl.frames[fi]).length); fx(true); } return; }
      fi = Math.min(f, sl.frames.length - 1); st = s; show(false, true); return;
    }
    pendingAt = { f, s };
    const to = H('p', p);
    if (location.hash === to) route(); else location.hash = to;
  };
  // 로컬 편집 모듈이 붙는 접점. 배포본에서는 PS.edit 가 null 이다.
  const PS = window.PS = {
    $, body, root, toast, fx, spot, steps, curPage, pathD, EDEF, edit: null, admin: null, live: null,
    goto, remode, isPres, pops: () => D && body.classList.contains('viewing') && popRender(curPage(), st),
    get D() { return D; }, get deckId() { return deckId; }, get st() { return st; }, set st(v) { st = v; },
    get pos() { return { p: cur, f: fi, s: st }; }
  };
  route();
})();
