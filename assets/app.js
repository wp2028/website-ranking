/* =========================================================
   NOX · 成人站点索引 — 交互
   数据来自 assets/data.js：window.NOX = { updated, cats: [[slug, name, [[站名, 链接], ...]], ...] }
   链接若只有域名，则视为 https://域名/
   ========================================================= */
(() => {
  'use strict';

  const D = window.NOX || { updated: '', cats: [] };
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const touchUI = matchMedia('(hover: none), (max-width: 720px)');
  const sheetMobile = matchMedia('(max-width: 720px)');
  const LIMIT = 10;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(3, '0');
  const expand = u => /^https?:\/\//.test(u) ? u : 'https://' + u + '/';
  const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  const letter = n => ((n.match(/[\p{L}\p{N}]/u) || ['•'])[0]).toUpperCase();
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));

  /* ---------- 数据 ---------- */
  const cats = D.cats.map(([slug, name, list], i) => ({
    i, slug, name, no: pad(i + 1),
    sites: list.map(([n, u], j) => {
      const url = u ? expand(u) : '';           // 空链接 = 链接待补充
      const host = url ? hostOf(url) : '';
      return { n, url, host, r: j + 1, ci: i, key: (n + ' ' + host).toLowerCase() };
    })
  }));
  const urlMap = new Map();
  const pendingNames = new Set();
  cats.forEach(c => c.sites.forEach(s => {
    if (!s.url) { pendingNames.add(s.n); return; }
    if (!urlMap.has(s.url)) urlMap.set(s.url, s);
  }));

  /* ---------- 状态 ---------- */
  const state = { q: '', drawer: null };
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 隐私模式 */ } }
  };
  const savedFavs = store.get('nox-favs', []);
  let favs = new Set(Array.isArray(savedFavs) ? savedFavs.filter(u => typeof u === 'string') : []);
  const saveFavs = () => store.set('nox-favs', [...favs]);

  /* ---------- 元素 ---------- */
  const grid = $('#grid');
  const chips = $('#chips');
  const q = $('#q');
  const searchBox = q.closest('.search');
  const resultBar = $('#result-bar');
  const emptyEl = $('#empty');
  const toastEl = $('#toast');
  const topbar = $('#topbar');
  const chipbar = $('#chipbar');
  const directory = $('#directory');
  const hero = $('#hero');
  const progress = $('.progress');
  const totop = $('#totop');

  /* ---------- 工具 ---------- */
  function hl(text, query) {
    if (!query) return esc(text);
    const i = text.toLowerCase().indexOf(query);
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + query.length)) + '</mark>' + esc(text.slice(i + query.length));
  }
  let toastT;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }
  /* 输入框：中文输入法拼写过程中不触发，确认上屏后再处理 */
  function onText(input, fn, delay) {
    let t, composing = false;
    const run = () => { clearTimeout(t); t = setTimeout(fn, delay); };
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; run(); });
    input.addEventListener('input', e => { if (!composing && !e.isComposing) run(); });
    return () => { clearTimeout(t); fn(); };
  }
  const imeKey = e => e.isComposing || e.keyCode === 229;

  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>';
  const ARR = '<svg class="arr" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
  const NEXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function rowHTML(s, query, rank) {
    if (!s.url) {
      return `<li class="row pending"><div class="row-a"><span class="rk">${rank || s.r}</span><span class="mono" aria-hidden="true">${esc(letter(s.n))}</span><span class="nm"><b>${hl(s.n, query)}</b><small>链接待补充</small></span></div></li>`;
    }
    const on = favs.has(s.url);
    return `<li class="row" data-u="${esc(s.url)}"><a class="row-a" href="${esc(s.url)}" target="_blank" rel="nofollow noopener noreferrer"><span class="rk">${rank || s.r}</span><span class="mono" aria-hidden="true">${esc(letter(s.n))}</span><span class="nm"><b>${hl(s.n, query)}</b><small>${hl(s.host, query)}</small></span>${ARR}</a><button class="fav${on ? ' on' : ''}" type="button" aria-pressed="${on}" aria-label="收藏 ${esc(s.n)}">${STAR}</button></li>`;
  }

  function cardHTML(c, list, query) {
    const more = list.length > LIMIT;
    return `<article class="card reveal" id="c-${esc(c.slug)}" data-ci="${c.i}">
      <header class="card-hd"><span class="card-no">${c.no}</span><h2 class="card-title">${hl(c.name, query)}</h2><span class="card-count">${list.length}</span></header>
      <ol class="rows" style="--n:${Math.min(list.length, LIMIT)}">${list.slice(0, LIMIT).map(s => rowHTML(s, query)).join('')}</ol>
      ${more ? `<button class="card-more" type="button" data-open="${c.i}">查看全部 ${list.length} 个${NEXT}</button>` : '<div class="card-pad"></div>'}
    </article>`;
  }

  function favList() { return [...favs].map(u => urlMap.get(u)).filter(Boolean); }
  function favCardHTML() {
    const list = favList();
    if (!list.length) return '';
    return `<article class="card reveal is-favs" id="favs">
      <header class="card-hd"><span class="card-no">★</span><h2 class="card-title">我的收藏</h2><span class="card-count">${list.length}</span></header>
      <ol class="rows">${list.slice(0, LIMIT).map((s, k) => rowHTML(s, '', k + 1)).join('')}</ol>
      ${list.length > LIMIT ? `<button class="card-more" type="button" data-open="fav">查看全部 ${list.length} 个${NEXT}</button>` : '<div class="card-pad"></div>'}
    </article>`;
  }

  /* =========================================================
     滚动引擎
     - 位置一律用布局坐标（offsetTop），不受入场动画的位移影响，落点精确
     - 程序滚动期间锁住分类高亮，不在途经的分类之间来回跳
     - 距离很远时先瞬移到目标前一屏，再平滑滑入，每次切换都又快又稳
     ========================================================= */
  let barH = 0;
  function measureBars() { barH = topbar.offsetHeight + chipbar.offsetHeight; }
  const headroom = () => barH + 12;
  function docTop(el) { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; }
  const maxScroll = () => root.scrollHeight - innerHeight;

  let job = 0;          // 每次程序滚动的编号，新的滚动或用户操作会让旧的作废
  let auto = false;     // 是否处于程序滚动中
  let nowEls = [];      // 为了滑动途中不再淡入而直接显示的卡片

  function cancelAuto(e) {
    if (!auto) return;
    if (e && e.target && e.target.closest && e.target.closest('#chipbar')) return; // 点分类条会发起新的跳转
    job++; auto = false;
  }
  ['wheel', 'touchstart', 'mousedown', 'keydown'].forEach(t => addEventListener(t, cancelAuto, { passive: true, capture: true }));

  function showNow(from, to) {
    for (const p of cardPos) {
      if (p.bottom < from || p.top > to || p.el.classList.contains('in')) continue;
      p.el.classList.add('in', 'now');
      if (io) io.unobserve(p.el);
      nowEls.push(p.el);
    }
  }
  function waitArrive(y, my) {
    return new Promise(res => {
      let idle, guard;
      const end = () => { clearTimeout(idle); clearTimeout(guard); removeEventListener('scroll', check); res(); };
      const check = () => {
        if (my !== job || Math.abs(scrollY - y) < 1.5) return end();
        clearTimeout(idle); idle = setTimeout(end, 350);
      };
      addEventListener('scroll', check, { passive: true });
      idle = setTimeout(end, 350);
      guard = setTimeout(end, 2500);
    });
  }
  function finish(my) {
    if (nowEls.length) { const els = nowEls; nowEls = []; requestAnimationFrame(() => els.forEach(el => el.classList.remove('now'))); }
    if (my !== job) return false;
    auto = false;
    onScroll();
    return true;
  }
  function scrollToY(y, smooth = !reduce) {
    y = Math.max(0, Math.min(Math.round(y), maxScroll()));
    const my = ++job;
    auto = true;
    const dist = y - scrollY;
    if (!smooth || Math.abs(dist) < 2) {
      showNow(y - 40, y + innerHeight);
      scrollTo(0, y);
      return nextFrame().then(() => finish(my));
    }
    const span = innerHeight * 1.1;
    let from = scrollY;
    if (Math.abs(dist) > span * 1.8) {
      from = y - Math.sign(dist) * span;
      scrollTo(0, from);
    }
    showNow(Math.min(from, y) - 40, Math.max(from, y) + innerHeight);
    scrollTo({ top: y, behavior: 'smooth' });
    return waitArrive(y, my).then(() => {
      // 平滑滚动被系统打断、或迟迟没有动（省电模式、页面在后台）时，直接落到目标位置，落点和高亮始终正确
      if (my === job && Math.abs(scrollY - y) > 1.5) scrollTo(0, y);
      return finish(my);
    });
  }

  /* ---------- 卡片位置缓存 ---------- */
  let cardEls = [];
  let cardPos = [];

  /* 屏幕外的站点列表不参与渲染（content-visibility），换主题、搜索、滚动时浏览器要算的元素少一个数量级。
     每一行高度相同，所以列表高度 = 行数 × 行高：浏览器不用真的排版也知道准确高度，
     页面总高度分毫不差，也不需要为了量高度把整页重排一遍。行高用一条看不见的样本行量出来。 */
  function measureRowH() {
    const probe = document.createElement('ol');
    probe.className = 'rows';
    probe.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;width:320px;';
    probe.innerHTML = rowHTML({ n: '样本', url: 'https://example.com/', host: 'example.com', r: 1 }, '');
    directory.appendChild(probe);
    const h = probe.firstElementChild.getBoundingClientRect().height;
    probe.remove();
    if (h > 0) root.style.setProperty('--rh', h + 'px');
  }
  let gridW = -1;
  function measureCards() {
    cardPos = cardEls.map(el => { const t = docTop(el); return { el, id: el.id, top: t, bottom: t + el.offsetHeight }; });
  }

  /* ---------- 渲染目录 ---------- */
  function filtered(c) {
    const query = state.q;
    if (!query) return c.sites;
    if (c.name.toLowerCase().includes(query) || c.slug.includes(query)) return c.sites;
    return c.sites.filter(s => s.key.includes(query));
  }

  function render() {
    const query = state.q;
    let html = query ? '' : favCardHTML();
    let nSites = 0, nCats = 0;
    for (const c of cats) {
      const list = filtered(c);
      if (!list.length) continue;
      nSites += list.length; nCats++;
      html += cardHTML(c, list, query);
    }
    grid.innerHTML = html;
    emptyEl.hidden = nCats > 0 || !query;
    resultBar.hidden = !query || !nCats;
    if (query && nCats) {
      resultBar.innerHTML = `<span>找到 <strong>${nSites}</strong> 个站点，分布在 <strong>${nCats}</strong> 个分类</span><button type="button" data-clear>清空搜索</button>`;
    }
    buildChips();
    chips.scrollLeft = 0;
    measureCards();
    observe();
    onScroll();
  }

  /* ---------- 卡片入场动画（手机上只淡入，不位移） ---------- */
  let io;
  function observe() {
    if (io) io.disconnect();
    const els = $$('.reveal', grid);
    if (reduce || !('IntersectionObserver' in window)) { els.forEach(el => el.classList.add('in')); return; }
    io = new IntersectionObserver(entries => {
      let k = 0;
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.style.setProperty('--d', (touchUI.matches ? 0 : Math.min(k++, 3) * 60) + 'ms');
        e.target.classList.add('in');
        io.unobserve(e.target);
      }
    }, { rootMargin: touchUI.matches ? '0px' : '0px 0px -40px 0px', threshold: 0 });
    els.forEach(el => io.observe(el));
  }

  /* ---------- 鼠标聚光 ---------- */
  let spot = null;
  grid.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const card = e.target.closest('.card');
    if (!card) return;
    const first = !spot;
    spot = { card, x: e.clientX, y: e.clientY };
    if (!first) return;
    requestAnimationFrame(() => {
      const { card: el, x, y } = spot;
      spot = null;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', (x - r.left) + 'px');
      el.style.setProperty('--my', (y - r.top) + 'px');
    });
  }, { passive: true });

  /* ---------- 分类导航条 ---------- */
  let chipMap = new Map();
  let activeId = '';
  let pinned = null;    // 点选的分类：同一行里有多张卡片时，保持用户点的那个高亮
  const chipHTML = el => {
    const fav = el.id === 'favs';
    const name = fav ? '★ 收藏' : cats[+el.dataset.ci].name;
    return `<button class="chip${fav ? ' is-fav' : ''}" type="button" role="tab" aria-selected="false" data-target="${el.id}">${esc(name)}</button>`;
  };
  function buildChips() {
    cardEls = $$('.card', grid);
    chips.innerHTML = cardEls.map(chipHTML).join('');
    chipMap = new Map($$('.chip', chips).map(c => [c.dataset.target, c]));
    activeId = '';
    pinned = null;
    updateChipEdges();
  }
  /* 只增删“收藏”这一个标签，其余标签不动，避免整条导航跳一下 */
  function syncFavChip() {                // 只改结构、不量尺寸，位置补偿由调用方统一做
    cardEls = $$('.card', grid);
    const has = !!$('#favs');
    const chip = chipMap.get('favs');
    if (has && !chip) {
      chips.insertAdjacentHTML('afterbegin', chipHTML($('#favs')));
      chipMap.set('favs', chips.firstElementChild);
    } else if (!has && chip) {
      chip.remove();
      chipMap.delete('favs');
      if (activeId === 'favs') activeId = '';
    }
  }
  chips.addEventListener('click', e => {
    const b = e.target.closest('.chip');
    if (b) jumpTo(b.dataset.target);
  });

  function setActive(id) {
    if (id === activeId) return;
    const old = chipMap.get(activeId);
    activeId = id;
    const chip = chipMap.get(id);
    if (chip) revealChip(chip);             // 先量位置
    if (old) { old.classList.remove('active'); old.setAttribute('aria-selected', 'false'); }
    if (!chip) return;
    chip.classList.add('active');           // 再改样式
    chip.setAttribute('aria-selected', 'true');
  }
  /* 高亮的标签只在快要移出可视区时才滚动居中，避免导航条跟着页面左右晃 */
  function revealChip(chip) {
    const w = chips.clientWidth, left = chip.offsetLeft, cw = chip.offsetWidth;
    const rel = left - chips.scrollLeft;
    if (rel > w * 0.12 && rel + cw < w * 0.88) return;
    chips.scrollTo({ left: left - (w - cw) / 2, behavior: reduce ? 'auto' : 'smooth' });
  }

  const chipPrev = $('#chip-prev');
  const chipNext = $('#chip-next');
  let edgeTick = false;
  function updateChipEdges() {
    edgeTick = false;
    const sl = chips.scrollLeft, max = chips.scrollWidth - chips.clientWidth;
    const l = sl > 2, r = sl < max - 2;
    chips.classList.toggle('fade-l', l);
    chips.classList.toggle('fade-r', r);
    chipPrev.classList.toggle('show', l);
    chipNext.classList.toggle('show', r);
  }
  chips.addEventListener('scroll', () => { if (!edgeTick) { edgeTick = true; requestAnimationFrame(updateChipEdges); } }, { passive: true });
  chipPrev.addEventListener('click', () => chips.scrollBy({ left: -chips.clientWidth * 0.7, behavior: reduce ? 'auto' : 'smooth' }));
  chipNext.addEventListener('click', () => chips.scrollBy({ left: chips.clientWidth * 0.7, behavior: reduce ? 'auto' : 'smooth' }));

  function cardAtLine(y, max) {
    if (!cardPos.length) return '';
    if (pinned) {
      if (Math.abs(y - pinned.y) < 40) return pinned.id;
      pinned = null;
    }
    const last = cardPos[cardPos.length - 1].id;
    if (y > 0 && y >= max - 2) return last;   // 滚到底时高亮最后一个分类
    const line = y + headroom() + 4;
    for (const p of cardPos) if (p.bottom > line) return p.id;
    return last;
  }

  function jumpTo(id, { flash = true, smooth = !reduce } = {}) {
    const el = document.getElementById(id);
    if (!el) return Promise.resolve(false);
    setActive(id);
    const y = Math.max(0, Math.min(Math.round(docTop(el) - headroom()), maxScroll()));
    return scrollToY(y, smooth).then(ok => {
      el.classList.add('in');
      if (!ok) return false;
      pinned = { id, y };
      if (flash) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
      return true;
    });
  }

  /* ---------- 滚动：进度条 / 顶栏 / 回到顶部 / 分类高亮 ---------- */
  let ticking = false;
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
  function frame() {
    ticking = false;
    // 先读（滚动位置、文档高度、标签位置），后写（样式、类名），一帧里不反复触发样式重算
    const y = scrollY, max = root.scrollHeight - innerHeight;
    if (!auto) setActive(cardAtLine(y, max));
    const p = (max > 0 ? Math.min(1, y / max) : 0).toFixed(4);
    const showTop = y > 900;
    progress.style.setProperty('--p', p);
    if (showTop) totop.style.setProperty('--p', p);
    topbar.classList.toggle('scrolled', y > 8);
    totop.classList.toggle('show', showTop);
  }
  addEventListener('scroll', onScroll, { passive: true });
  let resizeT = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeT);
    resizeT = requestAnimationFrame(() => {
      measureBars();
      if (grid.clientWidth !== gridW) { gridW = grid.clientWidth; measureRowH(); }   // 断点变化可能改变行高
      measureCards(); updateChipEdges(); onScroll();
    });
  }, { passive: true });
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => { measureCards(); onScroll(); });
    ro.observe(grid);
    ro.observe(hero);
  }
  totop.addEventListener('click', () => scrollToY(0));

  /* 首屏不可见时暂停背景光斑和跑马灯，滚动时少占 GPU */
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => hero.classList.toggle('idle', !e.isIntersecting)).observe(hero);
  }

  /* ---------- 搜索 ---------- */
  function setQuery(v) {
    const was = state.q;
    state.q = v.trim().toLowerCase();
    searchBox.classList.toggle('has-value', !!v);
    if (state.q === was) return;
    render();
    // 结果区始终从导航条下方开始，避免被遮挡
    const target = docTop(directory) - barH;
    if (state.q && !was && scrollY < target) scrollToY(target);
    else if (scrollY > target) scrollToY(target, false);
  }
  const flushSearch = onText(q, () => setQuery(q.value), 120);
  q.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || imeKey(e)) return;
    e.preventDefault();
    flushSearch();
    if (!finePointer.matches) q.blur();   // 手机上回车收起键盘
  });
  function clearSearch() { q.value = ''; setQuery(''); }
  $('#q-clear').addEventListener('click', () => { clearSearch(); q.focus(); });
  $('#empty-clear').addEventListener('click', clearSearch);
  resultBar.addEventListener('click', e => { if (e.target.closest('[data-clear]')) clearSearch(); });

  /* ---------- 收藏 ---------- */
  function refreshFavCard(anchorId) {
    // 记下参照卡片的位置，更新后把页面挪回去，收藏卡片变高变矮都不会让眼前的内容跳动。
    // 严格按“读 → 写 → 读 → 写”分段，整个过程只触发一次排版。
    // ① 读（此刻布局是干净的）
    const anchor = anchorId && document.getElementById(anchorId);
    const before = anchor ? anchor.getBoundingClientRect().top : null;
    const sl = chips.scrollLeft;
    const oldChip = chipMap.get('favs');
    const oldW = oldChip && sl > 0 ? oldChip.offsetWidth + 6 : 0;
    // ② 写：增删收藏卡片和它的导航标签
    const old = $('#favs');
    const html = state.q ? '' : favCardHTML();
    if (old) {
      if (html) old.outerHTML = html; else old.remove();
    } else if (html) {
      grid.insertAdjacentHTML('afterbegin', html);
    }
    const now = $('#favs');
    if (now) now.classList.add('in');
    syncFavChip();
    // ③ 读（一次排版拿齐）：参照卡片的新位置、新标签的宽度、所有卡片的位置
    const after = anchorId && document.getElementById(anchorId);
    const d = before !== null && after ? after.getBoundingClientRect().top - before : 0;
    const newChip = chipMap.get('favs');
    const dx = sl <= 0 ? 0 : newChip && !oldChip ? newChip.offsetWidth + 6 : oldChip && !newChip ? -oldW : 0;
    measureCards();
    // ④ 写：把页面和导航条挪回原位
    if (dx) chips.scrollLeft = Math.max(0, sl + dx);
    if (Math.abs(d) > 0.5) scrollTo(0, scrollY + d);
    if (pinned) pinned.y = scrollY;
    updateChipEdges();
    onScroll();
  }
  let favPending = false, favAnchor = '';
  function toggleFav(btn) {
    const url = btn.closest('.row').dataset.u;
    const s = urlMap.get(url);
    const on = !favs.has(url);
    on ? favs.add(url) : favs.delete(url);
    saveFavs();
    $$('.row').forEach(r => {
      if (r.dataset.u !== url) return;
      const b = $('.fav', r);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    // 第一步：马上给反馈。星标变色、弹一下、提示条，都只是样式变化，下一帧就能画出来
    const star = on && !reduce && $('svg', btn);
    if (star && star.animate) star.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.45) rotate(-12deg)', offset: 0.4 }, { transform: 'scale(1)' }],
      { duration: 500, easing: 'cubic-bezier(.2,.8,.2,1)' });
    toast(on ? `已收藏 ${s ? s.n : ''}` : '已取消收藏');
    // 第二步：“我的收藏”卡片的增删要重新排版，放到这一帧画完之后再做，点按的反馈不被它拖慢
    const card = btn.closest('.card');
    favAnchor = card && grid.contains(card) ? card.id : activeId;
    if (favPending) return;
    favPending = true;
    const run = () => {
      favPending = false;
      refreshFavCard(favAnchor);
      if (state.drawer === 'fav') openDrawer('fav', true);
    };
    if (document.hidden) run(); else requestAnimationFrame(() => setTimeout(run, 0));
  }
  document.addEventListener('click', e => {
    const fav = e.target.closest('.fav');
    if (fav) { e.preventDefault(); toggleFav(fav); return; }
    const more = e.target.closest('[data-open]');
    if (more) { openDrawer(more.dataset.open); return; }
    // 页内锚点统一走滚动引擎
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const id = a.getAttribute('href').slice(1);
    if (id === 'top') { e.preventDefault(); scrollToY(0); }
    else if (id === 'directory') { e.preventDefault(); scrollToY(docTop(directory) - barH); }
  });

  /* ---------- 弹层 ---------- */
  let lastFocus = null;
  const openSheets = () => $$('.sheet').filter(s => !s.hidden);
  const activeSheet = () => $$('.sheet').find(s => !s.hidden && !s._hideT);   // 已打开且不在关闭途中
  /* 锁定背景滚动；PC 上滚动条消失会让页面横移，用等宽的内边距补上 */
  function lock(on) {
    if (on === root.classList.contains('locked')) return;
    if (on) root.style.setProperty('--sbw', Math.max(0, innerWidth - root.clientWidth) + 'px');
    root.classList.toggle('locked', on);
    if (!on) root.style.removeProperty('--sbw');
  }
  function openSheet(el) {
    openSheets().forEach(s => { if (s !== el) closeSheet(s, false); });
    clearTimeout(el._hideT);
    el._hideT = 0;
    if (!el.contains(document.activeElement)) lastFocus = document.activeElement;
    lock(true);        // 先锁定：这时弹层还没显示，量滚动条宽度不会连带把弹层里的长列表排一遍
    el.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!el.hidden && !el._hideT) el.classList.add('open'); }));
  }
  function closeSheet(el, restoreFocus = true) {
    if (el.hidden || !el.classList.contains('open') && el._hideT) return;
    el.classList.remove('open');
    if (el.id === 'drawer') state.drawer = null;
    if (!openSheets().some(s => s !== el && !s._hideT)) lock(false);
    clearTimeout(el._hideT);
    el._hideT = setTimeout(() => { el._hideT = 0; if (!el.classList.contains('open')) el.hidden = true; }, reduce ? 0 : 380);
    if (restoreFocus && lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }
  $$('.sheet').forEach(s => s.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(s); }));

  /* 手机底部弹层：按住标题区或在列表顶部往下拖即可关闭 */
  function swipeToClose(sheet) {
    const panel = $('.sheet-panel', sheet);
    const scrim = $('.sheet-scrim', sheet);
    let y0 = 0, dy = 0, mode = 0, lastY = 0, lastT = 0, v = 0;   // mode：0 无，1 待判定，2 拖动中
    panel.addEventListener('touchstart', e => {
      mode = 0;
      if (!sheetMobile.matches || e.touches.length > 1) return;
      const list = e.target.closest('.drawer-rows, .palette-list');
      if (list && list.scrollTop > 0) return;
      y0 = lastY = e.touches[0].clientY; lastT = e.timeStamp; dy = 0; v = 0; mode = 1;
    }, { passive: true });
    panel.addEventListener('touchmove', e => {
      if (!mode) return;
      const y = e.touches[0].clientY;
      dy = y - y0;
      if (mode === 1) {
        if (Math.abs(dy) < 8) return;
        if (dy < 0) { mode = 0; return; }            // 往上滑是正常滚动列表
        mode = 2;
        panel.style.transition = 'none';
        scrim.style.transition = 'none';
      }
      if (e.cancelable) e.preventDefault();
      const dt = e.timeStamp - lastT;
      if (dt > 0) v = (y - lastY) / dt;
      lastY = y; lastT = e.timeStamp;
      const d = Math.max(0, dy);
      panel.style.transform = `translateY(${d}px)`;
      scrim.style.opacity = String(Math.max(0, 1 - d / panel.offsetHeight));
    }, { passive: false });
    const end = e => {
      if (mode !== 2) { mode = 0; return; }
      mode = 0;
      if (e && e.timeStamp - lastT > 90) v = 0;      // 拖完停住再松手，不算“甩”，按距离判断
      panel.style.transition = '';
      scrim.style.transition = '';
      panel.style.transform = '';
      scrim.style.opacity = '';
      if (dy > Math.min(140, panel.offsetHeight * 0.25) || v > 0.5) closeSheet(sheet);
    };
    panel.addEventListener('touchend', end);
    panel.addEventListener('touchcancel', end);
  }
  $$('.sheet').forEach(swipeToClose);

  /* 分类详情抽屉 */
  const drawer = $('#drawer');
  const dq = $('#dq');
  const drawerRows = $('#drawer-rows');
  function drawerList() {
    return state.drawer === 'fav' ? favList() : cats[+state.drawer].sites;
  }
  function renderDrawerRows() {
    const query = dq.value.trim().toLowerCase();
    const isFav = state.drawer === 'fav';
    const list = drawerList().filter(s => !query || s.key.includes(query));
    drawerRows.innerHTML = list.length
      ? list.map((s, k) => rowHTML(s, query, isFav ? k + 1 : 0)).join('')
      : `<li class="empty" style="padding:40px 0">${isFav && !query ? '还没有收藏的站点' : '没有匹配的站点'}</li>`;
  }
  function openDrawer(key, keep) {
    state.drawer = key;
    const isFav = key === 'fav';
    const c = isFav ? null : cats[+key];
    $('#drawer-no').textContent = isFav ? '★ FAVORITES' : `NO.${c.no} · ${c.sites.length} 个站点`;
    $('#drawer-title').textContent = isFav ? '我的收藏' : c.name;
    if (!keep) {
      const catHit = !isFav && state.q && (c.name.toLowerCase().includes(state.q) || c.slug.includes(state.q));
      dq.value = isFav || !state.q || catHit ? '' : state.q;
      drawerRows.scrollTop = 0;
    }
    renderDrawerRows();
    if (drawer.hidden || !drawer.classList.contains('open')) openSheet(drawer);
    if (!keep && finePointer.matches) setTimeout(() => dq.focus({ preventScroll: true }), 200);
  }
  onText(dq, () => { if (state.drawer !== null) { renderDrawerRows(); drawerRows.scrollTop = 0; } }, 60);
  dq.addEventListener('keydown', e => { if (e.key === 'Enter' && !imeKey(e) && !finePointer.matches) dq.blur(); });

  /* 全部分类面板 */
  const palette = $('#palette');
  const pq = $('#pq');
  const plist = $('#palette-list');
  let pIndex = -1;
  function renderPalette() {
    const query = pq.value.trim().toLowerCase();
    const list = cats.filter(c => !query || c.name.toLowerCase().includes(query) || c.slug.includes(query));
    pIndex = query && list.length ? 0 : -1;
    plist.innerHTML = list.length
      ? list.map((c, k) => `<button class="pl-item${k === pIndex ? ' kbd' : ''}" type="button" data-ci="${c.i}"><b>${c.no}</b><span>${hl(c.name, query)}</span><i>${c.sites.length}</i></button>`).join('')
      : '<p class="empty" style="grid-column:1/-1;padding:40px 0">没有匹配的分类</p>';
    plist.scrollTop = 0;
  }
  function openPalette() {
    pq.value = '';
    renderPalette();
    openSheet(palette);
    if (finePointer.matches) setTimeout(() => pq.focus({ preventScroll: true }), 200);
  }
  function pickCategory(ci) {
    const c = cats[ci];
    if (!palette.hidden) closeSheet(palette);
    if (state.q && !document.getElementById('c-' + c.slug)) clearSearch();
    requestAnimationFrame(() => jumpTo('c-' + c.slug));
  }
  $('#open-palette').addEventListener('click', openPalette);
  onText(pq, renderPalette, 0);
  plist.addEventListener('click', e => { const b = e.target.closest('.pl-item'); if (b) pickCategory(+b.dataset.ci); });
  plist.addEventListener('mousemove', e => {
    const b = e.target.closest('.pl-item');
    if (!b || b.classList.contains('kbd')) return;
    const items = $$('.pl-item', plist);
    items.forEach(it => it.classList.toggle('kbd', it === b));
    pIndex = items.indexOf(b);
  });
  pq.addEventListener('keydown', e => {
    if (imeKey(e)) return;
    const items = $$('.pl-item', plist);
    if (!items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = items.length, down = e.key === 'ArrowDown';
      pIndex = pIndex < 0 ? (down ? 0 : n - 1) : (pIndex + (down ? 1 : -1) + n) % n;
      items.forEach((it, k) => it.classList.toggle('kbd', k === pIndex));
      items[pIndex].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = pIndex >= 0 ? items[pIndex] : (items.length === 1 ? items[0] : null);
      if (pick) pickCategory(+pick.dataset.ci);
      else if (!finePointer.matches) pq.blur();
    }
  });

  /* ---------- 跑马灯 ---------- */
  function buildMarquee() {
    const half = Math.ceil(cats.length / 2);
    const item = c => `<a class="mq-item" href="#c-${esc(c.slug)}" data-ci="${c.i}"><b>${c.no}</b>${esc(c.name)}</a>`;
    const a = cats.slice(0, half).map(item).join('');
    const b = cats.slice(half).map(item).join('');
    $('#mq1').innerHTML = a + a;
    $('#mq2').innerHTML = b + b;
  }
  $('.marquee').addEventListener('click', e => {
    const a = e.target.closest('.mq-item');
    if (!a) return;
    e.preventDefault();
    pickCategory(+a.dataset.ci);
  });

  /* ---------- 随机探索 ---------- */
  $('#random').addEventListener('click', async () => {
    if (state.q) clearSearch();
    const pool = cats.filter(c => c.sites.some(s => s.url));
    if (!pool.length) return;
    const c = pool[Math.floor(Math.random() * pool.length)];
    const linked = c.sites.filter(s => s.url);
    const s = linked[Math.floor(Math.random() * linked.length)];
    toast(`随机推荐：${s.n}`);
    const inCard = s.r <= LIMIT;
    const ok = await jumpTo('c-' + c.slug, { flash: inCard });
    if (!ok) return;
    if (inCard) {
      const card = document.getElementById('c-' + c.slug);
      const row = card && $$('.row', card).find(r => r.dataset.u === s.url);
      if (row) { row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); }
    } else {
      openDrawer(String(c.i));
      setTimeout(() => {
        const row = $$('.row', drawerRows).find(r => r.dataset.u === s.url);
        if (!row) return;
        const top = row.getBoundingClientRect().top - drawerRows.getBoundingClientRect().top + drawerRows.scrollTop;
        drawerRows.scrollTo({ top: top - (drawerRows.clientHeight - row.offsetHeight) / 2, behavior: reduce ? 'auto' : 'smooth' });
        row.classList.add('flash');
      }, 380);
    }
  });

  /* ---------- 主题切换 ----------
     直接切换，只做一次很短的整屏淡入淡出。页面上有一万多个带颜色过渡的元素，
     换主题时如果让它们一起过渡会明显卡顿，所以切换瞬间先关掉过渡，稍后再恢复。 */
  const themeBtn = $('#theme');
  function syncThemeColor() {
    const m = $('meta[name="theme-color"]');
    if (m) m.content = root.dataset.theme === 'dark' ? '#09090b' : '#fafaf8';
  }
  let themeT = 0;
  let themeNow = root.dataset.theme === 'light' ? 'light' : 'dark';   // 当前主题以这个变量为准
  function setTheme(next) {
    if (themeNow === next) return;
    themeNow = next;
    const apply = () => {
      root.classList.add('theme-switching');
      root.dataset.theme = themeNow;        // 画面更新比点击晚一帧，取最新的目标值，连点也不会停在错误的主题上
      syncThemeColor();
      clearTimeout(themeT);
      themeT = setTimeout(() => root.classList.remove('theme-switching'), 400);
    };
    // 支持的浏览器用一次整屏淡入淡出（新旧两张画面由显卡合成，不占页面计算）；不支持的直接切换
    if (!document.startViewTransition || reduce) { apply(); return; }
    // 连点或页面在后台时淡入淡出会被跳过（主题照常切换），这里只是不让它在控制台报错
    const t = document.startViewTransition(apply);
    [t.ready, t.finished, t.updateCallbackDone].forEach(pr => pr && pr.catch(() => {}));
  }
  themeBtn.addEventListener('click', () => {
    const next = themeNow === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try { localStorage.setItem('nox-theme', next); } catch (e) { /* 隐私模式 */ }
  });
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', e => {
    try { if (localStorage.getItem('nox-theme')) return; } catch (err) { /* 隐私模式 */ }
    setTheme(e.matches ? 'light' : 'dark');
  });

  /* ---------- 键盘 ---------- */
  document.addEventListener('keydown', e => {
    const el = document.activeElement;
    const typing = el && /INPUT|TEXTAREA|SELECT/.test(el.tagName);
    const sheet = activeSheet();
    const key = e.key || '';
    if ((e.metaKey || e.ctrlKey) && key.toLowerCase() === 'k') {
      e.preventDefault();
      if (sheet === palette) closeSheet(palette); else openPalette();
      return;
    }
    if (key === '/' && !typing && !sheet) { e.preventDefault(); q.focus(); q.select(); return; }
    if (key === 'Escape') {
      if (imeKey(e)) return;
      if (sheet) { closeSheet(sheet); return; }
      if (el === q) { if (q.value) clearSearch(); else q.blur(); }
      return;
    }
    // 弹层打开时，Tab 只在弹层内循环
    if (key === 'Tab' && sheet) {
      const f = $$('button, [href], input', $('.sheet-panel', sheet)).filter(x => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (!sheet.contains(el)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && el === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && el === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* ---------- 数字滚动 ---------- */
  function countUp(el, to) {
    if (reduce) { el.textContent = to.toLocaleString(); return; }
    const t0 = performance.now(), dur = 1500;
    const step = t => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 4);
      el.textContent = Math.round(to * e).toLocaleString();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  setTimeout(() => {
    countUp($('[data-count="cats"]'), cats.length);
    countUp($('[data-count="sites"]'), urlMap.size + pendingNames.size);
  }, 500);

  /* ---------- 初始化 ---------- */
  const upd = D.updated ? D.updated.replace(/-/g, '.') : '';
  $('#updated').textContent = upd;
  $('#updated').dateTime = D.updated || '';
  $('#updated-2').textContent = upd;
  syncThemeColor();
  measureBars();
  measureRowH();
  gridW = grid.clientWidth;
  buildMarquee();
  render();
  if (location.hash.startsWith('#c-')) requestAnimationFrame(() => jumpTo(location.hash.slice(1), { flash: false, smooth: false }));
})();
