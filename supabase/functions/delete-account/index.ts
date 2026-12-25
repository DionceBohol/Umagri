import { createClient } from 'npm:@supabase/supabase-js@2'

Deno.serve(async req=>{
  const origin=req.headers.get('Origin')
  const allowed=(Deno.env.get('UMAGRI_SITE_ORIGINS')||Deno.env.get('FARMSENSE_SITE_ORIGINS')||'').split(',').map(s=>s.trim()).filter(Boolean)
  if(origin && !allowed.includes(origin)) return new Response('Origin not allowed',{status:403})
  const headers:Record<string,string>={'Vary':'Origin','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}
  if(origin) headers['Access-Control-Allow-Origin']=origin
  const respond=(body:unknown,status=200)=>Response.json(body,{status,headers})
  if(req.method==='OPTIONS') return new Response('ok',{headers})
  if(req.method!=='POST') return respond({error:'Method not allowed'},405)
  const url=Deno.env.get('SUPABASE_URL')!
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const token=req.headers.get('Authorization')?.replace(/^Bearer\s+/i,'')
  if(!token) return respond({error:'Unauthorized'},401)
  const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:{user},error}=await admin.auth.getUser(token)
  if(error || !user) return respond({error:'Unauthorized'},401)
  const bucket=admin.storage.from('farmsense-reports')
  // Uploads are stored directly under the authenticated user's ID.
  while(true){
    const {data,error}=await bucket.list(user.id,{limit:100,offset:0})
    if(error) return respond({error:'Storage lookup failed'},500)
    if(!data?.length) break
    const paths=data.filter(x=>x.id).map(x=>user.id+'/'+x.name)
    if(!paths.length) return respond({error:'Unexpected storage folder'},500)
    const result=await bucket.remove(paths)
    if(result.error) return respond({error:'Storage cleanup failed'},500)
  }
  const result=await admin.auth.admin.deleteUser(user.id)
  if(result.error) return respond({error:'Account deletion failed'},500)
  return respond({deleted:true})
})


