import { db } from './supabase'

type Farmer={
  item_id:string; farmer:string; experience_years:number|null; specialization:string|null
  farm_region:string|null; helpful:number; solutions:number
}

const tiers=[
  {metal:'Bronze',label:'Helpful Farmer',votes:5,answers:1},
  {metal:'Silver',label:'Trusted Contributor',votes:25,answers:5},
  {metal:'Gold',label:'Community Champion',votes:100,answers:20}
]

function medal(farmer:Farmer,compact=false){
  const tier=tiers.filter(t=>farmer.helpful>=t.votes && farmer.solutions>=t.answers).pop()
  if(!tier) return null
  const badge=document.createElement('span')
  badge.className='farmer-medal '+tier.metal.toLowerCase()
  badge.title=tier.metal+' · '+tier.label
  badge.innerHTML='<svg viewBox="0 0 24 26" width="18" height="20" aria-hidden="true"><path fill="currentColor" d="M6 14 3 25l6-3 3 3 3-3 6 3-3-11Z"/><circle cx="12" cy="10" r="9" fill="currentColor" stroke="var(--shine)" stroke-width="2"/><path fill="var(--shine)" d="m12 4 1.9 3.8 4.2.6-3 3 .7 4.2-3.8-2-3.8 2 .7-4.2-3-3 4.2-.6Z"/></svg>'
  badge.append(compact?tier.metal:badge.title)
  return badge
}

export function reputationPanel(farmer:Farmer,settings=false){
  const panel=document.createElement('div')
  panel.className='reputation-panel'
  const badge=medal(farmer)
  if(badge) panel.append(badge)
  if(!settings){
    const years=farmer.experience_years
    const details=document.createElement('p')
    details.textContent=[farmer.specialization,farmer.farm_region,years===null?null:
      years===0?'First year farming':years+' year'+(years===1?'':'s')+' of farming experience'].filter(Boolean).join(' · ')
    if(details.textContent) panel.append(details)
  }
  const stats=document.createElement('dl')
  for(const [label,value] of [['Helpful votes',farmer.helpful],['Accepted solutions',farmer.solutions]] as const){
    const block=document.createElement('div')
    const key=document.createElement('dt')
    key.textContent=label
    const count=document.createElement('dd')
    count.textContent=String(value)
    block.append(key,count)
    stats.append(block)
  }
  const info=document.createElement('details')
  info.innerHTML='<summary>How badges are earned</summary><p>Only votes and solutions from other people on shared reports count. Badges reflect community feedback and do not certify expertise.</p>'
  for(const tier of tiers){
    const line=document.createElement('p')
    line.textContent=tier.metal+' · '+tier.label+' — '+tier.votes+' votes and '+tier.answers+' accepted solution'+(tier.answers===1?'':'s')
    info.append(line)
  }
  panel.append(stats,info)
  return panel
}

export async function reputation(source_type:'self'|'comment'|'report',items:string[]){
  if(!db) return []
  const {data,error}=await db.rpc('farm_reputation',{source_type,items})
  return (error?[]:data||[]) as Farmer[]
}

// One request per group of names, even when several posts share an author.
export async function linkFarmers(source:'report'|'comment',names:Map<string,HTMLElement>){
  const ids=[...names.keys()]
  for(let i=0;i<ids.length;i+=500){
    const people=await reputation(source,ids.slice(i,i+500))
    for(const person of people){
      const name=names.get(person.item_id)
      if(!name?.isConnected) continue
      const button=document.createElement('button')
      button.type='button'
      button.className='farmer-link'
      button.textContent=person.farmer
      button.setAttribute('aria-label','View farmer profile for '+person.farmer)
      const badge=medal(person,true)
      if(badge) button.append(badge)
      button.onclick=()=>{
        const dialog=document.createElement('dialog')
        dialog.className='farmer-profile'
        dialog.setAttribute('aria-label','Farmer profile')
        const title=document.createElement('h2')
        title.textContent=person.farmer
        const close=document.createElement('button')
        close.textContent='Close'
        close.onclick=()=>dialog.close()
        dialog.onclose=()=>dialog.remove()
        dialog.append(title,reputationPanel(person),close)
        document.body.append(dialog)
        dialog.showModal()
      }
      name.replaceChildren(button)
    }
  }
}
