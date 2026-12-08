// ============================================================
// ENTRAR PELO PASSE DO FAMA OBRAS — as regras.
// Sem dependências: usa só a criptografia do próprio servidor, para
// poder ser testado fora dele.
//
// O passe é um JWT ES256 de 5 minutos assinado pelo Fama Obras. Aqui
// ele é conferido e, só se TUDO bater, a pessoa entra na conta dela
// do Prumo (as regras de acesso do banco continuam valendo).
//
// Quem NUNCA entra pelo passe, mesmo com passe válido:
//   · conta que não é da empresa FAMA;
//   · administrador e o dono do Prumo (entram com a senha);
//   · quem está só "ver" no Fama Obras (o Prumo não tem conta só de leitura);
//   · obra que não foi ligada de propósito (segredo PASSE_OBRAS).
// Isso importa porque quem administra o banco do Fama Obras controla a
// chave que assina o passe.
// ============================================================

export const ORG_FAMA = 'a4e1cad5-cb9a-0f87-363b-46873b061274'
export const EMISSOR = 'https://lorhptxbpfkbpgepougv.supabase.co/functions/v1/gestao-passe'
export const CHAVE_PUBLICA = EMISSOR + '/chave-publica'
export const DESTINOS = ['https://prumoappbr.com.br', 'https://prumoapp-kohl.vercel.app']
const PAPEIS = ['campo', 'gestao']

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const objeto = (s) => JSON.parse(new TextDecoder().decode(bytes(s)))

/* Devolve o conteúdo do passe, ou lança erro. */
export async function conferirPasse(passe, chaves, { emissor = EMISSOR, destinos = DESTINOS, agora = Date.now() / 1000 } = {}) {
  const partes = String(passe).split('.')
  if (partes.length !== 3) throw new Error('formato')
  const cabecalho = objeto(partes[0])
  if (cabecalho.alg !== 'ES256' || cabecalho.crit) throw new Error('algoritmo')
  const jwk = chaves.find((k) => k.kid === cabecalho.kid)
  if (!jwk) throw new Error('chave desconhecida')
  const chave = await crypto.subtle.importKey(
    'jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'],
  )
  const confere = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' }, chave, bytes(partes[2]),
    new TextEncoder().encode(partes[0] + '.' + partes[1]),
  )
  if (!confere) throw new Error('assinatura')
  const d = objeto(partes[1])
  if (d.iss !== emissor) throw new Error('emissor')
  if (![].concat(d.aud).some((a) => destinos.includes(a))) throw new Error('destino')
  if (typeof d.exp !== 'number' || d.exp < agora - 30) throw new Error('vencido')
  if (d.exp > agora + 10 * 60) throw new Error('validade longa demais')
  if (d.nbf && d.nbf > agora + 30) throw new Error('ainda não vale')
  return d
}

const resposta = (status, corpo) => ({ status, corpo })

/* pedido: { passe, soObra }   (soObra: a pessoa já está dentro; só conferir e dizer a obra)
   obras:  { "<id da obra no Fama Obras>": "<id da obra no Prumo>" }
   chaves: função que devolve as chaves públicas do Fama Obras */
export async function entrarPorPasse(pedido, { admin, chaves, obras, registrar = () => {} }) {
  const passe = pedido && pedido.passe
  if (typeof passe !== 'string' || passe.length > 4000) return resposta(400, { erro: 'Pedido inválido.' })

  let d
  try {
    d = await conferirPasse(passe, await chaves())
  } catch (e) {
    registrar('passe recusado', e)
    return resposta(401, { erro: 'O passe do Fama Obras não foi aceito.' })
  }

  const obra = Object.prototype.hasOwnProperty.call(obras, d.obra) ? obras[d.obra] : null
  if (!obra) return resposta(403, { erro: 'Esta obra ainda não está ligada ao Prumo.' })

  const falhou = (onde, erro) => { registrar(onde, erro); return resposta(500, { erro: 'Não consegui conferir o acesso agora.' }) }

  const daFama = await admin.from('worksites').select('id').eq('id', obra).eq('organization_id', ORG_FAMA).maybeSingle()
  if (daFama.error) return falhou('obra', daFama.error)
  if (!daFama.data) return resposta(403, { erro: 'Esta obra ainda não está ligada ao Prumo.' })

  // daqui em diante o passe é válido: a obra vai junto para a tela de entrada abrir nela
  const nao = (erro) => resposta(403, { erro, obra })

  if (!(Number(d.nivel) >= 2)) return nao('Seu acesso no Fama Obras é só de visualização.')

  const email = String(d.email || '').trim().toLowerCase()
  const semConta = 'Não achei uma conta do Prumo com o seu e-mail do Fama Obras.'
  if (!email) return nao(semConta)

  const achados = await admin.from('profiles')
    .select('id, role, obras_permitidas')
    .eq('organization_id', ORG_FAMA)
    .ilike('email', email.replace(/[\\%_]/g, '\\$&'))
  if (achados.error) return falhou('perfil', achados.error)
  if (!achados.data || achados.data.length !== 1) return nao(semConta)
  const perfil = achados.data[0]

  const soSenha = 'Contas de administrador entram com a senha.'
  if (!PAPEIS.includes(perfil.role)) return nao(soSenha)
  if (perfil.obras_permitidas && !perfil.obras_permitidas.includes(obra)) {
    return nao('Sua conta do Prumo não tem acesso a esta obra.')
  }

  const livre = await admin.rpc('passe_conta_permitida', { p_usuario: perfil.id })
  if (livre.error) return falhou('dono', livre.error)
  if (livre.data !== true) return nao(soSenha)

  // o e-mail que vale é o do login, não o escrito no perfil
  const conta = await admin.auth.admin.getUserById(perfil.id)
  if (conta.error) return falhou('conta', conta.error)
  const u = conta.data && conta.data.user
  if (!u || String(u.email || '').toLowerCase() !== email || !u.email_confirmed_at
      || (u.banned_until && new Date(u.banned_until) > new Date())) return nao(semConta)

  if (pedido.soObra === true) return resposta(200, { obra })

  // gera o código de entrada sem enviar e-mail
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: u.email })
  const token_hash = link.data && link.data.properties && link.data.properties.hashed_token
  if (link.error || !token_hash) return falhou('entrada', link.error || { message: 'sem código' })
  return resposta(200, { obra, token_hash })
}
