import './migratePreferences'
import phrases from './translations.txt?raw'

const labels={en:'English',fil:'Filipino',ceb:'Bisaya / Cebuano'}
type Language=keyof typeof labels
let current:Language='en'
const key='umagri.language'
try{
  const saved=localStorage.getItem(key)
  if(saved==='fil'||saved==='ceb') current=saved
}catch{ /* Browser storage is optional. */ }
export const language=()=>current
const normalize=(value:string)=>value.trim().replace(/\s+/g,' ').toLowerCase()
const dictionary=new Map(phrases.trim().split(/\r?\n/).map(line=>{
  const [en,fil,ceb]=line.split('|')
  return [normalize(en),{en,fil,ceb}]
}))

function part(text:string):string{
  const get=(value:string)=>dictionary.get(normalize(value))?.[current]
  const exact=get(text)
  if(exact) return exact
  const tr=(fil:string,ceb:string)=>current==='fil'?fil:ceb
  const match=text.match(/^(.+) (liked your post|replied to your comment|marked your comment as helpful|accepted your comment as the solution|commented on your post)$/)
  if(match) return match[1]+' '+get(match[2])
  const prefix=text.match(/^(Helpful|Reply to|Comment options for|View farmer profile for|Notifications,|Most reports from|Closest matches for|Matches for|Enter the newest code sent to) (.*)$/)
  if(prefix) return (get(prefix[1])||prefix[1])+' '+prefix[2]
  const count=text.match(/^(\d+) (new )?(helpful votes?|accepted solutions?|shared reports?|comments?|likes?|repl(?:y|ies)|responses?|reports?)( →)?$/)
  if(count){
    const noun=count[3].replace(/ies$/,'y').replace(/s$/,'')
    return count[1]+(count[2]?tr(' bagong ',' bag-ong '):' ')+(noun==='like'?'like':noun==='reply'?tr('sagot','tubag'):get(noun)||noun)+(count[4]||'')
  }
  const days=text.match(/^Follow-up after (\d+) days?$/)
  if(days) return tr('Ulat pagkaraan ng ','Taho human sa ')+days[1]+tr(' araw',' ka adlaw')
  const years=text.match(/^(\d+) years? of farming experience$/)
  if(years) return years[1]+tr(' taon ng pagsasaka',' ka tuig sa pagpanguma')
  const badge=text.match(/^(.+) — (\d+) votes and (\d+) accepted solutions?$/)
  if(badge) return part(badge[1])+' — '+badge[2]+tr(' boto at ',' boto ug ')+badge[3]+' '+get('accepted solutions')
  if(text.includes(' · ')) return text.split(' · ').map(part).join(' · ')
  if(text.includes('\n')) return text.split('\n').map(part).join('\n')
  return text.replace(/^(\d+) reports in the last 7 days/,'$1 '+tr('ulat sa huling 7 araw','taho sa milabayng 7 ka adlaw'))
    .replace(/^(\d+) in the previous 7 days/,'$1 '+tr('sa nakaraang 7 araw','sa miaging 7 ka adlaw'))
    .replace(/^Notifications, (\d+) unread$/,tr('Mga abiso, $1 hindi pa nabasa','Mga pahibalo, $1 wala pa mabasa'))
    .replace(/^If (.+) is registered, we sent a one-time code. Check your spam folder too.$/,tr('Kung rehistrado ang $1, nagpadala kami ng code. Tingnan din ang spam.','Kon rehistrado ang $1, nagpadala mi og code. Susiha usab ang spam.'))
    .replace(/^“(.+)” and its comments, likes and attachment will be permanently deleted. This cannot be undone.$/,tr('Tuluyang mabubura ang “$1”, mga komento, like at kalakip. Hindi ito maibabalik.','Matangtang sa hingpit ang “$1”, mga komento, like ug gilakip. Dili kini mauli.'))
}
export function t(text:string){
  return current==='en'?text:text.replace(/\S[\s\S]*?(?=\s*$)/,part)
}

// Keep the original copy on the node so a language change never resets forms.
const originals=new WeakMap<Node,{source:string;display:string}>()
const excluded='#confirm-deletion strong,script,style,[translate=no],.feed article>p,.feed h3,.comment-content>p,.popular-case h3,.verified-card strong,.verified-card>div>p,.farmer-profile h2,.outcome p:not([role]),.verified-list a,.avatar,.comment-avatar'
function localize(node:Node){
  const host=node instanceof Attr?node.ownerElement:node.parentElement
  if(!host || host.closest(excluded)) return
  if(node instanceof Text && host.matches('.farmer-link,.comment-heading strong,.feed header strong,.greeting,.reputation-panel>p')) return
  if(host instanceof HTMLOptionElement && !host.hasAttribute('value')) host.value=host.text
  const value=node.nodeValue
  if(!value?.trim()) return
  const previous=originals.get(node)
  const source=previous?.display===value?previous.source:value
  const display=t(source)
  originals.set(node,{source,display})
  if(display!==value) node.nodeValue=display
}
const attributes=['aria-label','placeholder','title','alt']
function render(root:Node){
  if(root.nodeType===Node.TEXT_NODE) return localize(root)
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT)
  do{
    const node=walker.currentNode
    if(node instanceof Text) localize(node)
    if(node instanceof Element) for(const key of attributes){
      const attr=node.getAttributeNode(key)
      if(attr) localize(attr)
    }
  }while(walker.nextNode())
}

export function setupLanguage(){
  const existing=document.querySelector<HTMLButtonElement>('[data-part=language-selector]')
  const trigger=existing||document.createElement('button')
  trigger.type='button'
  trigger.classList.add('language-trigger')
  trigger.setAttribute('aria-label','Language')
  if(!existing){
    const anchor=document.querySelector('.settings-back,[data-part=account-navigation-row]')
    if(anchor?.matches('.settings-back')) anchor.after(trigger)
    else anchor?.append(trigger)
  }
  const menu=document.createElement('div')
  menu.className='language-menu'
  menu.popover='auto'
  menu.translate=false
  trigger.popoverTargetElement=menu
  document.body.append(menu)
  function position(){
    const rect=trigger.getBoundingClientRect()
    menu.style.top=Math.max(6,Math.min(rect.bottom+5,innerHeight-160))+'px'
    menu.style.left=Math.max(6,Math.min(rect.right-190,document.documentElement.clientWidth-196))+'px'
  }
  menu.addEventListener('beforetoggle',position)
  window.addEventListener('resize',position)
  window.addEventListener('scroll',()=>{if(menu.matches(':popover-open')) position()},{passive:true})
  function refresh(){
    document.documentElement.lang=current
    const label=trigger.querySelector('p')||trigger
    label.textContent=current.toUpperCase()
    for(const option of menu.querySelectorAll('button')) option.setAttribute('aria-pressed',String(option.lang===current))
    render(document.documentElement)
  }
  for(const [code,name] of Object.entries(labels)){
    const option=document.createElement('button')
    option.textContent=name
    option.lang=code
    option.onclick=()=>{
      current=code as Language
      try{localStorage.setItem(key,current)}catch{}
      menu.hidePopover()
      refresh()
      for(const select of document.querySelectorAll<HTMLSelectElement>('.post-tools select:not(:disabled)')){
        select.value=current
        select.dispatchEvent(new Event('change'))
      }
      trigger.focus()
    }
    menu.append(option)
  }
  refresh()
  const observer=new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='attributes'){
        const attr=(record.target as Element).getAttributeNode(record.attributeName!)
        if(attr) localize(attr)
      }else if(record.type==='characterData') localize(record.target)
      else for(const node of record.addedNodes) if(node.isConnected) render(node)
    }
  })
  observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributeFilter:attributes})
}
