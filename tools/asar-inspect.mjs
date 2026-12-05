import { openAsar, closeAsar, listFiles, readFile } from './asar.mjs';

const asarPath = process.argv[2];
const a = openAsar(asarPath);
const files = listFiles(a.header);
const total = files.reduce((s, f) => s + f.size, 0);
const unpacked = files.filter((f) => f.unpacked);
const html = files.filter((f) => /\.html?$/i.test(f.path));
const top = Object.keys(a.header.files || {});
console.log(JSON.stringify({
  fileSize: a.fileSize,
  headerSize: a.headerSize,
  dataStart: a.dataStart,
  fileCount: files.length,
  totalPackedBytes: total,
  unpackedCount: unpacked.length,
  topLevel: top,
  html: html.map((f) => f.path + ' (' + f.size + ')').slice(0, 30),
  envFiles: files.filter((f) => /\.env/i.test(f.path)).map((f) => f.path),
  mainCandidates: files.filter((f) => /^(main|index|electron|app)\.(js|cjs|mjs)$/i.test(f.path)).map((f) => f.path + ' (' + f.size + ')'),
}, null, 2));
try {
  const pkg = JSON.parse(readFile(a, 'package.json').toString('utf8'));
  console.log('PACKAGE name=' + pkg.name + ' version=' + pkg.version + ' main=' + pkg.main + ' build=' + JSON.stringify(pkg.build || null).slice(0, 400));
} catch (e) {
  console.log('PACKAGE read failed: ' + e.message);
}
closeAsar(a);
