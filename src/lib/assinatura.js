/* Assinatura (Kiwify): primeiro acesso de quem comprou, aviso de
   acesso pausado e a área do dono do Prumo. Quem decide tudo é o
   banco; aqui só se pergunta e se mostra. */
import { supabase } from './supabase'

export const minhaSituacao = () => supabase.rpc('minha_situacao')
export const criarEmpresaAssinante = ({ empresa, obra, exemplo }) =>
  supabase.rpc('criar_empresa_assinante', { p_empresa: empresa, p_obra: obra, p_exemplo: exemplo })

/* O link para criar (ou recriar) a senha vai para o e-mail da conta:
   só quem recebe esse e-mail consegue usar. */
export const enviarAcesso = (email) =>
  supabase.auth.resetPasswordForEmail(String(email).trim().toLowerCase(), { redirectTo: window.location.origin })

// ── área do dono ─────────────────────────────────────────────
export const souDono = () => supabase.rpc('sou_dono')
export const donoClientes = () => supabase.rpc('dono_clientes')
export const donoSuspender = (id, suspender) => supabase.rpc('dono_suspender', { p_assinatura: id, p_suspender: suspender })
export const donoProdutos = () => supabase.rpc('dono_produtos')
export const donoSalvarProduto = ({ produto, plano, periodo, obras, modulos }) =>
  supabase.rpc('dono_salvar_produto', { p_produto: produto, p_plano: plano, p_periodo: periodo, p_obras: obras, p_modulos: modulos })
export const donoExcluirProduto = (produto) => supabase.rpc('dono_excluir_produto', { p_produto: produto })
export const donoAvisos = () => supabase.rpc('dono_avisos')
