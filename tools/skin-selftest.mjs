// Scratch self-test: runs skin/skin.js against a stub DOM that mirrors the real sidebar markup.
// Usage: node skin-selftest.mjs <path-to-skin.js>
import fs from 'node:fs';

const skinSrc = fs.readFileSync(process.argv[2], 'utf8');

/* ---------------- tiny DOM stub ---------------- */
function parseSelector(sel) {
  return sel.split(',').map((s) => s.trim()).filter(Boolean).map((seq) =>
    seq.split(/\s+/).map((simple) => {
      if (simple === '*') return [{ t: 'any' }];
      const parts = [];
      let rest = simple;
      const tagM = rest.match(/^[a-zA-Z][\w-]*/);
      if (tagM) {
        parts.push({ t: 'tag', v: tagM[0].toUpperCase() });
        rest = rest.slice(tagM[0].length);
      }
      while (rest.length) {
        if (rest[0] === '.') {
          const m = rest.match(/^\.([\w-]+)/);
          parts.push({ t: 'class', v: m[1] });
          rest = rest.slice(m[0].length);
        } else if (rest[0] === '[') {
          const m = rest.match(/^\[([\w-]+)(?:="([^"]*)")?\]/);
          parts.push({ t: 'attr', v: m[1], val: m[2] });
          rest = rest.slice(m[0].length);
        } else {
          throw new Error('unsupported selector: ' + simple + ' in ' + sel);
        }
      }
      return parts;
    })
  );
}

function matchSimple(node, parts) {
  for (const p of parts) {
    if (p.t === 'any') continue;
    if (p.t === 'tag' && node.tagName !== p.v) return false;
    if (p.t === 'class' && !node.classList.contains(p.v)) return false;
    if (p.t === 'attr') {
      if (!node.hasAttribute(p.v)) return false;
      if (p.val !== undefined && node.getAttribute(p.v) !== p.val) return false;
    }
  }
  return true;
}

function matchSeq(node, seq) {
  let i = seq.length - 1;
  if (!matchSimple(node, seq[i])) return false;
  let cur = node.parentNode;
  i -= 1;
  while (i >= 0) {
    while (cur && !(cur.nodeType === 1 && matchSimple(cur, seq[i]))) cur = cur.parentNode;
    if (!cur) return false;
    cur = cur.parentNode;
    i -= 1;
  }
  return true;
}

const selCache = new Map();
function matches(node, sel) {
  if (!selCache.has(sel)) selCache.set(sel, parseSelector(sel));
  return selCache.get(sel).some((seq) => matchSeq(node, seq));
}

class El {
  constructor(tag) {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.attrs = new Map();
    this.childNodes = [];
    this.parentNode = null;
    this._listeners = [];
    this._text = '';
    this._html = '';
    this.style = {};
  }
  get id() { return this.attrs.get('id') || ''; }
  set id(v) { this.attrs.set('id', String(v)); }
  get className() { return this.attrs.get('class') || ''; }
  set className(v) { this.attrs.set('class', String(v)); }
  get title() { return this.attrs.get('title') || ''; }
  set title(v) { this.attrs.set('title', String(v)); }
  get type() { return this.attrs.get('type') || ''; }
  set type(v) { this.attrs.set('type', String(v)); }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return {
      contains: (c) => list().indexOf(c) !== -1,
      add: (c) => { const l = list(); if (l.indexOf(c) === -1) { l.push(c); self.className = l.join(' '); } },
      remove: (c) => { self.className = list().filter((x) => x !== c).join(' '); },
      toggle: (c, force) => {
        const has = list().indexOf(c) !== -1;
        const next = force === undefined ? !has : !!force;
        if (next) { if (!has) self.classList.add(c); } else if (has) { self.classList.remove(c); }
        return next;
      },
    };
  }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get attributes() { return [...this.attrs.entries()].map(([name, value]) => ({ name, value })); }
  get textContent() { return this._text + this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes = []; this._text = String(v); }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this.childNodes = []; this._text = ''; this._html = String(v); }
  get nextSibling() {
    if (!this.parentNode) return null;
    const kids = this.parentNode.childNodes;
    const i = kids.indexOf(this);
    return i >= 0 && i + 1 < kids.length ? kids[i + 1] : null;
  }
  get previousSibling() {
    if (!this.parentNode) return null;
    const kids = this.parentNode.childNodes;
    const i = kids.indexOf(this);
    return i > 0 ? kids[i - 1] : null;
  }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  hasAttribute(n) { return this.attrs.has(n); }
  _detach() { if (this.parentNode) this.parentNode.removeChild(this); }
  appendChild(n) { n._detach(); n.parentNode = this; this.childNodes.push(n); return n; }
  insertBefore(n, ref) {
    n._detach();
    n.parentNode = this;
    if (ref == null) { this.childNodes.push(n); return n; }
    const i = this.childNodes.indexOf(ref);
    if (i === -1) throw new Error('insertBefore: reference node is not a child');
    this.childNodes.splice(i, 0, n);
    return n;
  }
  replaceChild(fresh, old) {
    const i = this.childNodes.indexOf(old);
    if (i === -1) throw new Error('replaceChild: old node is not a child');
    fresh._detach();
    fresh.parentNode = this;
    old.parentNode = null;
    this.childNodes.splice(i, 1, fresh);
    return old;
  }
  removeChild(n) {
    const i = this.childNodes.indexOf(n);
    if (i === -1) throw new Error('removeChild: node is not a child');
    this.childNodes.splice(i, 1);
    n.parentNode = null;
    return n;
  }
  cloneNode(deep) {
    const c = new El(this.tagName);
    for (const [k, v] of this.attrs.entries()) c.attrs.set(k, v);
    c._text = this._text;
    c._html = this._html;
    c.style = { ...this.style };
    if (deep) for (const kid of this.childNodes) c.appendChild(kid.cloneNode(true));
    return c;
  }
  _descendants(out = []) {
    for (const kid of this.childNodes) {
      if (kid.nodeType !== 1) continue;
      out.push(kid);
      kid._descendants(out);
    }
    return out;
  }
  querySelectorAll(sel) { return this._descendants().filter((n) => matches(n, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) {
    let n = this;
    while (n && n.nodeType === 1) {
      if (matches(n, sel)) return n;
      n = n.parentNode;
    }
    return null;
  }
  getClientRects() { return [{}]; }
  addEventListener(type, fn, capture) { this._listeners.push({ type, fn, capture: !!capture }); }
  click() { return fire('click', this); }
}

function el(tag, attrs = {}, children = [], text = '') {
  const e = new El(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text) e._text = text;
  for (const c of children) e.appendChild(c);
  return e;
}

function navItem(label, trailing) {
  const labelSpan = el('span', { class: 'min-w-0 truncate whitespace-nowrap' }, [], label);
  const wrap = el('span', { class: 'flex min-w-0 flex-1 items-center gap-1.5 text-left' }, [labelSpan]);
  const icon = el('svg', { class: 'flex-shrink-0' });
  const btn = el('button', { type: 'button', 'aria-label': label, class: 'flex h-full min-w-0 flex-1 items-center focus:outline-none gap-2 pl-2 pr-2.5' }, [icon, wrap]);
  const item = el('div', { class: 'desktop-text-ui-body mavis-sidebar-item group/nav flex h-8 w-full items-center rounded-lg text-sm transition-colors text-text_default_primary' }, [btn]);
  if (trailing) item.appendChild(trailing);
  return item;
}

function buildSidebar() {
  const cloudBtn = el('button', { type: 'button', 'aria-label': '新建云端任务' });
  const newTask = navItem('新建任务', el('div', { class: 'absolute right-1' }, [cloudBtn]));
  const fixed = el('div', { class: 'flex-shrink-0 px-2 pb-px', 'data-testid': 'electron-fixed-navigation' }, [newTask]);

  const botRow = navItem('机器人A');
  const botWrapper = el('div', { class: 'flex w-full animate-sidebar-expand-fade flex-col pt-3' }, [
    el('button', { type: 'button', 'aria-expanded': 'false', class: 'group/more flex h-[30px] items-center gap-2 pl-2 pr-2.5 text-left' }, [
      el('span', { class: 'desktop-text-ui-body min-w-0 flex-1 truncate text-sm' }, [], '更多'),
    ]),
    el('div', { class: 'grid' }, [el('div', { class: 'overflow-hidden' }, [el('div', { class: 'flex flex-col gap-px' }, [botRow])])]),
  ]);

  // 3.1.24: the Bunny row sits inside a thin hover-preload wrapper and carries a
  // WebGL canvas avatar, a hidden poster <img> beside it and a "Beta" badge
  const posterSrc = '/_next/static/media/bunny-companion-poster.4fd530e7.png';
  const bunnyItem = navItem('Bunny');
  const bunnyBtn = bunnyItem.querySelector('button');
  bunnyBtn.insertBefore(
    el('span', { 'aria-hidden': 'true', class: 'relative inline-flex size-[18px]' }, [
      el('span', { class: 'absolute -left-[3px] -top-[5px] size-6 overflow-hidden' }, [
        el('span', { class: 'relative block size-full' }, [
          el('img', { src: posterSrc, alt: '', draggable: 'false', class: 'hidden' }),
          el('canvas', { class: 'pointer-events-none absolute inset-0 size-full object-contain' }),
        ]),
      ]),
    ]),
    bunnyBtn.children[1]
  );
  bunnyItem.querySelector('span.flex.min-w-0.flex-1').appendChild(el('span', { class: 'rounded px-1 text-[10px]' }, [], 'Beta'));
  const bunnyWrapper = el('div', {}, [bunnyItem]);
  fixed.appendChild(bunnyWrapper);

  const labels = ['轻应用', '插件・技能', '定时', '资料空间', '网站', '远程'];
  const scroll = el('div', { class: 'space-y-px pb-2', 'data-testid': 'electron-scrollable-navigation' }, [botWrapper]);
  const items = {};
  for (const label of labels) {
    const it = navItem(label);
    items[label] = it;
    scroll.appendChild(it);
  }

  // a session row that ends up directly inside a nav box must still be left alone
  const looseRow = navItem('直接放进导航容器的会话');
  looseRow.querySelector('button').setAttribute('data-shortcut-session-target', 'sess-1');
  scroll.appendChild(looseRow);

  const sessionRow = navItem('某个会话标题');
  const sections = el('div', { 'data-testid': 'sidebar-sections' }, [sessionRow]);

  const card = el('div', { 'data-testid': 'sidebar-base-card' }, [fixed, scroll, sections]);
  const body = el('body', {}, [card]);
  const root = el('html', {}, [el('head'), body]);
  return { root, body, fixed, scroll, newTask, items, botRow, sessionRow, looseRow, bunnyItem, bunnyWrapper, posterSrc, labels };
}

/* ---------------- environment ---------------- */
let doc = null;
let win = null;

function fire(type, target, extra = {}) {
  const chain = [];
  let n = target;
  while (n) { chain.push(n); n = n.parentNode; }
  chain.push(doc);
  chain.push(win);
  chain.reverse();
  const ev = {
    type,
    target,
    currentTarget: null,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this.propagationStopped = true; },
    clientX: extra.clientX || 0,
    clientY: extra.clientY || 0,
    dataTransfer: {
      effectAllowed: '',
      dropEffect: '',
      data: {},
      setData(k, v) { this.data[k] = v; },
      getData(k) { return this.data[k]; },
    },
  };
  const run = (node, capture) => {
    for (const l of node._listeners || []) {
      if (l.type === type && l.capture === capture) { ev.currentTarget = node; l.fn(ev); }
    }
  };
  for (let i = 0; i < chain.length; i++) {
    if (chain[i] === target) break;
    run(chain[i], true);
    if (ev.propagationStopped) return ev;
  }
  run(target, true);
  run(target, false);
  if (ev.propagationStopped) return ev;
  for (let i = chain.length - 2; i >= 0; i--) {
    run(chain[i], false);
    if (ev.propagationStopped) return ev;
  }
  return ev;
}

function makeEnv(storage) {
  const sb = buildSidebar();
  const all = [sb.root, ...sb.root._descendants()];
  doc = {
    nodeType: 9,
    readyState: 'complete',
    documentElement: sb.root,
    head: sb.root.children[0],
    body: sb.body,
    _listeners: [],
    createElement: (t) => new El(t),
    getElementById: (id) => sb.root._descendants().find((n) => n.getAttribute('id') === id) || null,
    querySelectorAll: (sel) => sb.root._descendants().filter((n) => matches(n, sel)),
    querySelector: (sel) => sb.root._descendants().find((n) => matches(n, sel)) || null,
    addEventListener(type, fn, capture) { this._listeners.push({ type, fn, capture: !!capture }); },
  };
  win = {
    _listeners: [],
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    requestAnimationFrame: (fn) => { fn(); return 1; },
    setTimeout: (fn) => { fn(); return 1; },
    setInterval: () => 0,
    addEventListener(type, fn, capture) { this._listeners.push({ type, fn, capture: !!capture }); },
  };
  class MutationObserver { constructor(cb) { this.cb = cb; } observe() {} disconnect() {} }
  const dbg = skinSrc.replace(/catch \(e\) \{\}/g, 'catch (e) { (window.__errs = window.__errs || []).push(String((e && e.stack) || e)); }');
  new Function('window', 'document', 'MutationObserver', dbg)(win, doc, MutationObserver);
  return sb;
}

/* ---------------- assertions ---------------- */
const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail: cond ? '' : detail });
}
const folded = (n) => n.getAttribute('data-mcode-fold') === '1';

const storage = new Map();
let sb = makeEnv(storage);
console.log('diag scroll children: ' + sb.scroll.children.map((c) => (c.getAttribute('id') || c.className.split(' ')[0]) + (c.getAttribute('data-mcode-fold') ? '[folded]' : '')).join(' | '));
console.log('diag fixed children: ' + sb.fixed.children.map((c) => (c.getAttribute('id') || c.className.split(' ')[0]) + (c.getAttribute('data-mcode-fold') ? '[folded]' : '')).join(' | '));
console.log('diag errors: ' + JSON.stringify(win.__errs || []));

const more = doc.getElementById('mcode-skin-more');
const panel = doc.getElementById('mcode-skin-more-panel');

check('more row exists', !!more, 'missing #mcode-skin-more');
check('panel exists', !!panel, 'missing #mcode-skin-more-panel');
check('new task stays outside', !folded(sb.newTask), 'new task was folded');
check('6 entries folded by default', sb.labels.every((l) => folded(sb.items[l])), sb.labels.filter((l) => !folded(sb.items[l])).join(','));
check('bunny folded by default', folded(sb.bunnyWrapper) && folded(sb.bunnyItem), 'bunny was not folded');
check('bot row untouched', !folded(sb.botRow) && sb.botRow.getAttribute('draggable') === null, 'bot row was modified');
check('session row untouched', !folded(sb.sessionRow) && sb.sessionRow.getAttribute('draggable') === null, 'session row was modified');
check('loose session row untouched', !folded(sb.looseRow) && sb.looseRow.getAttribute('draggable') === null, 'loose row was modified');
check('originals are draggable', sb.labels.every((l) => sb.items[l].getAttribute('draggable') === 'true' && sb.items[l].querySelector('button').getAttribute('draggable') === 'true') && sb.bunnyItem.getAttribute('draggable') === 'true' && sb.bunnyItem.querySelector('button').getAttribute('draggable') === 'true', 'draggable not set');
check('more row sits in scroll nav', more && more.parentNode === sb.scroll, 'more row not in scroll nav');
check('more row before first folded entry', more && more.nextSibling === panel && panel && panel.nextSibling === sb.items['轻应用'], 'wrong order');
check('panel lists 7 entries', panel && panel.children.length === 7, 'panel children=' + (panel ? panel.children.length : 'n/a'));
check('panel entries keyed', panel && panel.children.map((c) => c.getAttribute('data-mcode-key')).join('|') === 'Bunny|轻应用|插件技能|定时|资料空间|网站|远程', panel ? panel.children.map((c) => c.getAttribute('data-mcode-key')).join('|') : 'n/a');
check('panel closed initially', panel && panel.getAttribute('data-open') === 'false' && more.getAttribute('data-open') === 'false', 'panel should start closed');
check('entry clone has one button', panel && panel.children.every((c) => c.querySelectorAll('button').length === 1), 'extra buttons left in clone');
check('entry clone keeps label', panel && panel.children[0].textContent.indexOf('Bunny') !== -1 && panel.children[1].textContent.indexOf('轻应用') !== -1, 'label lost');
const bunnyEntry = panel ? panel.children[0] : null;
check('bunny avatar frozen to poster', bunnyEntry && bunnyEntry.querySelectorAll('canvas').length === 0 && !!bunnyEntry.querySelector('img.mcode-skin-avatar') && bunnyEntry.querySelector('img.mcode-skin-avatar').getAttribute('src') === sb.posterSrc, 'canvas left in clone or poster missing');
check('bunny badge kept', bunnyEntry && bunnyEntry.textContent.indexOf('Beta') !== -1, 'badge lost');

// open via click on the more button
fire('click', more.querySelector('button'));
check('click opens panel', panel.getAttribute('data-open') === 'true' && more.getAttribute('data-open') === 'true' && more.querySelector('button').getAttribute('aria-expanded') === 'true', 'open state not applied');

// click a panel entry -> proxies to the hidden original button
let proxied = 0;
sb.items['定时'].querySelector('button').addEventListener('click', () => { proxied += 1; });
fire('click', panel.children[3].querySelector('span.min-w-0.truncate'));
check('panel entry proxies click to original', proxied === 1, 'proxied=' + proxied);
check('panel closes after entry click', panel.getAttribute('data-open') === 'false', 'panel stayed open');

// drag the Bunny entry out of 更多
fire('dragstart', doc.getElementById('mcode-skin-more-panel').children[0].querySelector('button'));
fire('drop', sb.body);
check('bunny can be dragged out', !folded(sb.bunnyWrapper) && !folded(sb.bunnyItem), 'bunny still folded');
check('panel drops to 6 after bunny leaves', doc.getElementById('mcode-skin-more-panel').children.length === 6, 'children=' + doc.getElementById('mcode-skin-more-panel').children.length);

// drag a panel entry out of 更多
const dragged = doc.getElementById('mcode-skin-more-panel').children[0];
fire('dragstart', dragged.querySelector('button'));
check('dragstart registers key', doc.documentElement.getAttribute('data-mcode-dragging') === '1' && dragged.classList.contains('mcode-skin-dragging'), 'drag state not set');
fire('dragover', sb.body, { clientX: 400, clientY: 300 });
check('dragover outside = out zone', doc.documentElement.getAttribute('data-mcode-drop') === 'out', 'zone=' + doc.documentElement.getAttribute('data-mcode-drop'));
const dropOut = fire('drop', sb.body);
check('drop outside stops app handlers', dropOut.defaultPrevented && dropOut.propagationStopped, 'drop not intercepted');
check('entry moved out', !folded(sb.items['轻应用']), '轻应用 still folded');
const panel2 = doc.getElementById('mcode-skin-more-panel');
check('panel now has 5 entries', panel2.children.length === 5, 'children=' + panel2.children.length);
check('more row moved to first folded entry', doc.getElementById('mcode-skin-more').nextSibling === panel2 && panel2.nextSibling === sb.items['插件・技能'], 'more row not repositioned');
check('drag state cleared', doc.documentElement.getAttribute('data-mcode-dragging') === null && !doc.getElementById('mcode-skin-drag-hint'), 'drag state leaked');
check('state persisted', JSON.parse(storage.get('mcode-skin-fold')).out.join('|') === 'Bunny|轻应用', storage.get('mcode-skin-fold'));

// drag a visible original into 更多
fire('dragstart', sb.items['轻应用'].querySelector('button'));
fire('dragover', doc.getElementById('mcode-skin-more'), { clientX: 60, clientY: 120 });
check('hover on more row highlights it', doc.getElementById('mcode-skin-more').classList.contains('mcode-skin-drop-target'), 'drop target class missing');
fire('drop', doc.getElementById('mcode-skin-more'));
check('entry moved back in', folded(sb.items['轻应用']), '轻应用 not folded');
check('panel reopens after moving in', doc.getElementById('mcode-skin-more-panel').getAttribute('data-open') === 'true', 'panel not opened');
check('panel back to 6', doc.getElementById('mcode-skin-more-panel').children.length === 6, 'children=' + doc.getElementById('mcode-skin-more-panel').children.length);

// app's own drag must not be intercepted
const appDrag = fire('dragstart', sb.sessionRow.querySelector('button'));
check('app drag ignored', !appDrag.defaultPrevented && doc.documentElement.getAttribute('data-mcode-dragging') === null, 'app drag was hijacked');
const appDrop = fire('drop', sb.body);
check('app drop ignored', !appDrop.defaultPrevented, 'app drop was intercepted');

// reload with the same storage: state survives
sb = makeEnv(storage);
const more3 = doc.getElementById('mcode-skin-more');
const panel3 = doc.getElementById('mcode-skin-more-panel');
check('state survives reload', sb.labels.every((l) => folded(sb.items[l])) && !folded(sb.newTask) && !folded(sb.bunnyWrapper) && panel3.children.length === 6, 'reload state mismatch');

// moving the fixed entry in and out
fire('dragstart', sb.newTask.querySelector('button'));
fire('drop', more3);
check('new task can be folded', folded(sb.newTask), 'new task not folded');
check('panel now lists 7', doc.getElementById('mcode-skin-more-panel').children.length === 7, 'children=' + doc.getElementById('mcode-skin-more-panel').children.length);
fire('dragstart', doc.getElementById('mcode-skin-more-panel').children[0].querySelector('button'));
fire('drop', sb.body);
check('new task can be moved back out', !folded(sb.newTask), 'new task still folded');

// drag Bunny from the sidebar back into 更多
fire('dragstart', sb.bunnyItem.querySelector('button'));
fire('drop', doc.getElementById('mcode-skin-more'));
check('bunny can be dragged back in', folded(sb.bunnyWrapper) && folded(sb.bunnyItem), 'bunny not folded');
check('panel lists bunny again', doc.getElementById('mcode-skin-more-panel').children.some((c) => c.getAttribute('data-mcode-key') === 'Bunny'), 'bunny entry missing');

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : '  -> ' + r.detail));
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
process.exit(failed.length ? 1 : 0);
