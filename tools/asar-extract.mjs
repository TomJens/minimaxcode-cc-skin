// Usage: node asar-extract.mjs <asar> <outDir> <prefix> [prefix...]
import fs from 'node:fs';
import path from 'node:path';
import { openAsar, closeAsar, listFiles, readFile } from './asar.mjs';

const [asarPath, outDir, ...prefixes] = process.argv.slice(2);
const a = openAsar(asarPath);
try {
  const files = listFiles(a.header);
  let n = 0;
  let bytes = 0;
  for (const f of files) {
    if (!prefixes.some((p) => f.path.startsWith(p))) continue;
    if (f.unpacked) {
      console.log('skip unpacked ' + f.path);
      continue;
    }
    const dest = path.join(outDir, f.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const buf = readFile(a, f.path);
    fs.writeFileSync(dest, buf);
    n += 1;
    bytes += buf.length;
  }
  console.log('extracted ' + n + ' files (' + bytes + ' bytes) to ' + outDir);
} finally {
  closeAsar(a);
}
