// Usage: node patch-asar.mjs <srcAsar> <outAsar> <skinDir>
// Copies every file of the source asar into a new asar, replacing out/archon/index.html
// with an injected version and appending the two skin files. Unpacked entries are preserved.
import fs from 'node:fs';
import path from 'node:path';
import { openAsar, closeAsar, listFiles, readFile, findNode } from './asar.mjs';

const [srcPath, outPath, skinDir] = process.argv.slice(2);
if (!srcPath || !outPath || !skinDir) {
  console.error('usage: patch-asar.mjs <srcAsar> <outAsar> <skinDir>');
  process.exit(1);
}

const HTML_PATH = 'out/archon/index.html';
const CSS_PATH = 'out/_next/static/css/mcode-skin.css';
const JS_PATH = 'out/_next/static/chunks/mcode-skin.js';
const INJECT = '<link rel="stylesheet" href="/_next/static/css/mcode-skin.css" id="mcode-skin-css"/><script src="/_next/static/chunks/mcode-skin.js"></script>';

const cssBuf = fs.readFileSync(path.join(skinDir, 'skin.css'));
const jsBuf = fs.readFileSync(path.join(skinDir, 'skin.js'));

const src = openAsar(srcPath);

const head = Buffer.alloc(16);
fs.readSync(src.fd, head, 0, 16, 0);
const magic = head.readUInt32LE(0);
const headerSize = head.readUInt32LE(4);
const payload = head.readUInt32LE(8);
const jsonLen = head.readUInt32LE(12);
const pad = payload - 4 - jsonLen;
if (magic !== 4 || headerSize !== payload + 4 || pad < 0 || pad > 3) {
  console.error('unexpected asar header layout: magic=' + magic + ' headerSize=' + headerSize + ' payload=' + payload + ' jsonLen=' + jsonLen);
  process.exit(2);
}

const htmlOriginal = readFile(src, HTML_PATH);
const htmlText = htmlOriginal
  .toString('utf8')
  .replace(/<link[^>]*id="mcode-skin-css"[^>]*>/g, '')
  .replace(/<script[^>]*src="\/_next\/static\/chunks\/mcode-skin\.js"[^>]*><\/script>/g, '');
const headClose = htmlText.lastIndexOf('</head>');
if (headClose === -1) {
  console.error('no </head> in ' + HTML_PATH);
  process.exit(3);
}
const htmlPatched = Buffer.from(htmlText.slice(0, headClose) + INJECT + htmlText.slice(headClose), 'utf8');

const header = JSON.parse(JSON.stringify(src.header));
function ensureDir(dirPath) {
  let node = header;
  for (const seg of dirPath.split('/')) {
    if (!node.files) node.files = {};
    if (!node.files[seg]) node.files[seg] = { files: {} };
    node = node.files[seg];
  }
  return node;
}
function setFile(filePath, buf) {
  const dir = ensureDir(path.posix.dirname(filePath));
  const name = path.posix.basename(filePath);
  dir.files[name] = { size: buf.length, offset: '0' };
  return dir.files[name];
}
setFile(HTML_PATH, htmlPatched);
setFile(CSS_PATH, cssBuf);
setFile(JS_PATH, jsBuf);

const files = listFiles(header);
const plan = [];
for (const f of files) {
  if (f.link) continue;
  if (f.unpacked) continue;
  const node = findNode(header, f.path);
  if (!node) {
    console.error('header node not found for ' + f.path);
    process.exit(4);
  }
  let data = null;
  if (f.path === HTML_PATH) data = htmlPatched;
  else if (f.path === CSS_PATH) data = cssBuf;
  else if (f.path === JS_PATH) data = jsBuf;
  plan.push({ path: f.path, node, size: f.size, srcOffset: src.dataStart + Number(f.offset), data });
}
plan.sort((x, y) => x.srcOffset - y.srcOffset);

let cursor = 0;
for (const p of plan) {
  p.newOffset = cursor;
  p.node.offset = String(cursor);
  cursor += p.size;
}

const jsonBuf = Buffer.from(JSON.stringify(header), 'utf8');
const newPad = (4 - (jsonBuf.length % 4)) % 4;
const newPayload = 4 + jsonBuf.length + newPad;
const newHeaderSize = newPayload + 4;

const outFd = fs.openSync(outPath, 'w');
const prefix = Buffer.alloc(8 + newHeaderSize);
prefix.writeUInt32LE(4, 0);
prefix.writeUInt32LE(newHeaderSize, 4);
prefix.writeUInt32LE(newPayload, 8);
prefix.writeUInt32LE(jsonBuf.length, 12);
jsonBuf.copy(prefix, 16);
for (let i = 0; i < newPad; i++) prefix[16 + jsonBuf.length + i] = 0;
fs.writeSync(outFd, prefix, 0, prefix.length);

const CHUNK = 8 * 1024 * 1024;
const buf = Buffer.alloc(CHUNK);
let written = 0;
for (const p of plan) {
  if (p.data) {
    fs.writeSync(outFd, p.data, 0, p.data.length);
    written += p.data.length;
    continue;
  }
  let left = p.size;
  let pos = p.srcOffset;
  while (left > 0) {
    const n = Math.min(CHUNK, left);
    fs.readSync(src.fd, buf, 0, n, pos);
    fs.writeSync(outFd, buf, 0, n);
    pos += n;
    left -= n;
    written += n;
  }
}
fs.closeSync(outFd);
closeAsar(src);

console.log('source asar   : ' + srcPath + ' (' + src.fileSize + ' bytes)');
console.log('header        : jsonLen ' + jsonLen + ' -> ' + jsonBuf.length + ', pad ' + pad + ' -> ' + newPad);
console.log('files written : ' + plan.length + ' packed, data ' + written + ' bytes');
console.log('index.html    : ' + htmlOriginal.length + ' -> ' + htmlPatched.length + ' bytes');
console.log('skin.css      : ' + cssBuf.length + ' bytes at ' + CSS_PATH);
console.log('skin.js       : ' + jsBuf.length + ' bytes at ' + JS_PATH);
console.log('output asar   : ' + outPath + ' (' + (8 + newHeaderSize + written) + ' bytes)');
