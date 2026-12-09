import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');

fs.rmSync(path.join(pkgRoot, 'dist'), { recursive: true, force: true });

await build({
  entryPoints: [path.join(pkgRoot, 'src/index.ts')],
  outfile: path.join(pkgRoot, 'dist/index.js'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  // Bundle @otp-radar/core directly into the CLI so `npx -y otp-router-mcp`
  // needs zero unpublished workspace dependencies, while keeping public npm deps external.
  external: ['@modelcontextprotocol/sdk', '@modelcontextprotocol/sdk/*', 'zod'],
  sourcemap: true,
  minify: false,
});

// Ensure executable permission bit for Unix/macOS npx consumers
try {
  fs.chmodSync(path.join(pkgRoot, 'dist/index.js'), 0o755);
} catch {
  // Ignore on Windows
}

console.log('[otp-router-mcp] Bundled standalone CLI to dist/index.js');
