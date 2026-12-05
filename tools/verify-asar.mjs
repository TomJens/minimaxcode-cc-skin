// Usage: node verify-asar.mjs <origAsar> <patchedAsar> <skinDir>
// Proves the patched asar is the original plus exactly the intended changes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { openAsar, closeAsar, listFiles, readFile } from './asar.mjs';

const [origPath, patchedPath, skinDir] = process.argv.slice(2);
const HTML_PATH = 'out/archon/index.html';
const CSS_PATH = 'out/_next/static/css/mcode-skin.css';
const JS_PATH = 'out/_next/static/chunks/mcode-skin.js';

function sha(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

const a = openAsar(origPath);
const b = openAsar(patchedPath);
let problems = 0;
function fail(msg) {
  problems++;
  console.log('FAIL ' + msg);
}

try {
  const fa = listFiles(a.header);
  const fb = listFiles(b.header);
  const mapA = new Map(fa.map((f) => [f.path, f]));
  const mapB = new Map(fb.map((f) => [f.path, f]));

  for (const f of fa) {
    if (!mapB.has(f.path)) fail('missing in patched: ' + f.path);
  }
  for (const f of fb) {
    if (!mapA.has(f.path)) {
      if (f.path !== CSS_PATH && f.path !== JS_PATH) fail('unexpected new file: ' + f.path);
    }
  }
  console.log('files: original ' + fa.length + ', patched ' + fb.length + ' (+' + (fb.length - fa.length) + ')');

  let compared = 0;
  let changed = 0;
  for (const f of fa) {
    const g = mapB.get(f.path);
    if (!g) continue;
    if (f.unpacked !== g.unpacked) fail('unpacked flag changed: ' + f.path);
    if (f.size !== g.size) {
      if (f.path !== HTML_PATH) fail('size changed: ' + f.path + ' ' + f.size + ' -> ' + g.size);
    }
    if (f.unpacked || f.link) continue;
    const ha = sha(readFile(a, f.path));
    const hb = sha(readFile(b, f.path));
    compared++;
    if (ha !== hb) {
      changed++;
      if (f.path !== HTML_PATH) fail('content changed: ' + f.path);
    }
  }
  console.log('packed files compared: ' + compared + ', content changed: ' + changed + ' (expected 1: ' + HTML_PATH + ')');

  const htmlA = readFile(a, HTML_PATH).toString('utf8');
  const htmlB = readFile(b, HTML_PATH).toString('utf8');
  const headClose = htmlA.lastIndexOf('</head>');
  const expected = htmlA.slice(0, headClose) + '<link rel="stylesheet" href="/_next/static/css/mcode-skin.css" id="mcode-skin-css"/><script src="/_next/static/chunks/mcode-skin.js"></script>' + htmlA.slice(headClose);
  if (htmlB !== expected) fail('index.html is not the original with the injection before </head>');
  else console.log('index.html injection: exact');

  const cssExpected = fs.readFileSync(path.join(skinDir, 'skin.css'));
  const jsExpected = fs.readFileSync(path.join(skinDir, 'skin.js'));
  if (!readFile(b, CSS_PATH).equals(cssExpected)) fail('skin.css mismatch');
  else console.log('skin.css: byte-identical to source (' + cssExpected.length + ' bytes)');
  if (!readFile(b, JS_PATH).equals(jsExpected)) fail('skin.js mismatch');
  else console.log('skin.js: byte-identical to source (' + jsExpected.length + ' bytes)');

  const total = b.dataStart + fb.filter((f) => !f.unpacked && !f.link).reduce((sum, f) => sum + f.size, 0);
  if (total !== b.fileSize) fail('file size mismatch: expected ' + total + ', actual ' + b.fileSize);
  else console.log('asar size: consistent (' + b.fileSize + ' bytes)');

  console.log(problems === 0 ? 'VERIFY OK' : 'VERIFY FAILED (' + problems + ' problems)');
} finally {
  closeAsar(a);
  closeAsar(b);
}
process.exit(problems === 0 ? 0 : 1);
