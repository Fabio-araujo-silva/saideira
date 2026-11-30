import { useEffect, useState } from 'react';
import { Outlet } from 'react-router';
import { api, ErroApi } from '../api/cliente';
import { conta, EVENTO_SEM_CONTA, type ContaAparelho } from '../api/conta';
import { sincronizarGrupos } from '../api/sincronizar';
import { Carregando } from '../componentes/Controles';
import { Icone } from '../componentes/Icone';

/**
 * Beta fechado: antes de qualquer tela, "Qual é o seu número?". Só entra
 * número da allowlist (o patrão libera; quem já usa libera os amigos ao
 * cadastrar o número deles).
 *
 * O número é o login: com a conta no aparelho, os grupos do número vêm do
 * servidor antes da primeira tela (aparelho novo já abre com tudo).
 */
export function PortaoConta() {
  const [atual, setAtual] = useState<ContaAparelho | null>(() => conta.ler());
  const [motivo, setMotivo] = useState<string | null>(null);
  /** Para qual login os grupos já vieram do servidor. */
  const [sincronizado, setSincronizado] = useState<string | null>(null);

  useEffect(() => {
    const ouvir = (e: Event) => {
      setAtual(conta.ler());
      const detalhe = (e as CustomEvent<string | undefined>).detail;
      if (detalhe) setMotivo(detalhe);
    };
    window.addEventListener(EVENTO_SEM_CONTA, ouvir);
    // confere a conta ao abrir: número tirado da lista volta pra cá na hora
    if (conta.ler()) void api('GET', '/api/conta').catch(() => undefined);
    return () => window.removeEventListener(EVENTO_SEM_CONTA, ouvir);
  }, []);

  // Entrou agora ou abriu o app: traz os grupos do número (falhou? segue com o que tem).
  const token = atual?.token;
  useEffect(() => {
    if (!token) return;
    let vivo = true;
    void sincronizarGrupos()
      .catch(() => undefined)
      .finally(() => vivo && setSincronizado(token));
    return () => {
      vivo = false;
    };
  }, [token]);

  if (!atual) return <TelaNumero motivo={motivo} />;
  if (sincronizado !== atual.token) return <Carregando texto="Buscando seus grupos…" />;
  return <Outlet />;
}

function TelaNumero({ motivo }: { motivo: string | null }) {
  const [telefone, setTelefone] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<{ codigo: string; mensagem: string } | null>(motivo ? { codigo: 'aviso', mensagem: motivo } : null);

  const entrar = async () => {
    if (telefone.replace(/\D/g, '').length < 10) {
      setErro({ codigo: 'invalido', mensagem: 'Põe o número com DDD, tipo (16) 99123-4567.' });
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      const r = await api<{ token: string; telefone: string; telefoneExibicao: string; nome: string | null }>('POST', '/api/conta/entrar', { corpo: { telefone } });
      conta.salvar(r);
      // salvar() já avisa o portão, que busca os grupos do número
    } catch (e) {
      setErro(e instanceof ErroApi ? { codigo: e.codigo, mensagem: e.message } : { codigo: 'erro', mensagem: 'Não deu pra entrar agora. Tenta de novo.' });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="pagina" style={{ display: 'grid', alignContent: 'center', minHeight: '100dvh', gap: 22 }}>
      <header style={{ textAlign: 'center', display: 'grid', gap: 6 }}>
        <span className="discreto">racha a conta do boteco</span>
        <h1 className="letreiro" style={{ fontSize: '3rem', margin: 0 }}>
          Saideira
        </h1>
      </header>
      <section className="quadro cartao coluna" style={{ gap: 14 }}>
        <label htmlFor="numero" style={{ fontSize: '1.4rem' }}>
          Qual é o seu número?
        </label>
        <input
          id="numero"
          className="entrada"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="(16) 99123-4567"
          value={telefone}
          autoFocus
          onChange={(e) => setTelefone(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void entrar()}
          style={{ fontSize: '1.5rem', textAlign: 'center' }}
        />
        <button className="botao botao--chope botao--grande" onClick={() => void entrar()} disabled={enviando}>
          {enviando ? 'Conferindo…' : 'Entrar'} <Icone nome="seguir" />
        </button>
        {erro && (
          <p className="mini" style={{ margin: 0, color: erro.codigo === 'nao_liberado' ? 'var(--laranja)' : 'var(--vermelho)', fontSize: '1rem' }}>
            {erro.mensagem}
          </p>
        )}
      </section>
      <p className="mini" style={{ textAlign: 'center', margin: 0 }}>
        A Saideira está só pra galera por enquanto. Se um amigo que já usa cadastrar seu número, você entra.
      </p>
    </main>
  );
}
