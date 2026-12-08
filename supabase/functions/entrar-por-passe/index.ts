// ============================================================
// ENTRAR PELO PASSE — quem abre o Prumo dentro do Fama Obras.
//
// Quem chama ainda não tem sessão no Prumo, então publicar com
// "Verify JWT" desligado: a autorização é o passe assinado pelo
// Fama Obras. As regras estão em regras.js.
//
// Segredo PASSE_OBRAS (liga e desliga o recurso), em JSON:
//   {"<id da obra no Fama Obras>":"<id da obra no Prumo>"}
// Sem o segredo, ninguém entra pelo passe.
// ============================================================

import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { CHAVE_PUBLICA, DESTINOS, entrarPorPasse } from './regras.js'

const ORIGENS = new Set([...DESTINOS, 'http://localhost:5173'])

function corsHeaders(origin: string | null) {
  const permitida = origin && ORIGENS.has(origin) ? origin : DESTINOS[0]
  return {
    'Access-Control-Allow-Origin': permitida,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
)

function obrasLigadas(): Record<string, string> {
  try {
    const v = JSON.parse(Deno.env.get('PASSE_OBRAS') || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    console.error('[entrar-por-passe] PASSE_OBRAS não é um JSON válido')
    return {}
  }
}

let guardadas: { keys: unknown[]; ate: number } | null = null
async function chaves() {
  if (guardadas && guardadas.ate > Date.now()) return guardadas.keys
  const r = await fetch(CHAVE_PUBLICA)
  if (!r.ok) throw new Error('chave pública do Fama Obras indisponível')
  const { keys } = await r.json()
  guardadas = { keys, ate: Date.now() + 5 * 60 * 1000 }
  return keys
}

Deno.serve(async (req: Request) => {
  const CORS = corsHeaders(req.headers.get('Origin'))
  const json = (corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ erro: 'Método não aceito.' }, 405)

  let pedido: unknown
  try {
    pedido = await req.json()
  } catch {
    return json({ erro: 'Pedido inválido.' }, 400)
  }

  // nunca registrar o pedido nem a resposta: trazem o passe e o código de entrada
  const r = await entrarPorPasse(pedido, {
    admin, chaves, obras: obrasLigadas(),
    registrar: (onde: string, erro: { message?: string }) => console.error('[entrar-por-passe]', onde, erro?.message),
  })
  return json(r.corpo, r.status)
})
