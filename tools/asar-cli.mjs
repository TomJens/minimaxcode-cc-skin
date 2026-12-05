// Usage:
//   node asar-cli.mjs list  <asar> [prefix]
//   node asar-cli.mjs find  <asar> <prefix> <regex>          (file paths + match counts)
//   node asar-cli.mjs cat   <asar> <path>
//   node asar-cli.mjs grep  <asar> <path> <regex> [context=60] [max=20]
//   node asar-cli.mjs env   <asar> <path>      (prints key names; values redacted unless they are URLs)
import { openAsar, closeAsar, listFiles, readFile } from './asar.mjs';

const [cmd, asarPath, ...rest] = process.argv.slice(2);
const a = openAsar(asarPath);
try {
  if (cmd === 'list') {
    const prefix = rest[0] || '';
    const files = listFiles(a.header).filter((f) => f.path.startsWith(prefix));
    const groups = new Map();
    for (const f of files) {
      const segs = f.path.split('/');
      const key = segs.slice(0, Math.min(segs.length - 1, 3)).join('/') || '.';
      const g = groups.get(key) || { files: 0, bytes: 0 };
      g.files += 1;
      g.bytes += f.size;
      groups.set(key, g);
    }
    for (const [k, g] of [...groups.entries()].sort()) {
      console.log(k + '/  files=' + g.files + ' bytes=' + g.bytes);
    }
    if (prefix && files.length <= 60) {
      for (const f of files) console.log('  ' + f.path + ' (' + f.size + ')' + (f.unpacked ? ' [unpacked]' : ''));
    }
  } else if (cmd === 'find') {
    const [prefix, pattern] = rest;
    const re = new RegExp(pattern, 'g');
    for (const f of listFiles(a.header)) {
      if (!f.path.startsWith(prefix) || f.unpacked || f.size > 40 * 1024 * 1024) continue;
      if (!/\.(js|cjs|mjs|html|css|json)$/i.test(f.path)) continue;
      const text = readFile(a, f.path).toString('utf8');
      const n = (text.match(re) || []).length;
      if (n) console.log(f.path + ' matches=' + n + ' bytes=' + f.size);
    }
  } else if (cmd === 'cat') {
    process.stdout.write(readFile(a, rest[0]));
  } else if (cmd === 'grep') {
    const [file, pattern, ctx = '60', max = '20'] = rest;
    const text = readFile(a, file).toString('utf8');
    const re = new RegExp(pattern, 'g');
    let m;
    let n = 0;
    while ((m = re.exec(text)) && n < Number(max)) {
      const s = Math.max(0, m.index - Number(ctx));
      const e = Math.min(text.length, m.index + m[0].length + Number(ctx));
      console.log('--- @' + m.index + ' ---\n' + text.slice(s, e).replace(/\s+/g, ' '));
      n += 1;
    }
    console.log('matches shown: ' + n + ' of file bytes ' + text.length);
  } else if (cmd === 'env') {
    const text = readFile(a, rest[0]).toString('utf8');
    for (const line of text.split(/\r?\n/)) {
      const mm = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/);
      if (!mm) continue;
      const v = mm[2].trim().replace(/^["']|["']$/g, '');
      const safe = /^https?:\/\/[^?\s]+$/.test(v) ? v : '<redacted len=' + v.length + '>';
      console.log(mm[1] + '=' + safe);
    }
  } else {
    console.log('unknown command');
  }
} finally {
  closeAsar(a);
}
