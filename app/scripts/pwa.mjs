import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'
import { unzlibSync, zlibSync } from 'fflate'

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
// CDN може перепакувати PNG. Вкладаємо обидві іконки в worker, зберігаючи
// вихідні дані пікселів і метадані. Стискаємо лише потік IDAT без перекодування.
function packPng(png) {
  const chunks = [], data = []
  if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw Error('PNG')
  for (let offset = 8; offset < png.length;) {
    const end = offset + 12 + png.readUInt32BE(offset)
    if (end > png.length || png.readUInt32BE(end - 4) !== crc32(png.subarray(offset + 4, end - 4)))
      throw Error('PNG CRC')
    if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
      if (!data.length) chunks.push(null)
      data.push(png.subarray(offset + 8, end - 4))
    } else chunks.push(png.subarray(offset, end))
    offset = end
  }
  const compressed = zlibSync(unzlibSync(Buffer.concat(data)), { level: 9 })
  const idat = Buffer.alloc(compressed.length + 12)
  idat.writeUInt32BE(compressed.length)
  idat.write('IDAT', 4)
  idat.set(compressed, 8)
  idat.writeUInt32BE(crc32(idat.subarray(4, -4)), idat.length - 4)
  return Buffer.concat([png.subarray(0, 8), ...chunks.map(chunk => chunk ?? idat)])
}
const files = { './': hash(html) }
for (const asset of ['manifest-0130.webmanifest', 'pwa-0130.js']) {
  files['./' + asset] = hash(await readFile(join(dir, asset)))
}
const icons = {}
for (const asset of ['icon-192-0130.png', 'icon-512-0130.png']) {
  const packed = packPng(await readFile(join(dir, asset)))
  files['./' + asset] = hash(packed)
  icons['./' + asset] = packed.toString('base64')
}
const template = await readFile('scripts/service-worker.js', 'utf8')
const suffix = hash(JSON.stringify(files) + template).slice(0, 16)
const worker = template
  .replace("'__VERSION__'", JSON.stringify(version + '-' + suffix))
  .replace("'__FILES__'", JSON.stringify(files, null, 2))
  .replace("'__ICONS__'", JSON.stringify(icons, null, 2))
await writeFile(join(dir, 'index.html'), html)
await writeFile(join(dir, 'sw.js'), worker)
console.log(version, files['./'], Buffer.byteLength(html), 'bytes')
