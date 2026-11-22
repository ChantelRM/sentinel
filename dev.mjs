// Tiny dev server with no extra dependencies: rebuilds dist.html when files in src/ change and serves it.
import { createServer } from 'node:http';
import { readFileSync, watch } from 'node:fs';
import { spawnSync } from 'node:child_process';

const PORT = Number(process.env.PORT) || 5173;
const rebuild = () => {
  const r = spawnSync(process.execPath, ['build.mjs'], { stdio: 'inherit' });
  if (r.status !== 0) console.error('Build failed. Fix the error above and save again.');
};
rebuild();

let timer;
watch('src', { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(rebuild, 150); });

createServer((_req, res) => {
  try {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(readFileSync('dist.html'));
  } catch {
    res.writeHead(500); res.end('dist.html is not built yet.');
  }
}).listen(PORT, () => console.log(`Sentinel running at http://localhost:${PORT} (refresh the page after saving a file)`));
