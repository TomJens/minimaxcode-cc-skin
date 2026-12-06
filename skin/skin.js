/* Antigravity skin — sidebar "更多" fold with drag & drop. Injected before </head>. */
(function () {
  'use strict';

  var KILL_KEY = 'mcode-skin';
  var STATE_KEY = 'mcode-skin-fold';
  var CSS_HREF = '/_next/static/css/mcode-skin.css';
  var MORE_ID = 'mcode-skin-more';
  var PANEL_ID = 'mcode-skin-more-panel';
  var HINT_ID = 'mcode-skin-drag-hint';
  var FIXED = '[data-testid="electron-fixed-navigation"]';
  var SCROLL = '[data-testid="electron-scrollable-navigation"]';
  var ITEM_CLASS = 'mavis-sidebar-item';
  var MORE_LABEL = '更多';
  var DRAG_MIME = 'application/x-mcode-skin';

  /* ---- kill switch: localStorage['mcode-skin'] = 'off', then reload ---- */
  try {
    if (window.localStorage.getItem(KILL_KEY) === 'off') {
      var off = document.getElementById('mcode-skin-css');
      if (off && off.parentNode) off.parentNode.removeChild(off);
      return;
    }
  } catch (e) {}

  var open = false;
  var state = loadState();
  var known = {};
  var panelSig = null;
  var dragKey = null;
  var dragRow = null;
  var queued = false;

  /* ---- helpers ---- */
  function norm(s) {
    return String(s == null ? '' : s).replace(/[\s\u00b7\u30fb・·•]/g, '');
  }

  function hasClass(el, name) {
    return !!(el && el.classList && el.classList.contains(name));
  }

  function isOurs(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.id && node.id.indexOf('mcode-skin') === 0) return true;
    var cls = node.className && node.className.toString ? node.className.toString() : '';
    return cls.indexOf('mcode-skin') !== -1;
  }

  function pickBox(sel) {
    var list = document.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) {
      if (list[i].getClientRects && list[i].getClientRects().length) return list[i];
    }
    return list[0] || null;
  }

  function buttons(el) {
    return Array.prototype.slice.call(el.querySelectorAll('button'));
  }

  function primaryButton(item) {
    return item.querySelector('button');
  }

  function keyOf(el) {
    if (!el || !el.querySelector) return null;
    var span = el.querySelector('button span.min-w-0.truncate') || el.querySelector('span.min-w-0.truncate');
    var text = norm(span ? span.textContent : '');
    if (!text) {
      var btn = el.querySelector('button[aria-label]');
      text = norm(btn ? btn.getAttribute('aria-label') : '');
    }
    return text || null;
  }

  function stripIdentity(root) {
    var all = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
    all.forEach(function (el) {
      if (!el.attributes) return;
      Array.prototype.slice.call(el.attributes).forEach(function (attr) {
        var name = attr.name;
        if (name === 'id' || name === 'title' || name === 'aria-label' || name === 'aria-current' || name === 'aria-expanded' || name.indexOf('data-') === 0) {
          el.removeAttribute(name);
        }
      });
    });
  }

  /* ---- state: which entries live inside "更多" ---- */
  function loadState() {
    var fallback = { fold: [], out: [] };
    try {
      var raw = window.localStorage.getItem(STATE_KEY);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return { fold: parsed.slice(), out: [] };
      if (parsed && typeof parsed === 'object') {
        return {
          fold: Array.isArray(parsed.fold) ? parsed.fold.slice() : [],
          out: Array.isArray(parsed.out) ? parsed.out.slice() : []
        };
      }
    } catch (e) {}
    return fallback;
  }

  function saveState() {
    try {
      window.localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function isFolded(item) {
    if (state.fold.indexOf(item.key) !== -1) return true;
    if (state.out.indexOf(item.key) !== -1) return false;
    return !item.fixed;
  }

  function setFolded(key, folded) {
    state.fold = state.fold.filter(function (k) { return k !== key; });
    state.out = state.out.filter(function (k) { return k !== key; });
    if (folded) state.fold.push(key);
    else state.out.push(key);
    saveState();
  }

  /* ---- discovery: nav entries are the .mavis-sidebar-item rows of the two nav boxes.
     Since 3.1.24 a row may sit inside a thin wrapper (the Bunny row adds a
     hover-preload <div>), so walk down single-child wrappers. Containers that hold
     anything else (bot list, session list) are left alone. ---- */
  var MAX_WRAP_DEPTH = 3;

  function itemIn(host) {
    if (hasClass(host, ITEM_CLASS)) return host;
    var cur = host;
    for (var depth = 0; depth < MAX_WRAP_DEPTH; depth++) {
      var kids = cur.children;
      if (!kids || kids.length !== 1) return null;
      cur = kids[0];
      if (hasClass(cur, ITEM_CLASS)) return cur;
    }
    return null;
  }

  function isRowLike(el) {
    return !!(el.hasAttribute('data-project-header') || el.querySelector('[data-project-header]') || el.querySelector('[data-shortcut-session-target]'));
  }

  function navItems() {
    var out = [];
    [FIXED, SCROLL].forEach(function (sel) {
      var box = pickBox(sel);
      if (!box) return;
      var seen = 0;
      for (var i = 0; i < box.children.length; i++) {
        var host = box.children[i];
        if (isOurs(host)) continue;
        var el = itemIn(host);
        if (!el) continue;
        var key = keyOf(el);
        if (!key || isRowLike(el)) continue;
        /* only the first entry of the fixed box ("新建任务") stays put by default */
        out.push({ el: el, host: host, key: key, box: box, fixed: sel === FIXED && seen === 0 });
        seen++;
      }
    });
    return out;
  }

  function markFold(it, on) {
    [it.el, it.host].forEach(function (node) {
      if (!node) return;
      if (on) node.setAttribute('data-mcode-fold', '1');
      else if (node.hasAttribute('data-mcode-fold')) node.removeAttribute('data-mcode-fold');
    });
  }

  function applyFold(items) {
    items.forEach(function (it) {
      markFold(it, isFolded(it));
      if (it.el.getAttribute('draggable') !== 'true') it.el.setAttribute('draggable', 'true');
      var btn = primaryButton(it.el);
      if (btn && btn.getAttribute('draggable') !== 'true') btn.setAttribute('draggable', 'true');
    });
  }

  /* ---- "更多" row + panel ---- */
  function buildMore() {
    var row = document.createElement('div');
    row.id = MORE_ID;
    row.className = 'mcode-skin-more';
    row.setAttribute('data-open', open ? 'true' : 'false');
    row.setAttribute('data-mcode-dropzone', 'in');
    row.title = '把条目拖到这里，即可收进「更多」';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.innerHTML =
      '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">' +
      '<circle cx="3.4" cy="8" r="1.4"></circle><circle cx="8" cy="8" r="1.4"></circle><circle cx="12.6" cy="8" r="1.4"></circle>' +
      '</svg>' +
      '<span class="mcode-skin-more-label">' + MORE_LABEL + '</span>' +
      '<span class="mcode-skin-more-chevron" aria-hidden="true">' +
      '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M6 3.5L10.5 8L6 12.5"></path></svg></span>';
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(!open);
    });
    row.appendChild(btn);
    return row;
  }

  /* a cloned <canvas> comes out blank (the Bunny avatar is a WebGL rig), so swap it
     for the poster image the app keeps beside it */
  function freezeCanvas(root) {
    var all = Array.prototype.slice.call(root.querySelectorAll('img'));
    Array.prototype.forEach.call(root.querySelectorAll('canvas'), function (cv) {
      var holder = cv.parentNode;
      var src = null;
      var near = holder ? holder.querySelectorAll('img') : [];
      for (var i = 0; i < near.length && !src; i++) src = near[i].getAttribute('src');
      for (var j = 0; j < all.length && !src; j++) src = all[j].getAttribute('src');
      var img = document.createElement('img');
      if (src) img.setAttribute('src', src);
      img.setAttribute('alt', '');
      img.setAttribute('draggable', 'false');
      img.className = 'mcode-skin-avatar';
      if (holder) holder.replaceChild(img, cv);
      else if (cv.parentNode) cv.parentNode.removeChild(cv);
    });
  }

  function buildEntry(it) {
    var clone = it.el.cloneNode(true);
    stripIdentity(clone);
    clone.className = 'mcode-skin-more-entry';
    clone.setAttribute('data-mcode-key', it.key);
    clone.setAttribute('data-mcode-dropzone', 'in');
    clone.title = '拖到「更多」之外，即可移出';
    var primary = clone.querySelector('button');
    Array.prototype.forEach.call(buttons(clone), function (b) {
      if (b !== primary && b.parentNode) b.parentNode.removeChild(b);
    });
    freezeCanvas(clone);
    Array.prototype.forEach.call(clone.querySelectorAll('.pointer-events-none'), function (el) {
      if (el.tagName === 'IMG') return;
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    clone.setAttribute('draggable', 'true');
    if (primary) primary.setAttribute('draggable', 'true');
    clone.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var real = primaryButton(it.el);
      if (real) {
        try {
          real.click();
        } catch (err) {}
      }
      setOpen(false);
    });
    return clone;
  }

  function buildPanel(items) {
    var panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.className = 'mcode-skin-more-panel';
    panel.setAttribute('data-open', open ? 'true' : 'false');
    panel.setAttribute('data-mcode-dropzone', 'in');
    var seen = {};
    items.forEach(function (it) {
      if (!isFolded(it) || seen[it.key]) return;
      seen[it.key] = true;
      panel.appendChild(buildEntry(it));
    });
    return panel;
  }

  function signature(items) {
    var seen = {};
    var keys = [];
    items.forEach(function (it) {
      if (!isFolded(it) || seen[it.key]) return;
      seen[it.key] = true;
      keys.push(it.key);
    });
    return keys.join('|');
  }

  function place(items) {
    var box = pickBox(SCROLL) || pickBox(FIXED);
    if (!box) return;
    var more = document.getElementById(MORE_ID);
    if (!more) more = buildMore();
    var sig = signature(items);
    var panel = document.getElementById(PANEL_ID);
    if (!panel || sig !== panelSig) {
      var fresh = buildPanel(items);
      if (panel && panel.parentNode) panel.parentNode.replaceChild(fresh, panel);
      panel = fresh;
      panelSig = sig;
    }
    var kids = items.filter(function (it) { return it.box === box; });
    var ref = null;
    for (var i = 0; i < kids.length; i++) {
      if (isFolded(kids[i])) {
        ref = kids[i].host;
        break;
      }
    }
    var anchor = ref || (kids.length ? kids[kids.length - 1].host.nextSibling : null);
    var ordered = more.parentNode === box && more.nextSibling === panel && panel.nextSibling === anchor;
    if (!ordered) {
      box.insertBefore(more, anchor);
      box.insertBefore(panel, more.nextSibling);
    }
  }

  function setOpen(next) {
    open = !!next;
    var panel = document.getElementById(PANEL_ID);
    var more = document.getElementById(MORE_ID);
    if (panel) panel.setAttribute('data-open', open ? 'true' : 'false');
    if (more) {
      more.setAttribute('data-open', open ? 'true' : 'false');
      var btn = more.querySelector('button');
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  }

  function ensureCss() {
    if (document.getElementById('mcode-skin-css')) return;
    var link = document.createElement('link');
    link.id = 'mcode-skin-css';
    link.rel = 'stylesheet';
    link.href = CSS_HREF;
    (document.head || document.documentElement).appendChild(link);
  }

  function sync() {
    if (dragKey) return;
    try {
      ensureCss();
      var items = navItems();
      if (!items.length) return;
      known = {};
      items.forEach(function (it) { known[it.key] = true; });
      applyFold(items);
      place(items);
      setOpen(open);
    } catch (e) {}
  }

  /* ---- drag & drop: into "更多" / out of "更多" ---- */
  function rowOf(ev) {
    var t = ev.target;
    if (!t || !t.closest) return null;
    var row = t.closest('.mcode-skin-more-entry, .' + ITEM_CLASS);
    if (!row) return null;
    var attr = row.getAttribute('data-mcode-key');
    if (attr) return { key: attr, row: row };
    var key = keyOf(row);
    if (!key || !known[key]) return null;
    return { key: key, row: row };
  }

  function zoneOf(ev) {
    var t = ev.target;
    if (!t || !t.closest) return 'out';
    return t.closest('[data-mcode-dropzone="in"]') ? 'in' : 'out';
  }

  function hintEl() {
    var hint = document.getElementById(HINT_ID);
    if (!hint) {
      hint = document.createElement('div');
      hint.id = HINT_ID;
      hint.className = 'mcode-skin-drag-hint';
      (document.body || document.documentElement).appendChild(hint);
    }
    return hint;
  }

  function paintHint(ev, zone) {
    var hint = hintEl();
    hint.textContent = zone === 'in' ? '松开：收进「更多」' : '松开：移出「更多」';
    hint.style.display = 'block';
    hint.style.transform = 'translate(' + (ev.clientX + 14) + 'px,' + (ev.clientY + 18) + 'px)';
  }

  function clearDrag() {
    if (dragRow && dragRow.classList) dragRow.classList.remove('mcode-skin-dragging');
    dragRow = null;
    dragKey = null;
    var root = document.documentElement;
    if (root) {
      root.removeAttribute('data-mcode-dragging');
      root.removeAttribute('data-mcode-drop');
    }
    var more = document.getElementById(MORE_ID);
    if (more && more.classList) more.classList.remove('mcode-skin-drop-target');
    var hint = document.getElementById(HINT_ID);
    if (hint && hint.parentNode) hint.parentNode.removeChild(hint);
  }

  function onDragStart(ev) {
    var hit = rowOf(ev);
    if (!hit) return;
    dragKey = hit.key;
    dragRow = hit.row;
    try {
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData(DRAG_MIME, dragKey);
      ev.dataTransfer.setData('text/plain', dragKey);
    } catch (e) {}
    if (dragRow.classList) dragRow.classList.add('mcode-skin-dragging');
    document.documentElement.setAttribute('data-mcode-dragging', '1');
    paintHint(ev, 'out');
  }

  function onDragOver(ev) {
    if (!dragKey) return;
    ev.preventDefault();
    try {
      ev.dataTransfer.dropEffect = 'move';
    } catch (e) {}
    var zone = zoneOf(ev);
    document.documentElement.setAttribute('data-mcode-drop', zone);
    var more = document.getElementById(MORE_ID);
    if (more && more.classList) more.classList.toggle('mcode-skin-drop-target', zone === 'in');
    paintHint(ev, zone);
  }

  function onDragOverLate(ev) {
    if (!dragKey) return;
    ev.preventDefault();
    try {
      ev.dataTransfer.dropEffect = 'move';
    } catch (e) {}
  }

  function onDrop(ev) {
    if (!dragKey) return;
    ev.preventDefault();
    ev.stopPropagation();
    var key = dragKey;
    var zone = zoneOf(ev);
    clearDrag();
    setFolded(key, zone === 'in');
    if (zone === 'in') open = true;
    panelSig = null;
    sync();
  }

  function onDragEnd() {
    if (!dragKey) return;
    clearDrag();
    sync();
  }

  /* ---- boot ---- */
  function schedule() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(function () {
      queued = false;
      sync();
    });
  }

  function start() {
    sync();
    var observer = new MutationObserver(function (records) {
      var relevant = false;
      for (var i = 0; i < records.length && !relevant; i++) {
        var nodes = Array.prototype.slice.call(records[i].addedNodes).concat(Array.prototype.slice.call(records[i].removedNodes));
        for (var j = 0; j < nodes.length; j++) {
          if (!isOurs(nodes[j])) {
            relevant = true;
            break;
          }
        }
      }
      if (relevant) schedule();
    });
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
    document.addEventListener('dragstart', onDragStart, true);
    document.addEventListener('dragover', onDragOver, true);
    document.addEventListener('drop', onDrop, true);
    document.addEventListener('dragend', onDragEnd, true);
    window.addEventListener('dragover', onDragOverLate, false);
    window.setTimeout(sync, 300);
    window.setTimeout(sync, 1200);
    window.setInterval(function () {
      if (dragKey || document.hidden) return;
      sync();
    }, 2500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
