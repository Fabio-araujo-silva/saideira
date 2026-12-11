import type { ItemCardapio } from '@saideira/nucleo';
import { useEffect, useRef, useState } from 'react';
import { apiAoVivo } from '../../api/cliente';
import { CopoAmericano } from '../../componentes/Controles';
import { reais } from '../../util/formato';
import { prepararFoto } from '../../util/imagem';
import type { RoleCompleto } from '../../api/tipos';
import type { EstadoPedido, EventoFoto } from './tipos';

type Fase = 'preparando' | 'enviando' | 'vendo' | 'lendo' | 'salvando' | 'pronto' | 'erro';

/**
 * A IA lendo o cardápio, à vista: cada etapa num passo, um relógio enquanto
 * ela lê e cada item aparecendo assim que sai (o servidor manda ao vivo).
 * Com `automatico`, é a foto única do rolê: a IA primeiro vê se é comanda ou
 * cardápio; comanda vai pro `aoComanda`, cardápio segue como sempre.
 */
export function LeituraCardapio({
  slug,
  roleId,
  arquivos,
  juntar,
  aoTerminar,
  aoVoltar,
  automatico,
}: {
  slug: string;
  roleId: string;
  arquivos: File[];
  juntar: boolean;
  aoTerminar: (estado: EstadoPedido, novos: number) => void;
  aoVoltar: () => void;
  automatico?: { aoComanda: (role: RoleCompleto & { leitura?: { itensLidos: number } }) => void };
}) {
  const [tipo, setTipo] = useState<'comanda' | 'cardapio' | null>(automatico ? null : 'cardapio');
  const [fase, setFase] = useState<Fase>('preparando');
  const [preparadas, setPreparadas] = useState(0);
  const [tamanho, setTamanho] = useState(0);
  const [itens, setItens] = useState<ItemCardapio[]>([]);
  const [segundos, setSegundos] = useState(0);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parar = new AbortController();
    let vivo = true;
    setFase('preparando');
    setPreparadas(0);
    setItens([]);
    setErro('');
    void (async () => {
      try {
        const imagens = [];
        for (const a of arquivos.slice(0, 6)) {
          imagens.push(await prepararFoto(a, 2000));
          if (vivo) setPreparadas((n) => n + 1);
        }
        if (!vivo) return;
        setTamanho(imagens.reduce((s, i) => s + (i.base64.length * 3) / 4, 0));
        setFase('enviando');
        const base = `/api/grupos/${slug}/roles/${roleId}`;
        await apiAoVivo<EventoFoto>(automatico ? `${base}/fotos` : `${base}/pedido/cardapio/ler`, {
          slug,
          corpo: automatico ? { imagens } : { imagens, juntar },
          sinal: parar.signal,
          aoEvento: (e) => {
            if (!vivo) return;
            if (e.etapa === 'vendo') setFase('vendo');
            else if (e.etapa === 'tipo') {
              if (e.tipo !== 'outro') setTipo(e.tipo);
            } else if (e.etapa === 'lendo') setFase('lendo');
            else if (e.etapa === 'item') setItens((l) => [...l, e.item]);
            else if (e.etapa === 'pronto') {
              setFase('pronto');
              if ('role' in e) window.setTimeout(() => vivo && automatico?.aoComanda(e.role), 700);
              else window.setTimeout(() => vivo && aoTerminar(e.estado, e.novos), 900);
            } else if (e.etapa === 'erro') {
              setFase('erro');
              setErro(e.mensagem);
            }
          },
        });
      } catch (e) {
        if (!vivo || (e as Error).name === 'AbortError') return;
        setFase('erro');
        setErro(e instanceof Error ? e.message : 'Não deu pra ler agora.');
      }
    })();
    return () => {
      vivo = false;
      parar.abort();
    };
    // a leitura roda uma vez por tentativa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tentativa]);

  // relógio enquanto a IA trabalha
  useEffect(() => {
    if (fase !== 'enviando' && fase !== 'vendo' && fase !== 'lendo') return;
    const t = window.setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [fase]);

  // o item novo aparece no fim; a lista acompanha
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [itens.length]);

  const ordem: Fase[] = ['preparando', 'enviando', 'vendo', 'lendo', 'salvando', 'pronto'];
  const indice = fase === 'erro' ? -1 : ordem.indexOf(fase);
  const passo = (n: number, texto: string) => {
    const feito = indice > n || fase === 'pronto';
    const agora = indice === n && fase !== 'pronto';
    return (
      <li className={`mic-passo ${feito ? 'mic-passo--feito' : ''} ${agora ? 'mic-passo--agora' : ''}`}>
        <span className="mic-passo__marca">{feito ? '✓' : agora ? '' : '·'}</span>
        {texto}
      </li>
    );
  };
  const relogio = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;
  const oQue = tipo === 'comanda' ? 'a comanda' : tipo === 'cardapio' ? 'o cardápio' : 'a foto';
  const ultimaSecao = (i: number) => i === 0 || itens[i - 1]!.secao !== itens[i]!.secao;

  return (
    <section className="coluna" style={{ gap: 16 }}>
      {fase !== 'erro' && fase !== 'pronto' && (
        <CopoAmericano legenda={fase === 'vendo' ? 'é comanda ou cardápio?' : fase === 'lendo' ? `a IA tá lendo ${oQue}…` : 'preparando…'} />
      )}

      <ol className="mic-passos" aria-live="polite">
        {passo(0, `preparando ${arquivos.length} ${arquivos.length === 1 ? 'foto' : 'fotos'} (${preparadas}/${arquivos.length})`)}
        {passo(1, tamanho ? `enviando ${(tamanho / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : 'enviando')}
        {automatico &&
          passo(2, tipo ? `é ${tipo === 'comanda' ? 'a comanda: vira a conta' : 'o cardápio: vira o pedido da mesa'}` : 'vendo se é comanda ou cardápio')}
        {passo(
          3,
          fase === 'lendo' || fase === 'enviando' || fase === 'vendo'
            ? `Claude lendo ${oQue} · ${relogio}${itens.length ? ` · ${itens.length} ${itens.length === 1 ? 'item' : 'itens'} até agora` : ''}`
            : `Claude leu ${oQue} (${relogio})`,
        )}
        {passo(
          4,
          fase === 'pronto' ? (tipo === 'comanda' ? 'pronto: agora diz de quem é cada item' : `pronto: ${itens.length} ${itens.length === 1 ? 'item' : 'itens'}`) : `guardando ${oQue}`,
        )}
      </ol>

      {fase === 'lendo' && itens.length === 0 && tipo === 'cardapio' && (
        <p className="mini" style={{ margin: 0, textAlign: 'center' }}>
          Os itens aparecem aqui assim que a IA for achando. Cardápio grande leva uns 20–40 s.
        </p>
      )}

      {itens.length > 0 && (
        <div className="leitura-ao-vivo">
          {itens.map((i, n) => (
            <div key={i.id}>
              {i.secao && ultimaSecao(n) && <div className="leitura-ao-vivo__secao">{i.secao}</div>}
              <div className="leitura-ao-vivo__item">
                <span className="item__emoji" aria-hidden="true">
                  {i.emoji}
                </span>
                <span style={{ flex: 1 }}>{i.nome}</span>
                {i.precoCentavos != null && <span className="dinheiro mini">{reais(i.precoCentavos)}</span>}
              </div>
            </div>
          ))}
          <div ref={fim} />
        </div>
      )}

      {fase === 'erro' && (
        <div className="coluna" style={{ gap: 10 }}>
          <p className="mic-dica mic-dica--alerta" style={{ margin: 0 }}>
            {erro}
          </p>
          <button className="botao botao--chope" onClick={() => setTentativa((n) => n + 1)}>
            Tentar de novo
          </button>
          <button className="botao botao--texto" onClick={aoVoltar}>
            voltar
          </button>
        </div>
      )}
    </section>
  );
}
