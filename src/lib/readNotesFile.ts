import { strFromU8, unzipSync } from 'fflate'

export const MAX_ATTACHMENT_BYTES = 3_000_000
const MAX_OFFICE_BYTES = 25_000_000

export const ACCEPT = '.pdf,.docx,.pptx,.txt,.md,.markdown,.tex,.csv,.png,.jpg,.jpeg,.webp'

export type Attachment = { name: string; mimeType: string; data: string; size: number }
export type ReadResult = { kind: 'text'; text: string; label: string } | { kind: 'attachment'; attachment: Attachment }

const MEDIA: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
const TEXT = new Set(['txt', 'md', 'markdown', 'tex', 'csv'])
const LEGACY = new Set(['doc', 'ppt', 'key', 'pages', 'odt', 'odp', 'rtf'])

export function formatSize(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}

export function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(x[0-9a-fA-F]+|\d+);/g, (_, n: string) =>
      String.fromCodePoint(n[0] === 'x' ? parseInt(n.slice(1), 16) : parseInt(n, 10)),
    )
    .replace(/&amp;/g, '&')
}

export function docxText(zip: Uint8Array): string {
  const files = unzipSync(zip, { filter: (f) => f.name === 'word/document.xml' })
  const xml = files['word/document.xml']
  if (!xml) return ''
  return strFromU8(xml)
    .split('</w:p>')
    .map((piece) => decodeXml([...piece.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('')))
    .filter((p) => p.trim() !== '')
    .join('\n')
}

function xmlParagraphs(xml: string): string[] {
  return xml
    .split('</a:p>')
    .map((piece) => decodeXml([...piece.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join('')))
    .filter((p) => p.trim() !== '')
}

export function pptxText(zip: Uint8Array): { text: string; slides: number } {
  const files = unzipSync(zip, { filter: (f) => /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(f.name) })
  const slideNumbers = Object.keys(files)
    .map((name) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(name))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b)

  const blocks: string[] = []
  for (const n of slideNumbers) {
    const paragraphs = xmlParagraphs(strFromU8(files[`ppt/slides/slide${n}.xml`]))
    const notesFile = files[`ppt/notesSlides/notesSlide${n}.xml`]
    const notes = notesFile ? xmlParagraphs(strFromU8(notesFile)).filter((p) => !/^\d+$/.test(p.trim())) : []
    if (paragraphs.length === 0 && notes.length === 0) continue
    let block = `Slide ${n}\n${paragraphs.join('\n')}`
    if (notes.length > 0) block += `\nSpeaker notes: ${notes.join(' ')}`
    blocks.push(block)
  }
  return { text: blocks.join('\n\n'), slides: blocks.length }
}

export function ext(name: string): string {
  const i = name.lastIndexOf('.')
  return i < 0 ? '' : name.slice(i + 1).toLowerCase()
}

export async function readNotesFile(file: File): Promise<ReadResult> {
  const e = ext(file.name)

  if (Object.hasOwn(MEDIA, e)) {
    if (file.size > MAX_ATTACHMENT_BYTES)
      throw new Error(
        `${file.name} is ${formatSize(file.size)}. PDFs and photos can be up to 3 MB: export only the chapter you need.`,
      )
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const url = String(reader.result)
        resolve(url.slice(url.indexOf(',') + 1))
      }
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    return { kind: 'attachment', attachment: { name: file.name, mimeType: MEDIA[e], data, size: file.size } }
  }

  if (e === 'docx' || e === 'pptx') {
    if (file.size > MAX_OFFICE_BYTES)
      throw new Error(`${file.name} is too large to read here. Export the part you need as PDF.`)
    const bytes = new Uint8Array(await file.arrayBuffer())
    let text: string
    let label: string
    try {
      if (e === 'docx') {
        text = docxText(bytes)
        label = `Read the text of ${file.name}`
      } else {
        const result = pptxText(bytes)
        text = result.text
        label = `Read ${result.slides} slide${result.slides === 1 ? '' : 's'} from ${file.name}`
      }
    } catch {
      throw new Error(`${file.name} could not be opened. Save it again or export it as PDF.`)
    }
    if (text.trim() === '')
      throw new Error(`No text found in ${file.name}. If the slides are pictures, export them as PDF and upload that.`)
    return { kind: 'text', text, label }
  }

  if (TEXT.has(e)) {
    const text = await file.text()
    if (text.trim() === '') throw new Error(`${file.name} is empty.`)
    return { kind: 'text', text, label: `Read ${file.name}` }
  }

  if (LEGACY.has(e)) throw new Error(`.${e} files can't be read here. Save it as PDF, .docx or .pptx and upload that.`)

  if (e === 'heic' || e === 'heif')
    throw new Error(`iPhone photos (.heic) can't be read here. Take a screenshot of the photo, or export it as JPEG, and upload that.`)

  throw new Error('This file type is not supported. Upload a PDF, Word (.docx), PowerPoint (.pptx), a text file, or a photo of your notes.')
}
