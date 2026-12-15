import { readFileSync as read, writeFileSync as write, readdirSync } from 'node:fs';
import { zipSync } from 'fflate';
import { build } from 'vite';

// Build into one self-contained document. No CDN, server or installation is required
// when using the downloaded demo, even if the venue has no network.
await build({
  base: './',
  build: {
    assetsInlineLimit: 100000,
    chunkSizeWarningLimit: 700,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const html = read('dist/index.html', 'utf8');
const files = readdirSync('dist/assets');
function asset(extension) {
  const matches = files.filter((f) => f.endsWith(extension));
  if (matches.length !== 1) throw Error('Expected one ' + extension + ' asset');
  return read('dist/assets/' + matches[0], 'utf8');
}
const licenses = ['three', 'geotiff', 'lucide', '@fontsource-variable/inter', '@fontsource-variable/manrope']
  .map((pkg) => pkg + '\n' + read('node_modules/' + pkg + '/LICENSE', 'utf8'))
  .join('\n\n');
const offline = html
  .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + asset('.css') + '</style>')
  .replace(
    /<script type="module"[^>]+><\/script>/,
    () => '<script type="module">' + asset('.js').replaceAll('</script', '<\\/script') + '</script>',
  )
  .replace('</body>', () => '<!-- Third-party notices\n' + licenses.replaceAll('--', '—') + ' -->\n</body>');
if (/(?:src|href)="\.\/assets/.test(offline) || !offline.includes('data:font/woff2'))
  throw Error('Missing embedded asset');
write('dist/GeoFold.html', offline);
const sources = [
  'index.html',
  'package.json',
  'package-lock.json',
  'package-demo.mjs',
  'vite.config.js',
  'README.md',
  '.gitignore',
  ...['src', 'api', 'test'].flatMap((dir) => readdirSync(dir).map((file) => dir + '/' + file)),
];
write(
  'dist/GeoFold-source.zip',
  zipSync(Object.fromEntries(sources.map((file) => ['geofold/' + file, read(file)]))),
);
console.log('Ready in dist/ — GeoFold.html and GeoFold-source.zip');
