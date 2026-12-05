// Minimal asar reader/writer (no dependencies).
// Format: [uint32 4][uint32 headerPickleSize][header pickle: uint32 payload, uint32 jsonLen, json, pad][file data...]
import fs from 'node:fs';

export function openAsar(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  const sizeBuf = Buffer.alloc(8);
  fs.readSync(fd, sizeBuf, 0, 8, null);
  if (sizeBuf.readUInt32LE(0) !== 4) throw new Error('not an asar file');
  const headerSize = sizeBuf.readUInt32LE(4);
  const headerBuf = Buffer.alloc(headerSize);
  fs.readSync(fd, headerBuf, 0, headerSize, null);
  const jsonLen = headerBuf.readUInt32LE(4);
  const header = JSON.parse(headerBuf.subarray(8, 8 + jsonLen).toString('utf8'));
  const dataStart = 8 + headerSize;
  const fileSize = fs.fstatSync(fd).size;
  return { asarPath, fd, header, dataStart, headerSize, fileSize };
}

export function closeAsar(a) {
  fs.closeSync(a.fd);
}

export function findNode(header, p) {
  let node = header;
  for (const seg of p.split('/')) {
    if (!node.files || !node.files[seg]) return null;
    node = node.files[seg];
  }
  return node;
}

export function listFiles(header) {
  const out = [];
  (function walk(node, prefix) {
    for (const [name, child] of Object.entries(node.files || {})) {
      const p = prefix ? prefix + '/' + name : name;
      if (child.files) walk(child, p);
      else out.push({ path: p, size: child.size || 0, offset: child.offset, unpacked: !!child.unpacked, link: child.link });
    }
  })(header, '');
  return out;
}

export function readFile(a, p) {
  const node = findNode(a.header, p);
  if (!node || node.files) throw new Error('not a file: ' + p);
  if (node.unpacked) {
    return fs.readFileSync(a.asarPath + '.unpacked/' + p);
  }
  const buf = Buffer.alloc(node.size);
  fs.readSync(a.fd, buf, 0, node.size, a.dataStart + Number(node.offset));
  return buf;
}
