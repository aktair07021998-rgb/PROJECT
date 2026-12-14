import type {Editor} from '@tiptap/core'
import {pl} from './locale'
import {paragraphKeys,paragraphDefaults,paragraphNumber,isIndent,type ParagraphKey,type ParagraphValues} from './paragraph-values'
import {applyParagraph,currentParagraph} from './paragraph'
const field=(key:ParagraphKey)=>`<label>${pl.paragraphLabels[key]}<input id="para-${key}" inputmode="decimal" maxlength="6" autocomplete="off"></label>`
export function paragraphMarkup(){
 return `<dialog id="paragraphDialog" aria-labelledby="paragraphTitle"><form id="paragraphForm"><h2 id="paragraphTitle">${pl.paragraphTitle}</h2><p class="paragraph-note">${pl.paragraphHint}</p><div class="paragraph-fields">${paragraphKeys.map(field).join('')}</div><p id="paragraphListHint" class="paragraph-note" hidden>${pl.paragraphListHint}</p><p id="paragraphError" role="alert" hidden>${pl.paragraphError}</p><div class="save-actions"><button type="button" id="paragraphReset">${pl.paragraphReset}</button><button type="button" id="paragraphCancel">${pl.cancel}</button><button type="submit" class="primary" id="paragraphApply">${pl.applyColor}</button></div></form></dialog>`
}
export function bindParagraph(current:()=>Editor,resume:(editor:Editor,control:HTMLElement)=>void){
 const trigger=document.getElementById('paragraphOpen') as HTMLButtonElement,dialog=document.getElementById('paragraphDialog') as HTMLDialogElement,form=document.getElementById('paragraphForm') as HTMLFormElement,error=document.getElementById('paragraphError')!
 const fields=Object.fromEntries(paragraphKeys.map(k=>[k,document.getElementById('para-'+k)])) as Record<ParagraphKey,HTMLInputElement>
 let touched=new Set<ParagraphKey>(),active:Editor|undefined
 trigger.addEventListener('mousedown',e=>e.preventDefault())
 trigger.onclick=()=>{
  active=current();touched=new Set()
  const state=currentParagraph(active)
  for(const k of paragraphKeys){
   const el=fields[k]
   el.value=state.fields[k]===null?'':String(state.fields[k]).replace('.',',')
   el.placeholder=state.fields[k]===null?pl.paragraphMixed:''
   el.disabled=state.hasList&&isIndent(k)
   el.removeAttribute('aria-invalid')
  }
  document.getElementById('paragraphListHint')!.hidden=!state.hasList
  error.hidden=true;dialog.showModal()
 }
 for(const k of paragraphKeys)fields[k].oninput=()=>{touched.add(k);error.hidden=true;fields[k].removeAttribute('aria-invalid')}
 document.getElementById('paragraphReset')!.onclick=()=>{
  for(const k of paragraphKeys)if(!fields[k].disabled){fields[k].value=String(paragraphDefaults[k]).replace('.',',');touched.add(k);fields[k].removeAttribute('aria-invalid')}
  error.hidden=true
 }
 document.getElementById('paragraphCancel')!.onclick=()=>dialog.close()
 form.onsubmit=e=>{
  e.preventDefault()
  const patch:Partial<ParagraphValues>={}
  for(const k of touched){
   if(fields[k].disabled)continue
   const v=paragraphNumber(k,fields[k].value)
   if(v===null){error.hidden=false;fields[k].setAttribute('aria-invalid','true');fields[k].focus();return}
   patch[k]=v
  }
  const editor=current()
  dialog.close()
  if(editor!==active||editor.isDestroyed)return
  applyParagraph(editor,patch);trigger.focus({preventScroll:true});resume(editor,trigger)
 }
}
