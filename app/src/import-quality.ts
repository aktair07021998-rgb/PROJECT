// Спільні примітиви імпорту. Не вгадуємо кодування і не підміняємо символи.
export async function readTextFile(file: File): Promise<{text: string; uncertain: boolean}> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le'
    : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8'
  try {
    return { text: new TextDecoder(encoding, { fatal: true }).decode(bytes), uncertain: false }
  } catch {
    return { text: new TextDecoder(encoding).decode(bytes), uncertain: true }
  }
}
export function uncertainText(text: string) {
  return /[\uFFFD\u0000\uE000-\uF8FF]/u.test(text)
}

// Порівнюємо всі невідступні Unicode-символи з урахуванням кратності.
// Не засвідчує правильність читання PDF або порядку символів.
export function sameGlyphInventory(source: Iterable<string>, target: Iterable<string>): boolean {
  const count = new Map<string, number>()
  for (const fragment of source) for (const c of fragment) {
    if (!/\s/u.test(c)) count.set(c,(count.get(c)??0)+1)
  }
  for (const fragment of target) for (const c of fragment) {
    if (/\s/u.test(c)) continue
    const n=count.get(c)
    if (!n) return false
    if(n===1) count.delete(c)
    else count.set(c,n-1)
  }
  return count.size===0
}
