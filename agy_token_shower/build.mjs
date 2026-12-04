import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const templatePath = path.join(__dirname, 'src', 'template.html');
const entryPath = path.join(__dirname, 'src', 'app.js');
const distDir = path.join(__dirname, 'dist');
const outHtmlPath = path.join(distDir, 'app.html');

fs.mkdirSync(distDir, { recursive: true });

const result = await esbuild.build({
  entryPoints: [entryPath],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
});

const bundledJs = result.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
const template = fs.readFileSync(templatePath, 'utf8');
const finalHtml = template.replace(
  '<!--APP_SCRIPT-->',
  () => `<script>\n${bundledJs}\n</script>`,
);

fs.writeFileSync(outHtmlPath, finalHtml, 'utf8');
console.log(`Built ${outHtmlPath} (${Buffer.byteLength(finalHtml, 'utf8')} bytes)`);
