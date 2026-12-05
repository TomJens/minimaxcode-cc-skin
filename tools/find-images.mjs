// Usage: node find-images.mjs <file...>
import fs from 'node:fs';

const needles = ['"image"', '"image_url"', 'data:image', '"base64"', '"mediaType"', '"mimeType"', '"filePath"', '"file_path"', '/mavis/api/', '"attachment"', '"attachments"', 'imagePath', '"image_path"', '"screenshot"'];

for (const file of process.argv.slice(2)) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    console.log(file + ' :: READ ERROR ' + e.message);
    continue;
  }
  const lines = text.split('\n');
  let hitsTotal = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const hits = [];
    let firstIdx = -1;
    for (const n of needles) {
      const idx = line.indexOf(n);
      if (idx !== -1) {
        hits.push(n);
        if (firstIdx === -1 || idx < firstIdx) firstIdx = idx;
      }
    }
    if (!hits.length) continue;
    hitsTotal++;
    if (hitsTotal > 25) continue;
    const from = Math.max(0, firstIdx - 120);
    console.log(file.split('\\').pop() + ':' + (i + 1) + ' len=' + line.length + ' [' + hits.join(',') + '] :: ' + line.slice(from, from + 320).replace(/\s+/g, ' '));
  }
  console.log(file.split('\\').pop() + ' => lines with image-ish markers: ' + hitsTotal + ' / ' + lines.length);
}
