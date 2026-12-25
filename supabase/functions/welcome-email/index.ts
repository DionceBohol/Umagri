// Deploy with --no-verify-jwt. Auth validates the bearer token below for every POST.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (status: number) => new Response(null, {status, headers:cors})

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return reply(204)
  if (request.method !== 'POST') return reply(405)
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return reply(401)
  const from = Deno.env.get('WELCOME_FROM')
  const key = Deno.env.get('RESEND_API_KEY')
  if (!from || !key) return reply(503)
  const auth = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', {
    headers: {authorization, apikey: Deno.env.get('SUPABASE_ANON_KEY')!},
  })
  if (!auth.ok) return reply(401)
  const user = await auth.json()
  const age = Date.now() - Date.parse(user.created_at)
  if (!user.id || !user.email || !user.email_confirmed_at || !Number.isFinite(age) ||
      age < -60000 || age > 10 * 60 * 1000) return reply(403)

  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'umagri-welcome-' + user.id,
    },
    body: JSON.stringify({
      from, to: [user.email], subject: 'Welcome to Umagri! Your account is ready',
      text: 'Congratulations! You’ve successfully created your Umagri account. You can now post field reports, add photos or videos, and follow your farm’s progress on your private timeline. No further steps are needed. If you didn’t create this account, you can ignore this email.',
      html: `<div style="background:#f5f8f2;padding:28px;font:16px/1.6 Arial,sans-serif;color:#17382b">
        <div style="max-width:510px;margin:auto;padding:28px;background:white;border-radius:16px">
          <strong style="letter-spacing:2px;color:#25563d">UMAGRI</strong>
          <h1 style="font-size:26px">Welcome to Umagri!</h1>
          <p>Congratulations! You’ve successfully created your Umagri account.</p>
          <p>You can now post field reports, add photos or videos, and follow your farm’s progress on your private timeline.</p>
          <p>No further steps are needed.</p>
          <small>If you didn’t create this account, you can ignore this email.</small>
        </div></div>`,
    }),
  })
  return reply(sent.ok ? 204 : 502)
})
