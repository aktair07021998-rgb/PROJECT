import { paragraphValues } from './paragraph-values'
import type { JSONContent } from '@tiptap/core'
import pdfMake from 'pdfmake/build/pdfmake'
import fonts from 'pdfmake/build/vfs_fonts'
pdfMake.addVirtualFileSystem(fonts)
type PdfItem = Record<string, unknown>
const color = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined
export function paperInk(bg?: string) {
  if (!bg) return '#202124'
  const [r,g,b] = [1,3,5].map(i=>{const s=parseInt(bg.slice(i,i+2),16)/255;return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4})
  return .2126*r+.7152*g+.0722*b > .179 ? '#000000' : '#ffffff'
}
function inline(nodes: JSONContent[]=[]): PdfItem[] {
  return nodes.map(n=>{
    if(n.type==='hardBreak')return {text:'\n'}
    const a=n.marks?.find(m=>m.type==='textStyle')?.attrs||{}
    const marks=new Set(n.marks?.map(m=>m.type))
    const bg=color(a.backgroundColor)
    const size=typeof a.fontSize==='string'?parseFloat(a.fontSize):14
    return {text:n.text||'',bold:marks.has('bold'),italics:marks.has('italic'),decoration:marks.has('underline')?'underline':undefined,fontSize:Number.isFinite(size)?Math.max(6,Math.min(96,size)):14,color:color(a.color)||paperInk(bg),background:bg}
  })
}
function block(n: JSONContent,inList=false): PdfItem {
  if(n.type==='bulletList'||n.type==='orderedList'){
    const items=(n.content||[]).map(item=>({stack:(item.content||[]).map(child=>block(child,true))}))
    return n.type==='bulletList'?{ul:items}:{ol:items,start:Number(n.attrs?.start)||1}
  }
  const p=paragraphValues(n.attrs)
  return {text:inline(n.content),lineHeight:p.lineHeight,leadingIndent:inList?0:p.indentFirst,alignment:['left','center','right','justify'].includes(n.attrs?.textAlign)?n.attrs?.textAlign:'left',margin:[inList?0:p.indentLeft,p.spaceBefore,inList?0:p.indentRight,p.spaceAfter]}
}
export function pdfBlob(content: JSONContent,title: string): Promise<Blob> {
  const definition={pageSize:'A4',pageMargins:[56.7,56.7,56.7,56.7],info:{title},defaultStyle:{font:'Roboto',fontSize:14,lineHeight:1.3},content:(content.content||[]).map(n=>block(n))}
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('PDF generation timeout')),30000)
    try {pdfMake.createPdf(definition).getBlob((blob:Blob)=>{clearTimeout(timer);resolve(blob)})}
    catch(e){clearTimeout(timer);reject(e)}
  })
}
