import './export-roundtrip'
import { test, expect } from '@playwright/test'
import { reconstructPdfPage, pdfDocument, pdfPageBlocks, type Fragment } from '../src/pdf-structure'
import { importMarkdown } from '../src/markdown'
import { readTextFile, sameGlyphInventory } from '../src/import-quality'
const piece=(str:string,x:number,y:number,width:number,hasEOL=false):Fragment=>({str,transform:[12,0,0,12,x,y],width,height:12,dir:'ltr',hasEOL})
test('PDF: геометрія, розділові знаки, порядок рядків і абзаци',()=>{
  const result=reconstructPdfPage([piece('Другий рядок',50,686,80),piece('Привіт',50,700,34),piece(',',84,700,3),piece('світе!',90,700,34),piece('Żółć § — †',50,652,70)])
  expect(result.paragraphs).toEqual(['Привіт, світе!\nДругий рядок','Żółć § — †'])
  expect(result.uncertain).toBe(false)
  expect(pdfDocument(result.paragraphs).content?.[0].content?.[1].type).toBe('hardBreak')
})
test('PDF: неоднозначні колонки не переставляються мовчки',()=>{
  const result=reconstructPdfPage([piece('A',20,700,10),piece('B',20,680,10,true),piece('C',300,700,10)])
  expect(result.uncertain).toBe(true)
  expect(result.paragraphs.join('')).toContain('A B\nC')
})
test('PDF: невідомий символ зберігається з попередженням',()=>{
  const result=reconstructPdfPage([piece('A�†',50,700,30)])
  expect(result.paragraphs).toEqual(['A�†'])
  expect(result.uncertain).toBe(true)
})
test('TXT: UTF-8 і UTF-16 BOM без втрати знаків',async()=>{
  const s='Żółć Україна § †'
  const b=Buffer.concat([Buffer.from([255,254]),Buffer.from(s,'utf16le')])
  expect(await readTextFile(new File([b],'a.txt'))).toEqual({text:s,uncertain:false})
  expect(await readTextFile(new File([Buffer.from(s)],'a.txt'))).toEqual({text:s,uncertain:false})
  expect((await readTextFile(new File([new Uint8Array([0xff])],'bad.txt'))).uncertain).toBe(true)
})
test('Markdown: визначення посилань не губляться',()=>{
  const s='[Ref][a]\n\n[a]: https://example.com\n'
  const result=importMarkdown(s)
  expect(result.limited).toBe(true)
  expect(result.content.content?.map(p=>p.content?.[0]?.text??'').join('\n')).toBe(s)
})

test('PDF: розмір заголовка і звичайного тексту збережено',()=>{
  const header={...piece('Заголовок',50,720,105),height:22,transform:[22,0,0,22,50,720]}
  const result=reconstructPdfPage([header,piece('Żółć § †',50,690,65)])
  const blocks=pdfPageBlocks(result)
  expect(blocks).toHaveLength(2)
  expect(blocks[0].content?.[0].marks?.[0].attrs?.fontSize).toBe('22pt')
  expect(blocks[1].content?.[0].marks?.[0].attrs?.fontSize).toBe('12pt')
  expect(result.paragraphs).toEqual(['Заголовок','Żółć § †'])
})
test('Контроль символів враховує повтори, діакритику та Unicode',()=>{
  expect(sameGlyphInventory(['§ §','ą','†','𐐷'],['ą §','† § 𐐷'])).toBe(true)
  expect(sameGlyphInventory(['§ §','ą','†'],['§ ą †'])).toBe(false)
  expect(sameGlyphInventory(['ą'],['a'])).toBe(false)
  expect(sameGlyphInventory(['†'],['† †'])).toBe(false)
})
test('PDF: не вгадуємо розмір за межами редактора',()=>{
  const tiny={...piece('†',50,700,4),height:4,transform:[4,0,0,4,50,700]}
  const result=reconstructPdfPage([tiny])
  expect(result.uncertain).toBe(true)
  expect(pdfPageBlocks(result)[0].content?.[0].text).toBe('†')
  expect(pdfPageBlocks(result)[0].content?.[0].marks).toBeUndefined()
})
