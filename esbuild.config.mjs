import { build, context } from 'esbuild';

const watch = process.argv.includes('--watch');
const options = {
  entryPoints: ['src/main.ts'],
  outfile: 'main.js',
  external: ['obsidian'],
  format: 'cjs',
  platform: 'browser',
  target: 'es2020',
  bundle: true,
  sourcemap: watch ? 'inline' : false,
  minify: !watch,
  logLevel: 'info',
};
if (watch) await (await context(options)).watch();
else await build(options);
