// ============================================================
// AVISOS DA KIWIFY — compra, renovação, atraso, cancelamento e
// reembolso. Publicar com "Verify JWT" desligado: a Kiwify não
// tem login no Prumo. A autorização é o segredo KIWIFY_TOKEN
// (Supabase > Edge Functions > Secrets, digitado pelo dono, nunca
// no código), que vai no endereço cadastrado na Kiwify:
//   .../functions/v1/kiwify-prumo?token=O_MESMO_SEGREDO
// As regras estão em regras.js.
// ============================================================

import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { receberAviso } from './regras.js'

// endereço que o e-mail "criar senha" abre; precisa ser o Site URL do Supabase
const URL_APP = Deno.env.get('URL_APP') || 'https://prumoapp-kohl.vercel.app'

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
)

const hojeAqui = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  if (req.method === 'GET') return json({ ok: true, aviso: 'Endereço de avisos da Kiwify. Use POST.' })
  if (req.method !== 'POST') return json({ erro: 'Método não aceito.' }, 405)

  const url = new URL(req.url)
  const r = await receberAviso(
    {
      corpo: await req.text(),
      token: url.searchParams.get('token'),
      assinatura: url.searchParams.get('signature') || req.headers.get('x-kiwify-signature') || req.headers.get('x-signature'),
    },
    { admin, segredo: (Deno.env.get('KIWIFY_TOKEN') || '').trim(), hoje: hojeAqui(), urlApp: URL_APP },
  )
  return json(r.corpo, r.status)
})
