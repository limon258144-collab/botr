import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {transform as esbuildTransform} from 'esbuild';
import fs from 'fs';
import JavaScriptObfuscator from 'javascript-obfuscator';
import path from 'path';
import {defineConfig} from 'vite';

function collapseHtmlToSingleLine(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .replace(/\r?\n+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'protect-single-line-bundle',
        apply: 'build',
        transformIndexHtml: {
          order: 'post',
          handler(html: string): string {
            return collapseHtmlToSingleLine(html);
          },
        },
        async closeBundle(error?: Error): Promise<void> {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const assetsDir = path.join(distDir, 'assets');
          if (!fs.existsSync(assetsDir)) {
            return;
          }
          const files = fs.readdirSync(assetsDir);
          for (const file of files) {
            const fullPath = path.join(assetsDir, file);
            if (file.endsWith('.map')) {
              fs.unlinkSync(fullPath);
              continue;
            }
            if (file.endsWith('.css')) {
              const rawCss = fs.readFileSync(fullPath, 'utf8');
              const minCss = await esbuildTransform(rawCss, {
                loader: 'css',
                minify: true,
                legalComments: 'none',
              });
              fs.writeFileSync(fullPath, minCss.code.trim(), 'utf8');
              continue;
            }
            if (file.endsWith('.js')) {
              const rawJs = fs.readFileSync(fullPath, 'utf8');
              const isVendor = file.startsWith('vendor-');
              if (isVendor) {
                const minJs = await esbuildTransform(rawJs, {
                  loader: 'js',
                  format: 'esm',
                  minify: true,
                  legalComments: 'none',
                  target: 'es2020',
                  supported: { 'template-literal': false },
                });
                fs.writeFileSync(fullPath, minJs.code.trim(), 'utf8');
              } else {
                const obf = JavaScriptObfuscator.obfuscate(rawJs, {
                  compact: true,
                  controlFlowFlattening: false,
                  deadCodeInjection: false,
                  debugProtection: false,
                  disableConsoleOutput: false,
                  identifierNamesGenerator: 'hexadecimal',
                  log: false,
                  numbersToExpressions: true,
                  renameGlobals: false,
                  selfDefending: false,
                  simplify: true,
                  sourceType: 'module',
                  splitStrings: true,
                  splitStringsChunkLength: 10,
                  stringArray: true,
                  stringArrayCallsTransform: true,
                  stringArrayCallsTransformThreshold: 0.75,
                  stringArrayEncoding: ['base64'],
                  stringArrayIndexShift: true,
                  stringArrayRotate: true,
                  stringArrayShuffle: true,
                  stringArrayWrappersCount: 1,
                  stringArrayWrappersChainedCalls: false,
                  stringArrayWrappersType: 'function',
                  transformObjectKeys: false,
                  unicodeEscapeSequence: false,
                });
                const minObf = await esbuildTransform(obf.getObfuscatedCode(), {
                  loader: 'js',
                  format: 'esm',
                  minify: true,
                  legalComments: 'none',
                  target: 'es2020',
                  supported: { 'template-literal': false },
                });
                fs.writeFileSync(fullPath, minObf.code.trim(), 'utf8');
              }
            }
          }
          const distHtmlPath = path.join(distDir, 'index.html');
          if (fs.existsSync(distHtmlPath)) {
            const rawHtml = fs.readFileSync(distHtmlPath, 'utf8');
            fs.writeFileSync(distHtmlPath, collapseHtmlToSingleLine(rawHtml), 'utf8');
          }
        },
      },
    ],
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules')) {
              if (id.includes('firebase')) return 'vendor-firebase';
              if (id.includes('@google/genai')) return 'vendor-genai';
              if (id.includes('lucide-react') || id.includes('motion')) return 'vendor-ui';
              return 'vendor-core';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
