import { t } from './language'
import { db } from './supabase'
import { concepts } from './search'
import './uma.css'

type Source = {id:string; title:string; number:number}
type Related = {id:string; title:string; outcome:string|null}
type Evidence = {sources?:Source[]; unavailable?:boolean; related?:Related[]}
type Turn = Evidence & {role:'user'|'model'; text:string}
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

// Keep uncited matches separate from the evidence Gemini used.
export async function relatedReports(question:string, result:Evidence, exclude?:string):Promise<Related[]>{
  if(!db || result.sources?.length) return []
  const terms=concepts(question)
  if(!terms.length) return []
  const signal=AbortSignal.timeout(4500)
  try{
    const feed=await db.rpc('farm_feed',{concepts:terms,area:'',skip_count:0,filter_category:''})
      .select('id,title,crop,details').abortSignal(signal)
    if(feed.error || !Array.isArray(feed.data)) throw feed.error
    const candidates=new Map<string,string>()
    for(const row of feed.data||[]){
      if(row.id===exclude || !uuid.test(row.id)) continue
      const words=new Set([row.title,row.crop,row.details].join(' ').toLowerCase().split(/[^a-z0-9]+/))
      const hits=terms.filter(group=>group.some(word=>words.has(word)))
      if(hits.length>=Math.min(2,terms.length)) candidates.set(row.id,row.title)
    }
    if(!candidates.size) return []
    const updates=await db.rpc('farm_outcomes',{ids:[...candidates.keys()]})
      .select('report_id,outcome').abortSignal(signal)
    if(updates.error || !Array.isArray(updates.data)) throw updates.error
    const outcomes=new Map<string,string|null>()
    for(const row of updates.data||[]) outcomes.set(row.report_id,row.outcome)
    return [...candidates].filter(([id])=>outcomes.has(id)).slice(0,3)
      .map(([id,title])=>({id,title,outcome:outcomes.get(id)??null}))
  }catch{
    result.unavailable=true
    return []
  }
}

export function showEvidence(el:HTMLElement, result:Evidence){
  if(!Array.isArray(result.sources)) return
  const group=document.createElement('span')
  group.className='uma-evidence'
  const sources=result.sources.filter(s=>s && uuid.test(s.id)
    && typeof s.title==='string' && [1,2,3].includes(s.number))
  group.textContent=t(sources.length?'Farmer-reported outcomes · Not professionally verified':
    result.unavailable?'Case search unavailable · General AI guidance':'General AI guidance · No community case cited')
  for(const source of sources){
    const link=document.createElement('a')
    link.href='timeline.html?case='+source.id
    link.target='_blank'
    link.rel='noopener'
    link.textContent='['+source.number+'] '+source.title
    link.translate=false
    group.append(link)
  }
  if(!sources.length && Array.isArray(result.related) && result.related.length){
    group.textContent=t('Related reports · Not cited by Uma')
    for(const row of result.related){
      if(!row || !uuid.test(row.id) || typeof row.title!=='string') continue
      const link=document.createElement('a')
      link.href='timeline.html?case='+row.id
      link.target='_blank'
      link.rel='noopener'
      link.textContent=row.title
      link.translate=false
      const label=document.createElement('span')
      label.textContent=row.outcome ? t('Farmer-reported outcome')+' · '+t(row.outcome)
        : t('Accepted answer · No outcome reported')
      group.append(link,label)
    }
  }
  el.append(group)
}

export function setupUma(userId?:string) {
  const panel = document.querySelector<HTMLDialogElement>('#uma')!
  const log = panel.querySelector<HTMLElement>('#uma-log')!
  const list = panel.querySelector<HTMLElement>('#uma-list')!
  const status = panel.querySelector<HTMLElement>('#uma-status')!
  const form = panel.querySelector('form')!
  const input = form.querySelector('textarea')!
  const send = form.querySelector('button')!
  const save = panel.querySelector<HTMLButtonElement>('#uma-save')!
  const history = panel.querySelector<HTMLButtonElement>('#uma-history')!
  const fresh = panel.querySelector<HTMLButtonElement>('#uma-new')!
  const nav = panel.querySelector('nav')!
  const client = db
  let turns: Turn[] = []
  let savedId = ''
  let dirty = false
  let operation: AbortController | undefined

  function update() {
    const busy = !!operation
    form.hidden = !userId || !list.hidden
    nav.hidden = !userId
    history.textContent = list.hidden ? 'Saved chats' : 'Back to chat'
    history.disabled = fresh.disabled = send.disabled = input.disabled = busy
    save.disabled = busy || !dirty || !list.hidden
    save.textContent = savedId && !dirty ? 'Saved' : 'Save chat'
    list.querySelectorAll('button').forEach(b=>b.disabled=busy)
  }

  function reset() {
    operation?.abort()
    operation = undefined
    turns = []
    savedId = input.value = status.textContent = ''
    dirty = false
    list.replaceChildren()
    log.replaceChildren()
    list.hidden = true
    log.hidden = false
    update()
  }
  function message(text:string, role='model') {
    const el = document.createElement('p')
    if(turns.length || role==='user') el.translate=false
    el.className = role
    el.textContent = text
    log.append(el)
    log.scrollTop = log.scrollHeight
    return el
  }
  function button(label:string, click:()=>void) {
    const el = document.createElement('button')
    el.textContent = label
    el.onclick = click
    return el
  }
  function start() {
    reset()
    message('Hi, I’m Uma! What’s happening on your farm?')
    if (!userId) {
      const login = document.createElement('a')
      login.href = 'login.html#uma'
      login.textContent = 'Log in to chat with Uma'
      log.append(login)
      return
    }
    for (const question of ['Why are my rice leaves turning yellow?', 'How can I keep goats cool in hot weather?', 'When should I water tomatoes?']) {
      log.append(button(question,()=>{input.value = t(question); input.focus()}))
    }
    input.focus()
  }
  function open() {
    panel.showModal()
    start()
  }
  document.querySelector<HTMLButtonElement>('#ask-uma')!.onclick = open
  panel.querySelector<HTMLButtonElement>('#uma-close')!.onclick = ()=>panel.close()
  panel.onclose = reset
  window.addEventListener('pagehide',()=>{panel.close();reset()})
  if (location.hash === '#uma' && userId) {
    window.history.replaceState(null,'',location.pathname)
    open()
  }
  function discard() {
    return !(dirty || input.value.trim()) || confirm(t('Discard unsaved messages and your draft?'))
  }
  fresh.onclick = ()=>{if (discard()) start()}

  // Only the current panel can consume a result, even if an aborted request completes.
  async function run(pending:string, fallback:string, task:(signal:AbortSignal)=>Promise<()=>void>) {
    if (operation) return
    const request = operation = new AbortController()
    status.textContent = pending
    update()
    try {
      const finish = await task(request.signal)
      if (!request.signal.aborted && panel.open) {
        status.textContent = ''
        finish()
      }
    } catch {
      if (!request.signal.aborted) status.textContent = fallback
    } finally {
      if (operation === request) {
        operation = undefined
        update()
      }
    }
  }

  input.onkeydown = event=>{
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      form.requestSubmit()
    }
  }
  form.onsubmit = async event=>{
    event.preventDefault()
    const text = input.value.trim()
    if (!client || !userId || !text || operation) return
    if (turns.length >= 60) {
      status.textContent = 'Chat is full. Save it and start a new chat.'
      return
    }
    const question:Turn = {role:'user',text}
    if (!turns.length) log.replaceChildren()
    const bubble = message(text,'user')
    input.value = ''
    let success = false
    await run('Uma is thinking…','Uma could not connect. Please try again.',async signal=>{
      const {data,error} = await client.functions.invoke('uma',{
        body:{messages:[...turns.slice(-10),question].map(({role,text})=>({role,text}))},signal
      })
      if (error || typeof data?.message !== 'string' || !data.message.trim()) {
        const response = error?.context
        const info = response instanceof Response ? await response.json().catch(()=>null) : null
        return ()=>{status.textContent = response?.status === 404 ? 'Uma is awaiting server setup.' :
          info?.message || 'Uma could not connect. Please try again.'}
      }
      const related=await relatedReports(text,data)
      return ()=>{
        success = true
        const answer:Turn={role:'model',text:data.message,sources:data.sources??[],unavailable:data.unavailable,related}
        turns.push(question,answer)
        const el=message(data.message)
        showEvidence(el,answer)
        log.scrollTop=log.scrollHeight
        dirty = true
      }
    })
    if (!bubble.isConnected) return
    if (!success) {
      bubble.remove()
      input.value = text
    }
    input.focus()
  }

  if (!client || !userId) return
  const chats = ()=>client.from('uma_chats')
  const failure = 'Could not access saved chats. Check your connection and database setup.'
  save.onclick = ()=>run('Saving…',failure,async signal=>{
    const query = savedId
      ? chats().update({messages:turns}).eq('id',savedId).eq('owner_id',userId)
      : chats().insert({messages:turns,title:Array.from(turns[0].text).slice(0,90).join('')})
    const {data,error} = await query.select('id').abortSignal(signal).single()
    if (error) throw error
    return ()=>{
      savedId = data.id
      dirty = false
      status.textContent = 'Saved privately. Save again to keep new replies.'
    }
  })
  function resume(id:string) {
    if (!discard()) return
    void run('Opening…',failure,async signal=>{
      const {data,error} = await chats().select('messages').eq('owner_id',userId).eq('id',id).abortSignal(signal).single()
      const messages = data?.messages
      if (error || !Array.isArray(messages) || messages.length%2 ||
        messages.some((m,i)=>m?.role !== (i%2?'model':'user') || typeof m.text !== 'string')) throw Error()
      return ()=>{
        reset()
        turns = messages
        savedId = id
        turns.forEach(m=>showEvidence(message(m.text,m.role),m))
        log.scrollTop=log.scrollHeight
        input.focus()
      }
    })
  }
  function remove(id:string,row:HTMLElement) {
    if (!confirm(t('Permanently delete this saved chat?'))) return
    void run('Deleting…',failure,async signal=>{
      const {error} = await chats().delete().eq('id',id).eq('owner_id',userId).abortSignal(signal)
      if (error) throw error
      return ()=>{
        row.remove()
        if (id === savedId) {
          savedId = ''
          if (!dirty) {
            turns = []
            log.replaceChildren()
            message('Start a new conversation with Uma.')
          }
        }
        if (!list.childElementCount) list.textContent = 'No saved chats yet.'
      }
    })
  }
  history.onclick = ()=>{
    if (!list.hidden) {
      list.hidden = true
      log.hidden = false
      status.textContent = ''
      update()
      return
    }
    void run('Loading…',failure,async signal=>{
      const {data,error} = await chats().select('id,title').eq('owner_id',userId)
        .order('saved_at',{ascending:false}).abortSignal(signal)
      if (error) throw error
      return ()=>{
        list.replaceChildren()
        list.hidden = false
        log.hidden = true
        if (!data.length) list.textContent = 'No saved chats yet.'
        for (const chat of data) {
          const row = document.createElement('div')
          const title=button(chat.title,()=>resume(chat.id))
          title.translate=false
          row.append(title,button('Delete',()=>remove(chat.id,row)))
          list.append(row)
        }
      }
    })
  }
}
