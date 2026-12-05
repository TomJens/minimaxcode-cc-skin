import fs from 'node:fs';
import { openAsar, closeAsar } from './asar.mjs';

const mode = process.argv[2];

if (mode === 'exe-strings') {
  const file = process.argv[3];
  const start = Number(process.argv[4]);
  const end = Number(process.argv[5]);
  const fd = fs.openSync(file, 'r');
  const len = end - start;
  const buf = Buffer.alloc(len);
  fs.readSync(fd, buf, 0, len, start);
  fs.closeSync(fd);
  const runs = [];
  let cur = '';
  let curStart = 0;
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if (c >= 32 && c < 127) {
      if (!cur) curStart = start + i;
      cur += String.fromCharCode(c);
    } else {
      if (cur.length >= 4) runs.push(curStart + ': ' + cur);
      cur = '';
    }
  }
  if (cur.length >= 4) runs.push(curStart + ': ' + cur);
  const keep = /fuse|asar|node|cookie|inspect|snapshot|privileg|runas|integrity|load/i;
  console.log('total runs: ' + runs.length);
  for (const r of runs) if (keep.test(r)) console.log(r);
} else if (mode === 'asar-header') {
  const a = openAsar(process.argv[3]);
  try {
    let h = a.header;
    if (typeof h === 'string') h = JSON.parse(h);
    console.log('top-level keys: ' + Object.keys(h).join(','));
    console.log('integrity: ' + JSON.stringify(h.integrity || null).slice(0, 300));
  } finally {
    closeAsar(a);
  }
} else {
  console.log('unknown mode');
}
