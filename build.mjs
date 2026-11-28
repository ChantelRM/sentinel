import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = await build({
  entryPoints: ['src/main.tsx'],
  bundle: true, minify: true, format: 'iife', target: 'es2020', write: false,
  define: { 'process.env.NODE_ENV': '"production"', __API_URL__: JSON.stringify((process.env.SENTINEL_API_URL || '').replace(/\/+$/, '')) },
  jsx: 'automatic', legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
const css = readFileSync('src/styles.css', 'utf8');
const favSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="8" x2="0" y2="56" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#B9D6C2"/><stop offset="1" stop-color="#6FCB98"/></linearGradient><mask id="m"><path d="M44 18C40 8 20 8 20 21C20 33 44 31 44 43C44 56 24 56 20 46" stroke="#fff" stroke-width="10" stroke-linecap="round" fill="none"/><path d="M44 18C40 8 20 8 20 21C20 33 44 31 44 43C44 56 24 56 20 46" stroke="#000" stroke-width="3.6" stroke-linecap="round" fill="none"/></mask></defs><rect width="64" height="64" rx="14" fill="#171C20"/><rect width="64" height="64" fill="url(#g)" mask="url(#m)"/></svg>`;
const favicon = 'data:image/svg+xml,' + encodeURIComponent(favSvg);
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Sentinel Prototype</title>
<meta name="theme-color" content="#171C20">
<link rel="icon" href="${favicon}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>`;
writeFileSync('dist.html', html);
// Vercel serves the 'public' folder, so write a copy there as index.html.
mkdirSync('public', { recursive: true });
writeFileSync('public/index.html', html);
console.log('built', (html.length / 1024).toFixed(0) + ' KB');
