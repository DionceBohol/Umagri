import {createServer} from 'vite'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const server=await createServer({envDir:false,define:{'import.meta.env.VITE_SUPABASE_URL':'"https://test.invalid"','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'"sb_publishable_test"'},server:{host:'127.0.0.1',port:0}})
await server.listen()
const browser=await chromium.launch({channel:'msedge'})
try {
const p=await browser.newPage()
p.setDefaultTimeout(3500)
const errors=[]
p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
p.on('dialog',d=>d.accept())
const user={id:'demo',email:'demo@example.com',user_metadata:{first_name:'Jo'}}
await p.addInitScript(user=>{if(!/signup|login/.test(location.pathname))sessionStorage.setItem('sb-test-auth-token',JSON.stringify({user,access_token:'test-token',refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer'}))},user)
let flag,review
await p.route('https://test.invalid/**',r=>{
 const req=r.request()
 const path=new URL(req.url()).pathname.split('/').pop()
 const row={author_id:'other',display_name:'Ana',created_at:new Date().toISOString(),id:'a',title:'Home',details:'Yellow leaves',category:'Crop',region:'Central Visayas',shared:true}
 if(path==='farm_flag'){flag=req.postDataJSON();return r.fulfill({status:204})}
 if(path==='farm_review'){review=req.postDataJSON();return r.fulfill({status:204})}
 return r.fulfill({json:({user,farm_profiles:{first_name:'Jo',last_name:'Test'},farm_reports:[row],farm_feed:[row],farm_public_reports:[row],farm_comments:[{...row,id:'c',body:'Home'}],uma:{translation:'Dilaw na dahon'},farm_is_reviewer:true,farm_flags:[{...row,evidence:'Home',reason:'Spam',report_id:'a',target_type:'post'}],farm_notifications:[{...row,actor_name:'Ana',kind:'like',report_id:'a'}]})[path]??[]})
})
const base=server.resolvedUrls.local[0]
const go=async file=>{await p.goto(base+file+'.html');await p.locator('.language-trigger').waitFor()}
const change=async lang=>{await p.locator('.language-trigger').click();await p.locator('.language-menu button[lang='+lang+']').click()}
for(const width of [320,1280]){
 await p.setViewportSize({width,height:800})
 for(const file of ['index','signup','login','solutions','settings','timeline']){
 await go(file)
 await change('fil')
 assert.equal(await p.getAttribute('html','lang'),'fil')
 await change('ceb')
 const info=await p.evaluate(()=>[document.documentElement.lang,document.documentElement.scrollWidth,document.querySelector('h1')?.innerText,Array.from(document.querySelectorAll('p,a,button,label,h2')).filter(e=>e.offsetWidth>0&&e.scrollWidth>e.clientWidth+5).map(e=>e.innerText.slice(0,22)).slice(0,6)])
 assert.equal(info[1],width)
 assert.equal(info[0],'ceb')
 console.log(file,width,...info)
 }
}
await change('fil')
await p.locator('.post-tools button').first().click()
await p.locator('.translation').waitFor()
assert.equal(await p.locator('.feed h3').first().textContent(),'Home')
await p.locator('.post-tools button').first().click()
 assert.equal(await p.locator('.translation').isVisible(),false)
 await p.locator('.post-tools .flag-action').click()
await p.selectOption('.flag-dialog [name=reason]','Fraudulent accounts')
await p.click('.flag-dialog button[type=submit]')
await p.locator('.flag-dialog select').first().waitFor({state:'detached'})
assert.equal(flag.account_flag,true)
await p.keyboard.press('Escape')
await p.locator('button.comment').first().click()
await p.locator('.comment-footer .flag-action').first().waitFor()
assert.equal(await p.locator('.comment-content>p').first().textContent(),'Home')
await p.locator('.comment-footer .flag-action').first().click()
 await p.selectOption('.flag-dialog [name=reason]','Harassment')
 await p.click('.flag-dialog button[type=submit]')
 await p.locator('.flag-dialog select').first().waitFor({state:'detached'})
 assert.equal(flag.origin,'comment')
 assert.equal(flag.category,'Harassment')
 await p.keyboard.press('Escape')
 await p.fill('textarea[placeholder].comment-draft, .feed section form textarea','DRAFT')
await change('ceb')
assert.equal(await p.inputValue('.feed section form textarea'),'DRAFT')
await p.evaluate(()=>window.scrollTo(0,0));await p.waitForTimeout(200);await p.locator('.notification-bell').click()
console.log('notice',await p.locator('.notification-list').textContent())
await go('settings')
await p.click('a[href="#moderation"]')
await p.click('#moderation article button:first-of-type')
await p.waitForTimeout(100)
assert.equal(review.decision,'Reviewed')
assert.deepEqual(errors,[])
console.log('OK')
}finally{await browser.close();await server.close()}