export type Format = 'docx' | 'txt' | 'pdf' | 'md'
type FileHandle = {
  createWritable(): Promise<{
    write(blob: Blob): Promise<void>
    close(): Promise<void>
    abort(): Promise<void>
  }>
}
type Picker = (options: {
  suggestedName: string
  types: { description: string; accept: Record<string, string[]> }[]
  excludeAcceptAllOption: boolean
}) => Promise<FileHandle>
const mime = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  md: 'text/markdown',
  pdf: 'application/pdf',
}
const canceled = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'
const blocked = (e: unknown) =>
  e instanceof DOMException && ['SecurityError', 'NotSupportedError'].includes(e.name)

export async function saveFile(
  filename: string,
  type: Format,
  make: () => Promise<Blob>,
  offer: (blob: Blob, filename: string) => void,
) {
  const picker = (window as Window & { showSaveFilePicker?: Picker }).showSaveFilePicker
  let handle: FileHandle | undefined
  // Системний діалог викликаємо до асинхронного пакування, поки діє жест користувача.
  if (picker && window.top === window) {
    try {
      handle = await picker.call(window, {
        suggestedName: filename,
        types: [{ description: type.toUpperCase(), accept: { [mime[type]]: ['.' + type] } }],
        excludeAcceptAllOption: true,
      })
    } catch (e) {
      if (canceled(e)) return 'canceled'
      if (!blocked(e)) throw e
    }
  }
  const blob = await make()
  if (handle) {
    const writer = await handle.createWritable()
    try {
      await writer.write(blob)
      await writer.close()
    } catch (e) {
      try {
        await writer.abort()
      } catch {}
      throw e
    }
    return 'saved'
  }
  // Не запускаємо приховане завантаження після асинхронного пакування.
  // Залишаємо видиму кнопку, щоб завантаження було окремим жестом.
  offer(blob, filename)
  return 'ready'
}

export { canceled }
