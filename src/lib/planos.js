/* ============================================================
   PLANOS POR MÓDULO. Cada plano mais caro soma módulos ao anterior.
   Quem decide de verdade é o banco (regra "plano_modulo" em cada
   tabela de módulo); aqui só se esconde o que o plano não tem.
   Empresa sem assinatura (modulos vazio) tem tudo.
   ============================================================ */

export const MODULOS_DOS_PLANOS = [
  { chave: 'diarios', rotulo: 'Diário' },
  { chave: 'efetivo', rotulo: 'Efetivo' },
  { chave: 'galeria', rotulo: 'Galeria' },
  { chave: 'cadastros', rotulo: 'Cadastros' },
  { chave: 'planejamento', rotulo: 'Planejamento' },
  { chave: 'pendencias', rotulo: 'Pendências' },
  { chave: 'lembretes', rotulo: 'Lembretes' },
  { chave: 'relatorio', rotulo: 'Relatório semanal' },
  { chave: 'equipamentos', rotulo: 'Almoxarifado' },
  { chave: 'seguranca', rotulo: 'Segurança' },
  { chave: 'projetos', rotulo: 'Projetos' },
  { chave: 'suprimentos', rotulo: 'Suprimentos' },
  { chave: 'contratos', rotulo: 'Contratos' },
  { chave: 'producao', rotulo: 'Produtividade' },
]

const START = ['diarios', 'efetivo', 'galeria', 'cadastros']
const PLUS = [...START, 'planejamento', 'pendencias', 'lembretes', 'relatorio']
const PRO = [...PLUS, 'equipamentos', 'seguranca', 'projetos']
const COMPLETO = [...PRO, 'suprimentos', 'contratos', 'producao']

/* O preço fica só na Kiwify, para não existir em dois lugares. */
export const PLANOS_PRONTOS = [
  { nome: 'Start', obras: 1, modulos: START },
  { nome: 'Plus', obras: 2, modulos: PLUS },
  { nome: 'Pro', obras: 4, modulos: PRO },
  { nome: 'Completo', obras: 6, modulos: COMPLETO },
]

// telas que nenhum plano tira
const SEMPRE = ['inicio', 'mais', 'usuarios', 'gerencial']

export const planoTem = (modulos, chave) => !Array.isArray(modulos) || modulos.includes(chave)
export const telaNoPlano = (perfil, chave) => SEMPRE.includes(chave) || planoTem(perfil?.plano_modulos, chave)
export const nomesDosModulos = (modulos) => MODULOS_DOS_PLANOS
  .filter((m) => (modulos || []).includes(m.chave)).map((m) => m.rotulo).join(', ')
