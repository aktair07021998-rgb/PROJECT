import type { Editor, JSONContent } from '@tiptap/core'
import { createEditor } from './editor'
import { plainDocument, samePage, type PageSettings } from './document'
import { bindSave, bindPageTools } from './save'
import { importWord } from './word-import'
import { type Snapshot } from './revision'
import { DraftStore } from './storage'
import { DocumentSession } from './lifecycle'
import { mount, element, bindFormatting, renderFormatting, renderCount } from './interface'
import { pl } from './locale'

export async function start(){
  const root=element('app')
  root.textContent=pl.loading
  const store=new DraftStore(),session=new DocumentSession()
  let recovered:Snapshot|null=null,storageAvailable=true,warning=false
  try{const r=await store.read();recovered=r.snapshot;warning=r.warning}catch{storageAvailable=false;warning=true}
  try{
    mount(root)
    const name=element<HTMLInputElement>('name'),status=element('status'),file=element<HTMLInputElement>('file'),draft=element('draftStatus')
    const replaceDialog=element<HTMLDialogElement>('replaceDialog'),recoveryDialog=element<HTMLDialogElement>('recoveryDialog')
    let active:Editor,timer:number|undefined,localSaved=false,sequence=0,switching=false
    let pending:(()=>void)|undefined,afterSave:(()=>void)|undefined
    const snapshot=()=>session.snapshot(name.value,active)
    const fileState=element('fileState')
    function state(){fileState.textContent=session.dirty?pl.fileDirty:pl.fileClean}
    const flush=async():Promise<boolean>=>{
      if(timer!==undefined){clearTimeout(timer);timer=undefined}
      if(!storageAvailable){draft.textContent=pl.draftError;return false}
      const s=snapshot(),ticket=++sequence
      draft.textContent=pl.draftPending
      try{
        await store.write(s)
        if(ticket===sequence&&session.revision.id===s.id&&session.revision.revision===s.revision){localSaved=true;draft.textContent=pl.draftSaved}
        return true
      }catch{if(ticket===sequence){localSaved=false;draft.textContent=pl.draftError};return false}
    }
    const changed=()=>{
      session.change();sequence++;localSaved=false;status.textContent=pl.unsaved;state()
      draft.textContent=storageAvailable?pl.draftPending:pl.draftError
      if(timer!==undefined)clearTimeout(timer)
      timer=window.setTimeout(()=>void flush(),650)
    }
    const onState=()=>{if(active&&!active.isDestroyed){renderFormatting(active);renderCount(active)}}
    active=createEditor(element('editor'),changed,onState)
    if(recovered){
      try{session.validate(active,recovered.content);session.restore(recovered);name.value=recovered.title;active.destroy();active=createEditor(element('editor'),changed,onState,recovered.content);localSaved=!warning;status.textContent=pl.recovered;draft.textContent=warning?pl.recoveryWarning:pl.draftSaved}
      catch{warning=true;storageAvailable=false;recovered=null;session.reset();name.value=pl.untitled;if(active.isDestroyed)active=createEditor(element('editor'),changed,onState)}
    }
    if(warning)draft.textContent=pl.recoveryWarning
    bindFormatting(()=>active);renderFormatting(active);renderCount(active);state()
    bindPageTools(()=>session.page,page=>{if(!samePage(session.page,page)){session.page=page;changed()}},snapshot,message=>{status.textContent=message})
    name.addEventListener('input',changed)
    async function replace(content:JSONContent,title:string,restored?:Snapshot,page?:PageSettings){
      if(switching)return
      try{session.validate(active,content)}catch{status.textContent=pl.openError;return}
      switching=true
      const before=session.generation
      // Перш ніж змінити документ, спробувати завершити його локальний запис.
      // Явна відмова від файлового збереження не стирає наявні локальні копії.
      if(session.dirty||localSaved)await flush()
      if(session.generation!==before){switching=false;status.textContent=pl.changedDuringSwitch;return}
      sequence++;active.destroy()
      if(restored)session.restore(restored);else session.reset(page)
      name.value=title;active=createEditor(element('editor'),changed,onState,content)
      localSaved=false;status.textContent=restored?pl.recovered:pl.ready;state()
      renderFormatting(active);renderCount(active);active.commands.focus();switching=false;void flush()
    }
    function requestReplace(action:()=>void){
      if(switching)return
      if(!session.dirty){action();return}
      pending=action;replaceDialog.showModal()
    }
    element('replaceCancel').onclick=()=>{pending=undefined;replaceDialog.close()}
    replaceDialog.addEventListener('cancel',()=>{pending=undefined})
    element('replaceDiscard').onclick=()=>{const action=pending;pending=undefined;replaceDialog.close();action?.()}
    element('replaceSave').onclick=()=>{afterSave=pending;pending=undefined;replaceDialog.close();element<HTMLButtonElement>('save').click()}
    element<HTMLButtonElement>('new').onclick=()=>requestReplace(()=>void replace(plainDocument(''),pl.untitled))
    element<HTMLButtonElement>('open').onclick=()=>file.click()
    file.onchange=async()=>{
      const selected=file.files?.[0];file.value=''
      if(!selected)return
      const word=/\.docx$/i.test(selected.name)
      if(!word&&!/\.txt$/i.test(selected.name)){status.textContent=pl.openError;return}
      if(selected.size>(word?5:1)*1024*1024){status.textContent=pl.tooLarge;return}
      const before=session.generation
      try{
        const result=word?await importWord(selected):{content:plainDocument(await selected.text()),limited:false,page:undefined}
        if(session.generation!==before)return
        session.validate(active,result.content)
        if(result.limited&&!window.confirm(pl.importLimited))return
        requestReplace(()=>void replace(result.content,selected.name.replace(/\.(txt|docx)$/i,'').slice(0,100),undefined,result.page))
      }catch(e){status.textContent=e instanceof Error&&e.message==='unsupported'?pl.unsupportedWord:pl.openError}
    }
    element('recoveryClose').onclick=()=>recoveryDialog.close()
    element('recoveryOpen').onclick=async()=>{
      const list=element('recoveryList');list.replaceChildren();recoveryDialog.showModal()
      try{
        if(session.dirty)await flush()
        const entries=await store.list()
        if(!recoveryDialog.open)return
        if(!entries.length)list.textContent=pl.noDrafts
        for(const s of entries){
          const button=document.createElement('button');button.type='button';button.className='recovery-item'
          const title=document.createElement('strong');title.textContent=s.title||pl.untitled
          const date=document.createElement('small');date.textContent=new Date(s.updatedAt).toLocaleString('pl-PL')
          button.append(title,date);button.disabled=s.id===session.revision.id
          button.onclick=()=>{recoveryDialog.close();requestReplace(()=>void replace(s.content,s.title,s))}
          list.append(button)
        }
      }catch{list.textContent=pl.draftError}
    }
    bindSave(()=>active,()=>name.value,message=>{status.textContent=message},snapshot,(s,format)=>{
      if(format==='docx'&&session.confirm(s)){
        state();void flush();const action=afterSave;afterSave=undefined
        if(action)window.setTimeout(action,0)
      }else if(afterSave)status.textContent=pl.fullSaveRequired
    },()=>{afterSave=undefined})
    function emergency(){if(timer!==undefined||!localSaved)try{store.stage(snapshot())}catch{}}
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){emergency();if(timer!==undefined)void flush()}})
    window.addEventListener('pagehide',emergency)
    window.addEventListener('beforeunload',event=>{
      emergency()
      if(session.dirty){event.preventDefault();event.returnValue=''}
    })
  }catch{root.textContent=pl.startupError}
}
