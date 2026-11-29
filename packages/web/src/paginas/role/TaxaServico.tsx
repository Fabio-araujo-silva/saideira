import type { ConfigServico } from '@saideira/nucleo';
import type { Membro } from '../../api/tipos';
import { Avatar } from '../../componentes/Avatar';
import { Interruptor, Segmentado } from '../../componentes/Controles';
import { primeiroNome, reais } from '../../util/formato';

/** A comanda tinha serviço? (o modo "nenhum" também é usado quando a casa não cobra) */
export function casaCobraServico(s: ConfigServico): boolean {
  return s.valorFixoCentavos != null ? s.valorFixoCentavos > 0 : s.percentual > 0;
}

/** "Fulano", "Fulano e Beltrano", "Fulano, Beltrano e Ciclano". */
export function juntarNomes(nomes: string[]): string {
  if (nomes.length <= 1) return nomes.join('');
  return `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`;
}

/** A linhazinha embaixo do serviço: o que vai acontecer com ele. */
export function explicacaoServico(s: ConfigServico, nomesSemServico: string[], dispensadoCentavos: number): string {
  if (s.modo === 'nenhum') return 'Ninguém paga serviço nesta conta.';
  const como = s.modo === 'igual' ? 'dividido igual entre todos' : 'dividido entre todos, proporcional ao que cada um consumiu';
  if (nomesSemServico.length === 0) return `Vai ${como}.`;
  const quem = juntarNomes(nomesSemServico);
  const verbo = nomesSemServico.length === 1 ? 'não paga' : 'não pagam';
  return `Vai ${como}. ${quem} ${verbo}: ${reais(dispensadoCentavos)} saem da conta.`;
}

/**
 * Mexer na taxa de serviço: tirar da conta inteira ou só de quem não quer
 * pagar (a parte da pessoa sai da conta; os outros pagam o mesmo).
 */
export function TaxaServico({
  servico,
  modoPadrao,
  participantes,
  membros,
  servicoDe,
  dispensadoCentavos,
  aoMudar,
  ocupado,
}: {
  servico: ConfigServico;
  /** Para onde volta quando "pôr o serviço de volta". */
  modoPadrao: 'proporcional' | 'igual';
  participantes: string[];
  membros: Map<string, Membro>;
  /** Quanto de serviço cada um paga hoje. */
  servicoDe: Map<string, number>;
  dispensadoCentavos: number;
  aoMudar: (s: Partial<ConfigServico>) => void;
  ocupado?: boolean;
}) {
  const sem = new Set(servico.semServico ?? []);
  const ligado = servico.modo !== 'nenhum';
  const nomesSem = participantes.filter((id) => sem.has(id)).map((id) => primeiroNome(membros.get(id)?.nome ?? '?'));

  return (
    <div className="coluna" style={{ gap: 14 }}>
      <p className="giz" style={{ margin: 0 }}>
        {explicacaoServico(servico, nomesSem, dispensadoCentavos)}
      </p>

      {ligado ? (
        <>
          <Segmentado
            rotulo="Como dividir o serviço"
            valor={servico.modo === 'igual' ? 'igual' : 'proporcional'}
            aoMudar={(v) => aoMudar({ modo: v })}
            opcoes={[
              { valor: 'proporcional', rotulo: 'proporcional' },
              { valor: 'igual', rotulo: 'igual pra todos' },
            ]}
          />
          <strong>Quem paga serviço</strong>
          <div className="coluna" style={{ gap: 2 }}>
            {participantes.map((id) => {
              const m = membros.get(id);
              if (!m) return null;
              const paga = !sem.has(id);
              return (
                <Interruptor
                  key={id}
                  ligado={paga}
                  aoMudar={(v) => {
                    const novo = new Set(sem);
                    if (v) novo.delete(id);
                    else novo.add(id);
                    aoMudar({ semServico: [...novo] });
                  }}
                  rotulo={
                    <span className="linha" style={{ gap: 8 }}>
                      <Avatar membro={m} tam={26} /> {primeiroNome(m.nome)}
                      <span className="mini dinheiro">{paga ? reais(servicoDe.get(id) ?? 0) : 'não paga'}</span>
                    </span>
                  }
                />
              );
            })}
          </div>
          <p className="mini" style={{ margin: 0 }}>
            Quem não paga tem só a parte dele tirada da conta (avisa o garçom). Os outros continuam pagando o mesmo.
          </p>
          <button className="botao botao--perigo" disabled={ocupado} onClick={() => aoMudar({ modo: 'nenhum' })}>
            Tirar o serviço da conta toda
          </button>
        </>
      ) : (
        <button className="botao botao--chope" disabled={ocupado} onClick={() => aoMudar({ modo: modoPadrao })}>
          Pôr o serviço de volta
        </button>
      )}
    </div>
  );
}
