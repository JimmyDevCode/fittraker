import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { defineConfig, type Plugin } from 'vite';

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(d => (d.isDirectory() ? listFiles(join(dir, d.name)) : [join(dir, d.name)]));

// Compila src/sw.ts a /sw.js (sin hash, para que el navegador lo encuentre siempre) e inyecta
// la lista de archivos del build, así la app funciona sin conexión desde la primera visita.
function serviceWorker(): Plugin {
  return {
    name: 'fittracker-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const publicFiles = listFiles('public').map(f => relative('public', f).split('\\').join('/'));
      const files = [...Object.keys(bundle), ...publicFiles].filter(f => !f.endsWith('.map')).sort();
      const hash = createHash('sha256');
      for (const out of Object.values(bundle)) hash.update(out.type === 'chunk' ? out.code : out.source);
      for (const f of publicFiles) hash.update(readFileSync(join('public', f)));
      const source = ts.transpileModule(readFileSync('src/sw.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
        .replace('__SHELL__', JSON.stringify(['./', ...files]))
        .replace('__CACHE_VERSION__', JSON.stringify(hash.digest('hex').slice(0, 10)));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    }
  };
}

export default defineConfig({
  plugins: [serviceWorker()],
  build: { target: 'es2023' },
  // Google solo acepta el login desde los orígenes autorizados (localhost:8080 en local).
  server: { port: 8080, strictPort: true },
  preview: { port: 8080, strictPort: true }
});
