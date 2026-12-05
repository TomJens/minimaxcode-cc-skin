// Usage: node extract-images.mjs <jsonl> <outDir>
import fs from 'node:fs';
import path from 'node:path';

const [file, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

function walk(node, trail, out) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => walk(v, trail.concat('[' + i + ']'), out));
    return;
  }
  if (node && typeof node === 'object') {
    const isImage = node.type === 'image' || (typeof node.mimeType === 'string' && node.mimeType.startsWith('image/')) || (typeof node.mediaType === 'string' && node.mediaType.startsWith('image/'));
    const data = typeof node.data === 'string' ? node.data : (typeof node.base64 === 'string' ? node.base64 : null);
    if (isImage && data) {
      out.push({ trail: trail.join('.'), mime: node.mimeType || node.mediaType || node.type, data });
    }
    for (const [k, v] of Object.entries(node)) {
      if (v && typeof v === 'object') walk(v, trail.concat(k), out);
    }
  }
}

const lines = fs.readFileSync(file, 'utf8').split('\n');
let n = 0;
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (!line.trim()) continue;
  let obj;
  try {
    obj = JSON.parse(line);
  } catch (e) {
    continue;
  }
  const found = [];
  walk(obj, [], found);
  for (const f of found) {
    n += 1;
    let b64 = f.data;
    let mime = f.mime;
    const m = b64.match(/^data:([^;]+);base64,(.*)$/s);
    if (m) {
      mime = m[1];
      b64 = m[2];
    }
    const buf = Buffer.from(b64, 'base64');
    let ext = 'bin';
    if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50) ext = 'png';
    else if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) ext = 'jpg';
    else if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF') ext = 'webp';
    const name = 'img-' + n + '.' + ext;
    fs.writeFileSync(path.join(outDir, name), buf);
    let dims = '';
    if (ext === 'png' && buf.length > 24) {
      dims = buf.readUInt32BE(16) + 'x' + buf.readUInt32BE(20);
    }
    console.log(name + ' line=' + (i + 1) + ' mime=' + mime + ' bytes=' + buf.length + ' ' + dims + ' path=' + f.trail);
  }
}
console.log('total images: ' + n);
