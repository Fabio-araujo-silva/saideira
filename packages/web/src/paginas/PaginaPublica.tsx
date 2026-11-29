import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { api } from '../api/cliente';
import type { PaginaPublica as Dados } from '../api/tipos';
import { useAvisos } from '../componentes/Avisos';
import { Carregando } from '../componentes/Controles';
import { QrPix } from '../componentes/QrPix';
import { primeiroNome, reais } from '../util/formato';

/**
 * O link que vai no zap: a parte da pessoa, o QR, o copia-e-cola e o
 * status ao vivo. Quando o Pix cai, vira brinde.
 */
export function PaginaPublica() {
  const { token = '' } = useParams();
  const avisos = useAvisos();
  const dados = useQuery({
    queryKey: ['publico', token],
    queryFn: () => api<Dados>('GET', `/api/p/${token}`),
    refetchInterval: (q) => (q.state.data?.cobranca?.status === 'pendente' ? 5000 : false),
    retry: false,
  });

  if (dados.isError) {
    return (
      <main className="pagina">
        <div className="quadro cartao vazio">
          <p className="letreiro" style={{ fontSize: '1.4rem' }}>Link não encontrado</p>
        </div>
      </main>
    );
  }
  if (!dados.data) return <Carregando />;
  const d = dados.data;
  const c = d.cobranca;
  const parte = d.detalhe.parte;
  const valor = c ? c.valorCentavos - c.pagoCentavos : (parte?.totalCentavos ?? 0);

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      avisos.mostrar('Copiado! Agora cola no app do banco.');
    } catch {
      avisos.mostrar('Seleciona e copia o código abaixo.', { tipo: 'erro' });
    }
  };

  return (
    <main className="pagina" style={{ paddingBottom: 40 }}>
      <header style={{ textAlign: 'center', display: 'grid', gap: 4, paddingTop: 12 }}>
        <span className="mini" style={{ textTransform: 'uppercase', letterSpacing: '.12em' }}>
          {d.grupo}
          {d.detalhe.role ? ` · ${d.detalhe.role.nome}` : ''}
        </span>
        <h1 className="letreiro" style={{ fontSize: '1.6rem' }}>
          Fala, {primeiroNome(d.nome)}!
        </h1>
      </header>

      {c?.status === 'paga' ? (
        <section className="quadro quadro--destaque cartao coluna" style={{ textAlign: 'center' }}>
          <div className="brinde"><img src="/icone.svg" alt="" width={120} height={120} /></div>
          <strong className="letreiro" style={{ fontSize: '1.6rem' }}>
            Pago! Saúde!
          </strong>
          <span className="discreto">{reais(c.valorCentavos)} acertado com {c.recebedor?.nome}.</span>
        </section>
      ) : c && (c.status === 'cancelada' || c.status === 'expirada') ? (
        <section className="quadro cartao coluna" style={{ textAlign: 'center' }}>
          <strong>Essa cobrança não vale mais.</strong>
          <span className="discreto">Se ainda tiver algo pra acertar, você vai receber um link novo.</span>
        </section>
      ) : (
        <section className="quadro cartao coluna" style={{ justifyItems: 'center', textAlign: 'center' }}>
          <span className="discreto">
            {d.tipo === 'maquininha' ? 'Sua parte (passa na maquininha)' : d.tipo === 'acumulado' ? 'Sua parte (fica anotada pra próxima)' : c ? `Pix pra ${c.recebedor?.nome ?? ''}` : 'Sua parte'}
          </span>
          <div className="valor-gigante dinheiro">{reais(d.tipo === 'acumulado' ? (parte?.totalCentavos ?? 0) : valor)}</div>
          {c?.substituida && <span className="etiqueta etiqueta--alerta">atualizado: juntou com o que estava em aberto</span>}
          {c?.pixCopiaECola && (
            <>
              <QrPix copiaECola={c.pixCopiaECola} base64={c.pixQrBase64} />
              <button className="botao botao--chope botao--grande" onClick={() => void copiar(c.pixCopiaECola!)}>
                Copiar Pix copia e cola
              </button>
              <div className="copia-cola" style={{ width: '100%' }}>
                {c.pixCopiaECola}
              </div>
            </>
          )}
          {c?.linkPagamento && (
            <a className="botao" href={c.linkPagamento} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', width: '100%' }}>
              Pagar pelo Mercado Pago
            </a>
          )}
          {c && !c.pixCopiaECola && c.recebedor?.chavePix && (
            <button className="botao botao--chope botao--grande" onClick={() => void copiar(c.recebedor!.chavePix!)}>
              Copiar chave Pix ({c.recebedor.tipoChave})
            </button>
          )}
          {c?.status === 'pendente' && <span className="mini">{c.metodo === 'mercadopago' ? 'Assim que o Pix cair, esta página atualiza sozinha.' : 'Depois de pagar, avisa no zap.'}</span>}
        </section>
      )}

      {(c?.composicao.length ?? 0) > 1 && (
        <section className="quadro cartao coluna">
          {c!.composicao.map((x, i) => (
            <div key={i} className="linha linha--entre">
              <span className="discreto">{x.rotulo}</span>
              <span className="dinheiro">{reais(x.valorCentavos)}</span>
            </div>
          ))}
        </section>
      )}

      {parte && parte.linhas.length > 0 && (
        <section className="secao">
          <h2>O que foi seu</h2>
          <div className="quadro cartao coluna" style={{ gap: 8 }}>
            {parte.linhas.map((l, i) => (
              <div key={i} className="linha linha--entre">
                <span>
                  {l.descricao}
                  {l.dividiuCom > 1 && <span className="mini"> · dividido por {l.dividiuCom}</span>}
                </span>
                <span className="dinheiro">{reais(l.valorCentavos)}</span>
              </div>
            ))}
            {parte.servicoCentavos !== 0 && (
              <div className="linha linha--entre discreto">
                <span>Serviço</span>
                <span className="dinheiro">{reais(parte.servicoCentavos)}</span>
              </div>
            )}
            {parte.descontoCentavos !== 0 && (
              <div className="linha linha--entre discreto">
                <span>Desconto</span>
                <span className="dinheiro">{reais(parte.descontoCentavos)}</span>
              </div>
            )}
            <div className="separador" />
            <div className="linha linha--entre">
              <strong>Total</strong>
              <strong className="dinheiro">{reais(parte.totalCentavos)}</strong>
            </div>
          </div>
        </section>
      )}

      <p className="mini" style={{ textAlign: 'center' }}>
        conta rachada pela <strong>Saideira</strong>
      </p>
    </main>
  );
}
