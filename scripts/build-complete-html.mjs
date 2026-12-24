import { build as esbuildBundle } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const distHtmlPath = path.join(distDir, 'index.html');
const outPath = path.join(rootDir, 'public', 'trade-lens-complete.html');

if (!fs.existsSync(distHtmlPath)) {
  console.error('Missing dist/index.html. Run "npm run build" first.');
  process.exit(1);
}

let html = fs.readFileSync(distHtmlPath, 'utf8');

// Remove HTML comments, modulepreload hints (we inline everything), and whitespace/newlines between tags
html = html
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>/gi, '')
  .replace(/>\s+</g, '><')
  .replace(/\r?\n+/g, '')
  .trim();

// Inline external stylesheets built into dist/assets/
html = html.replace(/<link\b([^>]*?)href=["']([^"']+\.css(?:\?[^"']*)?)["']([^>]*?)>/gi, (full, pre, href, post) => {
  const attrs = `${pre} ${post}`;
  if (!/rel=["']stylesheet["']/i.test(attrs)) return full;
  const relPath = href.replace(/^\//, '').split('?')[0];
  const filePath = path.join(distDir, relPath);
  if (!fs.existsSync(filePath)) return full;
  const css = fs.readFileSync(filePath, 'utf8').replace(/<\/style/gi, '<\\/style').replace(/\r?\n+/g, '').trim();
  return `<style>${css}</style>`;
});

// Bundle and inline module scripts (entry + all vendor chunks) into one single-line script
const scriptMatches = [...html.matchAll(/<script\b[^>]*?src=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*?>\s*<\/script>/gi)];
for (const match of scriptMatches) {
  const full = match[0];
  const src = match[1];
  const relPath = src.replace(/^\//, '').split('?')[0];
  const filePath = path.join(distDir, relPath);
  if (!fs.existsSync(filePath)) continue;

  const bundled = await esbuildBundle({
    entryPoints: [filePath],
    bundle: true,
    write: false,
    format: 'esm',
    minify: true,
    legalComments: 'none',
    target: 'es2020',
    supported: { 'template-literal': false },
    logLevel: 'silent'
  });

  const js = bundled.outputFiles[0].text
    .replace(/<\/script/gi, '<\\/script')
    .replace(/\r?\n+/g, '')
    .trim();
  html = html.replace(full, `<script type="module">${js}</script>`);
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');
if (fs.existsSync(distDir)) {
  fs.writeFileSync(path.join(distDir, 'trade-lens-complete.html'), html, 'utf8');
}
console.log(`Generated complete A-to-Z single-line HTML bundle: ${outPath} (${html.length} bytes, newlines: ${(html.match(/\n/g) || []).length})`);
