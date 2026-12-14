import { paperInk, defaultPage, mmToPt, pageSizes, type PageSettings } from './document'
import { paragraphValues } from './paragraph-values'
import type { JSONContent } from '@tiptap/core'
import pdfMake from 'pdfmake/build/pdfmake'
import fonts from 'pdfmake/build/vfs_fonts'
let fontsReady=false
type PdfItem = Record<string, unknown>
const color = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined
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
export function pdfBlob(content: JSONContent,title: string,page:PageSettings=defaultPage()): Promise<Blob> {
  const [width,height]=pageSizes[page.size]
  const definition={pageSize:{width:mmToPt(width),height:mmToPt(height)},pageMargins:[page.left,page.top,page.right,page.bottom].map(mmToPt),info:{title},defaultStyle:{font:'Roboto',fontSize:14,lineHeight:1.3},content:(content.content||[]).map(n=>block(n))}
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('PDF generation timeout')),30000)
    try {if(!fontsReady){pdfMake.addVirtualFileSystem(fonts);fontsReady=true};pdfMake.createPdf(definition).getBlob((blob:Blob)=>{clearTimeout(timer);resolve(blob)})}
    catch(e){clearTimeout(timer);reject(e)}
  })
}
