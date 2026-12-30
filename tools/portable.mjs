import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

// Inline Vite's single entry and stylesheet so the bench opens from disk.
await build({ build: { modulePreload: false } });
const asset = path => readFileSync('dist/' + path, 'utf8');
const html = asset('index.html')
  .replace(/<link[^>]*fonts\.googleapis\.com[^>]*>/g, '')
  .replace(/<script [^>]*src="([^"]+)"[^>]*><\/script>/, (_, path) =>
    '<script type="module">' + asset(path).replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, path) =>
    '<style>' + asset(path) + '</style>');
writeFileSync('Powder Works.html', html);
