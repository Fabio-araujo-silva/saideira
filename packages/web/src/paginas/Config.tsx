import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/cliente';
import { chaves, useGrupo } from '../api/consultas';
import type { ConfigGrupo, Grupo } from '../api/tipos';
import { useAvisos } from '../componentes/Avisos';
import { Icone } from '../componentes/Icone';
import { CampoDinheiro, Carregando, Interruptor, Segmentado } from '../componentes/Controles';
import { tempoAtras } from '../util/formato';

const NOMES_ATIVIDADE: Record<string, string> = {
  grupo_criado: 'criou o grupo',
  grupo_editado: 'mudou as configurações',
  pin_trocado: 'trocou o PIN',
  entrou_no_grupo: 'entrou no grupo',
  membro_criado: 'cadastrou alguém',
  membro_editado: 'editou alguém',
  membro_removido: 'tirou alguém do grupo',
  role_criado: 'criou um rolê',
  role_editado: 'mexeu num rolê',
  role_cancelado: 'cancelou um rolê',
  role_excluido: 'excluiu um rolê',
  role_fechado: 'fechou a conta de um rolê',
  role_reaberto: 'reabriu um rolê',
  participante_adicionado: 'pôs gente num rolê',
  participante_removido: 'tirou gente de um rolê',
  comanda_lida: 'fotografou uma comanda',
  itens_editados: 'atribuiu itens',
  cobranca_emitida: 'mandou uma cobrança',
  cobranca_cancelada: 'cancelou uma cobrança',
  pagamento_registrado: 'registrou um pagamento',
  perdao_registrado: 'perdoou uma dívida',
  dividas_simplificadas: 'simplificou as dívidas',
  mp_conectado: 'conectou o Mercado Pago',
  mp_desconectado: 'desconectou o Mercado Pago',
};

/** Configurações do grupo (todo mundo pode mexer; fica registrado). */
export function Config() {
  const { slug = '' } = useParams();
  const grupo = useGrupo(slug);
  if (!grupo.data) return <Carregando />;
  return <ConfigForm slug={slug} grupo={grupo.data.grupo} membros={new Map(grupo.data.membros.map((m) => [m.id, m.nome]))} />;
}

function ConfigForm({ slug, grupo, membros }: { slug: string; grupo: Grupo; membros: Map<string, string> }) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [nome, setNome] = useState(grupo.nome);
  const [c, setC] = useState<ConfigGrupo>(grupo.config);
  const [pinAtual, setPinAtual] = useState('');
  const [pinNovo, setPinNovo] = useState('');
  const atividades = useQuery({
    queryKey: ['atividades', slug],
    queryFn: () => api<{ atividades: { id: number; tipo: string; membroId: string | null; criadoEm: string }[] }>('GET', `/api/grupos/${slug}/atividades`, { slug }),
  });

  const salvar = async () => {
    try {
      await api('PATCH', `/api/grupos/${slug}`, { slug, corpo: { nome, config: c } });
      await cliente.invalidateQueries({ queryKey: chaves.grupo(slug) });
      avisos.mostrar('Configurações salvas.');
    } catch (e) {
      avisos.erro(e);
    }
  };

  const trocarPin = async () => {
    try {
      await api('POST', `/api/grupos/${slug}/pin`, { slug, corpo: { pinAtual, pinNovo, desconectarOutros: false } });
      setPinAtual('');
      setPinNovo('');
      avisos.mostrar('PIN trocado. Avisa a galera!');
    } catch (e) {
      avisos.erro(e);
    }
  };

  return (
    <main className="pagina">
      <header className="cabecalho">
        <Link to={`/g/${slug}/galera`} className="botao botao--icone" aria-label="Voltar">
          <Icone nome="voltar" />
        </Link>
        <h1 className="letreiro">Configurações</h1>
      </header>

      <section className="quadro cartao coluna">
        <label className="campo">
          <span>Nome do grupo</span>
          <input className="entrada" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
      </section>

      <section className="secao">
        <h2>Cobrança</h2>
        <div className="quadro cartao coluna">
          <CampoDinheiro rotulo="Só cobrar a partir de (valor mínimo)" centavos={c.valorMinimoCentavos} aoMudar={(v) => setC({ ...c, valorMinimoCentavos: v ?? 0 })} />
          <p className="mini" style={{ margin: '-6px 0 0' }}>
            Abaixo disso a pessoa só é avisada e o valor fica anotado pra próxima.
          </p>
          <Interruptor
            ligado={c.cobrarAposDias != null}
            aoMudar={(v) => setC({ ...c, cobrarAposDias: v ? 30 : null })}
            rotulo="Cobrar mesmo abaixo do mínimo depois de um tempo"
            descricao={c.cobrarAposDias != null ? `Depois de ${c.cobrarAposDias} dias anotado, cobra.` : 'Fica anotado até passar do mínimo.'}
          />
          {c.cobrarAposDias != null && (
            <label className="campo">
              <span>Dias</span>
              <input className="entrada" inputMode="numeric" value={c.cobrarAposDias} onChange={(e) => setC({ ...c, cobrarAposDias: Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1) })} />
            </label>
          )}
          <span className="mini">Como cobrar quando alguém paga a conta</span>
          <Segmentado
            rotulo="Método padrão"
            valor={c.metodoPadrao}
            aoMudar={(v) => setC({ ...c, metodoPadrao: v })}
            opcoes={[
              { valor: 'mercadopago', rotulo: 'Pix QR · Mercado Pago' },
              { valor: 'chave', rotulo: 'Chave Pix' },
            ]}
          />
          <label className="campo">
            <span>Cidade (vai no Pix copia-e-cola)</span>
            <input className="entrada" placeholder="SAO CARLOS" value={c.cidade ?? ''} onChange={(e) => setC({ ...c, cidade: e.target.value || null })} />
          </label>
        </div>
      </section>

      <details className="quadro cartao">
        <summary style={{ cursor: 'pointer', fontWeight: 650 }}>Avançado</summary>
        <div className="coluna" style={{ marginTop: 12 }}>
          <span className="mini">Taxa de serviço padrão dos rolês</span>
          <Segmentado
            rotulo="Serviço"
            valor={c.servico.modo}
            aoMudar={(v) => setC({ ...c, servico: { ...c.servico, modo: v } })}
            opcoes={[
              { valor: 'proporcional', rotulo: 'Proporcional' },
              { valor: 'igual', rotulo: 'Igual' },
              { valor: 'nenhum', rotulo: 'Sem' },
            ]}
          />
          <label className="campo">
            <span>Percentual (%)</span>
            <input
              className="entrada"
              inputMode="decimal"
              value={c.servico.percentual}
              onChange={(e) => setC({ ...c, servico: { ...c.servico, percentual: Math.min(30, Math.max(0, Number(e.target.value.replace(',', '.')) || 0)) } })}
            />
          </label>
          <span className="mini">Cupons e descontos não são de ninguém: entram na conta de todo mundo</span>
          <Segmentado
            rotulo="Cupons e descontos"
            valor={c.descontos ?? 'proporcional'}
            aoMudar={(v) => setC({ ...c, descontos: v })}
            opcoes={[
              { valor: 'proporcional', rotulo: 'Proporcional ao consumo' },
              { valor: 'igual', rotulo: 'Igual pra todos' },
            ]}
          />
          <span className="mini">Taxa de entrega, embalagem e taxa do app também</span>
          <Segmentado
            rotulo="Taxas"
            valor={c.taxas ?? 'proporcional'}
            aoMudar={(v) => setC({ ...c, taxas: v })}
            opcoes={[
              { valor: 'proporcional', rotulo: 'Proporcional ao consumo' },
              { valor: 'igual', rotulo: 'Igual pra todos' },
            ]}
          />
          <span className="mini">Vale pros rolês novos. Num rolê aberto, muda tocando no cupom ou na taxa.</span>
        </div>
      </details>

      <button className="botao botao--chope botao--grande" onClick={() => void salvar()}>
        Salvar
      </button>

      <section className="secao">
        <h2>Trocar PIN</h2>
        <div className="quadro cartao coluna">
          <div className="linha">
            <input className="entrada" inputMode="numeric" maxLength={4} placeholder="atual" value={pinAtual} onChange={(e) => setPinAtual(e.target.value.replace(/\D/g, ''))} />
            <input className="entrada" inputMode="numeric" maxLength={4} placeholder="novo" value={pinNovo} onChange={(e) => setPinNovo(e.target.value.replace(/\D/g, ''))} />
          </div>
          <button className="botao" disabled={pinAtual.length !== 4 || pinNovo.length !== 4} onClick={() => void trocarPin()}>
            Trocar
          </button>
        </div>
      </section>

      <section className="secao">
        <h2>Quem fez o quê</h2>
        <div className="quadro cartao coluna" style={{ gap: 8 }}>
          {atividades.data?.atividades.map((a) => (
            <div key={a.id} className="linha linha--entre mini">
              <span>
                <strong style={{ color: 'var(--texto)' }}>{a.membroId ? (membros.get(a.membroId) ?? 'alguém') : 'Mercado Pago'}</strong> {NOMES_ATIVIDADE[a.tipo] ?? a.tipo}
              </span>
              <span>{tempoAtras(a.criadoEm)}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
