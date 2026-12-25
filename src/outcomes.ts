import { bucket, db, uploadAttachment } from './supabase'
import { reportMedia } from './media'

type Outcome={
  report_id:string; comment_id:string; accepted_at:string; followed_at:string|null
  outcome:string|null; note:string|null; before_path:string|null; after_path:string|null
}

export async function outcomes(ids:string[]):Promise<Outcome[]>{
  if(!db || !ids.length) return []
  const {data,error}=await db.rpc('farm_outcomes',{ids})
  if(error) throw Error('Could not load follow-ups.')
  return data||[]
}

export function summary(row:Outcome){
  const panel=document.createElement('div')
  panel.className='outcome'
  if(!row.followed_at) return panel
  const days=Math.max(0,Math.floor((Date.parse(row.followed_at)-Date.parse(row.accepted_at))/86400000))
  const date=new Date(row.followed_at).toLocaleDateString('en-PH',{day:'numeric',month:'short',year:'numeric'})
  const heading=document.createElement('strong')
  heading.textContent=row.outcome==='Improved'?'Condition improved':row.outcome
  const timing=document.createElement('small')
  timing.textContent=(days?'Follow-up after '+days+(days===1?' day':' days'):'Same-day follow-up')+' · '+date
  panel.append(timing,heading)
  if(row.note){
    const text=document.createElement('p')
    text.textContent=row.note
    panel.append(text)
  }
  const photos=document.createElement('div')
  photos.className='outcome-photos'
  for(const [label,path] of [['Before',row.before_path],['After',row.after_path]] as const){
    if(!path) continue
    const figure=document.createElement('figure')
    const caption=document.createElement('figcaption')
    caption.textContent=label
    figure.append(caption,reportMedia(path,label+' photo','feed'))
    photos.append(figure)
  }
  if(photos.childElementCount) panel.append(photos)
  return panel
}

export async function attachOutcome(host:HTMLElement,id:string,comment:string,owner:string|null){
  let row:Outcome|undefined
  try { row=(await outcomes([id])).find(r=>r.comment_id===comment) }
  catch {
    const retry=document.createElement('button')
    retry.className='follow-action'
    retry.textContent='Retry loading follow-up'
    retry.onclick=()=>{retry.remove();void attachOutcome(host,id,comment,owner)}
    host.append(retry)
    return
  }
  if(!row || (!owner && !row.followed_at)) return
  const panel=summary(row)
  host.append(panel)
  if(!owner) return
  const edit=document.createElement('button')
  edit.type='button'
  edit.className='follow-action'
  edit.textContent=row.followed_at?'Edit follow-up':'Add follow-up'
  panel.append(edit)
  edit.onclick=()=>{
    edit.hidden=true
    const form=editor(row,owner,()=>{
      form.remove()
      edit.hidden=false
    },()=>{
      panel.remove()
      void attachOutcome(host,id,comment,owner)
    })
    panel.append(form)
    form.querySelector('select')!.focus()
  }
}

function editor(row:Outcome,owner:string,cancel:()=>void,refresh:()=>void){
  const form=document.createElement('form')
  form.innerHTML=`
    <label>What changed after trying this solution?
      <select required name="condition">
        <option value="">Choose an outcome</option>
        <option>Fully resolved</option><option>Improved</option>
        <option>No improvement</option><option>Condition worsened</option>
      </select>
    </label>
    <label>What did you notice? (optional)
      <textarea maxlength="800" rows="3" placeholder="Describe what you tried and how the condition changed."></textarea>
    </label>
    <small>Signed-in farmers can see this update while your report is public. Photos are optional.</small>
    <div class="outcome-files"></div>
    <p role="status"></p>
    <button type="submit">Save follow-up</button>
    <button type="button">Cancel</button>`
  const condition=form.querySelector('select')!
  condition.value=row.outcome||''
  const note=form.querySelector('textarea')!
  note.value=row.note||''
  const files=form.querySelector('.outcome-files')!
  function photo(label:string){
    const field=document.createElement('label')
    const input=document.createElement('input')
    input.type='file'
    input.accept='image/jpeg,image/png,image/webp'
    field.append(label,input)
    files.append(field)
    return input
  }
  if(row.before_path) files.append('Using the existing before photo.')
  const before=row.before_path?null:photo('Before photo')
  const after=photo(row.after_path?'Replace after photo':'After photo')
  const status=form.querySelector('[role=status]')!
  const back=form.querySelector<HTMLButtonElement>('button[type=button]')!
  back.onclick=cancel
  form.onsubmit=async event=>{
    event.preventDefault()
    if(!db || !bucket || back.disabled) return
    const inputs=[before?.files?.[0],after.files?.[0]]
    if(inputs.some(file=>file && (!/^image\/(jpeg|webp|png)$/.test(file.type)||!file.size||file.size>25*1024*1024))){
      status.textContent='Choose JPEG, PNG or WebP photos up to 25 MB each.'
      return
    }
    const fields=form.querySelectorAll<HTMLButtonElement|HTMLInputElement>('button,input,select,textarea')
    fields.forEach(el=>el.disabled=true)
    status.textContent='Saving…'
    const uploaded:string[]=[]
    async function upload(file?:File){
      if(!file) return null
      const path=await uploadAttachment(owner,file)
      uploaded.push(path)
      return path
    }
    let submitted=false
    try{
      const photo_before=await upload(inputs[0])
      const photo_after=await upload(inputs[1])
      submitted=true
      const {error}=await db.rpc('farm_save_outcome',{target:row.comment_id,accepted:row.accepted_at,
        result:condition.value,details:note.value.trim(),photo_before,photo_after})
      if(error){
        submitted=!error.code
        throw Error('Could not confirm the update. Check that the solution is still accepted and retry.')
      }
      if(photo_after && row.after_path) await bucket.remove([row.after_path])
      refresh()
    }catch(error){
      if(!submitted && uploaded.length) await bucket.remove(uploaded)
      status.textContent=error instanceof Error?error.message:'Could not save the follow-up.'
    }finally{
      fields.forEach(el=>el.disabled=false)
    }
  }
  return form
}
