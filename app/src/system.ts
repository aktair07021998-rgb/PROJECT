import type { Editor, JSONContent } from '@tiptap/core'
import { createEditor } from './editor'
import { plainDocument } from './document'
import { bindSave } from './save'
import { importWord } from './word-import'
import { Revision } from './revision'
import { DraftStore } from './storage'
import { mount, element, bindFormatting, renderFormatting } from './interface'
import { pl } from './locale'

export function start() {
  const root=element('app')
  try {
    mount(root)
    const name=element<HTMLInputElement>('name'),status=element('status'),file=element<HTMLInputElement>('file'),draft=element('draftStatus')
    const replaceDialog=element<HTMLDialogElement>('replaceDialog')
    let revision=new Revision(),generation=0,active:Editor,timer:number|undefined
    const store=new DraftStore()
    let recovered
    let storageAvailable=true
    try { recovered=store.read() } catch { storageAvailable=false;draft.textContent=pl.draftError }
    if(recovered){revision.restore(recovered);name.value=recovered.title}
    const snapshot=()=>revision.snapshot(name.value,active.getJSON())
    const flush=()=>{
      if(timer!==undefined){clearTimeout(timer);timer=undefined}
      if(!storageAvailable)return
      try{store.write(snapshot());draft.textContent=pl.draftSaved}
      catch{draft.textContent=pl.draftError}
    }
    const changed=()=>{
      revision.change();generation++;status.textContent=pl.unsaved
      draft.textContent=storageAvailable?pl.draftPending:pl.draftError
      if(timer!==undefined)clearTimeout(timer)
      timer=window.setTimeout(flush,650)
    }
    const onState=()=>{if(active&&!active.isDestroyed)renderFormatting(active)}
    try{active=createEditor(element('editor'),changed,onState,recovered?.content)}
    catch{storageAvailable=false;revision=new Revision();name.value=pl.untitled;active=createEditor(element('editor'),changed,onState);draft.textContent=pl.draftError}
    bindFormatting(()=>active);renderFormatting(active)
    if(recovered&&storageAvailable){status.textContent=pl.recovered;draft.textContent=pl.draftSaved}
    name.addEventListener('input',changed)
    let pending:(()=>void)|undefined
    let afterSave:(()=>void)|undefined
    function replace(content:JSONContent,title:string){
      if(timer!==undefined){clearTimeout(timer);timer=undefined}
      active.destroy()
      revision=new Revision();generation++
      name.value=title
      active=createEditor(element('editor'),changed,onState,content)
      status.textContent=pl.ready
      renderFormatting(active);active.commands.focus();flush()
    }
    function requestReplace(action:()=>void){
      if(!revision.dirty){action();return}
      pending=action;replaceDialog.showModal()
    }
    element('replaceCancel').onclick=()=>{pending=undefined;replaceDialog.close()}
    replaceDialog.addEventListener('cancel',()=>{pending=undefined})
    element('replaceDiscard').onclick=()=>{const action=pending;pending=undefined;replaceDialog.close();action?.()}
    element('replaceSave').onclick=()=>{afterSave=pending;pending=undefined;replaceDialog.close();element<HTMLButtonElement>('save').click()}
    element<HTMLButtonElement>('new').onclick=()=>requestReplace(()=>replace(plainDocument(''),pl.untitled))
    element<HTMLButtonElement>('open').onclick=()=>file.click()
    file.onchange=async()=>{
      const selected=file.files?.[0];file.value=''
      if(!selected)return
      const word=/\.docx$/i.test(selected.name)
      if(!word&&!/\.txt$/i.test(selected.name)){status.textContent=pl.openError;return}
      if(selected.size>(word?5:1)*1024*1024){status.textContent=pl.tooLarge;return}
      const before=generation
      try{
        const result=word?await importWord(selected):{content:plainDocument(await selected.text()),limited:false}
        if(generation!==before)return
        if(result.limited&&!window.confirm(pl.importLimited))return
        requestReplace(()=>replace(result.content,selected.name.replace(/\.(txt|docx)$/i,'').slice(0,100)))
      }catch(e){status.textContent=e instanceof Error&&e.message==='unsupported'?pl.unsupportedWord:pl.openError}
    }
    bindSave(()=>active,()=>name.value,message=>{status.textContent=message},snapshot,(s,format)=>{
      // PDF/TXT — копія; лише підтверджений DOCX поточної ревізії очищає dirty.
      if(format==='docx'&&revision.confirm(s)){
        flush()
        const action=afterSave;afterSave=undefined
        if(action)window.setTimeout(action,0)
      } else if(afterSave)status.textContent=pl.fullSaveRequired
    },()=>{afterSave=undefined})
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&timer!==undefined)flush()})
    window.addEventListener('pagehide',()=>{if(timer!==undefined)flush()})
    window.addEventListener('beforeunload',event=>{
      if(timer!==undefined)flush()
      if(revision.dirty){event.preventDefault();event.returnValue=''}
    })
  }catch{root.textContent=pl.startupError}
}
