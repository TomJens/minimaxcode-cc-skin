// Finds every occurrence of the Electron Fuses sentinel in a binary and dumps the bytes that follow.
// Expected wire layout: [32-byte sentinel][uint32 version][uint32 length][wire bytes];
// each fuse uses 2 bits: 0 = REMOVED, 1 = DISABLE, 2 = ENABLE, 3 = INHERIT.
import fs from 'node:fs';

const SENTINEL = 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX';
const NAMES = [
  'RunAsNode',
  'EnableCookieEncryption',
  'EnableNodeOptionsEnvironmentVariable',
  'EnableNodeCliInspectArguments',
  'EnableEmbeddedAsarIntegrityValidation',
  'OnlyLoadAppFromAsar',
  'LoadBrowserProcessSpecificV8Snapshot',
  'GrantFileProtocolExtraPrivileges',
];
const STATES = ['REMOVED', 'DISABLE', 'ENABLE', 'INHERIT'];

const file = process.argv[2];
const fd = fs.openSync(file, 'r');
const size = fs.fstatSync(fd).size;
const chunk = 32 * 1024 * 1024;
const overlap = SENTINEL.length + 64;
const buf = Buffer.alloc(chunk);
const found = [];
let prev = Buffer.alloc(0);
let pos = 0;
while (pos < size) {
  const n = fs.readSync(fd, buf, 0, chunk, pos);
  if (n <= 0) break;
  const data = Buffer.concat([prev, buf.subarray(0, n)]);
  let from = 0;
  for (;;) {
    const idx = data.indexOf(SENTINEL, from);
    if (idx < 0) break;
    found.push(pos - prev.length + idx);
    from = idx + 1;
  }
  prev = data.subarray(Math.max(0, data.length - overlap));
  pos += n;
}
const out = [];
for (const off of found) {
  const after = Buffer.alloc(48);
  fs.readSync(fd, after, 0, 48, off + SENTINEL.length);
  const version = after.readUInt32LE(0);
  const length = after.readUInt32LE(4);
  const entry = {
    offset: off,
    hex: [...after.subarray(0, 24)].map((b) => b.toString(16).padStart(2, '0')).join(' '),
    ascii: after.toString('latin1').replace(/[^\x20-\x7e]/g, '.').slice(0, 48),
  };
  if (version === 1 && length >= 4 && length <= 32) {
    const wire = [...after.subarray(8, 8 + length)];
    entry.wire = wire;
    entry.fuses = {};
    NAMES.forEach((name, i) => {
      const state = (wire[i >> 2] >> ((i & 3) * 2)) & 3;
      entry.fuses[name] = STATES[state];
    });
  }
  out.push(entry);
}
console.log(JSON.stringify({ fileSize: size, occurrences: out.length, entries: out }, null, 2));
fs.closeSync(fd);
