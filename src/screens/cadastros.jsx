/* ============================================================
   CADASTROS AUXILIARES
   Alimentam todos os outros módulos: empresas, colaboradores,
   locais, serviços e tipos de ocorrência.

   Regra do BRIEFING (seção 8, item 5): ARQUIVAR, nunca apagar.
   Um local já usado num diário de três meses atrás não pode
   sumir — senão o histórico fica com buraco. Item arquivado
   deixa de aparecer nas listas de escolha, e só isso.
   ============================================================ */

import { useState, useMemo } from 'react'
import { useDados } from '../lib/DadosContext'
import { normalizarParaCasar, moduloPermitido, plural } from '../lib/dominio'
import { telaNoPlano } from '../lib/planos'
import {
  Icon, Chip, PageHeader, Segmentos, Sheet, Campo, Confirmar, Vazio, ItemLista, ChipToggle, Selecionavel,
} from '../components'
import NotificacoesConteudo from './notificacoes'
import CatalogoServicosConteudo from './catalogoServicos'

/* Um lugar só descrevendo cada cadastro. Acrescentar um cadastro
   novo é acrescentar uma entrada aqui, não uma tela nova. */
const TIPOS = {
  empresas: {
    rotulo: 'Empresas',
    singular: 'empresa',
    feminino: true,
    /* Mesmo vocabulário de colaboradores (ver comentário lá embaixo):
       "ativo/inativo", não "arquivado" — e pelo mesmo motivo, agora
       ligado: inativar a empresa leva o time dela junto (ver
       arquivarCadastro em DadosContext), então faz sentido pensar
       nos dois com a mesma palavra. */
    statusPessoa: true,
    campos: [
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Empresa ou equipe' },
      {
        nome: 'tipo', rotulo: 'Tipo', tipoCampo: 'select',
        opcoes: [{ valor: 'propria', rotulo: 'Equipe própria' }, { valor: 'empreiteira', rotulo: 'Empreiteira' }],
      },
      { nome: 'escopo', rotulo: 'Escopo', placeholder: 'O que essa empresa executa' },
    ],
    sub: (item, dados) => // eslint-disable-line no-unused-vars
      [item.tipo === 'propria' ? 'Equipe própria' : 'Empreiteira', item.escopo].filter(Boolean).join(' · '),
  },
  colaboradores: {
    rotulo: 'Colaboradores',
    singular: 'colaborador',
    /* Time de obra: "ativo/inativo" é como o Julio pensa desligamento,
       não "arquivado" — mesmo mecanismo (campo `ativo`) dos outros
       cadastros, só o vocabulário na tela muda pra esse tipo. */
    statusPessoa: true,
    campos: [
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true },
      { nome: 'funcao', rotulo: 'Função', placeholder: 'Pedreiro, servente, eletricista…' },
      { nome: 'company_id', rotulo: 'Empresa', tipoCampo: 'ref', ref: 'empresas', obrigatorio: true },
    ],
    sub: (item, dados) => [item.funcao, dados.nomeDe(dados.empresas, item.company_id)].filter(Boolean).join(' · '),
  },
  locais: {
    rotulo: 'Locais',
    singular: 'local',
    campos: [{ nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Torre 1 — 5º pavimento' }],
    sub: () => 'Pavimento, ambiente ou setor',
  },
  servicos: {
    rotulo: 'Serviços',
    singular: 'serviço',
    campos: [{ nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Alvenaria de vedação' }],
    sub: () => 'Usado como frente de serviço no diário',
  },
  tiposOcorrencia: {
    rotulo: 'Ocorrências',
    singular: 'tipo de ocorrência',
    campos: [{ nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Falta de material' }],
    sub: () => 'Categoria de imprevisto do diário',
  },
  disciplinasProjeto: {
    rotulo: 'Disciplinas',
    singular: 'disciplina',
    feminino: true,
    soAdmin: true,
    campos: [
      { nome: 'sigla', rotulo: 'Sigla', placeholder: 'EST' },
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Estrutura' },
    ],
    sub: (item) => item.sigla || 'Usada nos apontamentos de Projetos',
  },
  categoriasProjeto: {
    rotulo: 'Categorias de apontamento',
    singular: 'categoria',
    feminino: true,
    soAdmin: true,
    campos: [{ nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Decisões da obra' }],
    sub: () => 'Usada nos apontamentos de Projetos',
  },
  etapasProjeto: {
    rotulo: 'Etapas de projeto',
    singular: 'etapa',
    feminino: true,
    soAdmin: true,
    campos: [{ nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Projeto executivo' }],
    sub: () => 'Fase em que o apontamento nasceu',
  },
  statusDisciplinaProjeto: {
    rotulo: 'Status das disciplinas',
    singular: 'status',
    soAdmin: true,
    campos: [{ nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Aguardando resposta' }],
    sub: () => 'Andamento de cada disciplina dentro do apontamento',
  },
  tiposTreinamento: {
    rotulo: 'Tipos de treinamento',
    singular: 'tipo de treinamento',
    campos: [
      { nome: 'sigla', rotulo: 'Sigla', placeholder: 'NR-35' },
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Trabalho em Altura' },
      { nome: 'validade_meses', rotulo: 'Validade (meses)', tipoCampo: 'numero', placeholder: 'Vazio = não vence' },
    ],
    sub: (item) => (item.validade_meses
      ? `${item.sigla ? `${item.sigla} · ` : ''}validade de ${item.validade_meses} meses`
      : (item.sigla || 'Sem vencimento cadastrado')),
  },
  /* Planejamento: a estrutura de custos/código da UAU (Tipo → Etapa
     → Sub-etapa → Insumo), código + nome na frente — é o vínculo de
     cada atividade que dá pra referenciar depois em materiais,
     serviços e refeições. `parent_id` aponta pro item de nível
     acima (self-reference no mesmo cadastro), reaproveitando o
     campo "ref" genérico. Pesado demais pra digitar item a item —
     por isso o botão "Importar PDF" abaixo, que lê a mesma estrutura
     direto do relatório da UAU. */
  estruturaCustos: {
    rotulo: 'Planejamento',
    singular: 'item da estrutura',
    campos: [
      {
        nome: 'nivel', rotulo: 'Nível', tipoCampo: 'select',
        opcoes: [
          { valor: 'tipo', rotulo: 'Tipo' }, { valor: 'etapa', rotulo: 'Etapa' },
          { valor: 'sub_etapa', rotulo: 'Sub-etapa' }, { valor: 'insumo', rotulo: 'Insumo' },
        ],
      },
      { nome: 'codigo', rotulo: 'Código', placeholder: 'C00402 ou P00520' },
      { nome: 'nome', rotulo: 'Descrição', obrigatorio: true, placeholder: 'Descrição do item' },
      { nome: 'parent_id', rotulo: 'Pertence a', tipoCampo: 'ref', ref: 'estruturaCustos' },
    ],
    sub: (item, dados) => [
      { tipo: 'Tipo', etapa: 'Etapa', sub_etapa: 'Sub-etapa', insumo: 'Insumo' }[item.nivel] || item.nivel,
      item.codigo,
      item.parent_id ? dados.nomeDe(dados.estruturaCustos, item.parent_id) : null,
    ].filter(Boolean).join(' · '),
  },
}

// cadastros que só servem a um módulo: somem se o plano não tiver o módulo
const MODULO_DO_CADASTRO = { tiposTreinamento: 'seguranca', estruturaCustos: 'planejamento' }

export default function Cadastros({ voltar, perfil, params = {} }) {
  const dados = useDados()
  /* Os cadastros de Projetos (soAdmin) só aparecem pra quem tem o
     módulo Projetos liberado — mesma regra de moduloPermitido que o
     resto do app, banco (RLS `tem_modulo`) concordando. */
  const TIPOS_VISIVEIS = Object.fromEntries(
    Object.entries(TIPOS).filter(([chave, d]) => (!d.soAdmin || moduloPermitido(perfil, 'projetos'))
      && telaNoPlano(perfil, MODULO_DO_CADASTRO[chave] || 'cadastros')),
  )
  /* Notificações e Catálogo de Serviços não são cadastros de verdade
     (não têm `dados[tipo]` nem formulário genérico) — são pseudo-abas
     só pra caber no mesmo seletor. Notificações é admin-only igual
     Usuários; Catálogo de Serviços (base do módulo Produtividade e
     Medição) é gestão+admin, mesmo corte de quem edita o resto dos
     cadastros — campo não configura fórmula/estágio. */
  const ehAdmin = perfil?.role === 'admin'
  const naoCampo = perfil?.role !== 'campo'
  const PSEUDO_ABAS = [
    ...(naoCampo && telaNoPlano(perfil, 'producao') ? [{ valor: 'catalogoServicos', rotulo: 'Catálogo de Serviços' }] : []),
    ...(ehAdmin ? [{ valor: 'notificacoes', rotulo: 'Notificações (admin)' }] : []),
  ]
  const opcoesTipo = [
    ...Object.entries(TIPOS_VISIVEIS).map(([chave, d]) => ({
      valor: chave, rotulo: d.rotulo,
      contador: (dados[chave] || []).filter((x) => x.ativo !== false).length,
    })),
    ...PSEUDO_ABAS,
  ]
  const CHAVES_PSEUDO_ABAS = PSEUDO_ABAS.map((p) => p.valor)
  const [tipo, setTipo] = useState(
    params.tipo && CHAVES_PSEUDO_ABAS.includes(params.tipo)
      ? params.tipo
      : (params.tipo && TIPOS_VISIVEIS[params.tipo] ? params.tipo : 'empresas'),
  )
  const ehPseudoAba = CHAVES_PSEUDO_ABAS.includes(tipo)
  const [editando, setEditando] = useState(null)
  const [confirmar, setConfirmar] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const [mostrarArquivados, setMostrarArquivados] = useState(false)
  const [importando, setImportando] = useState(false)
  const [importandoPDF, setImportandoPDF] = useState(false)
  const [agrupamento, setAgrupamento] = useState('nome')
  const [busca, setBusca] = useState('')
  const [mesclando, setMesclando] = useState(null)
  const [buscaMesclagem, setBuscaMesclagem] = useState('')
  const [mesclandoOcupado, setMesclandoOcupado] = useState(false)

  /* O banco só deixa a gestão ALTERAR e ARQUIVAR cadastro — e uma
     gravação barrada pela permissão não dá erro, simplesmente não
     acontece. Deixar o botão à mostra para o campo seria oferecer
     um clique que não faz nada. Criar, ele pode: é o cadastro
     provisório, que a gestão confere depois. */
  const podeEditar = perfil?.role !== 'campo'

  /* Notificações (tipo pseudo, fora de TIPOS) nunca chega a usar
     `def` de verdade — o corpo inteiro é substituído mais abaixo
     antes de qualquer JSX que dependa dele. O fallback aqui é só
     pra não quebrar os cálculos deste bloco, que rodam sempre. */
  const def = TIPOS[tipo] || TIPOS.empresas
  const todos = dados[tipo] || []
  const ativos = todos.filter((x) => x.ativo !== false).length
  const arquivados = todos.filter((x) => x.ativo === false).length
  const lista = todos.filter((x) => (mostrarArquivados ? x.ativo === false : x.ativo !== false))
  /* Busca por nome, sem acento/caixa (mesma normalização usada pra
     casar cadastro duplicado) — filtra só o que já está sendo
     mostrado (ativos ou arquivados, conforme o toggle acima), pra
     achar rápido numa lista de 50+ itens sem trocar de contexto. */
  const buscaNormalizada = normalizarParaCasar(busca.trim())
  const listaFiltrada = buscaNormalizada
    ? lista.filter((x) => normalizarParaCasar(x.nome || '').includes(buscaNormalizada))
    : lista

  /* Só faz sentido pra colaborador e pra estrutura/planejamento — os
     outros cadastros não têm função, empresa nem atividade nessa
     tela. Item sem o dado do grupo (função em branco, atividade não
     vinculada) vai pro fim, num grupo à parte, em vez de sumir ou
     quebrar a ordenação. Por função agrupa pelo texto normalizado
     (sem acento/caixa) porque o cadastro real tem a mesma função
     digitada de jeitos diferentes — "Pedreiro" e "PEDREIRO" são o
     mesmo grupo, com o rótulo da primeira grafia encontrada. Por
     empresa e por atividade agrupam pelo vínculo de verdade
     (company_id / service_id), não pelo texto. */
  const grupavel = tipo === 'colaboradores' || tipo === 'estruturaCustos'
  const grupos = useMemo(() => {
    if (!grupavel || agrupamento === 'nome') return null
    const grupos = new Map()
    listaFiltrada.forEach((item) => {
      let chave, rotuloSemDado, rotulo
      if (agrupamento === 'funcao') {
        const funcao = (item.funcao || item.nome || '').trim()
        chave = funcao ? normalizarParaCasar(funcao) : ''
        rotuloSemDado = 'Sem função'
        rotulo = funcao || rotuloSemDado
      } else if (agrupamento === 'pai') {
        chave = item.parent_id || ''
        rotuloSemDado = 'Nível raiz'
        rotulo = item.parent_id ? dados.nomeDe(dados.estruturaCustos, item.parent_id) : rotuloSemDado
      } else {
        chave = item.company_id || ''
        rotuloSemDado = 'Sem empresa'
        rotulo = item.company_id ? dados.nomeDe(dados.empresas, item.company_id) : rotuloSemDado
      }
      if (!grupos.has(chave)) grupos.set(chave, { rotulo, rotuloSemDado, itens: [] })
      grupos.get(chave).itens.push(item)
    })
    return Array.from(grupos.values()).sort((a, b) => {
      if (a.rotulo === a.rotuloSemDado) return 1
      if (b.rotulo === b.rotuloSemDado) return -1
      return a.rotulo.localeCompare(b.rotulo, 'pt-BR')
    })
  }, [grupavel, agrupamento, listaFiltrada, dados])

  const abrirNovo = () => setEditando({})

  const salvar = async () => {
    const faltando = def.campos.filter((c) => c.obrigatorio && !String(editando?.[c.nome] || '').trim())
    if (faltando.length) return
    setSalvando(true)
    const payload = { ...editando }
    def.campos.filter((c) => c.tipoCampo === 'numero').forEach((c) => {
      payload[c.nome] = payload[c.nome] === '' || payload[c.nome] == null ? null : Number(payload[c.nome])
    })
    const ok = await dados.salvarCadastro(tipo, payload)
    setSalvando(false)
    if (ok) setEditando(null)
  }

  /* Mesclar: junta um colaborador duplicado (ativo ou já inativo) num
     outro, sem perder o histórico — mesma função usada na fila de
     revisão do Efetivo (mesclarColaborador em DadosContext), só que
     aqui dá pra mesclar QUALQUER dois cadastros, não só provisório
     pendente. Existe porque duplicata pode aparecer de outros jeitos
     (ex.: alguém recriado do zero depois de inativado por engano) e a
     gestão precisa conseguir corrigir sozinha, sem depender de mexer
     direto no banco. */
  const buscaMesclagemNormalizada = normalizarParaCasar(buscaMesclagem.trim())
  const candidatosMesclagem = mesclando
    ? dados.colaboradores
      .filter((c) => c.id !== mesclando.id && c.ativo !== false)
      .filter((c) => !buscaMesclagemNormalizada || normalizarParaCasar(c.nome || '').includes(buscaMesclagemNormalizada))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    : []

  const confirmarMesclagem = async (mantido) => {
    setMesclandoOcupado(true)
    await dados.mesclarColaborador(mesclando.id, mantido.id)
    setMesclandoOcupado(false)
    setMesclando(null)
    setBuscaMesclagem('')
  }

  const rotuloArquivar = def.statusPessoa ? 'Inativar' : 'Arquivar'
  const rotuloReativar = def.statusPessoa ? 'Ativar' : 'Reativar'
  const rotuloArquivado = def.statusPessoa ? 'Inativo' : 'Arquivado'
  const rotuloArquivados = def.statusPessoa ? 'Inativos' : 'Arquivados'

  const pedirArquivar = (item) => {
    const arquivando = item.ativo !== false
    /* Empresa e colaboradores dela andam juntos, nos dois sentidos
       (ver arquivarCadastro em DadosContext) — avisa antes, já que é
       um efeito que não fica óbvio só olhando o botão. */
    const colaboradoresParaMexer = tipo === 'empresas'
      ? (dados.colaboradores || []).filter((c) => c.company_id === item.id && (c.ativo !== false) === arquivando)
      : []
    setConfirmar({
      titulo: arquivando ? `${rotuloArquivar} ${def.singular}?` : `${rotuloReativar} ${def.singular}?`,
      texto: arquivando
        ? (colaboradoresParaMexer.length
          ? `«${item.nome}» deixa de aparecer nas listas de escolha, e ${plural(colaboradoresParaMexer.length, 'colaborador dela fica inativo junto', 'colaboradores dela ficam inativos junto')} — os dois somem do Diário. Nada é apagado; se precisar tirar só alguém específico da equipe depois, é manual, na tela de Colaboradores.`
          : `«${item.nome}» deixa de aparecer nas listas de escolha, mas continua nos registros antigos. Nada é apagado.`)
        : (colaboradoresParaMexer.length
          ? `«${item.nome}» volta a aparecer nas listas de escolha, e ${plural(colaboradoresParaMexer.length, 'colaborador dela volta ativo junto', 'colaboradores dela voltam ativos junto')}. Se algum não devia voltar, é só inativar ele na mão depois.`
          : `«${item.nome}» volta a aparecer nas listas de escolha.`),
      rotuloOk: arquivando ? rotuloArquivar : rotuloReativar,
      perigo: arquivando,
      onOk: async () => { setConfirmar(null); await dados.arquivarCadastro(tipo, item.id) },
    })
  }

  const ItemDoCadastro = ({ item }) => (
    <ItemLista
      titulo={item.nome}
      sub={def.sub(item, dados)}
      direita={
        <div className="row-flex" style={{ gap: 4 }}>
          {item.provisorio && !item.revisado && <Chip tom="info">Provisório</Chip>}
          {item.ativo === false && <Chip>{rotuloArquivado}</Chip>}
          {podeEditar && (
            <>
              {tipo === 'colaboradores' && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setMesclando(item)}
                  aria-label="Mesclar com outro cadastro"
                  title="É duplicado de outro colaborador — mesclar sem perder o histórico"
                >
                  Mesclar
                </button>
              )}
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setEditando({ ...item })}
                aria-label="Editar"
              >
                <Icon name="editar" size={16} />
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => pedirArquivar(item)}
                aria-label={item.ativo === false ? rotuloReativar : rotuloArquivar}
              >
                <Icon name={item.ativo === false ? 'check' : 'x'} size={16} />
              </button>
            </>
          )}
        </div>
      }
    />
  )

  return (
    <>
      <div className="topbar">
        {voltar && <button onClick={voltar} aria-label="Voltar"><Icon name="voltar" size={22} /></button>}
        <div className="grow">
          <div style={{ fontSize: 17, fontWeight: 700 }}>Cadastros</div>
          <div className="sub">{dados.obra.nome}</div>
        </div>
        {!ehPseudoAba && (
          <button onClick={abrirNovo} aria-label={`Nov${def.feminino ? 'a' : 'o'} ${def.singular}`}><Icon name="mais_sinal" size={22} /></button>
        )}
      </div>

      <div className="page">
        <PageHeader
          titulo="Cadastros"
          sub={
            tipo === 'notificacoes' ? 'Quem é avisado por push em cada módulo, nesta obra'
              : tipo === 'catalogoServicos' ? 'Base do módulo Produtividade e Medição'
              : 'Alimentam o diário, o efetivo e as pendências'
          }
          acao={ehPseudoAba ? null : (
            <div className="row-flex" style={{ flexWrap: 'wrap' }}>
              {podeEditar && tipo === 'estruturaCustos' && (
                <button className="btn btn-secondary" onClick={() => setImportandoPDF(true)}>
                  <Icon name="baixar" size={16} style={{ transform: 'rotate(180deg)' }} /> Importar PDF
                </button>
              )}
              {podeEditar && dados.obras.length > 1 && (
                <button className="btn btn-secondary" onClick={() => setImportando(true)}>
                  <Icon name="baixar" size={16} style={{ transform: 'rotate(180deg)' }} /> Importar de outra obra
                </button>
              )}
              <button className="btn btn-primary" onClick={abrirNovo}>
                <Icon name="mais_sinal" size={18} /> Novo
              </button>
            </div>
          )}
        />

        <div className="stack-2">
          {!podeEditar && !ehPseudoAba && (
            <div className="alert info">
              Você pode <strong>cadastrar</strong> aqui, e o que criar entra como provisório para a
              gestão conferir. Editar e arquivar cadastro existente é com ela.
            </div>
          )}

          <Segmentos
            valor={tipo}
            onChange={(t) => { setTipo(t); setMostrarArquivados(false); setAgrupamento('nome'); setBusca('') }}
            opcoes={opcoesTipo}
          />

          {tipo === 'notificacoes' ? (
            <NotificacoesConteudo dados={dados} />
          ) : tipo === 'catalogoServicos' ? (
            <CatalogoServicosConteudo dados={dados} />
          ) : (
            <>
          <div className="row-flex" style={{ alignItems: 'center', gap: 6 }}>
            <Icon name="busca" size={16} />
            <input
              className="ipt" value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome…"
            />
          </div>

          {arquivados > 0 && (
            <Segmentos
              valor={mostrarArquivados ? 'arquivados' : 'ativos'}
              onChange={(v) => setMostrarArquivados(v === 'arquivados')}
              opcoes={[
                { valor: 'ativos', rotulo: 'Ativos', contador: ativos },
                { valor: 'arquivados', rotulo: rotuloArquivados, contador: arquivados },
              ]}
            />
          )}

          {grupavel && (
            <Segmentos
              valor={agrupamento}
              onChange={setAgrupamento}
              opcoes={
                tipo === 'estruturaCustos' ? [
                  { valor: 'nome', rotulo: 'Lista' },
                  { valor: 'pai', rotulo: 'Por grupo' },
                ] : [
                  { valor: 'nome', rotulo: 'Por nome' },
                  { valor: 'funcao', rotulo: 'Por função' },
                  { valor: 'empresa', rotulo: 'Por empresa' },
                ]
              }
            />
          )}

          {listaFiltrada.length === 0 ? (
            <div className="card-flat">
              <Vazio
                titulo={buscaNormalizada ? 'Nada encontrado' : mostrarArquivados ? `Nenhum ${rotuloArquivado.toLowerCase()}` : `Nenhum${def.feminino ? 'a' : ''} ${def.singular} cadastrad${def.feminino ? 'a' : 'o'}`}
                texto={
                  buscaNormalizada
                    ? `Nenhum${def.feminino ? 'a' : ''} ${def.singular} com "${busca.trim()}" no nome.`
                    : mostrarArquivados
                      ? `Nenhum${def.feminino ? 'a' : ''} ${def.singular} foi ${def.statusPessoa ? 'inativad' : 'arquivad'}${def.feminino ? 'a' : 'o'} ainda.`
                      : `Cadastre ${def.feminino ? 'a primeira' : 'o primeiro'} ${def.singular} para começar a usar.`
                }
                acao={!mostrarArquivados && !buscaNormalizada && <button className="btn btn-primary" onClick={abrirNovo}>Cadastrar</button>}
              />
            </div>
          ) : grupos ? (
            <div className="stack-3">
              {grupos.map(({ rotulo, itens }) => (
                <div key={rotulo} className="stack-1">
                  <div className="t-caption" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                    {rotulo} <span style={{ opacity: 0.6, fontWeight: 400, textTransform: 'none' }}>{itens.length}</span>
                  </div>
                  {itens.map((item) => <ItemDoCadastro key={item.id} item={item} />)}
                </div>
              ))}
            </div>
          ) : (
            <div className="stack-1">
              {listaFiltrada.map((item) => <ItemDoCadastro key={item.id} item={item} />)}
            </div>
          )}
            </>
          )}
        </div>
      </div>

      <Sheet
        aberto={Boolean(editando)}
        titulo={`${editando?.id ? 'Editar' : `Nov${def.feminino ? 'a' : 'o'}`} ${def.singular}`}
        onFechar={() => setEditando(null)}
        rodape={
          <div className="row-flex">
            <button className="btn btn-secondary grow" onClick={() => setEditando(null)}>Cancelar</button>
            <button
              className="btn btn-primary grow" onClick={salvar}
              disabled={salvando || def.campos.some((c) => c.obrigatorio && !String(editando?.[c.nome] || '').trim())}
            >
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        }
      >
        <div className="stack-2">
          {def.campos.map((c, i) => (
            <Campo key={c.nome} label={c.rotulo}>
              {c.tipoCampo === 'select' ? (
                <select
                  className="sel" value={editando?.[c.nome] || c.opcoes[0].valor}
                  onChange={(e) => setEditando((x) => ({ ...x, [c.nome]: e.target.value }))}
                >
                  {c.opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                </select>
              ) : c.tipoCampo === 'ref' ? (
                <select
                  className="sel" value={editando?.[c.nome] || ''}
                  onChange={(e) => setEditando((x) => ({ ...x, [c.nome]: e.target.value }))}
                >
                  <option value="">Escolha</option>
                  {(dados[c.ref] || []).filter((r) => r.ativo !== false).map((r) => (
                    <option key={r.id} value={r.id}>{r.nome}</option>
                  ))}
                </select>
              ) : c.tipoCampo === 'numero' ? (
                <input
                  className="ipt" type="number" inputMode="numeric" min="0" step="1" autoFocus={i === 0}
                  value={editando?.[c.nome] ?? ''} placeholder={c.placeholder}
                  onChange={(e) => setEditando((x) => ({ ...x, [c.nome]: e.target.value }))}
                />
              ) : (
                <input
                  className="ipt" autoFocus={i === 0} value={editando?.[c.nome] || ''}
                  placeholder={c.placeholder}
                  onChange={(e) => setEditando((x) => ({ ...x, [c.nome]: e.target.value }))}
                />
              )}
            </Campo>
          ))}

          {def.statusPessoa && (
            <Campo label="Situação" dica="Inativo some das listas de escolha (diário, planejamento…), mas o histórico dele continua intacto.">
              <Segmentos
                valor={editando?.ativo === false ? 'inativo' : 'ativo'}
                onChange={(v) => setEditando((x) => ({ ...x, ativo: v !== 'inativo' }))}
                opcoes={[
                  { valor: 'ativo', rotulo: 'Ativo' },
                  { valor: 'inativo', rotulo: 'Inativo' },
                ]}
              />
            </Campo>
          )}

          {tipo === 'servicos' && telaNoPlano(perfil, 'planejamento') && (
            <Campo
              label="Etapas do cronograma"
              dica={
                editando?.id
                  ? 'Liga este serviço às etapas que ele compõe — é dali que sai a data real de execução de cada etapa, direto do que o diário registrar.'
                  : 'Salve o serviço primeiro; depois abra editar de novo pra ligar às etapas do cronograma.'
              }
            >
              {editando?.id ? (
                <div className="row-wrap">
                  {dados.cronograma.map((etapa) => (
                    <ChipToggle
                      key={etapa.id}
                      ativo={dados.servicosCronograma.some(
                        (v) => v.service_id === editando.id && v.schedule_item_id === etapa.id,
                      )}
                      onClick={() => dados.alternarVinculoServicoEtapa(editando.id, etapa.id)}
                    >
                      {etapa.descricao}
                    </ChipToggle>
                  ))}
                  {dados.cronograma.length === 0 && <div className="t-caption">Nenhuma etapa cadastrada no cronograma ainda.</div>}
                </div>
              ) : (
                <div className="t-caption">—</div>
              )}
            </Campo>
          )}
        </div>
      </Sheet>

      <Sheet
        aberto={Boolean(mesclando)}
        titulo="Mesclar cadastro duplicado"
        onFechar={() => { setMesclando(null); setBuscaMesclagem('') }}
      >
        <div className="stack-2">
          <div className="t-caption" style={{ lineHeight: 1.5 }}>
            Escolha o cadastro <strong>correto</strong>. Todo o histórico de «{mesclando?.nome}»
            (presenças, rendimento, treinamentos…) passa para ele, e «{mesclando?.nome}» vira{' '}
            {rotuloArquivado.toLowerCase()} — nada é apagado.
          </div>
          <div className="row-flex" style={{ alignItems: 'center', gap: 6 }}>
            <Icon name="busca" size={16} />
            <input
              className="ipt" value={buscaMesclagem} onChange={(e) => setBuscaMesclagem(e.target.value)}
              placeholder="Buscar por nome…" autoFocus
            />
          </div>
          <div className="stack-1">
            {candidatosMesclagem.length === 0 ? (
              <Vazio titulo="Nenhum candidato" texto="Nenhum outro colaborador ativo encontrado com esse nome." />
            ) : (
              candidatosMesclagem.map((c) => (
                <ItemLista
                  key={c.id}
                  titulo={c.nome}
                  sub={[c.funcao, dados.nomeDe(dados.empresas, c.company_id)].filter(Boolean).join(' · ')}
                  onClick={() => !mesclandoOcupado && confirmarMesclagem(c)}
                />
              ))
            )}
          </div>
        </div>
      </Sheet>

      <Confirmar
        aberto={Boolean(confirmar)}
        titulo={confirmar?.titulo}
        texto={confirmar?.texto}
        rotuloOk={confirmar?.rotuloOk}
        perigo={confirmar?.perigo}
        onOk={confirmar?.onOk}
        onCancelar={() => setConfirmar(null)}
      />

      <ImportarDeOutraObra
        aberto={importando}
        onFechar={() => setImportando(false)}
        dados={dados}
        tipo={tipo}
        def={def}
      />

      <ImportarEstruturaPDF
        aberto={importandoPDF}
        onFechar={() => setImportandoPDF(false)}
        dados={dados}
      />
    </>
  )
}

/* ── Importar de outra obra ───────────────────────────────
   Não busca nada novo no banco: `tudo` (dominio interno do
   DadosContext) já carrega o cadastro de toda a organização, então
   "outra obra" é só olhar o mesmo dado com outro worksite_id
   (dados.cadastroDeOutraObra). Item cujo nome já bate com algo já
   cadastrado nesta obra fica travado pra não duplicar. Campo do tipo
   "ref" (hoje só colaborador → empresa) resolve pelo nome: acha a
   empresa já cadastrada aqui com o mesmo nome, ou cria uma nova —
   nunca aponta pra empresa que pertence só à obra de origem. */
function ImportarDeOutraObra({ aberto, onFechar, dados, tipo, def }) {
  const outrasObras = dados.obras.filter((o) => o.id !== dados.obra.id)
  const [obraOrigemId, setObraOrigemId] = useState('')
  const [selecionados, setSelecionados] = useState(new Set())
  const [importandoAgora, setImportandoAgora] = useState(false)
  const [resultado, setResultado] = useState('')

  const fechar = () => {
    setObraOrigemId(''); setSelecionados(new Set()); setResultado(''); onFechar()
  }

  const existentesNormalizados = useMemo(
    () => new Set((dados[tipo] || []).map((x) => normalizarParaCasar(x.nome))),
    [dados, tipo],
  )

  const itensOrigem = useMemo(
    () => (obraOrigemId ? dados.cadastroDeOutraObra(tipo, obraOrigemId) : []),
    [dados, tipo, obraOrigemId],
  )

  /* def.sub() espera um `dados` com as listas de referência (ex.:
     colaborador → empresa) da MESMA obra do item. Sem isso, o nome
     da empresa da obra de origem nunca bate com `dados.empresas`
     (que é desta obra) e a linha mostra "—" à toa. */
  const dadosOrigem = useMemo(() => {
    if (!obraOrigemId) return dados
    const refs = {}
    def.campos.filter((c) => c.tipoCampo === 'ref').forEach((c) => {
      refs[c.ref] = dados.cadastroDeOutraObra(c.ref, obraOrigemId)
    })
    return { ...dados, ...refs }
  }, [dados, def, obraOrigemId])

  const disponiveis = itensOrigem.filter((item) => !existentesNormalizados.has(normalizarParaCasar(item.nome)))
  const jaExistemCount = itensOrigem.length - disponiveis.length

  const alternar = (id) => {
    setSelecionados((s) => {
      const novo = new Set(s)
      if (novo.has(id)) novo.delete(id); else novo.add(id)
      return novo
    })
  }

  const confirmarImportacao = async () => {
    setImportandoAgora(true)
    /* Cache local do que já existe (ou acabou de ser criado) em cada
       cadastro-referência desta obra, pra dois itens que citam a
       mesma empresa nova não criarem ela duas vezes no mesmo lote —
       `dados` só atualiza no próximo render, não durante este loop. */
    const cacheRefs = {}
    def.campos.filter((c) => c.tipoCampo === 'ref').forEach((c) => {
      cacheRefs[c.ref] = {}
      ;(dados[c.ref] || []).forEach((r) => { cacheRefs[c.ref][normalizarParaCasar(r.nome)] = r.id })
    })

    let criados = 0
    for (const item of itensOrigem.filter((i) => selecionados.has(i.id))) {
      const novoItem = {}
      def.campos.forEach((c) => {
        if (c.tipoCampo !== 'ref') novoItem[c.nome] = item[c.nome] ?? ''
      })
      for (const c of def.campos.filter((cc) => cc.tipoCampo === 'ref')) {
        const valorOrigem = item[c.nome]
        if (!valorOrigem) { novoItem[c.nome] = ''; continue }
        const refOrigem = dados.cadastroDeOutraObra(c.ref, obraOrigemId).find((r) => r.id === valorOrigem)
        if (!refOrigem) { novoItem[c.nome] = ''; continue }
        const chave = normalizarParaCasar(refOrigem.nome)
        if (cacheRefs[c.ref][chave]) {
          novoItem[c.nome] = cacheRefs[c.ref][chave]
        } else {
          const criadoRef = await dados.salvarCadastro(c.ref, { nome: refOrigem.nome })
          if (criadoRef) { cacheRefs[c.ref][chave] = criadoRef.id; novoItem[c.nome] = criadoRef.id }
        }
      }
      const salvo = await dados.salvarCadastro(tipo, novoItem)
      if (salvo) criados += 1
    }
    setImportandoAgora(false)
    setResultado(`${criados} de ${selecionados.size} importado${criados === 1 ? '' : 's'}.`)
    setSelecionados(new Set())
  }

  return (
    <Sheet aberto={aberto} titulo={`Importar ${def.rotulo.toLowerCase()} de outra obra`} onFechar={fechar}>
      <div className="stack-2">
        <Campo label="Obra de origem">
          <select
            className="sel" value={obraOrigemId}
            onChange={(e) => { setObraOrigemId(e.target.value); setSelecionados(new Set()); setResultado('') }}
          >
            <option value="">Escolha a obra</option>
            {outrasObras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </Campo>

        {resultado && <div className="alert success">{resultado}</div>}

        {obraOrigemId && !resultado && (
          itensOrigem.length === 0 ? (
            <div className="t-caption">Essa obra não tem nenhum{def.feminino ? 'a' : ''} {def.singular} ativ{def.feminino ? 'a' : 'o'} cadastrad{def.feminino ? 'a' : 'o'}.</div>
          ) : (
            <>
              <div className="row-between" style={{ alignItems: 'center' }}>
                <div className="t-caption">
                  {disponiveis.length} pra importar
                  {jaExistemCount > 0 && ` · ${jaExistemCount} já ${jaExistemCount === 1 ? 'existe' : 'existem'} nesta obra`}
                </div>
                {disponiveis.length > 0 && (
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSelecionados(new Set(
                      selecionados.size === disponiveis.length ? [] : disponiveis.map((i) => i.id),
                    ))}
                  >
                    {selecionados.size === disponiveis.length ? 'Limpar seleção' : 'Selecionar todos'}
                  </button>
                )}
              </div>

              <div className="stack-1">
                {itensOrigem.map((item) => {
                  const jaExiste = existentesNormalizados.has(normalizarParaCasar(item.nome))
                  return (
                    <Selecionavel
                      key={item.id}
                      marcado={selecionados.has(item.id)}
                      onToggle={() => !jaExiste && alternar(item.id)}
                      titulo={item.nome}
                      sub={jaExiste ? 'Já existe nesta obra' : def.sub(item, dadosOrigem)}
                      direita={jaExiste ? <Chip>Já existe</Chip> : null}
                    />
                  )
                })}
              </div>
            </>
          )
        )}
      </div>

      {obraOrigemId && !resultado && itensOrigem.length > 0 && (
        <div className="row-flex" style={{ marginTop: 16 }}>
          <button className="btn btn-secondary grow" onClick={fechar}>Cancelar</button>
          <button
            className="btn btn-primary grow" onClick={confirmarImportacao}
            disabled={importandoAgora || selecionados.size === 0}
          >
            {importandoAgora ? 'Importando…' : `Importar ${selecionados.size || ''}`}
          </button>
        </div>
      )}
      {resultado && (
        <button className="btn btn-primary btn-block" style={{ marginTop: 16 }} onClick={fechar}>Fechar</button>
      )}
    </Sheet>
  )
}

/* ── Importar PDF da estrutura (Planejamento) ─────────────────
   Lê a árvore Tipo/Etapa/Sub-etapa/Insumo direto do relatório da
   UAU (lib/pdfEstrutura.js) e casa cada item com o que já existe
   aqui: por código quando tem (P00520, C00402…), senão por
   nível+nome+pai. O que já existe não duplica, só fica de fora do
   lote — é o que permite reimportar depois que a estrutura for
   atualizada sem duplicar o que não mudou. Item novo entra com o
   parent_id já remapeado pro id de verdade (existente ou recém-
   gerado no mesmo lote), senão a árvore quebraria no meio. */
function ImportarEstruturaPDF({ aberto, onFechar, dados }) {
  const [lendo, setLendo] = useState(false)
  const [resultado, setResultado] = useState(null)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [importando, setImportandoAgora] = useState(false)
  const [feito, setFeito] = useState(null)

  const fechar = () => {
    setResultado(null); setNomeArquivo(''); setFeito(null); onFechar()
  }

  const onArquivo = async (e) => {
    const arquivo = e.target.files?.[0]
    if (!arquivo) return
    e.target.value = ''
    setNomeArquivo(arquivo.name)
    setLendo(true)
    setResultado(null)
    setFeito(null)
    try {
      const { lerEstruturaDoPDF } = await import('../lib/pdfEstrutura')
      setResultado(await lerEstruturaDoPDF(arquivo))
    } catch (err) {
      setResultado({ itens: [], erroGeral: `Não consegui ler este arquivo. ${err.message}` })
    } finally {
      setLendo(false)
    }
  }

  const plano = useMemo(() => {
    const itens = resultado?.itens || []
    if (!itens.length) return { paraInserir: [], jaExistiam: [] }

    const existentes = (dados.estruturaCustos || []).filter((x) => x.ativo !== false)
    const porCodigo = new Map(existentes.filter((x) => x.codigo).map((x) => [x.codigo, x]))
    const porNivelNomePai = new Map(
      existentes.map((x) => [`${x.nivel}|${normalizarParaCasar(x.nome)}|${x.parent_id || ''}`, x]),
    )

    const idMap = new Map()
    const paraInserir = []
    const jaExistiam = []
    for (const item of itens) {
      const parentEfetivo = item.parent_id ? (idMap.get(item.parent_id) || item.parent_id) : null
      const existente = (item.codigo && porCodigo.get(item.codigo))
        || porNivelNomePai.get(`${item.nivel}|${normalizarParaCasar(item.nome)}|${parentEfetivo || ''}`)
      if (existente) {
        idMap.set(item.id, existente.id)
        jaExistiam.push(item)
      } else {
        idMap.set(item.id, item.id)
        paraInserir.push({ ...item, parent_id: parentEfetivo })
      }
    }
    return { paraInserir, jaExistiam }
  }, [resultado, dados.estruturaCustos])

  const confirmar = async () => {
    setImportandoAgora(true)
    try {
      const salvos = await dados.salvarEstruturaCustosEmLote(plano.paraInserir)
      setFeito({ criados: salvos?.length || 0, jaExistiam: plano.jaExistiam.length })
    } finally {
      setImportandoAgora(false)
    }
  }

  const ROTULO_NIVEL = { tipo: 'Tipo', etapa: 'Etapa', sub_etapa: 'Sub-etapa', insumo: 'Insumo' }

  return (
    <Sheet aberto={aberto} titulo="Importar PDF da estrutura" onFechar={fechar}>
      <div className="stack-2">
        {feito ? (
          <>
            <div className="alert success">
              {plural(feito.criados, 'item novo cadastrado', 'itens novos cadastrados')}.
              {feito.jaExistiam > 0 && ` ${plural(feito.jaExistiam, 'item já existia e foi mantido', 'itens já existiam e foram mantidos')}, sem duplicar.`}
            </div>
            <button className="btn btn-primary btn-block" onClick={fechar}>Fechar</button>
          </>
        ) : (
          <>
            <div className="t-caption" style={{ lineHeight: 1.5 }}>
              A estrutura de custos/código, do jeito que a UAU exporta (Tipo → Etapa → Sub-etapa → Insumo,
              com código e descrição). Reimportar depois que a estrutura mudar não duplica o que já está
              cadastrado — só entra o que for novo.
            </div>

            <label className="btn btn-secondary btn-block" style={{ cursor: 'pointer' }}>
              {lendo ? 'Lendo o PDF…' : nomeArquivo || 'Escolher arquivo .pdf'}
              <input
                type="file" accept=".pdf,application/pdf" onChange={onArquivo}
                style={{ display: 'none' }} disabled={lendo}
              />
            </label>

            {resultado?.erroGeral && <div className="alert danger">{resultado.erroGeral}</div>}

            {resultado && !resultado.erroGeral && (
              <>
                <div className="alert info">
                  {plural(plano.paraInserir.length, 'item novo', 'itens novos')}
                  {plano.jaExistiam.length > 0 ? ` · ${plural(plano.jaExistiam.length, 'já cadastrado', 'já cadastrados')}` : ''}.
                </div>

                <div style={{ maxHeight: 320, overflowY: 'auto' }} className="stack-1">
                  {plano.paraInserir.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        fontSize: 12, padding: 8, borderRadius: 8,
                        border: '1px solid var(--border)', background: 'var(--surface)',
                      }}
                    >
                      <strong>{ROTULO_NIVEL[item.nivel]}</strong>{item.codigo ? ` · ${item.codigo}` : ''} — {item.nome}
                    </div>
                  ))}
                  {plano.paraInserir.length === 0 && (
                    <div className="t-caption">Nada novo — a estrutura já está toda cadastrada.</div>
                  )}
                </div>

                <div className="row-flex">
                  <button className="btn btn-secondary grow" onClick={() => setResultado(null)}>Corrigir</button>
                  <button
                    className="btn btn-primary grow" onClick={confirmar}
                    disabled={importando || plano.paraInserir.length === 0}
                  >
                    {importando ? 'Importando…' : `Importar ${plano.paraInserir.length || ''}`}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}
