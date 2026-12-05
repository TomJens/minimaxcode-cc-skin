// Usage: node css-scan.mjs <cssDir>
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.css'));
const defs = new Map();
const fonts = [];

for (const f of files) {
  const text = fs.readFileSync(path.join(dir, f), 'utf8');
  const isApp = /\.mavis-|--bg_default|--text_default|--border_default/.test(text);
  const reDef = /--([A-Za-z0-9_-]+)\s*:/g;
  let m;
  while ((m = reDef.exec(text))) {
    const name = m[1];
    if (!/^(bg|text|icon|border|font|mavis|color|surface|radius|shadow|ring|control)/i.test(name)) continue;
    const before = text.slice(Math.max(0, m.index - 160), m.index);
    const sm = before.match(/([^{}]*)\{[^}]*$/);
    const sel = sm ? sm[1].trim().slice(-80) : '?';
    if (!defs.has(name)) defs.set(name, []);
    defs.get(name).push(f + ' :: ' + sel);
  }
  if (!isApp) continue;
  const reFont = /font-family\s*:\s*([^;}]+)/g;
  while ((m = reFont.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 160), m.index);
    const sm = before.match(/([^{}]*)\{[^}]*$/);
    const sel = sm ? sm[1].trim().slice(-70) : '?';
    fonts.push(f + ' :: ' + sel + ' => ' + m[1].trim().slice(0, 110));
  }
}

console.log('=== custom property definitions (' + defs.size + ' names) ===');
for (const [name, arr] of [...defs.entries()].sort()) {
  console.log('--' + name + '  [' + arr.length + ']  ' + arr[0]);
}
console.log('=== app font-family declarations (' + fonts.length + ') ===');
for (const line of fonts.slice(0, 45)) console.log(line);
