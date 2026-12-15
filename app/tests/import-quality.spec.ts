import { test, expect } from '@playwright/test'
import { reconstructPdfPage, pdfDocument, type Fragment } from '../src/pdf-structure'
import { importMarkdown } from '../src/markdown'
import { readTextFile } from '../src/import-quality'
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
