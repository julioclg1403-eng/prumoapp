/* ============================================================
   PRUMO DENTRO DO FAMA OBRAS

   O Fama Obras abre o Prumo numa moldura e manda um "passe" de 5
   minutos. O passe vai para o servidor (função entrar-por-passe),
   que confere tudo e, se a pessoa puder, entra na conta dela do
   Prumo. Fora da moldura, nada disto roda.

   Computador compartilhado: se quem está no Fama Obras não é a
   pessoa da sessão guardada aqui, a sessão sai antes de a tela
   aparecer.
   ============================================================ */

import { supabase } from './supabase'

const ORIGEM_FAMA = import.meta.env.VITE_FAMA_ORIGEM || 'https://fama-obras.vercel.app'
const PESSOA = 'prumo:passe-pessoa'          // quem, no Fama Obras, é o dono da sessão guardada
const OBRA = 'prumo:obra-escolhida'          // a mesma chave que o DadosContext lê

let aviso = ''
export const avisoDoPasse = () => aviso
export const dentroDoFama = () => window.parent !== window

const ler = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const guardar = (k, v) => { try { localStorage.setItem(k, v) } catch { /* navegador sem storage */ } }

function pedirPasse(espera = 8000) {
  return new Promise((resolver) => {
    const pedir = () => window.parent.postMessage({ tipo: 'fama-obras:pedir-passe' }, ORIGEM_FAMA)
    const ouvir = (ev) => {
      if (ev.source !== window.parent || ev.origin !== ORIGEM_FAMA) return
      if (ev.data?.tipo === 'fama-obras:passe' && typeof ev.data.passe === 'string') fim(ev.data.passe)
    }
    const fim = (passe) => {
      window.removeEventListener('message', ouvir)
      clearTimeout(limite); clearTimeout(denovo)
      resolver(passe)
    }
    window.addEventListener('message', ouvir)
    const limite = setTimeout(() => fim(null), espera)
    const denovo = setTimeout(pedir, 2500)
    pedir()
  })
}

const conteudo = (token) => {
  const t = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t), (c) => c.charCodeAt(0))))
}

/* A sessão registra como a pessoa entrou. Na dúvida, não foi com senha. */
function entrouComSenha(sessao) {
  try { return (conteudo(sessao.access_token).amr || []).some((a) => a.method === 'password') } catch { return false }
}

/* Só para saber de quem é o passe e limpar a sessão de outra pessoa.
   Quem decide se ele vale é o servidor. */
function deQuem(passe) {
  try {
    const d = conteudo(passe)
    return { pessoa: String(d.sub || ''), email: String(d.email || '').toLowerCase() }
  } catch {
    return null
  }
}

export async function entrarPeloPasse() {
  if (!supabase || !dentroDoFama()) return
  try {
    const passe = await pedirPasse()
    const quem = passe ? deQuem(passe) : null

    let sessao = (await supabase.auth.getSession()).data.session
    const mesmaPessoa = sessao && quem
      && (ler(PESSOA) === quem.pessoa || sessao.user.email?.toLowerCase() === quem.email)
    if (sessao && !mesmaPessoa) {
      await supabase.auth.signOut({ scope: 'local' })
      sessao = null
    }

    if (!quem) {
      aviso = 'O Fama Obras não mandou o passe. Entre com a sua conta do Prumo.'
      return
    }
    // quem entrar com senha aqui dentro fica ligado a esta pessoa do Fama Obras
    supabase.auth.onAuthStateChange((evento) => { if (evento === 'SIGNED_IN') guardar(PESSOA, quem.pessoa) })

    const { data, error } = await supabase.functions.invoke('entrar-por-passe', {
      body: { passe, soObra: Boolean(sessao) },
    })
    let r = data
    if (error) {
      r = null
      try { r = await error.context.json() } catch { /* sem corpo */ }
    }
    if (r?.obra) guardar(OBRA, r.obra)
    // acesso retirado: sai quem tinha entrado pelo passe (falha de rede ou do servidor não derruba ninguém)
    const recusado = error && [401, 403].includes(error.context?.status)
    if (sessao && recusado && !entrouComSenha(sessao)) {
      await supabase.auth.signOut({ scope: 'local' })
      sessao = null
    }
    if (sessao) { guardar(PESSOA, quem.pessoa); return }
    if (error || !r?.token_hash) {
      aviso = `${r?.erro || 'Não consegui entrar pelo Fama Obras.'} Entre com a sua conta do Prumo.`
      return
    }
    const entrada = await supabase.auth.verifyOtp({ token_hash: r.token_hash, type: 'email' })
    if (entrada.error) {
      aviso = 'Não consegui entrar pelo Fama Obras. Entre com a sua conta do Prumo.'
      return
    }
    guardar(PESSOA, quem.pessoa)
  } catch (e) {
    console.error('[Prumo] entrada pelo Fama Obras:', e?.message)
    aviso = 'Não consegui entrar pelo Fama Obras. Entre com a sua conta do Prumo.'
  }
}
