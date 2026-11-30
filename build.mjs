import {buildSync} from 'esbuild';
import fs from 'fs';
const r = buildSync({entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', target: 'chrome90', write: false});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = fs.readFileSync('src/template.html', 'utf8').replace('/*APP*/', () => '{' + js + '}').replace('__BUILD__', Date.now().toString(36));
fs.writeFileSync('index.html', html);
console.log('built', (html.length / 1024).toFixed(0) + ' KB');
