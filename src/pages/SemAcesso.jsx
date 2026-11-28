/* ============================================================
   LOGADO, MAS SEM DADOS PARA MOSTRAR. São três casos:
   - comprou e ainda vai cadastrar a empresa e a obra;
   - a assinatura da empresa está pausada;
   - a conta não está em nenhuma empresa (só entra por convite).
   ============================================================ */

import { useCallback, useEffect, useState } from 'react'
import { APP_NOME } from '../lib/config'
import { Campo } from '../components'
import { minhaSituacao, criarEmpresaAssinante } from '../lib/assinatura'
import SemEmpresa from './SemEmpresa'

function Moldura({ saudacao, children }) {
  return (
    <div className="app">
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, background: 'var(--graphite)' }}>
        <div style={{ width: '100%', maxWidth: 420 }}>
          <div style={{ textAlign: 'center', marginBottom: 22 }}>
            <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--on-graphite)' }}>
              {APP_NOME}<span style={{ color: 'var(--primary)' }}>.</span>
            </div>
            <div style={{ color: 'var(--on-graphite-2)', fontSize: 14, marginTop: 4 }}>{saudacao}</div>
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}

const BotaoSair = ({ onSair }) => (
  <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 8, color: 'var(--on-graphite-2)' }} onClick={onSair}>
    Sair
  </button>
)

export default function SemAcesso({ perfil, onEntrou, onSair }) {
  const [estado, setEstado] = useState(null) // null = conferindo
  const [empresa, setEmpresa] = useState('')
  const [obra, setObra] = useState('')
  const [exemplo, setExemplo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  const conferir = useCallback(async () => {
    const { data, error } = await minhaSituacao()
    // sem a resposta, cai na tela comum de conta sem empresa
    if (error) { console.error('[Prumo] situação do acesso:', error); setEstado({ situacao: 'sem_empresa' }); return }
    setEstado(data?.[0] || { situacao: 'sem_empresa' })
  }, [])
  useEffect(() => { conferir() }, [conferir])

  const verificar = async () => {
    setOcupado(true)
    onEntrou() // relê o perfil: se o acesso voltou, o app abre
    await conferir()
    setOcupado(false)
  }

  const criar = async (e) => {
    e.preventDefault()
    setErro('')
    if (empresa.trim().length < 2) { setErro('Escreva o nome da sua empresa.'); return }
    if (obra.trim().length < 2) { setErro('Escreva o nome da primeira obra.'); return }
    setOcupado(true)
    const { error } = await criarEmpresaAssinante({ empresa: empresa.trim(), obra: obra.trim(), exemplo })
    setOcupado(false)
    if (error) { setErro(error.message); return }
    onEntrou()
  }

  const ola = perfil?.nome ? `Olá, ${perfil.nome}.` : 'Olá.'

  if (!estado) {
    return <Moldura saudacao={ola}><div className="card"><div className="t-caption">Conferindo o seu acesso…</div></div></Moldura>
  }

  if (estado.situacao === 'criar_obra') {
    return (
      <Moldura saudacao="Boas-vindas! Vamos cadastrar a sua obra.">
        <form className="card" onSubmit={criar}>
          <div className="stack-2">
            {estado.plano && (
              <div className="t-caption">
                Plano <strong>{estado.plano}</strong> · {estado.obras_limite ? `até ${estado.obras_limite} obra(s) ativa(s)` : 'obras sem limite'}
              </div>
            )}
            <Campo label="Nome da empresa">
              <input className="ipt" value={empresa} onChange={(e) => setEmpresa(e.target.value)} maxLength={80} placeholder="Ex.: Construtora Silva" autoFocus />
            </Campo>
            <Campo label="Nome da primeira obra">
              <input className="ipt" value={obra} onChange={(e) => setObra(e.target.value)} maxLength={80} placeholder="Ex.: Residencial Aurora" />
            </Campo>
            <label className="row-flex" style={{ gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={exemplo} onChange={(e) => setExemplo(e.target.checked)} style={{ marginTop: 3 }} />
              <span className="t-caption" style={{ lineHeight: 1.5 }}>
                Começar com dados de exemplo (uma semana de diários, equipe e pendências fictícios) para conhecer o app.
              </span>
            </label>
            {erro && <div className="alert danger">{erro}</div>}
            <button className="btn btn-primary btn-block" type="submit" disabled={ocupado}>
              {ocupado ? 'Criando…' : 'Criar e entrar'}
            </button>
          </div>
        </form>
        <BotaoSair onSair={onSair} />
      </Moldura>
    )
  }

  if (estado.situacao === 'pausada') {
    return (
      <Moldura saudacao={ola}>
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="t-strong" style={{ fontSize: 16, marginBottom: 6 }}>Acesso pausado</div>
          <div className="t-caption" style={{ lineHeight: 1.6 }}>
            A assinatura desta empresa não está ativa. Os dados continuam guardados. Quem contratou precisa
            regularizar o pagamento na Kiwify. Se já está pago, aguarde alguns minutos e verifique de novo.
          </div>
        </div>
        <button type="button" className="btn btn-secondary btn-block" onClick={verificar} disabled={ocupado}>
          {ocupado ? 'Aguarde…' : 'Verificar de novo'}
        </button>
        <BotaoSair onSair={onSair} />
      </Moldura>
    )
  }

  return <SemEmpresa perfil={perfil} onEntrou={onEntrou} onSair={onSair} />
}
