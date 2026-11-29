(function () {
  'use strict';

  var SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
  var RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  var RANK_NAMES = ['', 'Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King'];
  var KEY_GAME = 'patience.game', KEY_STATS = 'patience.stats', KEY_THEME = 'patience.theme', KEY_DRAW = 'patience.draw';
  var VERSION = 1, MAX_HISTORY = 400;

  var $ = function (id) { return document.getElementById(id); };
  var table = $('table');
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- helpers -----------------------------------------------------------
  function suitOf(id) { return id % 4; }
  function rankOf(id) { return Math.floor(id / 4) + 1; }
  function isRed(id) { var s = suitOf(id); return s === 1 || s === 2; }
  function cardName(id) { return RANK_NAMES[rankOf(id)] + ' of ' + SUITS[suitOf(id)]; }
  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function say(t) { $('live').textContent = t; }
  function fmt(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

  function hashSeed(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return (h ^ (h >>> 16)) >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randomSeed() { return Math.random().toString(36).slice(2, 8); }

  // ---- state -------------------------------------------------------------
  var S;            // current state
  var history = []; // snapshots
  var stats = load(KEY_STATS) || { played: 0, won: 0, bestTime: 0, bestScore: 0, bestMoves: 0 };
  var drawMode = load(KEY_DRAW) === 3 ? 3 : 1;

  function deal(seed, draw) {
    var ids = []; for (var i = 0; i < 52; i++) ids.push(i);
    var rnd = mulberry32(hashSeed(seed));
    for (var j = 51; j > 0; j--) { var k = Math.floor(rnd() * (j + 1)); var t = ids[j]; ids[j] = ids[k]; ids[k] = t; }
    var up = []; for (i = 0; i < 52; i++) up.push(false);
    var tab = [], n = 0;
    for (var c = 0; c < 7; c++) {
      var col = [];
      for (var r = 0; r <= c; r++) col.push(ids[n++]);
      up[col[col.length - 1]] = true;
      tab.push(col);
    }
    return {
      seed: seed, draw: draw, stock: ids.slice(n), waste: [], found: [[], [], [], []], tab: tab, up: up,
      moves: 0, score: 0, elapsed: 0, started: false, won: false, counted: false
    };
  }

  function snapshot() { return JSON.stringify({ stock: S.stock, waste: S.waste, found: S.found, tab: S.tab, up: S.up, moves: S.moves, score: S.score }); }
  function pushHistory() { history.push(snapshot()); if (history.length > MAX_HISTORY) history.shift(); }
  function persist() { save(KEY_GAME, { v: VERSION, s: S, h: history }); }

  function get(p) {
    if (p === 's') return S.stock;
    if (p === 'w') return S.waste;
    return p[0] === 'f' ? S.found[+p[1]] : S.tab[+p[1]];
  }
  function locate(id) {
    var i;
    if ((i = S.stock.indexOf(id)) >= 0) return { pile: 's', idx: i };
    if ((i = S.waste.indexOf(id)) >= 0) return { pile: 'w', idx: i };
    for (var f = 0; f < 4; f++) if ((i = S.found[f].indexOf(id)) >= 0) return { pile: 'f' + f, idx: i };
    for (var t = 0; t < 7; t++) if ((i = S.tab[t].indexOf(id)) >= 0) return { pile: 't' + t, idx: i };
  }

  // ---- rules -------------------------------------------------------------
  function validRun(pile, idx) {
    var a = get(pile);
    if (idx < 0 || idx >= a.length || !S.up[a[idx]]) return false;
    if (pile === 's') return false;
    if (pile === 'w' || pile[0] === 'f') return idx === a.length - 1;
    for (var i = idx; i < a.length - 1; i++) {
      if (isRed(a[i]) === isRed(a[i + 1]) || rankOf(a[i]) !== rankOf(a[i + 1]) + 1) return false;
    }
    return true;
  }
  function canMove(src, idx, dst) {
    if (src === dst || dst === 's' || dst === 'w' || !validRun(src, idx)) return false;
    var cards = get(src).slice(idx), first = cards[0], d = get(dst), top = d[d.length - 1];
    if (dst[0] === 'f') {
      if (src[0] === 'f' || cards.length !== 1) return false;
      return d.length === 0 ? rankOf(first) === 1 : suitOf(top) === suitOf(first) && rankOf(top) + 1 === rankOf(first);
    }
    if (d.length === 0) return rankOf(first) === 13;
    return S.up[top] && isRed(top) !== isRed(first) && rankOf(top) === rankOf(first) + 1;
  }

  function startClock() { if (!S.started) { S.started = true; if (!S.counted) { S.counted = true; stats.played++; save(KEY_STATS, stats); } } }

  function doMove(src, idx, dst) {
    pushHistory(); startClock();
    var cards = get(src).splice(idx);
    var first = cards[0];
    Array.prototype.push.apply(get(dst), cards);
    if (dst[0] === 'f') S.score += 10;
    else if (src === 'w') S.score += 5;
    else if (src[0] === 'f') S.score -= 15;
    if (src[0] === 't') {
      var a = get(src);
      if (a.length && !S.up[a[a.length - 1]]) { S.up[a[a.length - 1]] = true; S.score += 5; }
    }
    if (S.score < 0) S.score = 0;
    S.moves++;
    say(cardName(first) + (cards.length > 1 ? ' and ' + (cards.length - 1) + ' more' : '') + ' moved');
    afterChange();
  }

  function drawStock() {
    if (S.won) return;
    if (!S.stock.length && !S.waste.length) return;
    pushHistory(); startClock();
    if (S.stock.length) {
      for (var i = 0; i < S.draw && S.stock.length; i++) { var id = S.stock.pop(); S.up[id] = true; S.waste.push(id); }
    } else {
      while (S.waste.length) { var w = S.waste.pop(); S.up[w] = false; S.stock.push(w); }
      if (S.draw === 1) S.score = Math.max(0, S.score - 100);
      say('Stock recycled');
    }
    S.moves++;
    afterChange();
  }

  function undo() {
    if (!history.length) return;
    var o = JSON.parse(history.pop());
    S.stock = o.stock; S.waste = o.waste; S.found = o.found; S.tab = o.tab; S.up = o.up; S.moves = o.moves; S.score = o.score;
    if (S.won) { S.won = false; $('win').hidden = true; }
    selected = null; say('Undone');
    render(); persist();
  }

  function foundationTarget(src, idx) {
    for (var f = 0; f < 4; f++) if (canMove(src, idx, 'f' + f)) return 'f' + f;
  }
  function smartTarget(src, idx) {
    var f = foundationTarget(src, idx);
    if (f) return f;
    var empty = null;
    for (var t = 0; t < 7; t++) {
      var d = 't' + t;
      if (!canMove(src, idx, d)) continue;
      if (S.tab[t].length) return d;
      if (!(src[0] === 't' && idx === 0) && !empty) empty = d;
    }
    return empty;
  }

  function afterChange() {
    selected = null;
    if (!S.won && S.found.every(function (f) { return f.length === 13; })) win();
    render(); persist();
  }

  // ---- win / finish ------------------------------------------------------
  function canFinish() {
    return !S.won && !S.stock.length && !S.waste.length && S.tab.every(function (c) { return c.every(function (id) { return S.up[id]; }); }) &&
      S.found.some(function (f) { return f.length < 13; });
  }
  var finishing = false;
  function finish() {
    if (finishing || !canFinish()) return;
    finishing = true;
    (function step() {
      var moved = false;
      for (var t = 0; t < 7 && !moved; t++) {
        var a = S.tab[t]; if (!a.length) continue;
        var f = foundationTarget('t' + t, a.length - 1);
        if (f) { doMove('t' + t, a.length - 1, f); moved = true; }
      }
      if (moved && !S.won) setTimeout(step, reduced ? 0 : 90); else finishing = false;
    })();
  }

  function win() {
    S.won = true;
    if (S.elapsed >= 30) S.score += Math.round(700000 / S.elapsed);
    var best = {};
    stats.won++;
    if (!stats.bestTime || S.elapsed < stats.bestTime) { stats.bestTime = S.elapsed; best.time = 1; }
    if (S.score > stats.bestScore) { stats.bestScore = S.score; best.score = 1; }
    if (!stats.bestMoves || S.moves < stats.bestMoves) { stats.bestMoves = S.moves; best.moves = 1; }
    save(KEY_STATS, stats);
    var rows = [['Time', fmt(S.elapsed), best.time], ['Moves', S.moves, best.moves], ['Score', S.score, best.score], ['Seed', S.seed]];
    $('win-stats').innerHTML = rows.map(function (r) {
      return '<div' + (r[2] ? ' class="best"' : '') + '><dt>' + r[0] + '</dt><dd>' + r[1] + (r[2] ? ' &middot; best' : '') + '</dd></div>';
    }).join('');
    setTimeout(function () { $('win').hidden = false; $('w-new').focus(); }, reduced ? 0 : 500);
  }

  // ---- hints -------------------------------------------------------------
  function hint() {
    if (S.won) return;
    var best = null, bestScore = -1;
    var srcs = ['w'].concat([0, 1, 2, 3].map(function (i) { return 'f' + i; }), [0, 1, 2, 3, 4, 5, 6].map(function (i) { return 't' + i; }));
    srcs.forEach(function (src) {
      var a = get(src);
      for (var idx = 0; idx < a.length; idx++) {
        if (!validRun(src, idx)) continue;
        var dsts = ['f0', 'f1', 'f2', 'f3', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];
        for (var k = 0; k < dsts.length; k++) {
          var dst = dsts[k];
          if (!canMove(src, idx, dst)) continue;
          var sc;
          if (dst[0] === 'f') sc = 5;
          else if (src[0] === 't' && idx > 0 && !S.up[a[idx - 1]]) sc = 4;
          else if (src[0] === 't' && idx === 0) { if (!get(dst).length) continue; sc = 3; }
          else if (src === 'w') sc = 2;
          else if (src[0] === 'f') continue;
          else continue; // pointless shuffle
          if (sc > bestScore) { bestScore = sc; best = { src: src, idx: idx, dst: dst }; }
        }
      }
    });
    clearHint();
    if (best) {
      flash(cardEls[get(best.src)[best.idx]]);
      var d = get(best.dst);
      flash(d.length ? cardEls[d[d.length - 1]] : slotEls[best.dst]);
      say('Hint: ' + cardName(get(best.src)[best.idx]));
    } else if (S.stock.length || S.waste.length) {
      flash(slotEls.s); say('Hint: draw from the stock');
    } else say('No moves left. Try undo or a new deal.');
  }
  var hintEls = [];
  function flash(el) { if (el) { el.classList.add('hint'); hintEls.push(el); } }
  function clearHint() { hintEls.forEach(function (e) { e.classList.remove('hint'); }); hintEls = []; }

  // ---- rendering ---------------------------------------------------------
  var cardEls = [], slotEls = {}, L = {}, selected = null;

  function build() {
    table.innerHTML = '';
    var order = ['s', 'f0', 'f1', 'f2', 'f3', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];
    order.forEach(function (p) {
      var s = document.createElement('div');
      s.className = 'slot' + (p === 's' ? ' slot--stock' : '') + (p[0] === 'f' ? ' slot--found' : '');
      s.dataset.pile = p;
      if (p[0] === 'f') s.textContent = 'A';
      if (p === 's') s.setAttribute('aria-label', 'Stock');
      table.appendChild(s); slotEls[p] = s;
    });
    for (var id = 0; id < 52; id++) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'card' + (isRed(id) ? ' red' : ''); b.dataset.id = id;
      var r = RANKS[rankOf(id)], su = suitOf(id);
      b.innerHTML = '<span class="back"></span><span class="face"><span class="corner"><b>' + r +
        '</b><svg aria-hidden="true"><use href="#suit' + su + '"/></svg></span><svg class="pip" aria-hidden="true"><use href="#suit' + su + '"/></svg></span>';
      table.appendChild(b); cardEls[id] = b;
    }
  }

  function layout() {
    var W = table.clientWidth;
    var cw = Math.min(104, W / 7.84), g = (W - 7 * cw) / 6;
    L.cw = cw; L.ch = cw * 1.4; L.g = g; L.y0 = L.ch + g * 1.8;
    L.fanUp = L.ch * 0.27; L.fanDn = L.ch * 0.1;
    table.style.setProperty('--cw', cw + 'px'); table.style.setProperty('--ch', L.ch + 'px');
  }
  function colX(c) { return c * (L.cw + L.g); }

  function render() {
    layout();
    var avail = Math.max(window.innerHeight - (table.getBoundingClientRect().top) - 70, L.ch * 3.2);
    var maxH = 0;
    var pos = {};
    function put(id, x, y, z) { pos[id] = [x, y, z]; }

    // slots
    slotEls.s.style.transform = 'translate(0,0)';
    for (var f = 0; f < 4; f++) slotEls['f' + f].style.transform = 'translate(' + colX(3 + f) + 'px,0)';
    for (var t = 0; t < 7; t++) slotEls['t' + t].style.transform = 'translate(' + colX(t) + 'px,' + L.y0 + 'px)';
    Object.keys(slotEls).forEach(function (p) { slotEls[p].style.width = L.cw + 'px'; slotEls[p].style.height = L.ch + 'px'; });

    S.stock.forEach(function (id, i) { put(id, 0, 0, i + 1); });
    var wn = S.waste.length, show = S.draw === 3 ? 3 : 1;
    S.waste.forEach(function (id, i) {
      var off = Math.max(0, i - (wn - show)); if (i < wn - show) off = 0;
      put(id, colX(1) + off * L.cw * 0.22, 0, i + 1);
    });
    for (f = 0; f < 4; f++) S.found[f].forEach(function (id, i) { put(id, colX(3 + f), 0, i + 1); });
    for (t = 0; t < 7; t++) {
      var col = S.tab[t], total = 0, i;
      for (i = 0; i < col.length - 1; i++) total += S.up[col[i]] ? L.fanUp : L.fanDn;
      var limit = avail - L.y0 - L.ch;
      var k = total > limit ? Math.max(0.4, limit / total) : 1, y = L.y0;
      for (i = 0; i < col.length; i++) {
        put(col[i], colX(t), y, i + 1);
        y += (S.up[col[i]] ? L.fanUp : L.fanDn) * k;
      }
      maxH = Math.max(maxH, L.y0 + L.ch + total * k);
    }
    table.style.height = Math.max(maxH, L.y0 + L.ch + L.fanUp * 4) + 'px';

    for (var id = 0; id < 52; id++) {
      var el = cardEls[id], p = pos[id], loc = locate(id);
      el.style.transform = 'translate(' + p[0] + 'px,' + p[1] + 'px)';
      el.style.zIndex = p[2]; el._x = p[0]; el._y = p[1];
      el.classList.toggle('up', S.up[id]);
      el.classList.remove('dragging');
      var can = S.up[id] && validRun(loc.pile, loc.idx);
      el.classList.toggle('selected', !!selected && selected.id === id);
      el.tabIndex = can || loc.pile === 's' && loc.idx === S.stock.length - 1 ? 0 : -1;
      el.setAttribute('aria-label', S.up[id] ? cardName(id) : 'Face-down card');
    }
    $('h-moves').textContent = S.moves;
    $('h-score').textContent = S.score;
    $('h-time').textContent = fmt(S.elapsed);
    $('b-undo').disabled = !history.length;
    $('b-finish').hidden = !canFinish();
    $('b-draw').textContent = 'Draw ' + drawMode;
    $('seed-line').textContent = 'Seed ' + S.seed + ' · Draw ' + S.draw;
    $('stats-line').textContent = 'Won ' + stats.won + ' of ' + stats.played;
  }

  // ---- input -------------------------------------------------------------
  var down = null, lastTap = { id: -1, t: 0 };

  function pileOfEl(el) {
    if (el.classList.contains('card')) return locate(+el.dataset.id);
    return { pile: el.dataset.pile, idx: -1 };
  }

  table.addEventListener('pointerdown', function (e) {
    if (!e.isPrimary || e.button > 0 || S.won) return;
    var el = e.target.closest('.card,.slot');
    if (!el) return;
    down = { el: el, x: e.clientX, y: e.clientY, drag: false, pid: e.pointerId, els: null };
  });

  table.addEventListener('pointermove', function (e) {
    if (!down || e.pointerId !== down.pid) return;
    var dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.drag) {
      if (Math.hypot(dx, dy) < 6 || !down.el.classList.contains('card')) return;
      var loc = locate(+down.el.dataset.id);
      if (!S.up[+down.el.dataset.id] || !validRun(loc.pile, loc.idx)) { down = null; return; }
      down.drag = true; down.loc = loc;
      down.els = get(loc.pile).slice(loc.idx).map(function (id) { return cardEls[id]; });
      down.els.forEach(function (c) { c.classList.add('dragging'); c.style.zIndex = 1000 + (+c.style.zIndex); });
      try { table.setPointerCapture(e.pointerId); } catch (err) {}
      clearHint();
    }
    down.els.forEach(function (c) { c.style.transform = 'translate(' + (c._x + dx) + 'px,' + (c._y + dy) + 'px)'; });
  });

  function endPointer(e, cancelled) {
    if (!down || e.pointerId !== down.pid) return;
    var d = down; down = null;
    if (d.drag) {
      var target = cancelled ? null : dropTarget(d);
      if (target) doMove(d.loc.pile, d.loc.idx, target); else render();
    } else if (!cancelled) tap(d.el);
  }
  table.addEventListener('pointerup', function (e) { endPointer(e, false); });
  table.addEventListener('pointercancel', function (e) { endPointer(e, true); });
  table.addEventListener('click', function (e) {
    if (e.detail !== 0) return; // keyboard activation only
    var el = e.target.closest('.card,.slot');
    if (el) tap(el);
  });

  function dropTarget(d) {
    var a = d.els[0].getBoundingClientRect(), best = null, bestA = 0;
    var piles = ['f0', 'f1', 'f2', 'f3', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];
    piles.forEach(function (p) {
      if (!canMove(d.loc.pile, d.loc.idx, p)) return;
      var arr = get(p), ref = arr.length && p[0] === 't' ? cardEls[arr[arr.length - 1]] : (arr.length ? cardEls[arr[arr.length - 1]] : slotEls[p]);
      var r = ref.getBoundingClientRect();
      var w = Math.min(a.right, r.right) - Math.max(a.left, r.left), h = Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top);
      if (p[0] === 't' && h <= 0) h = 1; // lenient vertically within the column
      if (w > 0 && h > 0 && w * h > bestA) { bestA = w * h; best = p; }
    });
    return best;
  }

  function tap(el) {
    clearHint();
    var loc = pileOfEl(el), id = el.classList.contains('card') ? +el.dataset.id : -1;
    if (loc.pile === 's') { drawStock(); return; }
    if (selected && loc.pile !== selected.pile && canMove(selected.pile, selected.idx, loc.pile)) {
      doMove(selected.pile, selected.idx, loc.pile); return;
    }
    if (id < 0) { selected = null; render(); return; }
    if (!S.up[id] || !validRun(loc.pile, loc.idx)) { selected = null; render(); return; }
    var now = Date.now();
    var again = (selected && selected.id === id) || (lastTap.id === id && now - lastTap.t < 320);
    lastTap = { id: id, t: now };
    if (again) {
      var tgt = smartTarget(loc.pile, loc.idx);
      if (tgt) { doMove(loc.pile, loc.idx, tgt); return; }
      selected = null; render(); return;
    }
    selected = { id: id, pile: loc.pile, idx: loc.idx };
    render();
    say(cardName(id) + ' selected');
  }

  // ---- controls ----------------------------------------------------------
  function newGame(seed, keepDraw) {
    S = deal(seed || randomSeed(), drawMode);
    history = []; selected = null; $('win').hidden = true; clearHint();
    render(); persist();
    try { var u = new URL(location.href); if (u.searchParams.has('seed')) { u.searchParams.delete('seed'); u.searchParams.delete('draw'); history_replace(u); } } catch (e) {}
  }
  function history_replace(u) { window.history.replaceState(null, '', u.pathname + u.search + u.hash); }
  function inProgress() { return S.moves > 0 && !S.won; }
  function askNew() { if (!inProgress() || confirm('Abandon this deal and start a new one?')) newGame(); }
  function restart() { if (!inProgress() || confirm('Restart this deal from the beginning?')) newGame(S.seed); }

  $('b-new').onclick = askNew;
  $('b-restart').onclick = restart;
  $('b-undo').onclick = undo;
  $('b-hint').onclick = hint;
  $('b-finish').onclick = finish;
  $('b-draw').onclick = function () {
    drawMode = drawMode === 1 ? 3 : 1; save(KEY_DRAW, drawMode);
    if (S.moves === 0) newGame(S.seed); else { render(); say('Draw ' + drawMode + ' applies to the next deal'); }
  };
  function toggleTheme() {
    var root = document.documentElement, cur = root.getAttribute('data-theme');
    if (!cur) cur = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    var next = cur === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem(KEY_THEME, next); } catch (e) {}
  }
  $('b-theme').onclick = toggleTheme;
  $('b-copy').onclick = function () {
    var u = location.origin + location.pathname + '?seed=' + encodeURIComponent(S.seed) + '&draw=' + S.draw;
    var done = function () { $('b-copy').textContent = 'Copied'; setTimeout(function () { $('b-copy').textContent = 'Copy link'; }, 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(u).then(done, function () { prompt('Copy this link', u); }); else prompt('Copy this link', u);
  };
  $('w-new').onclick = function () { newGame(); };
  $('w-replay').onclick = function () { newGame(S.seed); };
  $('w-close').onclick = function () { $('win').hidden = true; };

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } return; }
    var k = e.key.toLowerCase();
    if (k === 'escape') { selected = null; $('win').hidden = true; clearHint(); render(); }
    else if (k === 'd') drawStock();
    else if (k === 'u') undo();
    else if (k === 'h') hint();
    else if (k === 'n') askNew();
    else if (k === 'r') restart();
    else if (k === 'f') finish();
    else if (k === 't') toggleTheme();
  });

  var rt;
  window.addEventListener('resize', function () {
    if (down && down.drag) { down.els.forEach(function () {}); down = null; }
    clearTimeout(rt); rt = setTimeout(render, 60);
  });

  setInterval(function () {
    if (S && S.started && !S.won && !document.hidden) { S.elapsed++; $('h-time').textContent = fmt(S.elapsed); if (S.elapsed % 5 === 0) persist(); }
  }, 1000);
  document.addEventListener('visibilitychange', function () { if (S) persist(); });

  // ---- init --------------------------------------------------------------
  build();
  var params = new URLSearchParams(location.search), urlSeed = params.get('seed');
  var saved = load(KEY_GAME);
  if (urlSeed) {
    if (params.get('draw') === '3' || params.get('draw') === '1') { drawMode = +params.get('draw'); }
    S = deal(urlSeed, drawMode);
    var uu = new URL(location.href); uu.searchParams.delete('seed'); uu.searchParams.delete('draw'); history_replace(uu);
  } else if (saved && saved.v === VERSION && saved.s && saved.s.tab) {
    S = saved.s; history = saved.h || [];
    if (S.won) S = deal(randomSeed(), drawMode);
  } else S = deal(randomSeed(), drawMode);
  render(); persist();
})();
