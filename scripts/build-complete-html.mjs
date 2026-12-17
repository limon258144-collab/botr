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

// Inline external stylesheets built into dist/assets/
html = html.replace(/<link\b([^>]*?)href=["']([^"']+\.css(?:\?[^"']*)?)["']([^>]*?)>/gi, (full, pre, href, post) => {
  const attrs = `${pre} ${post}`;
  if (!/rel=["']stylesheet["']/i.test(attrs)) return full;
  const relPath = href.replace(/^\//, '').split('?')[0];
  const filePath = path.join(distDir, relPath);
  if (!fs.existsSync(filePath)) return full;
  const css = fs.readFileSync(filePath, 'utf8').replace(/<\/style/gi, '<\\/style');
  return `<style>\n${css}\n</style>`;
});

// Inline module scripts built into dist/assets/
html = html.replace(/<script\b([^>]*?)src=["']([^"']+\.js(?:\?[^"']*)?)["']([^>]*?)>\s*<\/script>/gi, (full, _pre, src) => {
  const relPath = src.replace(/^\//, '').split('?')[0];
  const filePath = path.join(distDir, relPath);
  if (!fs.existsSync(filePath)) return full;
  const js = fs.readFileSync(filePath, 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">\n${js}\n</script>`;
});

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Generated complete A-to-Z HTML bundle: ${outPath} (${html.length} bytes)`);
