import { chromium } from 'playwright-core'
import { createServer } from 'vite'
async function check() {
  const otp = process.env.TEST_LINK !== 'true'
  const browser = await chromium.launch({channel:process.env.TEST_BROWSER || 'msedge'})
  const server = await createServer({
    envDir: false,
    define: {
      'import.meta.env.VITE_RECOVERY_OTP': JSON.stringify(String(otp)),
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://test.invalid'),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('sb_publishable_test')
    },
    server:{host:'127.0.0.1',port:0}
  })
  try {
    await server.listen()
    const base = server.resolvedUrls?.local[0]
    if (!base) throw new Error('Missing test server URL')
    const page = await browser.newPage()
    const errors: string[] = []
    const reports = new Map<string,unknown[]>()
    const sharedCases=Array.from({length:4},(_,i)=>({
      id:'case-'+i,shared:true,author_id:'other',created_at:'2026-12-0'+(i+1)+'T00:00:00Z',
      title:['Rice pests','Yellow leaves','Goat with low appetite','Drought'][i],
      region:['Central Luzon','Negros Island Region','Central Visayas','Caraga'][i],
      details:'Community case '+i,category:i===2?'Livestock':'Crop',media_path:i===2?'goat.jpg':null,
      farm_likes:[{count:[1,2,0,2][i]}],farm_comments:[{count:i===2?5:0}]
    }))
    const likes=new Set<string>()
    const replies=new Map<string,unknown[]>()
    let user = ''
    const uploads = new Set<string>()
    let saved: {id:string,title:string,messages:unknown[]} | undefined
    let writes = 0
    let resetRequested = false
    let updated = false
    await page.route('https://**/*', async route => {
      const req = route.request()
      const url = new URL(req.url())
      const path = url.pathname
      if (url.hostname !== 'test.invalid') return route.abort()
      const send = (json:unknown) => route.fulfill({json})
      if (path === '/auth/v1/recover') {
        resetRequested = req.postDataJSON().email === 'demo@example.com'
        return send({})
      }
      if (path === '/auth/v1/verify') {
        const {token,email,type,token_hash} = req.postDataJSON()
        if (type !== 'recovery' || (token_hash !== 'mock-recovery' && (token !== '01234567' || email !== 'demo@example.com')))
          return route.fulfill({status:403,json:{message:'Invalid code'}})
        return send({user:{id:'demo',email:'demo@example.com'},access_token:'test-token',refresh_token:'test-refresh',expires_in:3600,token_type:'bearer'})
      }
      if (path === '/auth/v1/user') {
        if (req.method() === 'PUT') updated = req.postDataJSON().password === 'newPassword123'
        return send({id:'demo',email:'demo@example.com',user_metadata:{}})
      }
      if (path === '/functions/v1/uma') {
        const messages = req.postDataJSON().messages
        if(messages.at(-1).text==='Yellow leaves on rice') return send({message:'General guidance',sources:[]})
        if (messages.at(-1).text === 'Wait') await new Promise(resolve=>setTimeout(resolve,350))
        return send({sources:[{id:'11111111-1111-4111-8111-111111111111',number:1,title:'Rice'}],message:'Which leaves are turning yellow first, the older ones or the new growth?'})
      }
      if (path === '/rest/v1/uma_chats') {
        if (req.method()==='DELETE') { saved=undefined; return route.fulfill({status:204}) }
        if (req.method()!=='GET') {
          writes++
          saved = {...saved,...req.postDataJSON(),id:'chat1'}
          return send({id:'chat1'})
        }
        return send(url.searchParams.has('id') ? saved : saved ? [saved] : [])
      }
      if (path === '/auth/v1/signup') {
        const body = req.postDataJSON()
        if (body.data.full_name !== 'Maria Luisa De Leon' || body.data.first_name !== 'Maria Luisa' || body.data.last_name !== 'De Leon') errors.push('Signup name missing')
        user = 'new-user'
        return send({user:{id:user,email:body.email,user_metadata:body.data},access_token:'test-token',refresh_token:'test-refresh',expires_in:3600,token_type:'bearer'})
      }
      if (path === '/auth/v1/token') {
        if (req.postDataJSON().password === 'wrongPass') return route.fulfill({status:400,json:{message:'Invalid credentials'}})
        const email = req.postDataJSON().email
        user = email.split('@')[0]
        return send({user:{id:user,email,user_metadata:{full_name:'Test Farmer'}},access_token:'test-token',refresh_token:'test-refresh',expires_in:3600,token_type:'bearer'})
      }
      if (path === '/auth/v1/logout') return route.fulfill({status:204})
      if (path === '/rest/v1/farm_profiles') return send({full_name:'Test Farmer'})
      if(path==='/rest/v1/rpc/farm_outcomes') return send([{report_id:'22222222-2222-4222-8222-222222222222',outcome:null}])
      if(path==='/rest/v1/rpc/farm_feed'){
        if(req.postDataJSON().concepts.length && process.env.TEST_UMA_FEED) return send([{id:'22222222-2222-4222-8222-222222222222',title:'Yellow leaves on rice'}])
        const {concepts,area,filter_category}=req.postDataJSON()
        if(concepts.length && !concepts.some((group:string[])=>group.includes('rice'))) errors.push('Bisaya rice match missing')
        return send([...reports.values()].flat().filter((r:any)=>r.shared && (!area || r.region===area) && (!filter_category || r.category===filter_category)))
      }
      const reportId=url.searchParams.get('report_id')?.slice(3)||''
      if(path==='/rest/v1/rpc/farm_reactions') return send(req.postDataJSON().ids.map((id:string)=>({
        report_id:id,likes:Number(likes.has(id)),liked:likes.has(id),comments:replies.get(id)?.length||0
      })))
      if(path==='/rest/v1/farm_likes'){
        if(req.method()==='POST') likes.add(req.postDataJSON().report_id)
        else likes.delete(reportId)
        return route.fulfill({status:204})
      }
      if(path==='/rest/v1/farm_comments'){
        if(req.method()==='POST'){
          const {report_id,body}=req.postDataJSON()
          replies.set(report_id,[{display_name:'Test Farmer',body,created_at:new Date().toISOString()}])
          return route.fulfill({status:201})
        }
        return send(replies.get(reportId)||[])
      }
      if (path === '/rest/v1/farm_reports') {
        if(req.method()==='GET' && url.searchParams.get('shared')==='eq.true'){
          const id=url.searchParams.get('id')
          if(!user) errors.push('Guest requested shared cases')
          return send(id?sharedCases.filter(row=>id==='eq.'+row.id):sharedCases)
        }
        if (req.method() === 'POST') {
          const report = req.postDataJSON()
          if (!uploads.has(report.media_path)) errors.push('Missing upload')
          reports.set(user,[{...report,id:user,author_id:user,display_name:"Test Farmer",created_at:new Date().toISOString()}])
          return route.fulfill({status:201})
        }
        if(req.method()==='PATCH'||req.method()==='DELETE'){
          if(url.searchParams.get('author_id')!=='eq.'+user || url.searchParams.get('id')!=='eq.'+user) throw Error('Missing post owner filter')
          const row=reports.get(user)?.[0] as {media_path:string}
          if(req.method()==='DELETE') reports.delete(user)
          else Object.assign(row,req.postDataJSON())
          return send(row)
        }
        return send(reports.get(user) || [])
      }
      if(path==='/storage/v1/object/farmsense-reports' && req.method()==='DELETE'){
        const name=req.postDataJSON().prefixes[0]
        if(reports.has(user)||!uploads.delete(name))errors.push('Cleanup order failed')
        return send([{name}])
      }
      if (path.startsWith('/storage/v1/object/sign/')) return send({signedURL:'/object/sample'})
      if (path.startsWith('/storage/v1/object/farmsense-reports/')) {
        const name = path.split('farmsense-reports/')[1]
        if (!name.startsWith(user+'/')) errors.push('Incorrect upload folder')
        uploads.add(name)
        return send({Key:name})
      }
      if (path.endsWith('/object/sample')) return route.fulfill({path:'assets/6bec25a2679e8aae.png'})
      errors.push('Unexpected request '+path)
      return route.abort()
    })
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(4000)
    if(process.env.TEST_UMA_FEED){
      user='demo'
      await page.addInitScript(()=>{
        sessionStorage.setItem('sb-test-auth-token',JSON.stringify({user:{id:'demo',email:'demo@example.com',user_metadata:{full_name:'Test Farmer'}},access_token:'test-token',refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer'}))
      })
      reports.set(user,[{id:'test',author_id:user,title:'Yellow leaves',category:'Crop',region:'Caraga',shared:true,display_name:'Test Farmer',details:'Rice',created_at:new Date().toISOString()}])
      replies.set('test',[{id:'reply',author_id:'other',display_name:'Farmer',body:'Test reply',created_at:new Date().toISOString()}])
      for(const width of [1280,390]){
        await page.setViewportSize({width,height:844})
        await page.goto(new URL('timeline.html',base).href)
        const post=page.locator('.feed article').first()
        await post.waitFor()
        const rect=await post.boundingBox()
        if(!rect || Math.abs(rect.x*2+rect.width-width)>2) throw Error('Feed off center')
        await page.click('.feed-filter summary')
        await page.selectOption('#category','Livestock')
        await page.waitForSelector('.feed article',{state:'detached'})
        await page.selectOption('#category','Crop')
        await page.selectOption('#area','Caraga')
        await page.keyboard.press('Escape')
        await post.locator('.comment').click()
        await post.locator('.comment-menu summary').click()
        await post.getByRole('button',{name:'Report comment'}).click()
        await page.waitForSelector('.flag-dialog[open]')
        await page.keyboard.press('Escape')
        await post.locator('.uma-toggle').click()
        await post.locator('.uma-request').click()
        await post.locator('.uma-evidence a').waitFor()
        await page.click('#ask-uma')
        await page.fill('#uma textarea','Rice')
        await page.click('#uma form button')
        await page.waitForSelector('#uma-log .uma-evidence a')
        await page.fill('#uma textarea','Yellow leaves on rice')
        await page.click('#uma form button')
        await page.getByText('Accepted answer · No outcome reported').waitFor()
        await page.click('#uma-save')
        await page.waitForSelector('#uma-save:disabled')
        await page.click('#uma-history')
        await page.click('#uma-list div button:first-child')
        await page.waitForSelector('#uma-log .uma-evidence a[href^="timeline.html?case="]')
        await page.waitForSelector('#uma-log a[href="timeline.html?case=22222222-2222-4222-8222-222222222222"]')
        console.log('Uma and feed passed',width)
      }
      if(errors.some(e=>!e.startsWith('Unexpected request '))) throw Error(errors.join('\n'))
      return
    }
    await page.goto(new URL('login.html',base).href)
    await page.getByText('Forgot password?').click()
    await page.fill('input[type=email]','demo@example.com')
    const sendLabel = otp ? 'Send code' : 'Send reset email'
    const verifyLabel = otp ? 'Verify code' : 'Verify and continue'
    await page.getByText(sendLabel,{exact:true}).click()
    await page.waitForURL('**/login.html?recovery=verify')
    await page.reload()
    await page.getByRole('heading',{name:otp ? 'Enter your code' : 'Check your email'}).waitFor()
    if (!resetRequested) throw Error('Missing recovery email')
    await page.setViewportSize({width:390,height:844})
    const resetInput = page.getByLabel(otp ? 'One-time code' : 'Reset link',{exact:true})
    await resetInput.fill(otp ? '999999' : 'https://test.invalid/auth/v1/verify?type=recovery&token=expired')
    await page.getByText(verifyLabel).click()
    await page.getByText('Verification failed').waitFor()
    if (await page.getByLabel('New password',{exact:true}).isVisible()) throw Error('Invalid code accepted')
    await page.keyboard.press('Escape')
    await page.getByText(otp ? 'Resend code' : 'Resend email').click()
    await page.getByText(otp ? /Enter the newest code/ : /Copy the link from/).waitFor()
    if (!otp) {
      await resetInput.fill('https://other.invalid/auth/v1/verify?type=recovery&token=mock-recovery')
      await page.getByText(verifyLabel).click()
      await page.getByText('Invalid reset link').waitFor()
      await page.keyboard.press('Escape')
    }
    await resetInput.fill(otp ? '01234567' : 'https://test.invalid/auth/v1/verify?type=recovery&token=mock-recovery')
    await page.getByText(verifyLabel).click()
    await page.getByLabel('New password',{exact:true}).fill('newPassword123')
    await page.getByLabel('Confirm new password').fill('different123')
    await page.getByText('Save password').click()
    await page.getByText('Passwords don’t match').waitFor()
    if (updated) throw Error('Accepted mismatched passwords')
    await page.keyboard.press('Escape')
    await page.getByLabel('Confirm new password').fill('newPassword123')
    await page.getByText('Save password').click()
    await page.getByText('Password updated').waitFor()
    if (!updated) throw Error('Password not saved')
    await page.reload()
    await page.getByText(sendLabel,{exact:true}).waitFor()
    await page.goto(new URL('login.html#error=access_denied&error_code=otp_expired',base).href)
    await page.getByText('Link unavailable').waitFor()
    if (await page.locator('input[type=password]').isVisible() || new URL(page.url()).hash)
      throw Error('Expired link did not clear the error and hide password entry')
    updated = false
    await page.goto(new URL('index.html',base).href)
    await page.click('#profile-button')
    await page.click('#change-password')
    await page.getByLabel('Current password',{exact:true}).fill('wrongPass')
    await page.getByLabel('New password',{exact:true}).fill('newPassword123')
    await page.getByLabel('Confirm new password').fill('newPassword123')
    await page.getByText('Save password').click()
    await page.getByText('Account request failed').waitFor()
    if (updated) throw Error('Incorrect current password accepted')
    await page.keyboard.press('Escape')
    await page.getByLabel('Current password',{exact:true}).fill('oldPassword123')
    await page.getByText('Save password').click()
    await page.getByText('Password updated').waitFor()
    if (!updated) throw Error('Signed-in password change failed')
    await page.evaluate(()=>sessionStorage.clear())
    for(const file of ['index','login','signup']){
      await page.goto(new URL(file+'.html',base).href)
      for(const width of [1280,402,390,320,1024,768]){
        await page.setViewportSize({width,height:832})
        await page.evaluate(()=>document.fonts.ready)
        await page.evaluate(()=>window.scrollTo(0,0))
        if (file==='index' && [1280,390].includes(width) && process.env.SEARCH_PREVIEW) await page.screenshot({path:'previews/community-'+width+'.png'})
        const metrics=await page.evaluate(()=>({
          heights:[...document.querySelectorAll<HTMLElement>('.page > *')].map(el=>el.offsetHeight),
          errors:[...document.querySelectorAll<HTMLElement>('img,div,section,header,p,button,a')].filter(el=>
            el instanceof HTMLImageElement ? !el.naturalWidth || (el.offsetWidth && !el.offsetHeight) :
            el.scrollWidth>el.clientWidth+2 || el.scrollHeight>el.clientHeight+3
          ).map(el=>el.dataset.part||el.innerText.slice(0,16))
        }))
        console.log(file,width,metrics.heights.join(','),metrics.errors.join('|'))
        if (metrics.errors.length) errors.push(file + width + ': ' + metrics.errors.join(','))
        if (file==='index' && width===1280 && metrics.heights.slice(0,3).join() !== '80,184,557') errors.push('Desktop geometry changed')
        if (file==='index' && width===402 && metrics.heights.slice(0,3).join() !== '68,226,632') errors.push('Phone geometry changed')
        if (file==='index' && [1280,390].includes(width)) {
          const click = (name: string) => page.locator('[data-part="'+name+'"]:visible').first().click()
          await click('report-a-problem')
          await page.locator('dialog a[href$="login.html#report"]').waitFor()
          await page.keyboard.press('Escape')
          await click('explore-community-cases')
          await page.locator('dialog a[href$="login.html#community"]').waitFor()
          await page.keyboard.press('Escape')
          await page.fill('#search input','rice')
          await click('submit-search')
          await page.locator('dialog a[href$="login.html#community"]').waitFor()
          await page.keyboard.press('Escape')
          if(await page.locator('[data-part=browse-solutions]').getAttribute('href')!=='solutions.html') throw Error('Missing solutions page link')
          for (const name of ['view-all-cases','view-insights']) {
            await click(name)
            await page.locator('dialog button').first().click()
            await page.keyboard.press('Escape')
          }
          if (width===390) {
            await click('open-menu')
            await page.locator('dialog a[href="login.html"]').waitFor()
            await page.keyboard.press('Escape')
          }
        }
        if (file!=='index') {
          await page.locator('[data-part="show-password"]').click()
          await page.locator('[data-part="password-input"] input[type=text]').waitFor()
          await page.locator('[data-part="show-password"]').click()
        }
        if(process.env.PREVIEW && (width===1280||width===390))await page.screenshot({path:file+width+'.png',fullPage:true})
      }
    }
    await page.fill('input[name=first_name]','Maria Luisa')
    await page.fill('input[name=last_name]','De Leon')
    await page.fill('input[type=email]','signup@example.com')
    await page.fill('input[type=password]','sample123')
    await page.click('[data-part="create-account-button"]')
    await page.waitForURL('**/index.html')
    await page.waitForSelector('#profile-button')
    await page.waitForSelector('.popular-case')
    if((await page.locator('.popular-case h3').allTextContents()).join('|')!=='Goat with low appetite|Drought|Yellow leaves') throw Error('Incorrect ranking')
    if(await page.locator('#categories').count() || !await page.isDisabled('[data-part=explore-trends]')) throw Error('Obsolete home controls')
    await page.locator('[data-part=regional-key] .stat-row').filter({hasText:'Visayas50%'}).waitFor()
    await page.locator('#topics .stat-row').filter({hasText:'Pests25%'}).waitFor()
    await page.click('[data-part=view-insights]')
    await page.locator('dialog').filter({hasText:'4 shared reports'}).waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.popular-case').first().click()
    await page.locator('.feed h3').filter({hasText:'Goat with low appetite'}).waitFor()
    await page.goto(new URL('index.html',base).href)
    await page.waitForSelector('.popular-case')
    const ask = async (text:string) => {
      await page.fill('#uma textarea',text)
      await page.click('#uma form button')
    }
    await page.click('#ask-uma')
    await ask('Wait')
    await page.click('#uma-close')
    await page.click('#ask-uma')
    await page.waitForTimeout(450)
    if (await page.locator('#uma-log .user').count() || (await page.innerText('#uma-log')).includes('Which leaves')) throw Error('Chat leaked after closing')
    await ask('My rice leaves are yellow')
    await page.waitForSelector('#uma-save:enabled')
    if (writes) throw Error('Chat saved automatically')
    await page.click('#uma-save')
    await page.waitForSelector('#uma-save:disabled')
    await ask('Older leaves')
    await page.waitForSelector('#uma-save:enabled')
    await page.keyboard.press('Escape')
    await page.click('#ask-uma')
    await page.click('#uma-history')
    await page.click('#uma-list div button:first-child')
    await page.waitForSelector('#uma-log .user')
    await page.waitForSelector('#uma-log .uma-evidence a[href^="timeline.html?case="]')
    if (await page.locator('#uma-log .user').count() !== 1 || Number(writes)!==1) throw Error('Incorrect saved snapshot')
    await page.setViewportSize({width:402,height:844})
    if (process.env.UMA_PREVIEW) await page.screenshot({path:'previews/uma.png'})
    await page.click('#uma-history')
    page.once('dialog', d=>d.accept())
    await page.click('#uma-list div button:last-child')
    await page.getByText('No saved chats yet.').waitFor()
    await page.click('#uma-close')
    if (await page.textContent('.greeting') !== 'Welcome, Maria Luisa' || await page.locator('dialog[open]').count()) throw Error('Unexpected signup landing state')
    for (const width of [320,390,402,1024,1280]) {
      await page.setViewportSize({width,height:832})
      if(await page.locator('#cases,#insights').evaluateAll(nodes=>nodes.some(el=>el.scrollWidth>el.clientWidth))) throw Error('Home overflow at '+width)
      if (await page.locator('[data-part=navigation-row]').evaluate(el=>el.scrollWidth>el.clientWidth)) throw Error('Profile overflow at '+width)
      await page.click('#profile-button')
      await page.waitForSelector('#my-timeline')
      if (process.env.PROFILE_PREVIEW && [402,1280].includes(width)) await page.screenshot({path:'previews/profile-'+width+'.png'})
      await page.keyboard.press('Escape')
    }
    await page.click('#profile-button')
    await page.click('#my-timeline')
    await page.waitForSelector('.feed')
    await page.keyboard.press('Escape')
    await page.click('#profile-button')
    await page.getByText('Log out',{exact:true}).filter({visible:true}).first().click()
    await page.waitForSelector('[data-part="get-started"][href="signup.html"]')
    for (const width of [1280,390]) {
      await page.setViewportSize({width,height:844})
      const login = async () => {
        await page.goto(new URL('login.html',base).href)
        await page.fill('input[type=email]', 'demo'+width+'@example.com')
        await page.fill('input[type=password]', 'sample123')
        await page.click('[data-part="log-in-button"]')
        await page.waitForSelector('.feed')
      }
      await login()
      if (await page.locator('.feed article').count()) throw Error('Unexpected profile posts')
      await page.click('#compose')
      for (const key of ['subject','details']) await page.fill('.report [name='+key+']',key+width)
      if(await page.locator('.report [name=place],.report [name=crop]').count()) throw Error('Legacy fields visible')
      if(await page.locator('.report :invalid').count()<3) throw Error('Missing category or region validation')
      await page.check('.report [value=Crop]')
      const video = width === 390
      await page.setInputFiles('.report input[type=file]',{
        name:video?'report.mp4':'report.jpg',mimeType:video?'video/mp4':'image/jpeg',buffer:Buffer.from('mock attachment')
      })
      await page.selectOption('.report [name=region]', 'Central Visayas')
      await page.click('.report button')
      await page.waitForSelector('.feed article')
      await page.waitForSelector('.post-actions button')
      if(await page.locator('.post-options').count()!==1)throw Error('Incorrect author menu count')
      await page.click('.feed-filter summary')
      await page.selectOption('#category','Livestock')
      await page.getByText(/No posts yet/).waitFor()
      await page.selectOption('#category','Crop')
      await page.waitForSelector('.feed article')
      await page.selectOption('#area','Caraga')
      await page.getByText(/No posts yet/).waitFor()
      await page.selectOption('#area','Central Visayas')
      await page.waitForSelector('.feed article')
      if (![...uploads].some(path=>path.endsWith(video?'.mp4':'.jpg'))) throw Error('Attachment format missing')
      if(!page.url().includes('timeline.html') || await page.locator('dialog[open]').count()) throw Error('Feed not on standalone page')
      await page.waitForSelector('#navigation')
      await page.waitForSelector('#search')
      if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('Timeline overflow')
      await page.keyboard.press('Escape')
      const post=page.locator('.feed article').first()
      await post.locator('.like').click()
      await post.locator('.like[aria-pressed=true]').waitFor()
      await post.locator('.comment').click()
      await post.getByLabel('Your comment').fill('I have seen this too.')
      await post.getByText('Post comment').click()
      await post.getByText(/I have seen/).waitFor()
      await page.reload()
      await page.locator('.like[aria-pressed=true]').first().waitFor()
      await page.locator('.like').first().click()
      await page.locator('.like[aria-pressed=false]').first().waitFor()
      if(process.env.FEED_PREVIEW)await page.screenshot({path:'previews/feed-'+width+'.png',fullPage:true})
      if (await page.textContent('.greeting') !== 'Welcome, Test') throw Error('Legacy profile greeting missing')
      await page.fill('#search input:visible','nanilaw ang dahon sa humay')
      await page.press('#search input','Enter')
      await page.getByText(/Closest matches/).waitFor()
      if(await page.inputValue('#category')!=='Crop'||await page.inputValue('#area')!=='Central Visayas') throw Error('Search lost filters')
      await page.waitForSelector('.feed article')
      await page.keyboard.press('Escape')
      await page.click('#profile-button')
      await page.getByText('Log out',{exact:true}).filter({visible:true}).first().click()
      await page.waitForSelector('[data-part="get-started"][href="signup.html"]')
      await login()
      await page.waitForSelector('.feed h3')
      if (await page.textContent('.feed h3') !== 'subject'+width) throw Error('Report missing')
      await post.locator('.uma-toggle').click()
      await post.locator('.uma-request').click()
      await post.locator('.uma-suggestion [role=status]').filter({hasText:'Which leaves'}).waitFor()
      await post.locator('.post-options').click()
      await post.getByText('Edit post').click()
      if(!await page.isChecked('.report [value=Crop]')) throw Error('Category not restored')
      await page.check('.report [value=Livestock]')
      await page.fill('.report [name=subject]','Updated title')
      await page.getByText('Save changes').click()
      await post.locator('h3').filter({hasText:'Updated title'}).waitFor()
      await post.locator('small').filter({hasText:'Livestock'}).waitFor()
      await post.locator('.post-options').click()
      await post.getByText('Delete post').click()
      await page.click('dialog[open] button:first-of-type')
      await post.locator('.post-options').click()
      await post.getByText('Delete post').click()
      await page.click('dialog[open] .danger')
      await page.getByText(/No posts yet/).waitFor()
      await page.waitForTimeout(100)
      if(uploads.size)throw Error('Attachment was not cleaned up')
    }
    if (errors.length) throw new Error(errors.join('\n'))
  } finally {await server.close(); await browser.close()}
}
check()
