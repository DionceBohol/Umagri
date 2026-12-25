import {db} from './supabase'
import {language,t} from './language'

const reasons=['Agricultural misinformation','Dangerous advice','Spam','Harassment','Inappropriate content','Fraudulent accounts']

function button(label:string,click:()=>void){
  const el=document.createElement('button')
  el.type='button'
  el.textContent=label
  el.onclick=click
  return el
}

export function flagButton(origin:'post'|'comment',item:string){
  const label=origin==='post'?'Report post':'Report comment'
  const trigger=button(label,()=>{
    const client=db
    if(!client) return
    const dialog=document.createElement('dialog')
    dialog.className='flag-dialog'
    dialog.innerHTML=`<form><h2>Report a concern</h2><label>What are you reporting?<select name="target"><option value="item"></option><option value="account">Account</option></select></label>
      <label>Reason<select name="reason" required><option value="">Select a reason</option></select></label>
      <label>Additional details (optional)<textarea maxlength="1000" rows="4"></textarea></label>
      <p>Only administrators can review this report.</p><p role="status"></p><button type="submit">Submit report</button></form>`
    dialog.setAttribute('aria-label','Report a concern')
    const form=dialog.querySelector('form')!
    const [target,reason]=form.querySelectorAll('select')
    target.options[0].textContent=origin==='post'?'Post':'Comment'
    for(const value of reasons) reason.add(new Option(value,value))
    target.onchange=()=>{reason.value=target.value==='account'?'Fraudulent accounts':''}
    reason.onchange=()=>{if(reason.value==='Fraudulent accounts') target.value='account'}
    const send=form.querySelector('button')!
    const status=form.querySelector('[role=status]')!
    const close=button('Cancel',()=>dialog.close())
    dialog.append(close)
    dialog.onclose=()=>dialog.remove()
    form.onsubmit=async event=>{
      event.preventDefault()
      send.disabled=true
      const {error}=await client.rpc('farm_flag',{origin,item,account_flag:target.value==='account',category:reason.value,explanation:form.querySelector('textarea')!.value.trim()})
      if(error && error.message!=='Already pending'){
        status.textContent='Could not submit this report. Try again later.'
        send.disabled=false
        return
      }
      status.textContent=error?'You already have a pending report for this item.':'Report submitted for review.'
      form.replaceChildren(status)
      close.textContent='Close'
      close.focus()
    }
    document.body.append(dialog)
    dialog.showModal()
  })
  trigger.className='flag-action'
  return trigger
}

export function postTools(card:HTMLElement,id:string,mine:boolean){
  const client=db
  if(!client) return
  const tools=document.createElement('div')
  tools.className='post-tools'
  const output=document.createElement('div')
  output.className='translation'
  output.translate=false
  output.hidden=true
  const status=document.createElement('span')
  status.setAttribute('role','status')
  const target=document.createElement('select')
  target.setAttribute('aria-label','Translate into')
  for(const [code,name] of Object.entries({en:'English',fil:'Filipino',ceb:'Bisaya / Cebuano'})) target.add(new Option(name,code))
  target.value=language()
  const cache=new Map<string,string>()
  const translate=button('Translate',async()=>{
    if(!output.hidden){
      output.hidden=true
      status.textContent=''
      translate.textContent='Translate'
      return
    }
    const code=target.value
    if(!cache.has(code)){
      if(!window.confirm(t('Translate this public post with Google Gemini? This uses one Uma request.'))) return
      target.disabled=translate.disabled=true
      status.textContent='Translating…'
      const {data,error}=await client.functions.invoke('uma',{body:{translatePost:id,language:code}})
      target.disabled=translate.disabled=false
      if(error || !data?.translation){
        status.textContent='Translation unavailable. Try again later.'
        return
      }
      cache.set(code,data.translation)
    }
    status.textContent='Machine translation'
    output.textContent=cache.get(code)!
    output.lang=code
    output.hidden=false
    translate.textContent='Hide translation'
  })
  target.onchange=()=>{output.hidden=true;status.textContent='';translate.textContent='Translate'}
  tools.append(translate,target)
  if(!mine) tools.append(flagButton('post',id))
  tools.append(status)
  card.querySelector(':scope > p')!.after(tools,output)
}

export async function setupReview(){
  if(!db) return
  const client=db
  const {data}=await client.rpc('farm_is_reviewer')
  if(data!==true) return
  const nav=document.querySelector('.preferences nav')!
  const link=document.createElement('a')
  link.href='#moderation'
  link.textContent='Admin review'
  nav.append(link)
  const section=document.createElement('section')
  section.id='moderation'
  section.hidden=true
  section.innerHTML=`<h2>Admin review</h2><label>Report status<select><option value="Pending">Pending</option><option value="Reviewed">Reviewed</option><option value="Dismissed">Dismissed</option></select></label><p role="status"></p><div></div>`
  document.querySelector('.settings-card')!.append(section)
  const filter=section.querySelector('select')!
  const list=section.querySelector('div')!
  const status=section.querySelector('[role=status]')!
  const more=button('Load more',()=>void load(false))
  section.append(button('Refresh',()=>void load(true)),more)
  let version=0
  async function load(reset:boolean){
    const stamp=++version
    if(reset) list.replaceChildren()
    const start=list.childElementCount
    more.hidden=true
    status.textContent='Loading…'
    const {data,error}=await client.from('farm_flags').select('id,reason,details,created_at,report_id,evidence,target_type,subject')
      .eq('status',filter.value).order('created_at',{ascending:false}).order('id').range(start,start+10)
    if(stamp!==version) return
    status.textContent=error?'Could not load reports.':!start&&!data.length?'No reports in this queue.':''
    if(error) return
    more.hidden=data.length<=10
    for(const row of data.slice(0,10)){
      const entry=document.createElement('article')
      const title=document.createElement('strong')
      title.textContent=row.reason
      const kind=document.createElement('span')
      kind.textContent=({account:'Account',post:'Post',comment:'Comment'} as Record<string,string>)[row.target_type]
      const evidence=document.createElement('blockquote')
      evidence.translate=false
      evidence.textContent=row.evidence
      const detail=document.createElement('p')
      detail.translate=false
      detail.textContent=row.details
      const open=document.createElement('a')
      open.href='timeline.html?case='+encodeURIComponent(row.report_id)
      open.textContent='Open discussion'
      entry.append(title,kind,new Date(row.created_at).toLocaleString(),evidence,detail)
      if(row.target_type==='account') entry.append('ID · '+(row.subject||'—'))
      entry.append(open)
      if(filter.value==='Pending'){
        for(const decision of ['Reviewed','Dismissed']){
          entry.append(button(decision==='Reviewed'?'Mark reviewed':'Dismiss',async()=>{
            const {error}=await client.rpc('farm_review',{flag:row.id,decision})
            if(error) status.textContent='Could not update the review. Refresh and retry.'
            else await load(true)
          }))
        }
      }
      list.append(entry)
    }
  }
  filter.onchange=()=>void load(true)
  function refresh(){if(location.hash==='#moderation') void load(true)}
  window.addEventListener('hashchange',refresh)
  refresh()
}
