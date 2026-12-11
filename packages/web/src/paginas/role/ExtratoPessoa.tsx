import { fracaoLegivel, type ParteMembro } from '@saideira/nucleo';
import type { ReactNode } from 'react';
import type { LinhaApi, Membro, ParteApi } from '../../api/tipos';
import { Avatar } from '../../componentes/Avatar';
import { reais } from '../../util/formato';

/** A parte calculada no aparelho (frações) no mesmo formato que a API manda. */
export function parteParaApi(p: ParteMembro): ParteApi {
  return {
    membroId: p.membroId,
    consumoCentavos: p.consumoCentavos,
    servicoCentavos: p.servicoCentavos,
    descontoCentavos: p.descontoCentavos,
    taxaCentavos: p.taxaCentavos,
    totalCentavos: p.totalCentavos,
    linhas: p.linhas.map((l) => ({
      itemId: l.itemId,
      descricao: l.descricao,
      tipo: l.tipo,
      unidades: l.unidades.paraNumero(),
      unidadesTexto: fracaoLegivel(l.unidades),
      valorCentavos: Number(l.valorExato.arredondar()),
      dividiuCom: l.dividiuCom,
    })),
  };
}

/** "2× Chopp", "⅓ Porção de fritas", "Chopp". */
function rotuloLinha(l: LinhaApi): string {
  if (l.tipo === 'desconto' || l.tipo === 'taxa' || l.unidades === 1) return l.descricao;
  return Number.isInteger(l.unidades) ? `${l.unidades}× ${l.descricao}` : `${l.unidadesTexto} ${l.descricao}`;
}

/**
 * O que ficou com uma pessoa no fim: cada item (e com quantos dividiu),
 * serviço, desconto e o total. Abre ao tocar no nome dela.
 */
export function ExtratoPessoa({
  membro,
  parte,
  semServico,
  servicoNaConta,
  children,
}: {
  membro: Membro;
  parte: ParteApi;
  /** Ela está na lista de quem não paga serviço. */
  semServico: boolean;
  /** A conta tem serviço (senão nem mostra a linha). */
  servicoNaConta: boolean;
  children?: ReactNode;
}) {
  const linhas = parte.linhas.filter((l) => l.valorCentavos !== 0).sort((a, b) => Math.abs(b.valorCentavos) - Math.abs(a.valorCentavos));
  return (
    <div className="coluna" style={{ gap: 14 }}>
      <div className="linha" style={{ gap: 12 }}>
        <Avatar membro={membro} tam={44} />
        <div style={{ flex: 1 }}>
          <strong style={{ fontSize: '1.2rem' }}>{membro.nome}</strong>
          <div className="mini">
            {linhas.length === 0 ? 'nada ainda' : `${linhas.length} ${linhas.length === 1 ? 'item' : 'itens'}`}
          </div>
        </div>
        <strong className="letreiro dinheiro" style={{ fontSize: '1.6rem' }}>
          {reais(parte.totalCentavos)}
        </strong>
      </div>

      <div className="conta">
        {linhas.length === 0 && <p className="discreto" style={{ margin: 0 }}>Nenhum item com essa pessoa ainda.</p>}
        {linhas.map((l) => (
          <div key={l.itemId} className="conta__linha">
            <span>
              {rotuloLinha(l)}
              {l.tipo === 'taxa' || l.tipo === 'desconto' ? (
                <span className="mini"> · rateado</span>
              ) : (
                l.dividiuCom > 1 && <span className="mini"> · dividido por {l.dividiuCom}</span>
              )}
            </span>
            <span className="conta__pontos" />
            <span className="dinheiro">{reais(l.valorCentavos)}</span>
          </div>
        ))}
        {servicoNaConta && (
          <div className="conta__linha discreto">
            <span>serviço</span>
            <span className="conta__pontos" />
            <span className="dinheiro">{semServico ? 'não paga' : reais(parte.servicoCentavos)}</span>
          </div>
        )}
        {parte.descontoCentavos !== 0 && !linhas.some((l) => l.tipo === 'desconto') && (
          <div className="conta__linha discreto">
            <span>desconto</span>
            <span className="conta__pontos" />
            <span className="dinheiro">{reais(parte.descontoCentavos)}</span>
          </div>
        )}
        <div className="conta__linha conta__total">
          <span>total</span>
          <span className="conta__pontos" />
          <span className="dinheiro">{reais(parte.totalCentavos)}</span>
        </div>
      </div>
      {children}
    </div>
  );
}

/** Pular de uma pessoa pra outra sem fechar o extrato. */
export function OutrasPessoas({ atual, ids, membros, aoEscolher }: { atual: string; ids: string[]; membros: Map<string, Membro>; aoEscolher: (id: string) => void }) {
  return (
    <div className="rolar-x">
      {ids.map((id) => {
        const m = membros.get(id);
        if (!m) return null;
        return (
          <button key={id} className="chip" aria-pressed={id === atual} onClick={() => aoEscolher(id)}>
            <Avatar membro={m} tam={26} />
            {m.nome.split(' ')[0]}
          </button>
        );
      })}
    </div>
  );
}
