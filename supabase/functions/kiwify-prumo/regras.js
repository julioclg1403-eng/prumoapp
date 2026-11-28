/* Avisos (webhook) da Kiwify para o Prumo: conferir o segredo, ler o aviso, criar o acesso de
   quem comprou e mandar o e-mail para criar a senha. As decisões sobre a assinatura ficam no
   banco (função kiwify_aplicar), de uma vez só.

   A leitura do aviso é a mesma que já existe no ObraZapBR. Ainda não foi confirmada com uma
   compra real: por isso todo aviso fica registrado (sem documento, telefone ou endereço). */

import { createHmac, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'

// ── autenticação ──
const igual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }
export function avisoAutorizado({ segredo, token, assinatura, corpo }) {
  if (!segredo || segredo.length < 20) return false // sem segredo forte, nada entra
  if (token && igual(token, segredo)) return true
  if (!assinatura) return false
  return ['sha1', 'sha256'].some((alg) => igual(String(assinatura).toLowerCase(), createHmac(alg, segredo).update(corpo || '', 'utf8').digest('hex')))
}

// ── leitura ──
export function tipoDoEvento(p = {}) {
  const e = String(p.webhook_event_type ?? p.event ?? p.evento ?? '').toLowerCase()
  if (/renew|renovad/.test(e)) return 'renovada'
  if (/late|atrasad/.test(e)) return 'atrasada'
  if (/cancel/.test(e)) return 'cancelada'
  if (/refund|reembols|charge ?back/.test(e)) return 'reembolsada'
  if (/approved|aprovad|paid/.test(e)) return 'aprovada'
  if (e) return 'ignorar' // pix gerado, boleto gerado, carrinho abandonado, compra recusada...
  const s = String(p.order_status ?? '').toLowerCase()
  if (s === 'paid') return 'aprovada'
  if (s === 'refunded' || s === 'chargedback') return 'reembolsada'
  return 'ignorar'
}

export function interpretarEvento(p = {}, hoje) {
  const cliente = p.Customer ?? p.customer ?? {}
  const produto = p.Product ?? p.product ?? {}
  const assin = p.Subscription ?? p.subscription ?? {}
  const data = String(p.approved_date ?? p.refunded_at ?? p.updated_at ?? p.created_at ?? '')
  return {
    tipo: tipoDoEvento(p),
    bruto: String(p.webhook_event_type ?? p.event ?? p.evento ?? p.order_status ?? '').slice(0, 80),
    email: String(cliente.email ?? '').trim().toLowerCase() || null,
    nome: String(cliente.full_name ?? cliente.name ?? cliente.first_name ?? '').trim().slice(0, 80) || null,
    produtoId: String(produto.product_id ?? produto.id ?? p.product_id ?? '').trim() || null,
    pedidoId: String(p.order_id ?? p.order_ref ?? '').trim() || null,
    assinaturaId: String(assin.id ?? p.subscription_id ?? '').trim() || null,
    data: /^\d{4}-\d{2}-\d{2}/.test(data) ? data.slice(0, 10) : hoje,
  }
}

// o registro serve para entender o formato: dado pessoal e de pagamento não é guardado
const SENSIVEL = /cpf|cnpj|document|mobile|phone|telefone|address|endereco|street|neighborhood|city|zip|cep|^ip$|card|pix|boleto|barcode|token|signature|password|secret|url/i
export function semDadosSensiveis(valor, nivel = 0) {
  if (nivel > 6) return null
  if (Array.isArray(valor)) return valor.slice(0, 20).map((v) => semDadosSensiveis(v, nivel + 1))
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, SENSIVEL.test(k) ? '[omitido]' : semDadosSensiveis(v, nivel + 1)]))
  }
  return typeof valor === 'string' ? valor.slice(0, 200) : valor
}

const resposta = (status, corpo) => ({ status, corpo })

/* admin: cliente do Supabase com a chave de serviço (só existe no servidor). */
export async function receberAviso({ corpo, token, assinatura }, { admin, segredo, hoje, urlApp }) {
  if ((corpo || '').length > 100_000) return resposta(413, { erro: 'aviso grande demais' })
  let payload = null
  try { payload = JSON.parse(corpo) } catch { /* não é JSON */ }

  if (!avisoAutorizado({ segredo, token, assinatura, corpo })) {
    // registra que alguém bateu sem o segredo, sem guardar o que mandou
    await admin.from('kiwify_avisos').insert({ valido: false, resultado: 'recusado', erro: segredo ? 'segredo ausente ou errado' : 'falta configurar KIWIFY_TOKEN' })
    return resposta(401, { erro: 'não autorizado' })
  }
  if (!payload) return resposta(400, { erro: 'aviso ilegível' })

  const ev = interpretarEvento(payload, hoje)
  const registro = await admin.from('kiwify_avisos').insert({
    valido: true, evento: ev.bruto || ev.tipo, pedido_id: ev.pedidoId, produto_id: ev.produtoId, email: ev.email,
    resultado: 'recebido', conteudo: semDadosSensiveis(payload),
  }).select('id').single()
  if (registro.error?.code === '23505') return resposta(200, { ok: true, repetido: true })
  if (registro.error) return resposta(500, { erro: 'não consegui registrar o aviso' }) // a Kiwify tenta de novo

  const fechar = async (resultado, erro = null) => {
    await admin.from('kiwify_avisos').update({ resultado, erro: erro ? String(erro).slice(0, 400) : null }).eq('id', registro.data.id)
  }

  let contaCriada = null
  try {
    if (ev.tipo === 'ignorar') { await fechar('ignorado'); return resposta(200, { ok: true, resultado: 'ignorado' }) }
    const cria = ev.tipo === 'aprovada' || ev.tipo === 'renovada'
    const conferir = async (motivo, resultado = 'conferir') => { await fechar(resultado, motivo); return resposta(200, { ok: true, resultado }) }
    if (!ev.email) return await conferir('aviso sem e-mail do comprador')
    if (cria && !ev.produtoId) return await conferir('aviso de compra sem o código do produto')
    if (ev.produtoId) {
      const produto = await admin.from('kiwify_produtos').select('produto_id').eq('produto_id', ev.produtoId).maybeSingle()
      if (produto.error) throw new Error('produtos: ' + produto.error.message)
      // outro produto da mesma conta Kiwify: não cria conta nem mexe em nada
      if (!produto.data) return await conferir(`produto ${ev.produtoId} não cadastrado`, 'produto_desconhecido')
    }

    const achar = async () => {
      const r = await admin.rpc('kiwify_comprador', { p_email: ev.email })
      if (r.error) throw new Error('comprador: ' + r.error.message)
      return r.data?.[0]?.usuario || null
    }
    let usuario = await achar()
    if (!usuario) {
      if (!cria) return await conferir('aviso de uma conta que não existe', 'sem_assinatura')
      // sem senha: só quem recebe o e-mail da compra consegue criar a senha e entrar
      const criada = await admin.auth.admin.createUser({
        email: ev.email, email_confirm: true,
        user_metadata: { nome: ev.nome || ev.email.split('@')[0] }, app_metadata: { comprou_na_kiwify: true },
      })
      if (criada.error) {
        usuario = await achar() // dois avisos ao mesmo tempo: o outro pode ter criado
        if (!usuario) throw new Error('criar conta: ' + criada.error.message)
      } else {
        usuario = contaCriada = criada.data.user.id
      }
    }

    const aplicado = await admin.rpc('kiwify_aplicar', {
      p_usuario: usuario, p_tipo: ev.tipo, p_produto: ev.produtoId, p_assinatura: ev.assinaturaId, p_data: ev.data, p_nome: ev.nome,
    })
    if (aplicado.error) throw new Error('aplicar: ' + aplicado.error.message)
    const { resultado, detalhe, enviar_acesso: enviar } = aplicado.data[0]
    contaCriada = null // a assinatura ficou gravada: a conta não é mais apagada

    let falhaNoEmail = null
    if (enviar) {
      try { falhaNoEmail = (await admin.auth.resetPasswordForEmail(ev.email, { redirectTo: urlApp }))?.error?.message || null }
      catch (e) { falhaNoEmail = String(e?.message || e) }
    }
    await fechar(resultado, falhaNoEmail ? `acesso liberado, mas o e-mail para criar a senha não saiu: ${falhaNoEmail}` : detalhe)
    return resposta(200, { ok: true, resultado })
  } catch (e) {
    if (contaCriada) await admin.auth.admin.deleteUser(contaCriada) // só a conta que nasceu agora, sem assinatura
    await fechar('erro', e?.message || e)
    return resposta(500, { erro: 'falha ao processar' }) // a Kiwify tenta de novo
  }
}
