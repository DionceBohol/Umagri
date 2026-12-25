import { outcomes, summary } from './outcomes'
import { reportMedia } from './media'
import { db, bucket } from './supabase'
import { concepts } from './search'

type Case = {
  id:string; title:string; category:string|null; region:string|null; created_at:string
  media_path:string|null; likes:number; comments:number
}

const islands = new Map([
  ['Luzon',['NCR','CAR','Ilocos Region','Cagayan Valley','Central Luzon','CALABARZON','MIMAROPA','Bicol Region']],
  ['Visayas',['Western Visayas','Negros Island Region','Central Visayas','Eastern Visayas']],
  ['Mindanao',['Zamboanga Peninsula','Northern Mindanao','Davao Region','SOCCSKSARGEN','Caraga','BARMM']]
])
const topics = [
  ['Pests','pest worms insects aphids borer snails kuhol armyworm mites'],
  ['Feeding concerns','appetite feeding feed feeds food gutom'],
  ['Water stress','water drought flood dry irrigation'],
  ['Leaf damage','leaf spots yellow wilt holes'],
  ['Heat stress','heat overheating'],
  ['Plant disease','blight fungus blast rot mildew rust'],
  ['Animal health','diarrhea cough fever weak sick infection'],
] as const

function topic(title:string) {
  const terms = new Set(concepts(title).flat())
  return topics.find(([,words])=>words.split(' ').some(word=>terms.has(word)))?.[0] || 'Other'
}

function countText(n:number, noun:string) {
  return n+' '+noun+(n===1?'':'s')
}

export function resolvedReports(ids:string[]){
  if(!db || !ids.length) return null
  return db.rpc('farm_verified',{ids}).select('report_id').then(result=>
    result.error ? null : new Set((Array.isArray(result.data)?result.data:[]).map(row=>row.report_id)))
}

function card(post:Case, resolved:ReturnType<typeof resolvedReports>) {
  const template=document.querySelector<HTMLTemplateElement>('#case-template')!
  const link=template.content.firstElementChild!.cloneNode(true) as HTMLAnchorElement
  link.href='timeline.html?case='+encodeURIComponent(post.id)
  const media=link.querySelector<HTMLElement>('.case-media')!
  media.textContent=post.category==='Livestock'?'Livestock report':post.category==='Crop'?'Crop report':'Field report'
  if(bucket && post.media_path) media.append(reportMedia(post.media_path,post.title,'preview'))
  const [kind,status]=link.querySelectorAll<HTMLSpanElement>('.case-badges span')
  kind.textContent=post.category || 'Farm report'
  status.hidden=true
  void resolved?.then(ids=>{
    if(!ids) return
    const accepted=ids.has(post.id)
    status.textContent=accepted?'✓ Resolved':post.comments?'Discussing':'Open'
    status.className=accepted?'resolved':post.comments?'discussing':''
    status.hidden=false
  })
  link.querySelector('h3')!.textContent=post.title
  const date=new Date(post.created_at).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'})
  link.querySelector('.case-region')!.textContent=(post.region||'Region unspecified')+' · '+date
  link.querySelector('.case-stats')!.textContent=countText(post.comments,'response')+' · '+countText(post.likes,'like')
  return link
}

function distribution(root:Element, entries:[string,number][], total:number, bars:boolean) {
  root.replaceChildren()
  for(const [name,count] of entries) {
    const row=document.createElement('div')
    row.className='stat-row'
    const label=document.createElement('span')
    label.textContent=name
    const value=document.createElement('strong')
    const percentage=count/total*100
    value.textContent=Math.round(percentage)+'%'
    row.title=countText(count,'report')
    row.append(label,value)
    if(bars) {
      const bar=document.createElement('div')
      bar.className='topic-bar'
      bar.style.setProperty('--share',percentage+'%')
      row.append(bar)
    }
    root.append(row)
  }
}

export async function loadHomepage(show:(title:string,message:string)=>void) {
  const trendNote=document.querySelector('#trend-note')!
  if(!db){trendNote.textContent='Recent reports unavailable.';return}
  const status=document.querySelector<HTMLElement>('#cases-status')!
  const view=document.querySelector<HTMLButtonElement>('[data-part=view-insights]')!
  const topicNote=document.querySelector('#topic-note')!
  const islandNote=document.querySelector('#island-note')!
  const map=document.querySelector<HTMLElement>('[data-part=map-and-regional-key]')!
  map.hidden=view.hidden=true
  const groups=new Map([...islands.keys()].map(name=>[name,0]))
  const issues=new Map<string,number>()
  const best:Case[]=[]
  const recent:Case[]=[]
  let total=0
  let cursor=''
  // Keyset paging covers older popular posts without downloading bodies or individual reactions.
  const size=250
  while(true) {
    const request=db.from('farm_public_reports')
      .select('id,title,category,region,created_at,media_path,likes,comments')
      .eq('shared',true).order('id').limit(size)
    if(cursor) request.gt('id',cursor)
    const {data,error}=await request
    if(error) {
      trendNote.textContent='Recent reports unavailable.'
      status.textContent='Could not load shared reports. '
      const retry=document.createElement('button')
      retry.textContent='Try again'
      retry.onclick=()=>{ status.textContent='Loading shared reports…'; void loadHomepage(show) }
      status.append(retry)
      topicNote.textContent=islandNote.textContent='Reports unavailable.'
      return
    }
    for(const report of data) {
      total++
      if(Date.parse(report.created_at)>=Date.now()-14*86400000) recent.push(report)
      const group=[...islands].find(([,areas])=>areas.includes(report.region))?.[0] || 'Unspecified'
      groups.set(group,(groups.get(group)||0)+1)
      const issue=topic(report.title)
      issues.set(issue,(issues.get(issue)||0)+1)
      best.push({...report,likes:Number(report.likes)||0,comments:Number(report.comments)||0})
      best.sort((a,b)=>(b.likes+b.comments)-(a.likes+a.comments) || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
      if(best.length>3) best.pop()
    }
    if(data.length<size) break
    cursor=data[data.length-1].id
  }
  renderTrend(recent,show)
  if(!total) {
    status.textContent='No shared reports yet. Use Report a Problem to share the first case.'
    topicNote.textContent=islandNote.textContent='No shared reports yet.'
    return
  }
  status.hidden=true
  const resolved=resolvedReports(best.map(post=>post.id))
  document.querySelector('#popular-cases')!.replaceChildren(...best.map(post=>card(post,resolved)))
  const sorted=[...issues].sort((a,b)=>b[1]-a[1])
  const top=sorted.filter(([name])=>name!=='Other').slice(0,4)
  const rest=total-top.reduce((sum,[,count])=>sum+count,0)
  if(rest) top.push(['Other',rest])
  const summary=countText(total,'shared report')
  topicNote.textContent='By title keyword · '+summary
  islandNote.textContent='By region · '+summary
  map.hidden=view.hidden=false
  distribution(document.querySelector('#topics')!,top,total,true)
  distribution(document.querySelector('[data-part=regional-key]')!,[...groups],total,false)
  view.onclick=()=>{
    show('Agricultural insights',summary+'\n\nProblems by title keyword\n'+
    sorted.map(([key,n])=>key+' — '+n).join('\n')+'\n\nReports by island group\n'+
    [...groups].map(([key,n])=>key+' — '+n).join('\n'))
    document.querySelector('#dialog-title')!.classList.add('insight-summary')
  }
}

export function markResolved(card:HTMLElement,resolved:boolean){
  const title=card.querySelector('h3')
  title?.querySelector('.resolved')?.remove()
  if(!resolved || !title) return
  const badge=document.createElement('span')
  badge.className='resolved'
  badge.textContent='✓ Resolved'
  title.append(badge)
}

type Solution={report_id:string;title:string;category:string|null;region:string|null;answer:string|null;farmer:string|null;votes:number}
type Show=(title:string,message:string)=>void

function solutionCard(row:Solution,index:number){
  const link=document.createElement('a')
  link.className='verified-card'
  link.href='timeline.html?case='+encodeURIComponent(row.report_id)+'#solution'
  const rank=document.createElement('span')
  rank.textContent=String(index+1).padStart(2,'0')
  const copy=document.createElement('div')
  const title=document.createElement('strong')
  title.textContent=row.title
  const answer=document.createElement('p')
  answer.textContent=row.answer ?? 'Log in to read the accepted solution.'
  const meta=document.createElement('small')
  meta.textContent=[row.farmer,row.category,row.region].filter(Boolean).join(' · ')
  copy.append(title,answer,meta)
  const votes=document.createElement('b')
  votes.textContent=countText(row.votes,'helpful vote')+' →'
  link.append(rank,copy,votes)
  return link
}

export async function loadSolutions(full=false,signedIn=false){
  const root=document.querySelector<HTMLElement>('[data-part=ranked-solution-list]')!
  const more=document.querySelector<HTMLButtonElement>('#more-solutions')
  const client=db
  if(!client){root.textContent='Connect to Umagri to see solutions.';return}
  let offset=0
  const limit=full?12:3
  const status=document.createElement('p')
  status.setAttribute('role','status')
  root.replaceChildren()
  root.after(status)
  async function load(){
    if(!client) return
    if(more) more.disabled=true
    status.textContent='Loading solutions…'
    const {data,error}=await client.rpc('farm_verified').range(offset,offset+limit-(full?0:1))
    if(error){
      status.textContent='Solutions are unavailable right now.'
      if(more){more.hidden=false;more.disabled=false;more.textContent='Retry'}
      return
    }
    const page:Solution[]=data.slice(0,limit)
    status.textContent=!offset&&!page.length?'No accepted solutions yet. Report owners can mark a helpful comment as the solution.':''
    const cards=page.map((row,i)=>solutionCard(row,offset+i))
    root.append(...cards)
    offset+=page.length
    if(more){
      more.hidden=data.length<=limit
      more.disabled=false
      more.textContent='Load more solutions'
    }
    if(full && signedIn && page.length){
      try{
        const updates=await outcomes(page.map(row=>row.report_id))
        page.forEach((row,i)=>{
          const update=updates.find(u=>u.report_id===row.report_id)
          if(update?.followed_at) cards[i].querySelector('div')!.append(summary(update))
        })
      }catch{status.textContent='Follow-ups are temporarily unavailable.'}
    }
  }
  if(more) more.onclick=load
  await load()
}

function renderTrend(reports:Case[],show:Show){
  const note=document.querySelector<HTMLElement>('#trend-note')!
  const button=document.querySelector<HTMLButtonElement>('[data-part=explore-trends]')!
  const groups=new Map<string,{current:Case[];previous:number}>()
  const now=Date.now(),week=7*86400000
  for(const report of reports){
    const age=now-Date.parse(report.created_at)
    const name=topic(report.title)
    if(name==='Other'||age<0||age>=2*week||!Number.isFinite(age)) continue
    const group=groups.get(name)??{current:[],previous:0}
    if(age<week) group.current.push(report)
    else group.previous++
    groups.set(name,group)
  }
  // Rank by absolute growth so tiny baselines do not dominate.
  const rising=[...groups].filter(([,g])=>g.current.length>=2 && g.current.length>g.previous)
    .sort(([,a],[,b])=>(b.current.length-b.previous)-(a.current.length-a.previous))
  button.disabled=true
  if(!rising.length){
    note.textContent=[...groups.values()].some(g=>g.current.length>=2)
      ?'No issue has increased compared with the previous seven days.'
      :'Not enough recent reports to identify a trend yet.'
    return
  }
  const [name,{current,previous}]=rising[0]
  const regions=new Map<string,number>()
  for(const r of current) if(r.region) regions.set(r.region,(regions.get(r.region)||0)+1)
  const [top,next]=[...regions].sort((a,b)=>b[1]-a[1])
  const change=previous?' · ↑ '+Number(((current.length-previous)*100/previous).toFixed(1))+'%':''
  const label=document.createElement('strong')
  label.textContent=name
  note.replaceChildren(label,document.createElement('br'),current.length+' reports in the last 7 days'+change,
    document.createElement('br'),previous+' in the previous 7 days')
  if(top && top[1]!==next?.[1]) note.append(document.createElement('br'),'Most reports from '+top[0])
  button.disabled=false
  button.onclick=()=>{
    show(name,'Reports from the last seven days, grouped by title keywords.')
    const dialog=document.querySelector('dialog[open]')!
    const list=document.createElement('div')
    list.className='verified-list'
    for(const report of current.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))){
      const link=document.createElement('a')
      link.href='timeline.html?case='+encodeURIComponent(report.id)
      link.textContent=report.title+' →'
      list.append(link)
    }
    dialog.insertBefore(list,dialog.lastChild)
  }
}
