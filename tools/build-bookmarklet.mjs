// Builds docs/bookmarklet.txt (a javascript: URL) from docs/grab.js.
import { minify } from 'terser';
import { readFileSync, writeFileSync } from 'node:fs';
const { code } = await minify(readFileSync('docs/grab.js', 'utf8'), { compress: true, mangle: true });
writeFileSync('docs/bookmarklet.txt', 'javascript:' + encodeURIComponent(code).replace(/%20/g, ' ') + '\n');
console.log('bookmarklet length', code.length);
