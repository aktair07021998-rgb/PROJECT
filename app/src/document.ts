import type { JSONContent } from '@tiptap/core'
import { pl } from './locale'

// TXT містить тільки текст; форматований документ експортується окремо.
export function plainDocument(text: string): JSONContent {
  return { type: 'doc', content: text.replace(/\r\n?/g, '\n').split('\n').map(line => ({
    type: 'paragraph',
    ...(line ? { content: [{ type: 'text', text: line }] } : {}),
  })) }
}

export function safeName(title: string, extension: string) {
  const name = title.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\.(txt|docx|pdf)$/i, '').slice(0, 100).replace(/[. ]+$/, '') || pl.fallbackName
  return name + '.' + extension
}

// Спільне правило контрасту для експорту DOCX/PDF, незалежне від рушіїв.
export function paperInk(bg?: string) {
  if (!bg) return '#202124'
  const [r,g,b] = [1,3,5].map(i=>{const s=parseInt(bg.slice(i,i+2),16)/255;return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4})
  return .2126*r+.7152*g+.0722*b > .179 ? '#000000' : '#ffffff'
}

export const pageSizes={A4:[210,297],A5:[148,210],LETTER:[215.9,279.4]} as const
export type PageSize=keyof typeof pageSizes
export type PageSettings={size:PageSize;top:number;right:number;bottom:number;left:number}
export const defaultPage=():PageSettings=>({size:'A4',top:20,right:20,bottom:20,left:20})
export const pageEdges=['top','right','bottom','left'] as const
export function parsePage(raw:unknown):PageSettings{
  if(raw===undefined)return defaultPage()
  if(!raw||typeof raw!=='object')throw new Error('Invalid page')
  const s=raw as Record<string,unknown>
  if(typeof s.size!=='string'||!Object.prototype.hasOwnProperty.call(pageSizes,s.size))throw new Error('Invalid page size')
  const out=defaultPage();out.size=s.size as PageSize
  for(const key of pageEdges){
    const value=s[key]
    if(typeof value!=='number'||!Number.isFinite(value)||value<5||value>40||Math.abs(value*10-Math.round(value*10))>1e-6)throw new Error('Invalid margin')
    out[key]=Math.round(value*10)/10
  }
  return out
}
export const mmToPt=(mm:number)=>mm*72/25.4
export const mmToTwip=(mm:number)=>Math.round(mm*1440/25.4)
export function samePage(a:PageSettings,b:PageSettings){return a.size===b.size&&pageEdges.every(k=>a[k]===b[k])}
