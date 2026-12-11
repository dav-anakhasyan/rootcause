import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { decodeXml, docxText, formatSize, pptxText } from './readNotesFile'

describe('docxText', () => {
  it('joins runs per paragraph and drops empty paragraphs', () => {
    const zip = zipSync({
      'word/document.xml': strToU8(
        '<w:document><w:body><w:p><w:r><w:t>Hello</w:t></w:r><w:r><w:t xml:space="preserve"> world &amp; more</w:t></w:r></w:p><w:p></w:p><w:p><w:r><w:t>Second</w:t></w:r></w:p></w:body></w:document>',
      ),
    })
    expect(docxText(zip)).toBe('Hello world & more\nSecond')
  })
})

describe('pptxText', () => {
  it('orders slides numerically and appends speaker notes without slide numbers', () => {
    const zip = zipSync({
      'ppt/slides/slide10.xml': strToU8('<p:sld><a:p><a:r><a:t>Ten</a:t></a:r></a:p></p:sld>'),
      'ppt/slides/slide2.xml': strToU8('<a:p><a:r><a:t>Two &lt;b&gt;</a:t></a:r></a:p><a:p><a:r><a:t>Line</a:t></a:r></a:p>'),
      'ppt/slides/slide1.xml': strToU8('<a:p><a:r><a:t>One</a:t></a:r></a:p>'),
      'ppt/notesSlides/notesSlide1.xml': strToU8('<a:p><a:r><a:t>Say this</a:t></a:r></a:p><a:p><a:r><a:t>1</a:t></a:r></a:p>'),
      'ppt/slides/_rels/slide1.xml.rels': strToU8('<Relationships/>'),
    })
    const result = pptxText(zip)
    expect(result.slides).toBe(3)
    expect(result.text).toBe('Slide 1\nOne\nSpeaker notes: Say this\n\nSlide 2\nTwo <b>\nLine\n\nSlide 10\nTen')
  })
})

describe('decodeXml', () => {
  it('decodes numeric entities and decodes &amp; last', () => {
    expect(decodeXml('&#65;&#x42;&amp;lt;')).toBe('AB&lt;')
  })
})

describe('formatSize', () => {
  it('uses KB under a million bytes and MB with one decimal above', () => {
    expect(formatSize(850_000)).toBe('850 KB')
    expect(formatSize(1_400_000)).toBe('1.4 MB')
  })
})
