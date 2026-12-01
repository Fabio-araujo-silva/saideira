import { useEffect, useState, type ReactNode } from 'react';
import { Outlet } from 'react-router';
import { api, ErroApi } from '../api/cliente';
import { conta, EVENTO_SEM_CONTA, type ContaAparelho } from '../api/conta';
import { sincronizarGrupos } from '../api/sincronizar';
import { Carregando } from '../componentes/Controles';
import { Icone } from '../componentes/Icone';
import { TecladoSenha } from '../componentes/TecladoSenha';

/**
 * Antes de qualquer tela, "Qual é o seu número?". Número da allowlist usa à
 * vontade (o patrão libera; quem já usa libera os amigos ao cadastrar o
 * número deles); número novo entra como visitante, com 2 chamadas de IA.
 *
 * O número é o login (com PIN pessoal de 4 dígitos): com a conta no
 * aparelho, os grupos do número vêm do servidor antes da primeira tela
 * (aparelho novo já abre com tudo).
 */
export function PortaoConta() {
  const [atual, setAtual] = useState<ContaAparelho | null>(() => conta.ler());
  const [motivo, setMotivo] = useState<string | null>(null);
  /** Para qual login os grupos já vieram do servidor. */
  const [sincronizado, setSincronizado] = useState<string | null>(null);
  /** Logado de antes do PIN existir: cria o PIN antes de seguir. */
  const [semPin, setSemPin] = useState(false);
  /** Número que entrou sozinho, só pra testar (poucas chamadas de IA). */
  const [visitante, setVisitante] = useState(false);

  useEffect(() => {
    const ouvir = (e: Event) => {
      setAtual(conta.ler());
      const detalhe = (e as CustomEvent<string | undefined>).detail;
      if (detalhe) setMotivo(detalhe);
    };
    window.addEventListener(EVENTO_SEM_CONTA, ouvir);
    return () => window.removeEventListener(EVENTO_SEM_CONTA, ouvir);
  }, []);

  // Entrou agora ou abriu o app: confere a conta (número tirado da lista volta
  // pra cá na hora; sem PIN ainda cria um) e traz os grupos do número.
  const token = atual?.token;
  useEffect(() => {
    if (!token) return;
    let vivo = true;
    const conferir = api<{ conta: { temPin?: boolean; visitante?: boolean } | null }>('GET', '/api/conta')
      .then((r) => {
        if (!vivo) return;
        setSemPin(r.conta?.temPin === false);
        setVisitante(r.conta?.visitante === true);
      })
      .catch(() => undefined);
    void Promise.all([conferir, sincronizarGrupos().catch(() => undefined)]).finally(() => vivo && setSincronizado(token));
    return () => {
      vivo = false;
    };
  }, [token]);

  if (!atual) return <TelaNumero motivo={motivo} />;
  if (sincronizado !== atual.token) return <Carregando texto="Buscando seus grupos…" />;
  if (semPin) {
    return (
      <CriarPin
        sobre="agora o seu número tem senha"
        salvar={async (pin) => {
          await api('POST', '/api/conta/pin', { corpo: { pin } });
          setSemPin(false);
        }}
      />
    );
  }
  return (
    <>
      {visitante && <AvisoTeste />}
      <Outlet />
    </>
  );
}

/** Faixa discreta pra quem está testando: a IA tem poucas chamadas. Some ao tocar em "ok". */
function AvisoTeste() {
  const [visto, setVisto] = useState(() => sessionStorage.getItem('saideira:aviso-teste') === '1');
  if (visto) return null;
  return (
    <div className="linha linha--entre" style={{ gap: 10, padding: '8px 14px', borderBottom: '1px dashed var(--laranja)', color: 'var(--laranja)' }}>
      <span className="mini" style={{ color: 'inherit' }}>
        Modo teste: a IA lê 2 vezes (uma foto ou um áudio). Pra liberar de vez, pede pra um amigo que já usa te cadastrar.
      </span>
      <button
        className="botao botao--texto"
        onClick={() => {
          sessionStorage.setItem('saideira:aviso-teste', '1');
          setVisto(true);
        }}
      >
        ok
      </button>
    </div>
  );
}

/** Cria o PIN em dois passos: digita e repete. */
function CriarPin({ sobre, salvar, rodape }: { sobre?: string; salvar: (pin: string) => Promise<void>; rodape?: ReactNode }) {
  const [primeiro, setPrimeiro] = useState<string | null>(null);
  if (primeiro == null) {
    return (
      <TecladoSenha
        key="criar"
        sobre={sobre}
        titulo="Cria seu PIN"
        dica="4 números pra entrar com o seu número em qualquer celular"
        tentar={async (pin) => setPrimeiro(pin)}
        rodape={rodape}
      />
    );
  }
  return (
    <TecladoSenha
      key="repetir"
      sobre={sobre}
      titulo="Repete o PIN"
      dica="só pra ter certeza"
      tentar={async (pin) => {
        if (pin !== primeiro) throw new Error('Não bateu. Digita igual ao de antes.');
        await salvar(pin);
      }}
      rodape={
        <button className="botao botao--texto" onClick={() => setPrimeiro(null)}>
          começar de novo
        </button>
      }
    />
  );
}

type RespostaEntrar = { etapa: 'criar_pin' | 'pedir_pin'; visitante?: boolean } | ContaAparelho;

function TelaNumero({ motivo }: { motivo: string | null }) {
  const [telefone, setTelefone] = useState('');
  const [etapa, setEtapa] = useState<'numero' | 'criar_pin' | 'pedir_pin'>('numero');
  const [visitante, setVisitante] = useState(false);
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
      const r = await api<RespostaEntrar>('POST', '/api/conta/entrar', { corpo: { telefone } });
      if ('etapa' in r) {
        setEtapa(r.etapa);
        setVisitante(r.visitante === true);
      }
      else conta.salvar(r);
    } catch (e) {
      setErro(e instanceof ErroApi ? { codigo: e.codigo, mensagem: e.message } : { codigo: 'erro', mensagem: 'Não deu pra entrar agora. Tenta de novo.' });
    } finally {
      setEnviando(false);
    }
  };

  // Com o PIN certo o aparelho ganha a conta; salvar() avisa o portão, que busca os grupos.
  const entrarComPin = async (pin: string) => {
    const r = await api<RespostaEntrar>('POST', '/api/conta/entrar', { corpo: { telefone, pin } });
    if (!('etapa' in r)) conta.salvar(r);
  };
  const trocarNumero = (
    <button className="botao botao--texto" onClick={() => setEtapa('numero')}>
      não é esse número?
    </button>
  );

  if (etapa === 'criar_pin') return <CriarPin sobre={visitante ? `${telefone} · modo teste` : telefone} salvar={entrarComPin} rodape={trocarNumero} />;
  if (etapa === 'pedir_pin') {
    return (
      <TecladoSenha
        sobre={telefone}
        titulo="Seu PIN"
        dica="os 4 números que você criou"
        tentar={entrarComPin}
        rodape={
          <div className="coluna" style={{ gap: 2, justifyItems: 'center' }}>
            {trocarNumero}
            <span className="mini">esqueceu? pede pro patrão zerar seu PIN</span>
          </div>
        }
      />
    );
  }

  return (
    <main className="pagina" style={{ display: 'grid', alignContent: 'center', minHeight: '100dvh', gap: 22 }}>
      <header style={{ textAlign: 'center', display: 'grid', gap: 6 }}>
        <span className="discreto">racha a conta do boteco</span>
        <h1 className="letreiro" style={{ fontSize: '3rem', margin: 0 }}>
          DANFE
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
        Número novo entra pra testar: a IA lê 2 vezes (uma foto ou um áudio). Se um amigo que já usa cadastrar seu número, fica liberado de vez.
      </p>
    </main>
  );
}
