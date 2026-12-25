// Exercise the actual Edge handler without real secrets or network traffic.
import assert from 'node:assert/strict'
let handler
globalThis.Deno = {
  serve(fn) {handler=fn},
  env: {get: name=>({SUPABASE_URL:'https://auth.invalid', SUPABASE_ANON_KEY:'anon', GEMINI_API_KEY:'fake'})[name]}
}
await import('./functions/uma/index.ts')
let count = 0
let quota = true
let mode='match'
globalThis.fetch = async (url,options)=>{
  if (url.endsWith('/user')) return options.headers.authorization === 'Bearer ok'
    ? Response.json({id:'farmer'}) : new Response(null,{status:401})
  if(url.includes('/farm_reports?')){
    assert.equal(new URL(url).searchParams.get('shared'),'eq.true')
    assert.equal(options.headers.authorization,'Bearer ok')
    return Response.json(available?[{title:'Rice',details:'Leaves'}]:[])
  }
  if (url.endsWith('/uma_cases')){
    assert.equal(options.headers.authorization,'Bearer ok')
    assert.ok(JSON.parse(options.body).terms[0].includes('humay'))
    if(mode==='offline') return new Response(null,{status:503})
    return Response.json(mode==='match'?[{report_id:'a',title:'Rice',answer:'Example'}]:[])
  }
  if (url.endsWith('/uma_take_request')) return Response.json(quota)
  assert.match(url,/^https:\/\/generativelanguage.googleapis.com\//)
  assert.equal(options.headers['x-goog-api-key'],'fake')
  const body = JSON.parse(options.body)
  if(body.system_instruction.parts[0].text.startsWith('Translate')){
    assert.match(body.system_instruction.parts[0].text,/Cebuano/)
    assert.equal(body.contents[0].parts[0].text,'Rice\n\nLeaves')
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'Humay'}]}}]})
  }
  assert.match(body.system_instruction.parts[0].text,/You are Uma/)
  assert.equal(body.contents[0].parts[0].text,'Rice')
  assert.equal(body.contents[0].parts[1].text.includes('Example'),mode==='match')
  count++
  return Response.json({candidates:[{content:{parts:[{text:'Which variety? [1][9]'}]}}]})
}
const call = (token='ok',role='user')=>handler(new Request('https://local.invalid',{
  method:'POST', headers:{authorization:'Bearer '+token},
  body:JSON.stringify({messages:[{role,text:'Rice'}]})
}))
assert.equal((await call('invalid')).status,401)
assert.equal((await call('ok','model')).status,400)
const result=await (await call()).json()
assert.equal(result.message,'Which variety? [1]')
assert.deepEqual(result.sources,[{id:'a',title:'Rice',number:1}])
mode='offline'
assert.equal((await (await call()).json()).unavailable,true)
mode='empty'
assert.deepEqual((await (await call()).json()).sources,[])
quota=false
assert.equal((await call()).status,429)
assert.equal(count,3)
console.log('Uma authentication, request formatting, and quota checks passed')

let available=true
function translate(language='ceb',token='ok'){
  return handler(new Request('https://local.invalid',{method:'POST',headers:{authorization:'Bearer '+token},
    body:JSON.stringify({translatePost:'11111111-1111-4111-8111-111111111111',language})}))
}
assert.equal((await translate()).status,429)
quota=true
assert.equal((await translate('ceb','bad')).status,401)
assert.equal((await translate('other')).status,400)
assert.equal((await (await translate()).json()).translation,'Humay')
available=false
assert.equal((await translate()).status,404)
console.log('Translation access, target, shared report and quota tests passed')
