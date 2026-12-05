import fs from 'node:fs';

const SENTINEL = 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX';
const NAMES = (process.argv[3] || '').split(',').filter(Boolean);
const p = process.argv[2];
const b = fs.readFileSync(p);
const s = Buffer.from(SENTINEL, 'ascii');
const hits = [];
let from = 0;
for (;;) {
  const i = b.indexOf(s, from);
  if (i === -1) break;
  hits.push(i);
  from = i + 1;
}
console.log('sentinel hits:', hits.length, hits.join(','));
for (const off of hits) {
  const head = b.subarray(off + 32, off + 40);
  const version = head[0];
  const len = head[1];
  const wire = b.subarray(off + 34, off + 34 + len).toString('latin1');
  console.log('offset', off, 'version', version, 'len', len, 'wire', JSON.stringify(wire));
  console.log('head hex', head.toString('hex'));
  for (let i = 0; i < wire.length; i++) {
    const name = NAMES[i] || ('#' + i);
    console.log('  [' + i + '] ' + name + ' = ' + (wire[i] === '1' ? 'ENABLED' : 'disabled'));
  }
}
const needles = ['ElectronAsarIntegrity', 'asar-integrity', 'AsarIntegrity', 'EnableEmbeddedAsarIntegrityValidation', 'OnlyLoadAppFromAsar'];
for (const needle of needles) {
  const nb = Buffer.from(needle, 'latin1');
  let count = 0, first = -1, f = 0;
  for (;;) {
    const i = b.indexOf(nb, f);
    if (i === -1) break;
    if (first === -1) first = i;
    count++;
    f = i + 1;
    if (count >= 20) break;
  }
  console.log('needle', JSON.stringify(needle), 'count', count, 'first', first);
}
