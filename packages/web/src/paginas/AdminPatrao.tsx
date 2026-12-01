import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi } from '../api/cliente';
import { useAvisos } from '../componentes/Avisos';
import { BotaoContatos } from '../componentes/Contatos';
import { dataHora } from '../util/formato';

interface Numero {
  telefone: string;
  telefoneExibicao: string;
  nome: string | null;
  convidadoPor: string | null;
  criadoEm: string;
  aparelhos: number;
  ultimoUso: string | null;
  temPin: boolean;
  acesso: 'autorizado' | 'visitante' | 'barrado';
  usosIa: number;
}

const CHAVE = 'saideira:admin';

/** As comandas de public/demo-comanda.html (?modelo=…) e o cardápio de public/demo-cardapio.html. */
const COMANDAS_DE_TESTE = [
  { id: 'termica', href: '/demo-comanda.html?modelo=termica', nome: 'Cupom térmico', dica: 'Cupom de caixa: couvert sem serviço, às vezes desconto.' },
  { id: 'manuscrita', href: '/demo-comanda.html?modelo=manuscrita', nome: 'Bloquinho do garçom', dica: 'À mão: chopp em palitinho, abreviação, item riscado.' },
  { id: 'extrato', href: '/demo-comanda.html?modelo=extrato', nome: 'Extrato do sistema', dica: 'Item lançado várias vezes, taxa opcional, pagamento parcial.' },
  { id: 'rodizio', href: '/demo-cardapio.html', nome: 'Cardápio de rodízio de esfihas', dica: 'Pro pedido da mesa: rodízio sem preço, bebidas e sobremesas à parte.' },
];

/** /administracaopatrao — quem pode usar o DANFE (allowlist do beta fechado). */
export function AdminPatrao() {
  const avisos = useAvisos();
  const [senha, setSenha] = useState(() => sessionStorage.getItem(CHAVE) ?? '');
  const [logado, setLogado] = useState(false);
  const [lista, setLista] = useState<Numero[]>([]);
  const [telefone, setTelefone] = useState('');
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState('');

  const chamar = useCallback(
    <T,>(metodo: string, caminho: string, corpo?: unknown) =>
      fetch(caminho, {
        method: metodo,
        headers: { 'X-Admin-Senha': senha, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
      }).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new ErroApi(r.status, j.erro ?? 'erro', j.mensagem ?? 'Algo deu errado.');
        return j as T;
      }),
    [senha],
  );

  const carregar = useCallback(async () => {
    try {
      const r = await chamar<{ numeros: Numero[] }>('GET', '/api/admin/allowlist');
      setLista(r.numeros);
      setLogado(true);
      setErro('');
      sessionStorage.setItem(CHAVE, senha);
    } catch (e) {
      setLogado(false);
      setErro(e instanceof Error ? e.message : 'Não deu.');
      sessionStorage.removeItem(CHAVE);
    }
  }, [chamar, senha]);

  useEffect(() => {
    if (senha) void carregar();
    // só na primeira vez (senha guardada na aba)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const adicionar = async () => {
    try {
      await chamar('POST', '/api/admin/allowlist', { telefone, nome: nome || null });
      setTelefone('');
      setNome('');
      avisos.mostrar('Liberado!');
      await carregar();
    } catch (e) {
      avisos.erro(e);
    }
  };

  const zerarPin = async (n: Numero) => {
    if (!window.confirm(`Zerar o PIN de ${n.nome ?? n.telefoneExibicao}? No próximo login ele cria outro.`)) return;
    try {
      await chamar('DELETE', `/api/admin/allowlist/${n.telefone}/pin`);
      avisos.mostrar('PIN zerado.');
      await carregar();
    } catch (e) {
      avisos.erro(e);
    }
  };

  /** Visitante ou barrado vira autorizado (usa a IA à vontade). */
  const autorizar = async (n: Numero) => {
    try {
      await chamar('POST', '/api/admin/allowlist', { telefone: n.telefone });
      avisos.mostrar('Liberado de vez.');
      await carregar();
    } catch (e) {
      avisos.erro(e);
    }
  };

  const remover = async (n: Numero) => {
    if (!window.confirm(`Tirar ${n.nome ?? n.telefoneExibicao} do DANFE? Os aparelhos dele saem na hora.`)) return;
    try {
      await chamar('DELETE', `/api/admin/allowlist/${n.telefone}`);
      await carregar();
    } catch (e) {
      avisos.erro(e);
    }
  };

  if (!logado) {
    return (
      <main className="pagina" style={{ display: 'grid', alignContent: 'center', minHeight: '100dvh', gap: 18 }}>
        <h1 className="letreiro" style={{ textAlign: 'center' }}>
          <span className="sobre">DANFE</span>
          Painel do patrão
        </h1>
        <section className="quadro cartao coluna">
          <input className="entrada" type="password" placeholder="senha do painel" value={senha} onChange={(e) => setSenha(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void carregar()} autoFocus />
          <button className="botao botao--chope" onClick={() => void carregar()}>
            Entrar
          </button>
          {erro && <p className="mini" style={{ color: 'var(--vermelho)', margin: 0 }}>{erro}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="pagina">
      <h1 className="letreiro">
        <span className="sobre">Painel do patrão</span>
        Quem pode usar
      </h1>
      <section className="quadro cartao coluna">
        <strong>Liberar um número</strong>
        <input className="entrada" type="tel" placeholder="(16) 99123-4567" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        <BotaoContatos
          aoEscolher={(c) => {
            setTelefone(c.telefone);
            if (c.nome && !nome.trim()) setNome(c.nome);
          }}
        />
        <input className="entrada" placeholder="nome (opcional)" value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void adicionar()} />
        <button className="botao botao--chope" onClick={() => void adicionar()} disabled={telefone.replace(/\D/g, '').length < 10}>
          Liberar
        </button>
        <p className="mini" style={{ margin: 0 }}>
          Quem já usa libera os amigos sozinho: cadastrar o número de alguém na galera ou no rolê libera ele também.
        </p>
      </section>
      <section className="secao">
        <h2>Comandas e cardápio de teste</h2>
        <p className="mini" style={{ marginTop: 0 }}>
          Contas de bar inventadas para testar a leitura da foto. Cada uma abre numa aba nova, com gabarito embaixo.
        </p>
        <div className="coluna" style={{ gap: 8 }}>
          {COMANDAS_DE_TESTE.map((m) => (
            <article key={m.id} className="quadro cartao linha linha--entre" style={{ gap: 10 }}>
              <div>
                <strong>{m.nome}</strong>
                <div className="mini">{m.dica}</div>
              </div>
              <a className="botao botao--pequeno" href={m.href} target="_blank" rel="noopener">
                Abrir
              </a>
            </article>
          ))}
        </div>
      </section>
      <section className="secao">
        <h2>
          {lista.length} {lista.length === 1 ? 'número' : 'números'}
        </h2>
        <div className="coluna" style={{ gap: 8 }}>
          {lista.map((n) => (
            <article key={n.telefone} className="quadro cartao linha linha--entre" style={{ gap: 10 }}>
              <div>
                <strong>{n.nome ?? n.telefoneExibicao}</strong>
                <div className="mini">
                  {n.nome ? `${n.telefoneExibicao} · ` : ''}
                  {n.acesso === 'visitante'
                    ? `entrou sozinho pra testar · IA ${n.usosIa}/2`
                    : n.acesso === 'barrado'
                      ? `barrado: só um visitante cadastrou${n.convidadoPor ? ` (${n.convidadoPor})` : ''}`
                      : n.convidadoPor
                        ? `convidado por ${n.convidadoPor}`
                        : 'liberado pelo patrão'}
                </div>
                <div className="mini">
                  {n.aparelhos > 0 ? `${n.aparelhos} aparelho${n.aparelhos > 1 ? 's' : ''} · último uso ${n.ultimoUso ? dataHora(n.ultimoUso) : '—'}` : 'ainda não entrou'}
                  {' · '}
                  {n.temPin ? 'tem PIN' : 'sem PIN'}
                </div>
              </div>
              <div className="coluna" style={{ gap: 6 }}>
                {n.acesso !== 'autorizado' && (
                  <button className="botao botao--pequeno botao--chope" onClick={() => void autorizar(n)}>
                    Liberar
                  </button>
                )}
                {n.temPin && (
                  <button className="botao botao--pequeno" onClick={() => void zerarPin(n)}>
                    Zerar PIN
                  </button>
                )}
                <button className="botao botao--pequeno botao--perigo" onClick={() => void remover(n)}>
                  Tirar
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
