// Usage: node class-scan.mjs <file> <prefixRegex> [max=60]
import fs from 'node:fs';

const [file, pattern, max = '60'] = process.argv.slice(2);
const text = fs.readFileSync(file, 'utf8');
const re = new RegExp(pattern + '[A-Za-z0-9_-]*', 'g');
const counts = new Map();
let m;
while ((m = re.exec(text))) {
  counts.set(m[0], (counts.get(m[0]) || 0) + 1);
}
const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, Number(max));
for (const [k, n] of sorted) console.log(n + '  ' + k);
console.log('distinct: ' + counts.size);
