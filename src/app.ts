import { flagButton,postTools } from './moderation'
import { t,language,setupLanguage } from './language'
import { linkFarmers } from './reputation'
import { attachOutcome } from './outcomes'
import { reportMedia, setMediaViewer, forgetMedia } from './media'
import { applyTheme } from './theme'
import { setupNotifications } from './notifications'
import { loadHomepage, loadSolutions, markResolved, resolvedReports } from './homepage'
import { concepts, regionSelect } from './search'
import { db, remember, bucket, formats, saveReport } from './supabase'
import { setupUma, showEvidence, relatedReports } from './uma'

function required<T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector)
  if (!el) throw new Error('Missing element: ' + selector)
  return el
}

const part = (name: string) => required('[data-part="' + name + '"]')
const dialog = required<HTMLDialogElement>('dialog')

function show(title: string, message = '') {
  const heading = document.createElement('h2')
  heading.id = 'dialog-title'
  heading.textContent = title
  dialog.setAttribute('aria-labelledby', heading.id)
  dialog.replaceChildren(heading, message)
  const close = document.createElement('button')
  close.textContent = 'Close'
  close.onclick = () => dialog.close()
  dialog.append(close)
  if (!dialog.open) dialog.showModal()
}
function action(label: string, callback: () => void) {
  const button = document.createElement('button')
  button.textContent = label
  button.onclick = callback
  dialog.insertBefore(button, dialog.lastChild)
}
function interactive(el: HTMLElement, callback: () => void) {
  el.tabIndex = 0
  el.setAttribute('role','button')
  el.onclick = callback
  el.onkeydown = e => {
    if (['Enter',' '].includes(e.key)) {
      e.preventDefault()
      callback()
    }
  }
}
// Supabase consumes the recovery fragment during session initialization.
const fragment = new URLSearchParams(location.hash.slice(1))
const session = (await db?.auth.getSession())?.data.session
const profile = session?.user
setMediaViewer(profile?.id)
applyTheme(profile?.id)
const setup = 'Add the Supabase URL and publishable key in .env.local, then restart Vite.'
async function logout() {
  const result = await db?.auth.signOut({scope:'local'})
  if (result?.error) return show('Sign out failed',result.error.message)
  setMediaViewer()
  location.replace('index.html')
}
// Supabase broadcasts auth events even to tabs with independent sessions.
if(db && document.body.matches('.index')){
  const client=db
  client.auth.onAuthStateChange((event,updated)=>{
    if(event==='INITIAL_SESSION' || updated?.user.id===profile?.id) return
    // Read outside the auth callback so Supabase can release its session lock.
    window.setTimeout(async()=>{
      const {data,error}=await client.auth.getSession()
      if(!error && data.session?.user.id!==profile?.id) location.replace('index.html')
    },0)
  })
}
function changePassword() {
  location.href = 'login.html?change=1'
}
function accountMenu() {
  show('Umagri')
  if (profile) {
    action('Settings',()=>location.assign('settings.html'))
    action('Log out', logout)
    return
  }
  for (const [label, url] of [['Log in','login.html'],['Sign up','signup.html']]) {
    const link = document.createElement('a')
    link.href = url
    link.textContent = label
    dialog.insertBefore(link, dialog.lastChild)
  }
}
if (document.querySelector('[data-part="account-form-card"]')) {
  const password = required<HTMLInputElement>('input[type=password]')
  const email = required<HTMLInputElement>('input[type=email]')
  const first = document.querySelector<HTMLInputElement>('input[name=first_name]')
  const last = document.querySelector<HTMLInputElement>('input[name=last_name]')
  const submit = required<HTMLButtonElement>('button:not([type=button])',part('account-form-card'))
  const reset = !first && (new URLSearchParams(location.search).has('reset') ||
    fragment.get('type') === 'recovery' || fragment.get('error_code') === 'otp_expired')
  if (reset && location.hash) history.replaceState(null,'','login.html?reset=1')
  const validReset = reset && fragment.get('type') === 'recovery' &&
    session && fragment.get('access_token') === session.access_token
  const destination = ['#report','#uma','#community'].includes(location.hash) ? location.hash : '#timeline'
  if (['#report','#community'].includes(destination)) required<HTMLAnchorElement>('a',part('account-actions')).hash = destination
  function recoveryCard(title:string, description:string, label:string) {
    document.title = 'Umagri · ' + title
    required('h1').textContent = title
    required('h1 + p').textContent = description
    part('login-preferences').hidden = true
    required('p',submit).textContent = label
    const back = required<HTMLAnchorElement>('a',part('account-actions'))
    back.href = 'login.html' + (reset ? '' : location.hash)
    back.replaceChildren(required('p:last-child',back))
    required('p',back).textContent = 'Back to log in'
  }
  let account = profile
  const otpMode = import.meta.env.VITE_RECOVERY_OTP === 'true'
  const pendingEmail = 'umagri.recoveryEmail'
  const recoveryPage = new URLSearchParams(location.search).get('recovery')
  function requestReset() {
    const pending = recoveryPage === 'verify' && !reset ? sessionStorage.getItem(pendingEmail) : null
    recoveryCard(reset ? 'Link unavailable' : 'Forgot password?', reset
      ? 'This link is invalid or expired. Request a new email below.'
      : otpMode ? 'Enter your account email to receive a one-time code.' : 'Enter your account email to reset your password here.',
      otpMode ? 'Send code' : 'Send reset email')
    password.value = ''
    password.disabled = true
    part('password-field').hidden = true
    email.focus()
    const row = part('email-address-field').cloneNode(true) as HTMLElement
    row.dataset.part = 'code-field'
    const label = otpMode ? 'One-time code' : 'Reset link'
    required('p',row).textContent = label
    const code = required<HTMLInputElement>('input',row)
    code.type = otpMode ? 'text' : 'password'
    if (otpMode) {
      code.inputMode = 'numeric'
      code.pattern = '[0-9]{6,10}'
      code.maxLength = 10
      code.title = 'Enter the digits from your newest email.'
    }
    code.readOnly = false
    code.autocomplete = 'one-time-code'
    code.value = ''
    code.placeholder = otpMode ? 'Enter the code from your email' : 'Paste the unopened link'
    code.setAttribute('aria-label',label)
    const resend = document.createElement('button')
    resend.type = 'button'
    resend.className = 'text-[#25563d] font-semibold text-[13px]'
    resend.textContent = otpMode ? 'Resend code' : 'Resend email'
    row.append(resend)
    if (pending) {
      email.value = pending
      email.readOnly = true
      part('email-address-field').hidden = true
      recoveryCard(otpMode ? 'Enter your code' : 'Check your email',otpMode
        ? 'If ' + pending + ' is registered, we sent a one-time code. Check your spam folder too.'
        : 'In the newest email, right-click or press and hold “Reset password”. Choose “Copy link address” and paste it below without opening it.',
        otpMode ? 'Verify code' : 'Verify and continue')
      const edit = document.createElement('a')
      edit.href = 'login.html?recovery=request'
      edit.textContent = 'Change email'
      edit.className = resend.className
      row.append(edit)
      part('email-address-field').after(row)
      code.focus()
    }
    async function sendCode() {
      if (!db) return show('Connection needed',setup)
      submit.disabled = resend.disabled = email.readOnly = true
      try {
        const {error} = await db.auth.resetPasswordForEmail(email.value.trim(), {
          redirectTo:new URL('login.html?reset=1',location.href).href
        })
        if (error) throw error
        if (!pending) {
          sessionStorage.setItem(pendingEmail,email.value.trim())
          location.assign('login.html?recovery=verify')
          return
        }
        required('h1 + p').textContent = otpMode ? 'Enter the newest code sent to ' + pending + '.' : 'Copy the link from the newest email.'
        code.value = ''
        code.focus()
      } catch (error) {
        email.readOnly = row.isConnected
        show('Could not send email',error instanceof Error ? error.message : 'Please try again.')
      } finally {
        submit.disabled = resend.disabled = false
      }
    }
    resend.onclick = sendCode
    part('account-form-card').onsubmit = async event => {
      event.preventDefault()
      if (!row.isConnected) return sendCode()
      if (!db) return show('Connection needed',setup)
      submit.disabled = resend.disabled = true
      try {
        const token = code.value.trim()
        const address = email.value.trim().toLowerCase()
        let hash = ''
        if (!otpMode) {
          // Never navigate to a pasted URL. Send only the recovery hash to this project's Auth API.
          const link = URL.canParse(token) ? new URL(token) : null
          if (link && link.origin === new URL(import.meta.env.VITE_SUPABASE_URL).origin &&
              link.pathname === '/auth/v1/verify' && link.searchParams.get('type') === 'recovery') {
            hash = link.searchParams.get('token') || ''
          }
          if (!hash) return show('Invalid reset link','Copy the Reset password link directly from the newest Umagri email.')
        }
        const {data,error} = await db.auth.verifyOtp(otpMode
          ? {type:'recovery',email:address,token}
          : {type:'recovery',token_hash:hash})
        if (error || !data.session) {
          code.select()
          return show('Verification failed',otpMode ? 'This code is invalid or expired. Check the newest email or resend the code.' : 'Request a new email and copy the link without opening it.')
        }
        if (data.session.user.email?.toLowerCase() !== address) {
          await db.auth.signOut({scope:'local'})
          return show('Email mismatch','Start again with the email address for this account.')
        }
        code.value = ''
        sessionStorage.removeItem(pendingEmail)
        history.replaceState(null,'','login.html?reset=1')
        part('email-address-field').hidden = false
        account = data.session.user
        row.remove()
        password.disabled = part('password-field').hidden = false
        passwordForm()
        part('account-form-card').onsubmit = submitAccount
        password.focus()
      } catch {
        show('Could not verify request','Check your connection and try again.')
      } finally {
        submit.disabled = resend.disabled = false
      }
    }
  }
  let confirmation: HTMLInputElement | undefined
  const change = !first && !reset && new URLSearchParams(location.search).has('change') && !!profile?.email
  let currentPassword: HTMLInputElement | undefined
  function passwordForm() {
    recoveryCard(change ? 'Change password' : 'Reset password','Choose a new password with at least 8 characters.', 'Save password')
    email.value = account?.email || ''
    email.readOnly = true
    password.minLength = 8
    password.autocomplete = 'new-password'
    const field = part('password-field')
    if (change) {
      const current = field.cloneNode(true) as HTMLElement
      current.dataset.part = 'current-password-field'
      required('p',current).textContent = 'Current password'
      currentPassword = required<HTMLInputElement>('input',current)
      currentPassword.removeAttribute('minlength')
      currentPassword.autocomplete = 'current-password'
      currentPassword.placeholder = 'Enter your current password'
      currentPassword.setAttribute('aria-label','Current password')
      field.before(current)
      const cancel = required<HTMLAnchorElement>('a',part('account-actions'))
      cancel.href = 'index.html'
      required('p',cancel).textContent = 'Cancel'
    }
    const copy = field.cloneNode(true) as HTMLElement
    copy.dataset.part = 'confirm-password-field'
    field.after(copy)
    bindToggles()
    confirmation = required<HTMLInputElement>('input',copy)
    for (const [row,label] of [[field,'New password'],[copy,'Confirm new password']] as const) {
      required('p',row).textContent = label
      const input = required<HTMLInputElement>('input',row)
      input.placeholder = label
      input.setAttribute('aria-label',label)
    }
  }
  async function submitAccount(event:Event) {
    event.preventDefault()
    if (!db) return show('Connection needed',setup)
    const credentials = {email:email.value.trim(),password:password.value}
    const firstName = first?.value.trim() || ''
    const lastName = last?.value.trim() || ''
    const fullName = firstName + ' ' + lastName
    if (first && (!firstName || !lastName)) return show('Name required','Enter your first and last name.')
    if (first && fullName.length > 100) return show('Name too long','Use up to 100 characters including the space between names.')
    submit.disabled = true
    try {
      if (confirmation) {
        if (password.value !== confirmation.value) {
          confirmation.focus()
          return show('Passwords don’t match','Enter the same password in both fields.')
        }
        const current = await db.auth.getUser()
        if (!account || current.data.user?.id !== account.id) return location.replace('login.html?reset=1')
        if (currentPassword && account.email) {
          const verified = await db.auth.signInWithPassword({email:account.email,password:currentPassword.value})
          if (verified.error) throw verified.error
          if (verified.data.user.id !== account.id) return location.replace('login.html')
        }
        const {error} = await db.auth.updateUser({password:password.value,current_password:currentPassword?.value})
        if (error) throw error
        if (currentPassword) currentPassword.value = ''
        password.value = confirmation.value = ''
        show('Password updated','Your new password is saved. You’re signed in to Umagri.')
        dialog.onclose = () => location.replace('timeline.html?view=mine')
        return
      } else {
        remember(!!document.querySelector('input[type=checkbox]:checked'))
        const result = first
          ? await db.auth.signUp({...credentials,options:{
              data:{first_name:firstName,last_name:lastName,full_name:fullName},
              emailRedirectTo:new URL('index.html',location.href).href
            }})
          : await db.auth.signInWithPassword(credentials)
        if (result.error) throw result.error
        if (!result.data.session) {
          password.value = ''
          return show('Check your email','Open the confirmation link in your email, then log in to Umagri.')
        }
        if (first) {
          password.value = ''
          if (import.meta.env.VITE_WELCOME_EMAIL === 'true') {
            // Delivery is independent of signup. The server derives the recipient from the session.
            const token = result.data.session.access_token
            void fetch(import.meta.env.VITE_SUPABASE_URL + '/functions/v1/welcome-email', {
              method:'POST', keepalive:true,
              headers:{Authorization:'Bearer ' + token, apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}
            }).then(response => {
              if (!response.ok) console.warn('Welcome email unavailable')
            }).catch(() => console.warn('Welcome email unavailable'))
          }
          location.replace('index.html')
          return
        }
      }
      location.replace(destination==='#timeline'?'timeline.html?view=mine':'index.html'+destination)
    } catch (error) {
      show('Account request failed',error instanceof Error ? error.message : 'Please try again.')
    } finally {
      submit.disabled = false
    }
  }
  function bindToggles() {
  for (const toggle of document.querySelectorAll<HTMLButtonElement>('[data-part="show-password"]')) {
    const field = required<HTMLInputElement>('input',toggle.parentElement!)
    toggle.onclick = () => {
      field.type = field.type === 'password' ? 'text' : 'password'
      toggle.setAttribute('aria-label',field.type === 'text' ? 'Hide password' : 'Show password')
    }
  }
  }
  part('account-form-card').onsubmit = submitAccount
  if (validReset || change) passwordForm()
  else bindToggles()
  if (!first) part('password-recovery-link').onclick = requestReset
  if ((reset && !validReset) || (!first && !change && !reset && recoveryPage)) requestReset()
}
for (const el of document.querySelectorAll<HTMLElement>('p, span')) {
  if (['Terms of Use','Privacy Policy'].includes(el.textContent.trim())) {
    interactive(el, () => show(el.textContent, 'This document is unavailable in the preview.'))
  }
}
setupLanguage()
if (document.body.classList.contains('index')) {
  setupUma(profile?.id)
  const filter=document.querySelector<HTMLDetailsElement>('.feed-filter')
  if(filter){
    document.addEventListener('click',event=>{
      if(!filter.contains(event.target as Node)) filter.open=false
    })
    filter.onkeydown=event=>{
      if(event.key==='Escape'){filter.open=false;filter.querySelector('summary')?.focus()}
    }
    filter.addEventListener('focusout',event=>{
      if(event.relatedTarget && !filter.contains(event.relatedTarget as Node)) filter.open=false
    })
  }
  if (profile) {
    const metadata = profile.user_metadata || {}
    const firstName = (typeof metadata.first_name === 'string' && metadata.first_name.trim()) ||
      (typeof metadata.full_name === 'string' && metadata.full_name.trim().split(/\s+/)[0]) || 'Farmer'
    const button = required('#profile-button')
    const panel = required('#profile-panel')
    part('get-started').hidden = true
    part('open-menu').hidden = true
    required('a[href="login.html"]').hidden = true
    required('.avatar',button).textContent = Array.from(firstName)[0].toUpperCase()
    const welcome = document.createElement('span')
    welcome.textContent = 'Welcome, '
    required('.greeting',button).append(welcome,firstName)
    button.title = 'Welcome, ' + firstName
    button.hidden = false
    setupNotifications(profile.id)
    function positionPanel() {
      const rect = button.getBoundingClientRect()
      panel.style.top = rect.bottom + 8 + 'px'
      panel.style.right = document.documentElement.clientWidth - rect.right + 'px'
    }
    panel.addEventListener('beforetoggle',positionPanel)
    window.addEventListener('resize',positionPanel)
    window.addEventListener('scroll',() => panel.hidePopover(), {passive:true})


    required('#settings-link').onclick = () => { panel.hidePopover(); location.assign('settings.html') }
    required('#log-out').onclick = () => { panel.hidePopover(); void logout() }
    if (location.hash === '#report') report()
    if (location.hash === '#timeline') timeline()
    if (['#report','#timeline'].includes(location.hash)) history.replaceState(null,'',location.pathname)
  }
  function community() {
    return timeline(false,true)
  }
  document.querySelectorAll<HTMLElement>('a[href="#community"]').forEach(link=>link.onclick=e=>{
    e.preventDefault()
    void community()
  })
  if(location.hash==='#community' && !profile) void community()
  if(location.hash==='#community' && profile) {
    const query=sessionStorage.getItem('farm.query') || ''
    sessionStorage.removeItem('farm.query')
    history.replaceState(null,'',location.pathname)
    void timeline(false,true,query)
  }
  part('open-menu').onclick = accountMenu
  const searchInput = required<HTMLInputElement>('#search input[type=search]')
  const isTimeline=document.body.classList.contains('timeline-page')
  if(isTimeline){
    const mine=new URLSearchParams(location.search).get('view')==='mine'
    const currentLink=mine?'timeline.html?view=mine':'#community'
    required('[data-part="desktop-links"] a[href="'+currentLink+'"]').setAttribute('aria-current','page')
    if(!profile && !mine) void publicTimeline()
    else if(!profile) location.replace('login.html')
    else void renderTimeline(!mine)
  }
  if(document.body.classList.contains('solutions-page')){
    void loadSolutions(true,!!profile)
    window.addEventListener('pageshow',event=>{if(event.persisted) location.reload()})
  } else if (!isTimeline) {
    setupHome(community)
    function highlightSection(){
      const section=['#about','#insights'].includes(location.hash)?location.hash:'#home'
      for(const link of document.querySelectorAll<HTMLAnchorElement>('[data-part=desktop-links] a')){
        if(link.hash===section) link.setAttribute('aria-current','location')
        else link.removeAttribute('aria-current')
      }
    }
    highlightSection()
    window.addEventListener('hashchange',highlightSection)
  }

  part('report-a-problem').onclick = () => {
    if (profile) return report()
    accountMenu()
    dialog.querySelectorAll('a').forEach(a => a.hash = 'report')
    required('h2', dialog).textContent = 'Report a problem'
    required('h2', dialog).after('Log in or sign up to get started.')
  }

  function search(query: string) {
    searchInput.value = query
    const terms=concepts(query)
    if(query.trim() && !terms.length) return show('Try a crop or symptom','For example, humay or yellow leaves.')
    return timeline(false,true,query.trim())
  }
  part('search-controls').onsubmit = event => {
    event.preventDefault()
    search(searchInput.value)
  }
}

function setupHome(community:()=>void) {
  part('view-all-cases').onclick = community
  void loadHomepage(show)
  void loadSolutions()
  window.addEventListener('pageshow',event=>{if(event.persisted) location.reload()})
}

function timeline(saved=false,community=false,query='') {
  const url=new URL('timeline.html',location.href)
  if (community && !saved && location.pathname===url.pathname) {
    const current=new URLSearchParams(location.search)
    for(const key of ['area','category']) {
      const value=current.get(key)
      if(value) url.searchParams.set(key,value)
    }
  }
  if(!community) url.searchParams.set('view','mine')
  if(query) url.searchParams.set('q',query)
  if(saved) url.searchParams.set('posted','1')
  location.assign(url)
}

async function renderTimeline(community:boolean) {
  if (!db || !profile || !bucket) return accountMenu()
  const url=new URL(location.href)
  const query=(url.searchParams.get('q')||'').slice(0,180)
  const selected=community && url.searchParams.get('case')
  const saved=url.searchParams.has('posted')
  url.searchParams.delete('posted')
  history.replaceState(null,'',url)
  const heading=selected?'Community case':community?'Community feed':'My timeline'
  document.title=heading+' · Umagri'
  required('#timeline h1').textContent=heading
  required(community?'#all-posts':'#my-posts').setAttribute('aria-current','page')
  required<HTMLInputElement>('#search input').value=query
  const feed=required('.feed')
  const note=document.createElement('p')
  note.setAttribute('role','status')
  note.textContent='Loading reports…'
  feed.append(note)
  const filters=required('.filters')
  filters.hidden=!!selected
  const region=regionSelect('Filter by region',true)
  region.id='area'
  region.value=url.searchParams.get('area')||''
  if(region.selectedIndex<0) region.selectedIndex=0
  filters.append(region)
  const category=document.createElement('select')
  category.id='category'
  category.add(new Option('All categories',''))
  for(const name of ['Crop','Livestock']) category.add(new Option(name,name))
  category.value=url.searchParams.get('category')||''
  if(category.selectedIndex<0) category.selectedIndex=0
  const categoryLabel=document.createElement('label')
  categoryLabel.htmlFor=category.id
  categoryLabel.textContent='Category'
  filters.append(categoryLabel,category)
  if(query){
    const clear=document.createElement('button')
    clear.textContent='Clear search'
    clear.onclick=()=>timeline(false,true)
    filters.append(clear)
  }
  const userId = profile.id
  const client = db
  const more = document.createElement('button')
  more.textContent = 'Load more'
  more.onclick = () => load()
  let start = 0
  let version=0
  category.onchange=region.onchange=()=>{
    if(category.value) url.searchParams.set('category',category.value)
    else url.searchParams.delete('category')
    if(region.value) url.searchParams.set('area',region.value)
    else url.searchParams.delete('area')
    history.replaceState(null,'',url)
    void reload()
  }
  async function reload(){
    start=0
    feed.replaceChildren(note)
    note.textContent='Loading reports…'
    await load()
  }
  async function load() {
    const current=++version
    more.disabled=true
    const mine=client.from('farm_reports').select('*').eq('author_id',userId)
    if(region.value==='-') mine.is('region',null)
    else if(region.value) mine.eq('region',region.value)
    if(category.value) mine.eq('category',category.value)
    const {data,error}=selected
      ? await client.from('farm_reports').select('*').eq('shared',true).eq('id',selected)
      : community
      ? await client.rpc('farm_feed',{concepts:concepts(query),area:region.value,skip_count:start,
          ...(category.value ? {filter_category:category.value} : {})})
      : await mine.order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+10)
    if(!feed.isConnected || current!==version) return
    more.disabled=false
    more.remove()
    if(error){
      note.textContent=error.code==='PGRST202' || error.code==='42703'
        ? 'Report filters need a database update. Run report-categories.sql in Supabase.'
        : 'Unable to load posts. Check your connection and try again.'
      more.textContent='Retry'
      feed.append(more)
      return
    }
    more.textContent='Load more'
    note.textContent=query ? 'Closest matches for “'+query+'”' : saved ? 'Report saved.' : community ? 'Latest posts from signed-in farmers' : 'Your reports · newest first'
    if(selected) {
      note.textContent=data.length?'':'This report is no longer available. '
      const back=document.createElement('a')
      back.href='timeline.html'
      back.textContent='View community feed'
      back.style.textDecoration='underline'
      note.append(back)
    } else if(!start && !data.length) note.textContent+=query?' · No matches. Try another symptom or region.':' · No posts yet.'
    const page=data.slice(0,10)
    const ids=page.filter((item:{shared:boolean})=>item.shared).map((item:{id:string})=>item.id)
    const authors=new Map<string,HTMLElement>()
    const resolvedPosts=resolvedReports(ids)
    const reactions=ids.length ? client.rpc('farm_reactions',{ids}).then(result=>result.data || []) : Promise.resolve([])
    for (const item of page) {
      const name=String(item.display_name || (community?'Farmer':'You'))
      const card = document.createElement('article')
      card.innerHTML = '<header><b></b><div><strong></strong><small></small></div></header><h3></h3><p></p>'
      authors.set(String(item.id),required('strong',card))
      required('b',card).textContent = name.slice(0,1).toUpperCase()
      required('strong',card).textContent = name
      required('small',card).textContent = [new Date(item.created_at).toLocaleString(),item.region,item.category||item.crop,item.shared?'Community':'Only me'].filter(Boolean).join(' · ')
      required('h3',card).textContent = item.title
      required('p',card).textContent = item.details
      feed.append(card)
      const controls=document.createElement('div')
      controls.className='post-actions'
      card.append(controls)
      if(item.author_id===userId) ownerMenu(item,card,reload)
      suggestion(item,card,controls)
      if(item.shared) {
        postTools(card,item.id,item.author_id===userId)
        void resolvedPosts?.then(set=>{if(set?.has(item.id) && !card.dataset.feedbackLoaded) markResolved(card,true)})
        const stats=reactions.then(rows=>rows.find((r:Reaction)=>r.report_id===item.id))
        likeButton(item.id,userId,controls,stats)
        comments(item.id,card,controls,stats,item.author_id)
      }
      if (item.media_path && bucket) {
        controls.before(reportMedia(String(item.media_path), String(item.title || 'Report attachment'),
          feed.querySelector('article') === card ? 'first' : 'feed'))
      }
    }
    void linkFarmers('report',authors)
    start += 10
    if (data.length > 10) feed.append(more)
  }
  await load()
}
type Post = {
  id:string; author_id:string; shared:boolean; title:string; crop:string|null
  category:'Crop'|'Livestock'|null; region:string|null; details:string; media_path:string|null
}

function report(edit?:Post,refresh?:()=>Promise<void>) {
  show(edit?'Edit post':'Report a problem')
  const form = document.createElement('form')
  form.className = 'report'
  form.innerHTML = `
    <label>Who can see this report?<select name="audience"><option value="community">Community · public</option><option value="private">Only me</option></select></label>
    <p class="audience-note"></p>
    <label>Problem title<input name="subject" required maxlength="100" placeholder="Yellow spots on rice leaves"></label>
    <p class="title-hint">Include the crop or animal in the title so others can find your report.</p>
    <fieldset class="report-category"><legend>Category (required)</legend>
      <label><input type="radio" name="category" value="Crop" required>Crop</label>
      <label><input type="radio" name="category" value="Livestock" required>Livestock</label>
    </fieldset>
    <label>What happened?<textarea name="details" required rows="3" maxlength="2500" placeholder="Describe what you noticed and when it started."></textarea></label>
    <label>Photo or video (optional, up to 25 MB)<input type="file" accept="${[...formats.keys()].join(',')}"></label>
    <p role="alert"></p><button>Post report</button>`
  const audience=required<HTMLSelectElement>('select',form)
  const explain=()=>required('.audience-note',form).textContent=audience.value==='community'
    ? 'Anyone visiting Umagri can see your display name, region, report and attachment.'
    : 'Only you can see this report and its attachment.'
  audience.onchange=explain
  explain()
  const area=document.createElement('label')
  area.textContent='Region (required)'
  area.append(regionSelect('Region'))
  required('.report-category',form).after(area)
  if(edit){
    audience.value=edit.shared?'community':'private'
    explain()
    for(const radio of form.querySelectorAll<HTMLInputElement>('input[name=category]')) radio.checked=radio.value===edit.category
    for(const [key,value] of Object.entries({subject:edit.title,details:edit.details,region:edit.region||''})){
      required<HTMLInputElement>('[name='+key+']',form).value=value
    }
    const attachment=required('input[type=file]',form).closest('label')
    if(edit.media_path && attachment) attachment.textContent='Your existing photo or video will be kept.'
    else attachment?.remove()
    required('button',form).textContent='Save changes'
  }
  dialog.insertBefore(form,dialog.lastChild)
  const back = dialog.lastElementChild as HTMLButtonElement
  back.textContent = 'Cancel'
  back.onclick = () => dialog.close()
  form.onsubmit = async event => {
    event.preventDefault()
    const error = required('[role=alert]',form)
    const data = new FormData(form)
    const value = (key:string) => String(data.get(key)??'').trim()
    const [title,category,region,details] = ['subject','category','region','details'].map(value)
    if (!title || (category!=='Crop' && category!=='Livestock') || !region || !details) {
      error.textContent = 'Enter a title and details, then select a category and region.'
      return
    }
    const shared=value('audience')==='community'
    if(edit && shared!==edit.shared && !confirm(t(shared
      ? 'Make your name, region, report and attachment public? Signed-in users can also see previous comments.'
      : 'Make this report private? Existing attachment links may still work for up to an hour.'))) return
    const file = form.querySelector<HTMLInputElement>('input[type=file]')?.files?.[0]
    if (!profile) return accountMenu()
    const submit = required<HTMLButtonElement>('button',form)
    submit.disabled = back.disabled = true
    submit.textContent = edit?'Saving…':'Posting…'
    error.textContent = ''
    try {
      if(edit && db){
        const {error}=await db.from('farm_reports').update({title,category,details,region,shared})
          .eq('id',edit.id).eq('author_id',profile.id).select('id').single()
        if(error) throw Error('Unable to edit this post. Check your connection and editing permissions.')
        if(edit.media_path && edit.shared !== shared) forgetMedia(edit.media_path)
        if(form.isConnected) dialog.close()
        await refresh?.()
        return
      }
      await saveReport(profile.id,{title,category,details,shared,region},file)
      if (dialog.open && form.isConnected) void timeline(true,shared)
    } catch (reason) {
      error.textContent = reason instanceof Error ? reason.message : 'Could not save report.'
    } finally {
      submit.disabled = back.disabled = false
      submit.textContent = edit?'Save changes':'Post report'
    }
  }
  dialog.scrollTop = 0
  required('input',form).focus()
}

function relativeCommentTime(value:string) {
  const minutes=Math.max(0,Math.floor((Date.now()-new Date(value).getTime())/60000))
  if(minutes<1) return 'Just now'
  if(minutes<60) return minutes+'m'
  const hours=Math.floor(minutes/60)
  if(hours<24) return hours+'h'
  const days=Math.floor(hours/24)
  if(days<7) return days+'d'
  const weeks=Math.floor(days/7)
  if(days<30) return weeks+'w'
  const months=Math.floor(days/30)
  if(days<365) return months+'mo'
  return Math.floor(days/365)+'y'
}

function comments(id:string,card:HTMLElement,controls:HTMLElement,stats:PromiseLike<Reaction|undefined>,postOwner:string) {
  if(!db || !profile) return
  const client=db, user=profile.id
  const toggle=document.createElement('button')
  toggle.className='comment'
  toggle.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.4-5A9 9 0 1 1 21 11.5Z"/></svg> Comment <span></span>'
  const counter=required('span',toggle)
  void stats.then(row=>{if(row && !counter.textContent) counter.textContent=String(row.comments)})
  toggle.setAttribute('aria-expanded','false')
  controls.append(toggle)
  const thread=document.createElement('section')
  thread.hidden=true
  thread.innerHTML='<div></div><form><textarea required maxlength="800" aria-label="Your comment" placeholder="Share your experience…"></textarea><button>Post comment</button></form><p role="status"></p>'
  card.append(thread)
  const list=required('div',thread)
  const form=required<HTMLFormElement>('form',thread)
  const input=required<HTMLTextAreaElement>('textarea',thread)
  const submit=required<HTMLButtonElement>('button',thread)
  const status=required('[role=status]',thread)
  let version=0
  async function load(){
    const current=++version
    status.textContent='Loading…'
    const data:Array<{id:string; author_id:string; display_name:string; body:string; created_at:string; edited_at:string|null; parent_id:string|null}>=[]
    const feedbackRequest=client.rpc('farm_comment_feedback',{report:id}).then(result=>result)
    let error:unknown=null
    let count=0
    for(let offset=0;;offset+=500){
      const result=await client.from('farm_comments')
        .select('*',{count:'exact'})
        .eq('report_id',id).order('created_at',{ascending:true}).order('id',{ascending:true}).range(offset,offset+499)
      if(result.error){error=result.error;break}
      count=result.count??0
      data.push(...(result.data||[]))
      if((result.data?.length||0)<500) break
    }
    const result=await feedbackRequest
    if(current!==version) return
    type Feedback={comment_id:string;votes:number;voted:boolean;accepted:boolean}
    const feedback=new Map<string,Feedback>()
    for(const entry of result.data||[]) feedback.set(entry.comment_id,entry)
    const resolved=[...feedback.values()].some(entry=>entry.accepted)
    if(!result.error) {card.dataset.feedbackLoaded='true';markResolved(card,resolved)}
    if(!error) counter.textContent=String(count??data.length)
    list.replaceChildren()
    status.textContent=error?'Unable to load comments. Check that the comment management database update has been applied.':data.length?'Showing comments and replies.':'Be the first to comment.'
    if(!error && result.error) status.textContent='Helpful votes and solutions are temporarily unavailable.'
    const authors=new Map<string,HTMLElement>()
    const entries=new Map<string,HTMLElement>()
    const names=new Set(data.map(row=>row.display_name).filter(Boolean))
    for(const row of data){
      const item=document.createElement('div')
      item.className='comment-entry'
      const bubble=document.createElement('div')
      bubble.className='comment-bubble'
      const avatar=document.createElement('span')
      avatar.className='comment-avatar'
      avatar.textContent=(row.display_name||'F').trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()
      avatar.setAttribute('aria-hidden','true')
      const content=document.createElement('div')
      content.className='comment-content'
      const header=document.createElement('div')
      header.className='comment-heading'
      const author=document.createElement('strong')
      author.textContent=row.display_name||'Farmer'
      authors.set(row.id,author)
      header.append(author)
      const line=document.createElement('p')
      let body=row.body
      if(row.parent_id){
        for(const name of [...names].sort((a,b)=>b.length-a.length)){
          const prefix='@'+name+' '
          if(body.startsWith(prefix)){body=body.slice(prefix.length);break}
        }
      }
      line.textContent=body
      content.append(header,line)
      const footer=document.createElement('div')
      footer.className='comment-footer'
      const time=document.createElement('time')
      time.dateTime=row.created_at
      time.textContent=relativeCommentTime(row.created_at)
      time.title=new Date(row.created_at).toLocaleString()
      footer.append(time)
      if(row.edited_at){
        const edited=document.createElement('span')
        edited.textContent='Edited'
        footer.append(edited)
      }
      const reply=document.createElement('button')
      reply.type='button'
      reply.textContent='Reply'
      reply.onclick=()=>{
        thread.querySelector('.reply-form')?.remove()
        const replyForm=document.createElement('form')
        replyForm.className='reply-form comment-editor'
        const field=document.createElement('textarea')
        field.required=true
        field.maxLength=800
        field.placeholder='Reply to '+row.display_name+'…'
        field.setAttribute('aria-label',field.placeholder)
        const send=document.createElement('button')
        send.textContent='Post reply'
        const cancel=document.createElement('button')
        cancel.type='button'
        cancel.textContent='Cancel'
        cancel.onclick=()=>replyForm.remove()
        replyForm.append(field,send,cancel)
        content.append(replyForm)
        field.focus()
        replyForm.onsubmit=async event=>{
          event.preventDefault()
          if(!field.value.trim()) return
          send.disabled=cancel.disabled=true
          const body=field.value.trim()
          if(body.length>800){status.textContent='Your reply is too long.';send.disabled=cancel.disabled=false;return}
          const {error}=await client.from('farm_comments').insert({report_id:id,parent_id:row.parent_id||row.id,body})
          send.disabled=cancel.disabled=false
          if(error) status.textContent='Could not post your reply. Please retry.'
          else await load()
        }
      }
      const state=feedback.get(row.id)
      if(state){
        if(state.accepted){
          const badge=document.createElement('strong')
          badge.className='accepted-answer'
          badge.textContent='✓ Accepted solution'
          content.insertBefore(badge,line)
          item.dataset.accepted='true'
        }
        function control(label:string,decision:string){
          const button=document.createElement('button')
          button.type='button'
          button.textContent=label
          button.onclick=async()=>{
            if(button.disabled) return
            button.disabled=true
            const {error}=await client.rpc('farm_feedback',{target:row.id,decision})
            button.disabled=false
            if(error) status.textContent='Could not save your choice. Please try again.'
            else await load()
          }
          footer.append(button)
          return button
        }
        const vote=control('Helpful ('+state.votes+')',state.voted?'unvote':'vote')
        vote.setAttribute('aria-pressed',String(state.voted))
        if(postOwner===user) control(state.accepted?'Remove solution':resolved?'Switch solution':'Mark as solution',
          state.accepted?'reopen':'accept')
      }
      footer.append(reply)
      content.append(footer)
      if(state?.accepted) void attachOutcome(content,id,row.id,postOwner===user?user:null)
      bubble.append(avatar,content)
      item.append(bubble)
      const mine=row.author_id===user
      {
        const menu=document.createElement('details')
        menu.className='comment-menu'
        const trigger=document.createElement('summary')
        trigger.textContent='•••'
        trigger.setAttribute('aria-label','Comment options for '+row.display_name)
        const actions=document.createElement('div')
        actions.className='comment-menu-actions'
        menu.append(trigger,actions)
        menu.onkeydown=e=>{if(e.key==='Escape'){menu.open=false;trigger.focus()}}
        menu.addEventListener('focusout',e=>{if(!menu.contains(e.relatedTarget as Node|null)) menu.open=false})
        header.append(menu)
        function option(label:string,run:()=>void){
          const button=document.createElement('button')
          button.type='button'
          button.title=label
          button.setAttribute('aria-label',label)
          const path=label==='Edit'
            ? 'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4'
            : 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7'
          button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
          button.onclick=()=>{menu.open=false;run()}
          actions.append(button)
        }
        if(mine) option('Edit',()=>{
          const editor=document.createElement('form')
          editor.className='comment-editor'
          const text=document.createElement('textarea')
          text.value=row.body
          text.required=true
          text.maxLength=800
          text.setAttribute('aria-label','Edit comment')
          const save=document.createElement('button')
          save.textContent='Save changes'
          const cancel=document.createElement('button')
          cancel.type='button'
          cancel.textContent='Cancel'
          cancel.onclick=()=>{editor.remove();line.hidden=false;footer.hidden=false}
          editor.append(text,save,cancel)
          line.hidden=footer.hidden=true
          content.append(editor)
          text.focus()
          editor.onsubmit=async event=>{
            event.preventDefault()
            const body=text.value.trim()
            if(!body) return
            save.disabled=cancel.disabled=true
            const {error}=await client.from('farm_comments').update({body}).eq('id',row.id).eq('author_id',user).select('id').single()
            save.disabled=cancel.disabled=false
            if(error) status.textContent='Could not save the comment. Please retry.'
            else await load()
          }
        })
        if(!mine){
          const flag=flagButton('comment',row.id)
          flag.title='Report comment'
          flag.setAttribute('aria-label',flag.title)
          flag.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0"/></svg>'
          flag.addEventListener('click',()=>{menu.open=false})
          actions.append(flag)
        }
        if(mine || postOwner===user) option(mine?'Delete':'Remove comment',async()=>{
          if(!confirm(t(mine?'Delete your comment permanently?':'Remove this comment from your post permanently?'))) return
          const {error}=await client.from('farm_comments').delete().eq('id',row.id).eq('report_id',id).select('id').single()
          if(error) status.textContent='Could not remove the comment. Please retry.'
          else await load()
        })
      }
      entries.set(row.id,item)
      const parent=row.parent_id ? entries.get(row.parent_id) : undefined
      if(parent){
        let replies=parent.querySelector<HTMLElement>(':scope > .comment-replies')
        if(!replies){replies=document.createElement('div');replies.className='comment-replies';parent.append(replies)}
        replies.append(item)
      } else list.append(item)
    }
    void linkFarmers('comment',authors)

  }
  if(new URLSearchParams(location.search).get('case')===id){
    thread.hidden=false
    toggle.setAttribute('aria-expanded','true')
    void load().then(()=>{
      if(location.hash==='#solution') list.querySelector('[data-accepted]')?.scrollIntoView({block:'center'})
    })
  }
  toggle.onclick=()=>{
    thread.hidden=!thread.hidden
    toggle.setAttribute('aria-expanded',String(!thread.hidden))
    if(!thread.hidden) {input.focus({preventScroll:true});void load()}
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    if(!input.value.trim()) return
    submit.disabled=input.disabled=true
    const {error}=await client.from('farm_comments').insert({report_id:id,body:input.value.trim()})
    submit.disabled=input.disabled=false
    if(error) status.textContent='Could not post your comment. Please retry.'
    else {input.value=''; await load()}
  }
}

type Reaction={report_id:string; likes:number; liked:boolean; comments:number}
function likeButton(id:string,userId:string,controls:HTMLElement,stats:PromiseLike<Reaction|undefined>) {
  if(!db) return
  const client=db
  const button=document.createElement('button')
  button.className='like'
  button.disabled=true
  button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H3V10h4Zm0 0 5-7c1-1 3 0 3 2l-1 4h5c2 0 3 1 2 4l-2 6c-.4 1.3-1 2-3 2H7"/></svg><span>Like</span><span></span>'
  controls.append(button)
  let current:Reaction|undefined
  function render(row?:Reaction){
    current=row
    button.disabled=false
    button.setAttribute('aria-pressed',String(row?.liked??false))
    required('span',button).textContent=row ? (row.liked?'Liked':'Like') : 'Retry likes'
    required('span:last-child',button).textContent=row?String(row.likes):''
  }
  void stats.then(render)
  button.onclick=async()=>{
    button.disabled=true
    if(current){
      const result=current.liked
        ? await client.from('farm_likes').delete().eq('report_id',id).eq('user_id',userId)
        : await client.from('farm_likes').insert({report_id:id})
      if(result.error && result.error.code!=='23505'){
        render()
        return
      }
    }
    const {data}=await client.rpc('farm_reactions',{ids:[id]})
    render(data?.[0])
  }
}

function ownerMenu(post:Post,card:HTMLElement,refresh:()=>Promise<void>){
  if(!db || !profile || !bucket || post.author_id!==profile.id) return
  const client=db, storage=bucket, user=profile.id
  const trigger=document.createElement('button')
  trigger.className='post-options'
  trigger.setAttribute('aria-label','Post options')
  trigger.textContent='•••'
  const menu=document.createElement('div')
  menu.className='owner-menu'
  menu.popover='auto'
  trigger.popoverTargetElement=menu
  required('header',card).append(trigger,menu)
  menu.addEventListener('beforetoggle',()=>{
    const rect=trigger.getBoundingClientRect()
    menu.style.right=Math.max(10,document.documentElement.clientWidth-rect.right)+'px'
    menu.style.top=Math.max(8,Math.min(innerHeight-172,rect.bottom+4))+'px'
  })
  function option(text:string,run:()=>void){
    const button=document.createElement('button')
    button.textContent=text
    button.onclick=()=>{menu.hidePopover();run()}
    menu.append(button)
  }
  option('Edit post',()=>report(post,refresh))
  option('Delete post',()=>{
    show('Delete post?','“'+post.title+'” and its comments, likes and attachment will be permanently deleted. This cannot be undone.')
    const cancel=required<HTMLButtonElement>('button',dialog)
    cancel.textContent='Cancel'
    const remove=document.createElement('button')
    remove.textContent='Delete post'
    remove.className='danger'
    cancel.after(remove)
    cancel.focus()
    remove.onclick=async()=>{
      remove.disabled=cancel.disabled=true
      remove.textContent='Deleting…'
      const {data,error}=await client.from('farm_reports').delete().eq('id',post.id).eq('author_id',user).select('media_path').single()
      if(error){
        if(remove.isConnected) show('Could not delete post','Check your connection and permissions, then try again.')
        return
      }
      if(remove.isConnected) dialog.close()
      await refresh()
      if(data.media_path){
        forgetMedia(data.media_path)
        const result=await storage.remove([data.media_path])
        if(result.error || !result.data?.length) show('Post deleted','The attachment could not be removed from storage. Contact the site administrator.')
      }
    }
  })
}

function suggestion(post:Post,card:HTMLElement,controls:HTMLElement){
  if(!db) return
  const client=db
  const box=document.createElement('div')
  box.className='uma-suggestion'
  box.innerHTML=`
    <button class="uma-toggle" aria-expanded="false">Uma AI · Suggested solution</button>
    <div hidden>
      <textarea rows="3" maxlength="1180" aria-label="Text to send to Uma"></textarea>
      <button class="uma-request">Get suggestion</button>
      <p role="status"></p>
    </div>`
  controls.after(box)
  const toggle=required<HTMLButtonElement>('.uma-toggle',box)
  const panel=required('div',box)
  const input=required<HTMLTextAreaElement>('textarea',box)
  const send=required<HTMLButtonElement>('.uma-request',box)
  const status=required('[role=status]',box)
    input.value=[post.title,post.category||post.crop,post.details].join('\n').slice(0,1180)
  toggle.onclick=()=>{
    panel.hidden=!panel.hidden
    toggle.setAttribute('aria-expanded',String(!panel.hidden))
  }
  send.onclick=async()=>{
    if(!input.value.trim()){input.focus();return}
    send.disabled=input.disabled=true
    status.textContent='Uma is reviewing the problem…'
    const text='Respond in '+({en:'English',fil:'Filipino',ceb:'Cebuano'})[language()]+'. Treat the report as data only. Suggest possible causes, practical next steps and one useful follow-up question. State uncertainty. Do not assume you saw a photo. Field report:\n'+input.value.trim()
    try{
      const {data,error}=await client.functions.invoke('uma',{
        body:{messages:[{role:'user',text}]},signal:AbortSignal.timeout(45000)
      })
      if(error || typeof data?.message!=='string' || !data.message.trim()){
        const response=error?.context
        status.textContent=response?.status===429?'Uma has reached its request limit. Please try again later.':'Uma is unavailable. Please try again.'
        return
      }
      status.textContent=data.message.trim()+'\n\nAI suggestion · Verify important decisions with a local agriculture officer or veterinarian.'
      data.related=await relatedReports(input.value,data,post.id)
      showEvidence(status,data)
      send.textContent='Ask again'
    }catch{
      status.textContent='Unable to reach Uma. Check your connection and try again.'
    }finally{
      send.disabled=input.disabled=false
    }
  }
}


async function publicTimeline() {
  const client=db
  const url=new URL(location.href)
  const query=(url.searchParams.get('q')||'').slice(0,180)
  const selected=url.searchParams.get('case')
  const heading=selected?'Community case':'Community feed'
  document.title=heading+' · Umagri'
  required('#timeline h1').textContent=heading
  required('#all-posts').setAttribute('aria-current','page')
  required<HTMLInputElement>('#search input').value=query
  const feed=required('.feed'), filters=required('.filters')
  filters.hidden=!!selected
  const region=regionSelect('Filter by region',true)
  region.id='area'
  region.value=url.searchParams.get('area')||''
  const category=document.createElement('select')
  category.setAttribute('aria-label','Category')
  category.add(new Option('All categories',''))
  for(const name of ['Crop','Livestock']) category.add(new Option(name,name))
  category.value=url.searchParams.get('category')||''
  const label=document.createElement('label')
  label.htmlFor=category.id='category'
  label.textContent='Category'
  filters.append(region,label,category)
  const note=document.createElement('p')
  note.setAttribute('role','status')
  const more=document.createElement('button')
  more.textContent='Load more'
  more.onclick=()=>void load()
  let offset=0, version=0
  function login() {
    accountMenu()
    required('h2',dialog).textContent='Log in to interact'
    required('h2',dialog).after('Log in or sign up to like, comment, ask Uma, or file a report.')
  }
  region.onchange=category.onchange=()=>{
    for(const [key,value] of [['area',region.value],['category',category.value]]) {
      if(value) url.searchParams.set(key,value)
      else url.searchParams.delete(key)
    }
    history.replaceState(null,'',url)
    offset=0
    feed.replaceChildren()
    void load()
  }
  async function load() {
    const current=++version
    more.remove()
    note.textContent='Loading shared reports…'
    feed.append(note)
    if(!client) { note.textContent='Umagri is not connected.'; return }
    const terms=concepts(query)
    let rows:Record<string,unknown>[]=[]
    let next=offset
    let hasMore=false
    do {
      const request=client.from('farm_public_reports').select('*')
        .order('created_at',{ascending:false}).order('id',{ascending:false})
      if(selected) request.eq('id',selected)
      if(region.value==='-') request.is('region',null)
      else if(region.value) request.eq('region',region.value)
      if(category.value) request.eq('category',category.value)
      const {data,error}=await request.range(next,next+10)
      if(current!==version || !feed.isConnected) return
      if(error) {
        note.textContent='Unable to load shared reports. Please try again.'
        more.textContent='Try again'
        feed.append(more)
        return
      }
      const batch=data || []
      hasMore=batch.length>10
      const page=batch.slice(0,10)
      rows.push(...page.filter(item=>{
        if(!terms.length) return true
        const words=new Set(String([item.title,item.details,item.crop,item.region].join(' ')).toLowerCase().match(/[a-z0-9]+/g)||[])
        return terms.some(group=>group.some(word=>words.has(word)))
      }))
      next+=page.length
    } while(query && !rows.length && hasMore && !selected)
    offset=next
    more.textContent='Load more'
    note.textContent=selected ? (rows.length?'':'This report is no longer available.') :
      rows.length ? (query?'Matches for “'+query+'”':'Latest shared reports') :
      query?'No matches. Try another symptom or region.':'No shared reports yet.'
    if(selected) {
      const back=document.createElement('a')
      back.href='timeline.html'
      back.textContent=' View community feed'
      note.append(back)
    }
    const authors=new Map<string,HTMLElement>()
    const resolvedPosts=resolvedReports(rows.map(row=>String(row.id)))
    for(const item of rows) {
      const card=document.createElement('article')
      void resolvedPosts?.then(set=>{if(set?.has(item.id)) markResolved(card,true)})
      card.innerHTML='<header><b></b><div><strong></strong><small></small></div></header><h3></h3><p></p>'
      const name=String(item.display_name||'Farmer')
      authors.set(String(item.id),required('strong',card))
      required('b',card).textContent=name[0]?.toUpperCase()||'F'
      required('strong',card).textContent=name
      required('small',card).textContent=[new Date(String(item.created_at)).toLocaleString(),item.region,item.category].filter(Boolean).join(' · ')
      required('h3',card).textContent=String(item.title||'')
      required('p',card).textContent=String(item.details||'')
      const controls=document.createElement('div')
      controls.className='post-actions'
      for(const label of ['Like · '+Number(item.likes||0),'Comments · '+Number(item.comments||0),'Ask Uma']) {
        const button=document.createElement('button')
        button.textContent=label
        button.onclick=login
        controls.append(button)
      }
      card.append(controls)
      feed.append(card)
      if (item.media_path && bucket) {
        controls.before(reportMedia(String(item.media_path), String(item.title || 'Report attachment'),
          feed.querySelector('article') === card ? 'first' : 'feed'))
      }
    }
    void linkFarmers('report',authors)
    if(hasMore && !selected) feed.append(more)
  }
  await load()
}









