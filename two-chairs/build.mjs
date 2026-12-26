// Copies site/ to dist/. The styles and scripts go in a folder named after their contents,
// so a phone never mixes files from two versions.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const at = p => path.join(path.dirname(fileURLToPath(import.meta.url)), p), code = fs.readdirSync(at('site')).filter(f => /\.(js|css)$/.test(f)).sort();
export const version = createHash('sha256').update(code.map(f => f + fs.readFileSync(at('site/' + f))).join('\0')).digest('hex').slice(0, 10), dir = `v-${version}`;
fs.rmSync(at('dist'), { recursive: true, force: true }); fs.mkdirSync(at('dist/' + dir), { recursive: true });
for (const f of ['img', 'fonts']) fs.cpSync(at('site/' + f), at('dist/' + f), { recursive: true });
for (const f of code) { let t = fs.readFileSync(at('site/' + f), 'utf8'); if (f.endsWith('.css')) t = t.replace(/url\((fonts|img)\//g, 'url(../$1/'); fs.writeFileSync(at(`dist/${dir}/${f}`), t); }
const html = fs.readFileSync(at('site/index.html'), 'utf8').replace('href="app.css"', `href="${dir}/app.css"`).replace('src="app.js"', `src="${dir}/app.js"`);
if (html.split(dir).length !== 3) throw Error('index.html no longer names app.css and app.js the way this expects');
fs.writeFileSync(at('dist/index.html'), html);
