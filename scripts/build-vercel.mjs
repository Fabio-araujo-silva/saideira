// Monta .vercel/output (Build Output API v3): o app web estático + a API
// numa função Node só, empacotada com esbuild (o monorepo é TypeScript puro).
// Uso: npm run build:vercel  →  npx vercel deploy --prebuilt --prod
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const saida = join(raiz, '.vercel', 'output');
const funcao = join(saida, 'functions', 'api.func');

rmSync(saida, { recursive: true, force: true });
mkdirSync(funcao, { recursive: true });

// 1. app web
execSync('npm run build --workspace @saideira/web', { cwd: raiz, stdio: 'inherit' });
cpSync(join(raiz, 'packages', 'web', 'dist'), join(saida, 'static'), {
  recursive: true,
  filter: (origem) => !origem.endsWith('.map'),
});

// 2. API numa função
await build({
  entryPoints: [join(raiz, 'packages', 'api', 'src', 'vercel.ts')],
  outfile: join(funcao, 'index.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // pg-native é opcional no pg; o PGlite só é usado sem DATABASE_URL
  external: ['pg-native', '@electric-sql/pglite', 'drizzle-orm/pglite', 'drizzle-orm/pglite/migrator'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
cpSync(join(raiz, 'packages', 'api', 'migracoes'), join(funcao, 'migracoes'), { recursive: true });
writeFileSync(
  join(funcao, '.vc-config.json'),
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 60 }, null, 2),
);

// 3. rotas: /api/* vai pra função; o resto é o app (SPA)
writeFileSync(
  join(saida, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/assets/(.*)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
        { src: '^/api(/.*)?$', dest: '/api' },
        { handle: 'filesystem' },
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);
console.log('pronto:', saida);
