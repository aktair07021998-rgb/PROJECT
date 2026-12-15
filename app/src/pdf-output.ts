export type PdfStream = {
  on(event: 'data', listener: (chunk: Uint8Array) => void): void
  on(event: 'error' | 'end', listener: () => void): void
  end(): void
  destroy?(): void
}

export class PdfError extends Error {
  constructor(stage: 'FONT' | 'LAYOUT' | 'STREAM' | 'BLOB' | 'TIMEOUT') {
    super('PDF-' + stage)
  }
}

export function registerFonts(fonts: Record<string, string>, register: (vfs: Record<string, string>) => void) {
  const required = ['Regular', 'Medium', 'Italic', 'MediumItalic']
  if (required.some(style => !fonts['Roboto-' + style + '.ttf']?.trim())) throw new PdfError('FONT')
  try {
    register(fonts)
  } catch {
    throw new PdfError('FONT')
  }
}

// У pdfmake 0.2.20 getBlob не повертає внутрішній Promise і не має callback
// для помилки. Для локальних шрифтів getStream() без callback дає змогу
// перехопити помилки верстки синхронно, а помилки потоку — через error.
export function collectPdf(open: () => PdfStream, timeoutMs = 30000): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const parts: BlobPart[] = []
    let stream: PdfStream | undefined
    let done = false
    const timer = setTimeout(() => fail(new PdfError('TIMEOUT')), timeoutMs)
    function fail(error: PdfError) {
      if (done) return
      done = true
      clearTimeout(timer)
      parts.length = 0
      reject(error)
      try { stream?.destroy?.() } catch {}
    }
    try {
      stream = open()
    } catch (error) {
      fail(error instanceof PdfError ? error : new PdfError('LAYOUT'))
      return
    }
    try {
      stream.on('error', () => fail(new PdfError('STREAM')))
      stream.on('data', chunk => {
        if (done) return
        try {
          parts.push(new Uint8Array(chunk))
        } catch {
          fail(new PdfError('STREAM'))
        }
      })
      stream.on('end', async () => {
        if (done) return
        try {
          const blob = new Blob(parts, { type: 'application/pdf' })
          parts.length = 0
          if (await blob.slice(0, 5).text() !== '%PDF-' || !(await blob.slice(-32).text()).trimEnd().endsWith('%%EOF'))
            throw new PdfError('BLOB')
          if (done) return
          done = true
          clearTimeout(timer)
          resolve(blob)
        } catch {
          fail(new PdfError('BLOB'))
        }
      })
      stream.end()
    } catch {
      fail(new PdfError('STREAM'))
    }
  })
}
