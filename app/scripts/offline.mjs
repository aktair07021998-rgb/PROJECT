import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const dir = 'dist'
let html = await readFile(join(dir, 'index.html'), 'utf8')
const script = html.match(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/)
const css = html.match(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/)
if (!script || !css) throw new Error('Відсутні ресурси збірки')
const jsText = await readFile(join(dir, script[1].replace(/^\//, '')), 'utf8')
const cssText = await readFile(join(dir, css[1].replace(/^\//, '')), 'utf8')
html = html.replace(
  script[0],
  () => '<script type="module">\n' + jsText.replace(/<\/script/gi, '<\\/script') + '\n</script>',
)
html = html.replace(css[0], () => '<style>\n' + cssText + '\n</style>')
await writeFile(join(dir, `Editor-Prototype-${version}.html`), html)
