// Bundles hm into one ESM file (all dependencies inlined) so `npx rango-app`
// downloads a single small package and never runs TypeScript from node_modules.
import { build } from 'esbuild';
import { cpSync, rmSync, mkdirSync, chmodSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/hm.ts'],
  outfile: 'dist/hm.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'linked',
  // CommonJS dependencies (node-forge via selfsigned) call require(): give ESM one.
  banner: { js: "import { createRequire as __hmCreateRequire } from 'node:module';\nconst require = __hmCreateRequire(import.meta.url);" },
  logLevel: 'warning',
});
cpSync('src/ui', 'dist/ui', { recursive: true });
// Terminal renderer, served locally (CSP allows only same-origin scripts).
mkdirSync('dist/ui/vendor', { recursive: true });
cpSync('node_modules/@xterm/xterm/lib/xterm.js', 'dist/ui/vendor/xterm.js');
cpSync('node_modules/@xterm/xterm/css/xterm.css', 'dist/ui/vendor/xterm.css');
cpSync('node_modules/@xterm/addon-fit/lib/addon-fit.js', 'dist/ui/vendor/addon-fit.js');
chmodSync('bin/hm', 0o755);
// The commit this build comes from: the app offers "Update" when the checkout moves past it.
let commit = null;
try { if (existsSync('.git')) commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a checkout */ }
writeFileSync('dist/build.json', JSON.stringify({ commit, builtAt: new Date().toISOString() }) + '\n');
console.log('built dist/hm.js and dist/ui');
