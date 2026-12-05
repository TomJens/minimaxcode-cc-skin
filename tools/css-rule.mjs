// Usage: node css-rule.mjs <cssDir> <selectorRegex> [maxRules=40] [declChars=260]
import fs from 'node:fs';
import path from 'node:path';

const [dir, pattern, maxArg, declArg] = process.argv.slice(2);
const re = new RegExp(pattern, 'i');
const maxRules = Number(maxArg || 40);
const declChars = Number(declArg || 260);
const files = fs.readdirSync(dir).filter((x) => x.endsWith('.css'));

function collect(text, out, depth) {
  let i = 0;
  let start = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '{') {
      const sel = text.slice(start, i).trim();
      let j = i + 1;
      let d = 1;
      while (j < text.length && d > 0) {
        if (text[j] === '{') d++;
        else if (text[j] === '}') d--;
        j++;
      }
      const body = text.slice(i + 1, j - 1);
      if (sel.startsWith('@media') || sel.startsWith('@supports') || sel.startsWith('@container')) {
        collect(body, out, depth + 1);
      } else if (re.test(sel)) {
        out.push({ sel, body });
      }
      i = j;
      start = j;
      continue;
    }
    i++;
  }
}

let printed = 0;
for (const f of files) {
  const text = fs.readFileSync(path.join(dir, f), 'utf8');
  const rules = [];
  collect(text, rules, 0);
  for (const r of rules) {
    if (printed >= maxRules) break;
    printed++;
    console.log(f + ' | ' + r.sel.replace(/\s+/g, ' ').slice(0, 200) + ' | ' + r.body.replace(/\s+/g, ' ').slice(0, declChars));
  }
  if (printed >= maxRules) break;
}
console.log('rules printed: ' + printed);
