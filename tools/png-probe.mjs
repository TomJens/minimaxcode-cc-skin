// Usage: node png-probe.mjs <file.png> [op ...]
// ops: colors=N | px=x,y;x,y | row=y,x0,x1 | col=x,y0,y1 | rect=x0,y0,x1,y1,topN
//      scan=x0,y0,x1,y1,#RRGGBB[,tol] | rows=x0,y0,x1,y1,minLum
import fs from 'node:fs';
import zlib from 'node:zlib';

function decodePng(file) {
  const buf = fs.readFileSync(file);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  if (bitDepth !== 8) throw new Error('unsupported bit depth ' + bitDepth);
  if (interlace) throw new Error('interlaced png not supported');
  const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 4 ? 2 : colorType === 6 ? 4 : 0;
  if (!channels) throw new Error('unsupported color type ' + colorType);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const base = y * (stride + 1);
    const filter = raw[base];
    const line = raw.subarray(base + 1, base + 1 + stride);
    const cur = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 255;
    }
    cur.copy(out, y * stride);
    prev = cur;
  }
  return { width, height, channels, colorType, palette, data: out, stride };
}

function rgbAt(img, x, y) {
  const i = y * img.stride + x * img.channels;
  if (img.colorType === 3) {
    const p = img.data[i] * 3;
    return [img.palette[p], img.palette[p + 1], img.palette[p + 2]];
  }
  if (img.channels <= 2) return [img.data[i], img.data[i], img.data[i]];
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
}

function hexOf(k) {
  return '#' + [(k >> 16) & 255, (k >> 8) & 255, k & 255].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

const [file, ...ops] = process.argv.slice(2);
const img = decodePng(file);
console.log('file ' + file + ' size ' + img.width + 'x' + img.height + ' colorType=' + img.colorType);

for (const op of ops) {
  const eq = op.indexOf('=');
  const mode = eq === -1 ? op : op.slice(0, eq);
  const arg = eq === -1 ? '' : op.slice(eq + 1);
  if (mode === 'colors') {
    const top = Number(arg || 30);
    const counts = new Map();
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const c = rgbAt(img, x, y);
        const k = (c[0] << 16) | (c[1] << 8) | c[2];
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, top);
    const total = img.width * img.height;
    console.log('--- colors top ' + top + ' (distinct ' + counts.size + ')');
    for (const [k, n] of sorted) {
      console.log('  ' + hexOf(k) + '  ' + n + '  ' + ((n / total) * 100).toFixed(2) + '%');
    }
  } else if (mode === 'px') {
    console.log('--- px');
    for (const p of arg.split(';')) {
      const [x, y] = p.split(',').map(Number);
      const c = rgbAt(img, x, y);
      console.log('  (' + x + ',' + y + ') ' + hexOf((c[0] << 16) | (c[1] << 8) | c[2]));
    }
  } else if (mode === 'row' || mode === 'col') {
    const parts = arg.split(',').map(Number);
    const a = parts[0];
    const start = parts[1] === undefined ? 0 : parts[1];
    const end = parts[2] === undefined ? (mode === 'row' ? img.width : img.height) : parts[2];
    console.log('--- ' + mode + ' ' + a + ' [' + start + ',' + end + ')');
    let runStart = start;
    let prev = null;
    let emitted = 0;
    for (let i = start; i <= end; i++) {
      let k = -1;
      if (i < end) {
        const c = mode === 'row' ? rgbAt(img, i, a) : rgbAt(img, a, i);
        k = (c[0] << 16) | (c[1] << 8) | c[2];
      }
      if (prev === null) {
        prev = k;
        runStart = i;
        continue;
      }
      if (k !== prev) {
        console.log('  ' + (mode === 'row' ? 'x' : 'y') + '=' + runStart + ' len=' + (i - runStart) + ' ' + hexOf(prev));
        prev = k;
        runStart = i;
        emitted++;
        if (emitted > 60) {
          console.log('  ... truncated');
          break;
        }
      }
    }
  } else if (mode === 'rect') {
    const [x0, y0, x1, y1, top] = arg.split(',').map(Number);
    const counts = new Map();
    for (let y = y0; y < y1 && y < img.height; y++) {
      for (let x = x0; x < x1 && x < img.width; x++) {
        const c = rgbAt(img, x, y);
        const k = (c[0] << 16) | (c[1] << 8) | c[2];
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, top || 12);
    console.log('--- rect ' + x0 + ',' + y0 + ' -> ' + x1 + ',' + y1 + ' (distinct ' + counts.size + ')');
    for (const [k, n] of sorted) {
      console.log('  ' + hexOf(k) + '  ' + n);
    }
  } else if (mode === 'scan') {
    const parts = arg.split(',');
    const x0 = Number(parts[0]);
    const y0 = Number(parts[1]);
    const x1 = Number(parts[2]);
    const y1 = Number(parts[3]);
    const target = parts[4];
    const tol = parts[5] === undefined ? 3 : Number(parts[5]);
    const tr = parseInt(target.slice(1, 3), 16);
    const tg = parseInt(target.slice(3, 5), 16);
    const tb = parseInt(target.slice(5, 7), 16);
    console.log('--- scan ' + x0 + ',' + y0 + ' -> ' + x1 + ',' + y1 + ' target ' + target + ' tol ' + tol);
    for (let y = y0; y < y1 && y < img.height; y++) {
      let first = -1;
      let last = -1;
      let count = 0;
      for (let x = x0; x < x1 && x < img.width; x++) {
        const c = rgbAt(img, x, y);
        if (Math.abs(c[0] - tr) <= tol && Math.abs(c[1] - tg) <= tol && Math.abs(c[2] - tb) <= tol) {
          if (first === -1) first = x;
          last = x;
          count++;
        }
      }
      console.log('  y=' + y + ' first=' + first + ' last=' + last + ' n=' + count);
    }
  } else if (mode === 'rows') {
    const [x0, y0, x1, y1, minLum] = arg.split(',').map(Number);
    console.log('--- rows lum>=' + minLum + ' in ' + x0 + ',' + y0 + ' -> ' + x1 + ',' + y1);
    let runStart = -1;
    let maxCount = 0;
    for (let y = y0; y <= y1; y++) {
      let count = 0;
      if (y < y1 && y < img.height) {
        for (let x = x0; x < x1 && x < img.width; x++) {
          const c = rgbAt(img, x, y);
          const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
          if (lum >= minLum) count++;
        }
      }
      if (count > maxCount) maxCount = count;
      if (count > 0 && runStart === -1) runStart = y;
      if (count === 0 && runStart !== -1) {
        console.log('  y=' + runStart + '..' + (y - 1) + ' h=' + (y - runStart));
        runStart = -1;
      }
    }
    console.log('  maxBrightPixelsPerRow=' + maxCount);
  }
}
