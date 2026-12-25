import { db } from './supabase'

type Notice={id:string; actor_name:string; kind:string; report_id:string; created_at:string; read_at:string|null}

function age(value:string){
  const minutes=Math.max(0,Math.floor((Date.now()-new Date(value).getTime())/60000))
  if(minutes<1) return 'Just now'
  if(minutes<60) return minutes+'m'
  if(minutes<1440) return Math.floor(minutes/60)+'h'
  if(minutes<10080) return Math.floor(minutes/1440)+'d'
  return Math.floor(minutes/10080)+'w'
}

export function setupNotifications(userId:string){
  if(!db) return
  const client=db
  const profile=document.querySelector('#profile-button')
  if(!profile) return
  const bell=document.createElement('button')
  bell.type='button'
  bell.className='notification-bell'
  bell.setAttribute('aria-label','Notifications')
  bell.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 20h4" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="notification-count" hidden></span>'
  const badge=bell.querySelector<HTMLElement>('span')!
  const panel=document.createElement('section')
  panel.className='notification-panel'
  panel.popover='auto'
  panel.setAttribute('aria-label','Notifications')
  panel.innerHTML='<header><strong>Notifications</strong><button type="button" class="notification-read">Mark all read</button></header><div class="notification-list"></div><p role="status"></p>'
  profile.before(bell)
  document.body.append(panel)
  bell.popoverTargetElement=panel
  const list=panel.querySelector<HTMLElement>('.notification-list')!
  const status=panel.querySelector<HTMLElement>('[role=status]')!
  const read=panel.querySelector<HTMLButtonElement>('.notification-read')!
  function position(){
    const rect=bell.getBoundingClientRect()
    const {clientWidth,clientHeight}=document.documentElement
    const top=Math.max(8,Math.min(rect.bottom+8,clientHeight-100))
    panel.style.top=top+'px'
    panel.style.setProperty('--room',(clientHeight-top-8)+'px')
    panel.style.setProperty('--bell-right',(clientWidth-rect.right)+'px')
  }
  panel.addEventListener('beforetoggle',position)
  window.addEventListener('resize',position)
  window.addEventListener('scroll',()=>{if(panel.matches(':popover-open')) position()},{passive:true})
  let audio:AudioContext|undefined
  let unlocked=false
  function unlock(){
    try {
      audio ||= new AudioContext()
      void audio.resume().then(()=>{unlocked=audio?.state==='running'}).catch(()=>{})
    } catch {}
  }
  document.addEventListener('pointerdown',unlock,{passive:true})
  document.addEventListener('keydown',unlock)
  function sound(){
    if(!audio || !unlocked || audio.state!=='running' || document.hidden) return
    const now=audio.currentTime
    for(const [i,freq] of [660,880].entries()){
      const osc=audio.createOscillator(), gain=audio.createGain()
      osc.type='sine'
      osc.frequency.value=freq
      gain.gain.setValueAtTime(0,now+i*.1)
      gain.gain.linearRampToValueAtTime(.045,now+i*.1+.015)
      gain.gain.exponentialRampToValueAtTime(.001,now+i*.1+.18)
      osc.connect(gain);gain.connect(audio.destination)
      osc.start(now+i*.1);osc.stop(now+i*.1+.19)
    }
  }
  const banner=document.createElement('div')
  banner.className='activity-banner'
  banner.hidden=true
  banner.setAttribute('role','status')
  const open=document.createElement('button')
  const dismiss=document.createElement('button')
  dismiss.textContent='×'
  dismiss.setAttribute('aria-label','Dismiss notification')
  dismiss.onclick=()=>{banner.hidden=true}
  banner.append(open,dismiss)
  document.body.append(banner)
  let expiry:number|undefined
  let previous:Set<string>|undefined
  read.disabled=true
  status.textContent='Loading notifications…'
  let busy=false
  function render(rows:Notice[],unread:number){
    badge.hidden=!unread
    badge.textContent=unread>99?'99+':String(unread)
    bell.setAttribute('aria-label','Notifications, '+unread+' unread')
    read.disabled=!unread
    list.replaceChildren()
    status.textContent=rows.length?'':'No notifications yet.'
    for(const row of rows){
      const button=document.createElement('button')
      button.type='button'
      button.className='notification-item'+(row.read_at?'':' unread')
      const text=document.createElement('span')
      const kind=row.kind==='helpful'?'marked your comment as helpful':row.kind==='solution'?'accepted your comment as the solution':row.kind==='like'?'liked your post':row.kind==='reply'?'replied to your comment':'commented on your post'
      text.textContent=row.actor_name+' '+kind
      const time=document.createElement('small')
      time.textContent=age(row.created_at)
      button.append(text,time)
      button.onclick=async()=>{
        button.disabled=true
        const {error}=await client.from('farm_notifications').update({read_at:new Date().toISOString()}).eq('id',row.id)
        if(error){status.textContent='Could not mark as read. Please retry.';button.disabled=false;return}
        const url=new URL('timeline.html',location.href)
        url.searchParams.set('case',row.report_id)
        if(row.kind==='solution') url.hash='solution'
        location.assign(url)
      }
      list.append(button)
    }
  }
  async function refresh(){
    if(busy) return
    busy=true
    try{
      const [result,count]=await Promise.all([
        client.from('farm_notifications').select('id,actor_name,kind,report_id,created_at,read_at')
          .eq('recipient_id',userId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(30),
        client.from('farm_notifications').select('id',{count:'exact',head:true}).eq('recipient_id',userId).is('read_at',null)
      ])
      if(result.error){
        status.textContent=result.error.code==='PGRST205'
          ? 'Notifications are not set up yet. The site administrator needs to run notifications.sql in Supabase.'
          : 'Could not load notifications. Reopen the bell to retry.'
        return
      }
      const rows=(result.data||[]) as Notice[]
      const fresh=rows.filter(row=>previous && !previous.has(row.id) && !row.read_at)
      previous=new Set(rows.map(row=>row.id))
      render(rows,count.count??rows.filter(row=>!row.read_at).length)
      if(fresh.length){
        if(fresh.length===1){
          const item=list.querySelectorAll('button')[rows.indexOf(fresh[0])]
          open.textContent=item.querySelector('span')!.textContent
          open.onclick=()=>item.click()
        }else{
          const summary=[]
          for(const [kind,label,plural] of [['like','like','likes'],['comment','comment','comments'],['reply','reply','replies'],['helpful','helpful vote','helpful votes'],['solution','accepted solution','accepted solutions']]){
            const total=fresh.filter(row=>row.kind===kind).length
            if(total) summary.push(total+' new '+(total===1?label:plural))
          }
          open.textContent=summary.join(' · ')
          open.onclick=()=>bell.click()
        }
        banner.hidden=panel.matches(':popover-open')
        window.clearTimeout(expiry)
        expiry=window.setTimeout(()=>{banner.hidden=true},6000)
        sound()
      }else if(!rows.some(row=>!row.read_at)) banner.hidden=true
    } finally {busy=false}
  }
  read.onclick=async()=>{
    read.disabled=true
    const {error}=await client.from('farm_notifications').update({read_at:new Date().toISOString()})
      .eq('recipient_id',userId).is('read_at',null)
    if(error){status.textContent='Could not mark notifications as read.';read.disabled=false}
    else await refresh()
  }
  bell.addEventListener('click',()=>{banner.hidden=true;void refresh()})
  void refresh()
  const poll=()=>window.setInterval(()=>{if(!document.hidden) void refresh()},5000)
  let timer=poll()
  window.addEventListener('pageshow',event=>{if(event.persisted){timer=poll();void refresh()}})
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) void refresh()})
  window.addEventListener('pagehide',()=>clearInterval(timer))
}

