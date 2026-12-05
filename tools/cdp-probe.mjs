// Read-only CDP probe: list targets, then evaluate a DOM summary in the main chat page.
// Usage: node cdp-probe.mjs [port] [expression]
const port = process.argv[2] || '9351';
const DEFAULT_EXPR = "(() => { const labels = ['新建任务','轻应用','插件·技能','插件','技能','定时','定时任务','资料空间','网站','远程','更多']; const all = Array.from(document.querySelectorAll('body *')); const res = { href: location.href, title: document.title, bodyFont: getComputedStyle(document.body).fontFamily, entries: [] }; for (const L of labels) { const hits = all.filter((el) => (el.textContent || '').trim() === L && !Array.from(el.children).some((c) => (c.textContent || '').trim() === L)); res.entries.push({ label: L, count: hits.length, nodes: hits.slice(0, 2).map((el) => { const chain = []; let n = el; for (let i = 0; i < 6 && n && n !== document.body; i++) { const cn = (n.className && n.className.toString) ? n.className.toString() : ''; chain.push(n.tagName + (n.getAttribute('role') ? '[' + n.getAttribute('role') + ']' : '') + (cn ? '.' + cn.split(/\\s+/).slice(0, 4).join('.') : '')); n = n.parentElement; } const r = el.getBoundingClientRect(); return { chain: chain.join(' < '), rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] }; }) }); } return res; })()";

const listRes = await fetch('http://127.0.0.1:' + port + '/json/list');
const targets = await listRes.json();
console.log('targets: ' + targets.length);
for (const t of targets) {
  console.log('  ' + t.type + ' | ' + String(t.title || '').slice(0, 50) + ' | ' + String(t.url || '').slice(0, 80));
}
const page = targets.find((t) => t.type === 'page' && /archon/.test(t.url || '')) || targets.find((t) => t.type === 'page');
if (!page) {
  console.log('no page target');
  process.exit(0);
}
const expr = process.argv[3] || DEFAULT_EXPR;
const ws = new WebSocket(page.webSocketDebuggerUrl);
const timer = setTimeout(() => {
  console.error('timeout');
  process.exit(2);
}, 20000);
ws.addEventListener('open', () => {
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }));
});
ws.addEventListener('message', (ev) => {
  const raw = typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8');
  const msg = JSON.parse(raw);
  if (msg.id === 1) {
    clearTimeout(timer);
    console.log(JSON.stringify(msg.result || msg.error, null, 2));
    ws.close();
    process.exit(0);
  }
});
ws.addEventListener('error', (e) => {
  console.error('ws error: ' + (e && e.message ? e.message : String(e)));
  process.exit(1);
});
