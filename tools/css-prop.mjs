// Usage:
//   node css-prop.mjs prop <cssDir> <name...>
//   node css-prop.mjs list <cssDir> <nameRegex>
//   node css-prop.mjs fonts <cssDir>
import fs from 'node:fs';
import path from 'node:path';

const [mode, dir, ...rest] = process.argv.slice(2);
const files = fs.readdirSync(dir).filter((x) => x.endsWith('.css'));

function selectorBefore(text, index) {
  let i = index;
  let depth = 0;
  let brace = -1;
  while (i > 0) {
    const c = text[i];
    if (c === '}') depth++;
    else if (c === '{') {
      if (depth === 0) {
        brace = i;
        break;
      }
      depth--;
    }
    i--;
  }
  if (brace === -1) return '?';
  return text.slice(Math.max(0, brace - 200), brace).replace(/\s+/g, ' ').slice(-180);
}

if (mode === 'prop' || mode === 'list') {
  const names = mode === 'prop' ? rest : null;
  const nameRe = mode === 'list' ? new RegExp(rest[0], 'i') : null;
  const seen = new Map();
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    const re = /--([A-Za-z0-9_-]+)\s*:/g;
    let m;
    while ((m = re.exec(text))) {
      const name = m[1];
      if (names && !names.includes(name)) continue;
      if (nameRe && !nameRe.test(name)) continue;
      const end = text.indexOf(';', m.index);
      const value = text.slice(m.index, end === -1 ? m.index + 90 : Math.min(end, m.index + 110));
      const sel = selectorBefore(text, m.index);
      if (!seen.has(name)) seen.set(name, []);
      seen.get(name).push(f + ' | SEL: ' + sel + ' | ' + value);
    }
  }
  for (const [name, arr] of [...seen.entries()].sort()) {
    console.log('--' + name + '  [' + arr.length + ']');
    for (const line of arr.slice(0, 3)) console.log('    ' + line);
  }
} else if (mode === 'fonts') {
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    const isApp = /--bg_default_primary|\.mavis-/.test(text);
    if (!isApp) continue;
    const re = /font-family\s*:\s*([^;}]+)/g;
    let m;
    let n = 0;
    while ((m = re.exec(text))) {
      if (n++ > 14) break;
      console.log(f + ' | SEL: ' + selectorBefore(text, m.index) + ' | font-family: ' + m[1].trim().slice(0, 120));
    }
  }
}
