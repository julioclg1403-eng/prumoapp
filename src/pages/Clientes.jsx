/* ============================================================
   ÁREA DO DONO DO PRUMO (endereço .../#clientes).
   Mostra quem comprou, o plano e a situação. Não mostra obra,
   diário nem foto de cliente nenhum. Quem não é dono não recebe
   nada do banco.
   ============================================================ */

import { useCallback, useEffect, useState } from 'react'
import { Campo, Confirmar, ChipToggle } from '../components'
import { MODULOS_DOS_PLANOS, PLANOS_PRONTOS, nomesDosModulos } from '../lib/planos'
import {
  souDono, donoClientes, donoSuspender, donoProdutos, donoSalvarProduto, donoExcluirProduto, donoAvisos, enviarAcesso,
} from '../lib/assinatura'

const SITUACAO = { ativa: 'Ativa', atrasada: 'Atrasada', cancelada: 'Cancelada', reembolsada: 'Reembolsada' }
const dia = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : '—')
const hora = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const precisaOlhar = (a) => !a.valido || ['conferir', 'erro', 'produto_desconhecido'].includes(a.resultado) || Boolean(a.erro)
const PRODUTO_NOVO = { produto: '', plano: '', periodo: 'mensal', obras: '', modulos: [] }

export default function Clientes({ onVoltar }) {
  const [dono, setDono] = useState(null)
  const [clientes, setClientes] = useState([])
  const [produtos, setProdutos] = useState([])
  const [avisos, setAvisos] = useState([])
  const [novo, setNovo] = useState(PRODUTO_NOVO)
  const [confirmar, setConfirmar] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState('')

  const carregar = useCallback(async () => {
    const [c, p, a] = await Promise.all([donoClientes(), donoProdutos(), donoAvisos()])
    if (c.error || p.error || a.error) { setErro('Não consegui carregar os clientes.'); return }
    setClientes(c.data || []); setProdutos(p.data || []); setAvisos(a.data || [])
  }, [])

  useEffect(() => {
    souDono().then(({ data, error }) => {
      const sim = !error && data === true
      setDono(sim)
      if (sim) carregar()
    })
  }, [carregar])

  // recarrega antes de mostrar o erro, para o aviso não sumir
  const executar = async (acao, mensagem) => {
    setErro(''); setFeito(''); setOcupado(true)
    const { error } = await acao()
    await carregar()
    setOcupado(false)
    if (error) { setErro(error.message); return false }
    setFeito(mensagem)
    return true
  }

  const salvarProduto = async (e) => {
    e.preventDefault()
    const obras = String(novo.obras).trim() === '' ? null : Number(novo.obras)
    if (obras !== null && !Number.isInteger(obras)) { setErro('O limite de obras é um número inteiro (vazio é sem limite).'); return }
    if (await executar(() => donoSalvarProduto({ ...novo, obras }), 'Plano salvo.')) setNovo(PRODUTO_NOVO)
  }

  const usarPlanoPronto = (pl) => setNovo({ ...novo, plano: pl.nome, obras: String(pl.obras), modulos: [...pl.modulos] })
  // o Diário faz parte de todo plano: não se desmarca
  const alternarModulo = (chave) => {
    if (chave === 'diarios') return
    const tem = novo.modulos.includes(chave)
    setNovo({ ...novo, modulos: tem ? novo.modulos.filter((m) => m !== chave) : [...novo.modulos, chave] })
  }

  const suspender = (c) => {
    const parar = !c.suspensa
    setConfirmar({
      titulo: parar ? 'Suspender este cliente?' : 'Reativar este cliente?',
      texto: parar
        ? `${c.empresa || c.email}: a empresa inteira para de acessar agora. Nada é apagado.`
        : `${c.empresa || c.email}: a suspensão é retirada. Se o pagamento estiver em dia, o acesso volta.`,
      rotuloOk: parar ? 'Suspender' : 'Reativar',
      perigo: parar,
      onOk: async () => { setConfirmar(null); await executar(() => donoSuspender(c.id, parar), parar ? 'Cliente suspenso.' : 'Suspensão retirada.') },
    })
  }

  return (
    <div className="app">
      <div className="topbar">
        <div className="grow">
          <div style={{ fontSize: 17, fontWeight: 700 }}>Clientes</div>
          <div className="sub">Área do dono do Prumo</div>
        </div>
        <button className="btn btn-ghost btn-sm" style={{ color: 'inherit' }} onClick={onVoltar}>Voltar ao app</button>
      </div>

      <div className="page">
        {dono === null && <div className="empty">Conferindo…</div>}
        {dono === false && <div className="alert danger">Esta área é só do dono do Prumo.</div>}
        {dono && (
          <div className="stack-3">
            {erro && <div className="alert danger">{erro}</div>}
            {feito && <div className="alert success">{feito}</div>}

            <div>
              <div className="t-micro" style={{ marginBottom: 10 }}>Quem comprou ({clientes.length})</div>
              {clientes.length === 0 && <div className="card-flat"><div className="t-caption">Nenhuma compra ainda.</div></div>}
              <div className="stack-1">
                {clientes.map((c) => (
                  <div key={c.id} className="card-flat" style={{ borderLeft: `4px solid var(${c.pausada ? '--danger' : '--info'})` }}>
                    <div className="t-strong" style={{ fontSize: 15, overflowWrap: 'anywhere' }}>{c.empresa || 'Ainda não cadastrou a obra'}</div>
                    <div className="t-caption" style={{ overflowWrap: 'anywhere' }}>{c.nome ? `${c.nome} · ` : ''}{c.email}</div>
                    <div className="t-caption" style={{ marginTop: 2 }}>
                      {c.plano} · {SITUACAO[c.status] || c.status} · pago até {dia(c.vence_em)} · obras {c.obras}{c.obras_limite ? ` de ${c.obras_limite}` : ''}
                    </div>
                    {c.pausada && <div className="t-caption" style={{ color: 'var(--danger)', fontWeight: 700 }}>{c.suspensa ? 'Suspenso por você' : 'Acesso pausado'}</div>}
                    <div className="row-flex" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-secondary btn-sm" disabled={ocupado}
                        onClick={() => executar(() => enviarAcesso(c.email), 'Pedi o envio do link para o e-mail do cliente.')}
                      >
                        Reenviar acesso
                      </button>
                      <button className="btn btn-ghost btn-sm" onClick={() => suspender(c)} disabled={ocupado}>{c.suspensa ? 'Reativar' : 'Suspender'}</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="t-micro" style={{ marginBottom: 10 }}>Planos vendidos na Kiwify</div>
              <div className="stack-1" style={{ marginBottom: 10 }}>
                {produtos.map((p) => (
                  <div key={p.produto_id} className="card-flat row-between" style={{ gap: 8, alignItems: 'center' }}>
                    <div className="grow">
                      <div className="t-strong" style={{ fontSize: 14 }}>{p.plano} · {p.periodo}</div>
                      <div className="t-caption" style={{ overflowWrap: 'anywhere' }}>{p.obras_limite ? `até ${p.obras_limite} obra(s)` : 'obras sem limite'} · {p.produto_id}</div>
                      <div className="t-caption" style={{ marginTop: 2 }}>{nomesDosModulos(p.modulos)}</div>
                    </div>
                    <button className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => executar(() => donoExcluirProduto(p.produto_id), 'Plano removido. Quem já comprou continua como está.')}>Remover</button>
                  </div>
                ))}
              </div>
              <form className="card-flat" onSubmit={salvarProduto}>
                <div className="stack-2">
                  <Campo label="Começar por um plano pronto" dica="Preenche o nome, o limite de obras e os módulos. O preço é definido na Kiwify.">
                    <div className="row-wrap">
                      {PLANOS_PRONTOS.map((pl) => (
                        <button key={pl.nome} type="button" className={`btn btn-sm ${novo.plano === pl.nome ? 'btn-dark' : 'btn-secondary'}`} onClick={() => usarPlanoPronto(pl)}>
                          {pl.nome}
                        </button>
                      ))}
                    </div>
                  </Campo>
                  <Campo label="Código do produto na Kiwify">
                    <input className="ipt" value={novo.produto} onChange={(e) => setNovo({ ...novo, produto: e.target.value })} />
                  </Campo>
                  <Campo label="Nome do plano">
                    <input className="ipt" value={novo.plano} onChange={(e) => setNovo({ ...novo, plano: e.target.value })} placeholder="Ex.: Start" />
                  </Campo>
                  <Campo label="Cobrança">
                    <select className="ipt" value={novo.periodo} onChange={(e) => setNovo({ ...novo, periodo: e.target.value })}>
                      <option value="mensal">Mensal</option>
                      <option value="semestral">Semestral</option>
                      <option value="anual">Anual</option>
                    </select>
                  </Campo>
                  <Campo label="Limite de obras ativas" dica="Vazio é sem limite.">
                    <input className="ipt" type="number" min="1" inputMode="numeric" value={novo.obras} onChange={(e) => setNovo({ ...novo, obras: e.target.value })} />
                  </Campo>
                  <Campo label="Módulos liberados" dica="O Diário faz parte de todos os planos.">
                    <div className="row-wrap">
                      {MODULOS_DOS_PLANOS.map((m) => (
                        <ChipToggle key={m.chave} ativo={novo.modulos.includes(m.chave)} onClick={() => alternarModulo(m.chave)}>
                          {m.rotulo}
                        </ChipToggle>
                      ))}
                    </div>
                  </Campo>
                  <button className="btn btn-primary btn-block" type="submit" disabled={ocupado || !novo.produto.trim() || !novo.plano.trim() || !novo.modulos.includes('diarios')}>Salvar plano</button>
                </div>
              </form>
            </div>

            <div>
              <div className="t-micro" style={{ marginBottom: 10 }}>Avisos da Kiwify (últimos)</div>
              {avisos.length === 0 && <div className="card-flat"><div className="t-caption">Nenhum aviso recebido.</div></div>}
              <div className="stack-1">
                {avisos.map((a, i) => (
                  <div key={i} className="card-flat" style={{ borderLeft: `4px solid var(${precisaOlhar(a) ? '--danger' : '--border'})` }}>
                    <div className="t-caption" style={{ overflowWrap: 'anywhere' }}>
                      <strong>{hora(a.recebido_em)}</strong> · {a.evento || 'sem evento'} · {a.resultado}{a.email ? ` · ${a.email}` : ''}
                    </div>
                    {a.erro && <div className="t-caption" style={{ color: 'var(--danger)', overflowWrap: 'anywhere' }}>{a.erro}</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <Confirmar
        aberto={Boolean(confirmar)} titulo={confirmar?.titulo} texto={confirmar?.texto}
        rotuloOk={confirmar?.rotuloOk} perigo={confirmar?.perigo} onOk={confirmar?.onOk}
        onCancelar={() => setConfirmar(null)}
      />
    </div>
  )
}
