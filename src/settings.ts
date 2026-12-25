import { setupLanguage } from './language'
import { setupReview } from './moderation'
setupLanguage()
import { regions } from './search'
import { reputation, reputationPanel } from './reputation'
import { db } from './supabase'
import { applyTheme, saveTheme } from './theme'
const form=document.querySelector<HTMLFormElement>('#profile-form')!
const status=document.querySelector<HTMLElement>('#profile-status')!
const del=document.querySelector<HTMLButtonElement>('#delete-account')!
const deleteStatus=document.querySelector<HTMLElement>('#delete-status')!
const first=form.elements.namedItem('first') as HTMLInputElement
const last=form.elements.namedItem('last') as HTMLInputElement
function updateSection(){
  const panels=document.querySelectorAll<HTMLElement>('.settings-card > section')
  const selected=Array.from(panels).find(panel=>'#'+panel.id===location.hash) || panels[0]
  for(const panel of panels) panel.hidden=panel!==selected
  for(const link of document.querySelectorAll<HTMLAnchorElement>('.preferences nav a')){
    if(link.hash==='#'+selected.id) link.setAttribute('aria-current','location')
    else link.removeAttribute('aria-current')
  }
}
window.addEventListener('hashchange',updateSection)
updateSection()
if(!db) status.textContent='Umagri is not connected.'
else {
  const client=db
  const {data:{user}}=await client.auth.getUser()
  if(!user) location.replace('login.html')
  else {
    void setupReview().then(updateSection)
    const theme=applyTheme(user.id)
    for(const radio of document.querySelectorAll<HTMLInputElement>('input[name=theme]')){
      radio.checked=radio.value===theme
      radio.onchange=()=>saveTheme(user.id,radio.value)
    }
    const years=form.querySelector<HTMLInputElement>('[name=years]')!
    const focus=form.querySelector<HTMLInputElement>('[name=specialization]')!
    const region=form.querySelector<HTMLSelectElement>('[name=region]')!
    for(const area of regions) region.add(new Option(area,area))
    const panel=document.querySelector<HTMLElement>('#my-reputation')!
    const [farmer]=await reputation('self',[])
    if(farmer){
      years.value=String(farmer.experience_years??'')
      focus.value=farmer.specialization||''
      region.value=farmer.farm_region||''
      years.disabled=focus.disabled=region.disabled=false
      const heading=document.createElement('h3')
      heading.textContent='Community reputation'
      panel.append(heading,reputationPanel(farmer,true))
    }else panel.textContent='Farmer details and reputation are currently unavailable.'
    const {data,error}=await client.from('farm_profiles').select('first_name,last_name,full_name').eq('id',user.id).single()
    if(error) status.textContent='Could not load your profile.'
    else {
      first.value=data.first_name||''
      last.value=data.last_name||''
      if(!first.value && !last.value) status.textContent='Enter your first and last name to update your profile.'
    }
    document.querySelector<HTMLInputElement>('#account-email')!.value=user.email||''
    const button=form.querySelector('button')!
    let timer:number|undefined
    function resetSave(){
      window.clearTimeout(timer)
      button.textContent='Save profile'
    }
    form.addEventListener('input',resetSave)
    form.onsubmit=async event=>{
      event.preventDefault()
      const given=first.value.trim(), family=last.value.trim()
      if(!given || !family){status.textContent='Enter both names.';return}
      resetSave()
      status.textContent=''
      button.disabled=true
      const values={given,family,years:years.value===''?null:Number(years.value),focus_area:focus.value.trim(),area:region.value}
      const {error}=farmer ? await client.rpc('farm_save_farmer',values) : await client.rpc('farm_update_profile',{given,family})
      if(error){status.textContent='Could not save your profile. Check the settings database update.';button.disabled=false;return}
      const {error:metadataError}=await client.auth.updateUser({data:{first_name:given,last_name:family,full_name:given+' '+family}})
      if(metadataError) status.textContent='Profile saved. Account display name could not refresh yet.'
      else if(first.value.trim()===given && last.value.trim()===family && years.value===String(values.years??'') && focus.value.trim()===values.focus_area && region.value===values.area){
        button.textContent='✓ Saved'
        timer=window.setTimeout(resetSave,2200)
      }
      button.disabled=false
    }
    const review=document.querySelector<HTMLDialogElement>('#delete-review')!
    const confirmation=document.querySelector<HTMLFormElement>('#confirm-deletion')!
    const field=confirmation.querySelector('input')!
    const cancel=confirmation.querySelector('button')!
    const confirm=confirmation.querySelector<HTMLButtonElement>('.danger')!
    del.disabled=false
    del.onclick=()=>{
      confirmation.reset()
      confirm.disabled=true
      deleteStatus.textContent=''
      review.showModal()
    }
    cancel.onclick=()=>review.close()
    field.oninput=()=>{confirm.disabled=field.value!=='DELETE'}
    review.oncancel=event=>{if(field.disabled) event.preventDefault()}
    confirmation.onsubmit=async event=>{
      event.preventDefault()
      if(field.value!=='DELETE' || field.disabled) return
      field.disabled=cancel.disabled=confirm.disabled=true
      deleteStatus.textContent='Deleting account…'
      const {error}=await client.functions.invoke('delete-account')
      if(error){
        deleteStatus.textContent='Deletion could not be confirmed. Check your account before trying again.'
        field.disabled=cancel.disabled=false
        field.value=''
        return
      }
      await client.auth.signOut({scope:'local'})
      location.replace('index.html')
    }
  }
}
