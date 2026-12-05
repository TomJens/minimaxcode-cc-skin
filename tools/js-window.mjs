// Usage: node js-window.mjs <file> <regex> [before=200] [after=400] [max=6]
import fs from 'node:fs';

const [file, pattern, b = '200', a = '400', m = '6'] = process.argv.slice(2);
const text = fs.readFileSync(file, 'utf8');
const re = new RegExp(pattern, 'g');
let hit;
let n = 0;
while ((hit = re.exec(text)) && n < Number(m)) {
  n++;
  const s = Math.max(0, hit.index - Number(b));
  const e = Math.min(text.length, hit.index + hit[0].length + Number(a));
  console.log('--- @' + hit.index + ' ---');
  console.log(text.slice(s, e).replace(/\s+/g, ' '));
}
console.log('matches shown: ' + n + ' of file chars ' + text.length);
