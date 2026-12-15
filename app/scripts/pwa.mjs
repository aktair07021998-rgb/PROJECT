import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const dir = '../mobile-print'
const standalone = await readFile('dist/Editor-Prototype-' + version + '.html', 'utf8')
const head = `<meta name="application-version" content="${version}">
  <link rel="manifest" href="./manifest-0130.webmanifest">
  <link rel="apple-touch-icon" href="./icon-192-0130.png">
  <link rel="icon" type="image/png" href="./icon-192-0130.png">
  <meta name="theme-color" content="#17191c">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="default">
  <meta name="apple-mobile-web-app-title" content="Edytor">
  <script defer src="./pwa-0130.js"></script>`
if (!standalone.includes('<title>') || !standalone.includes(version))
  throw new Error('Відсутня поточна версія')
const html = standalone.replace('<title>', () => head + '\n  <title>')
const hash = (data) => createHash('sha256').update(data).digest('hex')
const files = { './': hash(html) }
for (const asset of [
  'manifest-0130.webmanifest',
  'pwa-0130.js',
  'icon-192-0130.png',
  'icon-512-0130.png',
]) {
  files['./' + asset] = hash(await readFile(join(dir, asset)))
}
const template = await readFile('scripts/service-worker.js', 'utf8')
const suffix = hash(JSON.stringify(files) + template).slice(0, 16)
const worker = template
  .replace("'__VERSION__'", JSON.stringify(version + '-' + suffix))
  .replace("'__FILES__'", JSON.stringify(files, null, 2))
await writeFile(join(dir, 'index.html'), html)
await writeFile(join(dir, 'sw.js'), worker)
console.log(version, files['./'], Buffer.byteLength(html), 'bytes')
