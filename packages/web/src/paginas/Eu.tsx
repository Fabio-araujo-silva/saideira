import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api/cliente';
import { chaves, useGrupo } from '../api/consultas';
import { preferencias, sessoes } from '../api/sessoes';
import { useAvisos } from '../componentes/Avisos';
import { Carregando, Interruptor } from '../componentes/Controles';
import { FormMembro } from './Galera';

/** Meu perfil: dados, Mercado Pago pra receber, modo leve e sair. */
export function Eu() {
  const { slug = '' } = useParams();
  const [busca, setBusca] = useSearchParams();
  const grupo = useGrupo(slug);
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const navegar = useNavigate();
  const [token, setToken] = useState('');
  const [leve, setLeve] = useState(preferencias.modoLeve());

  useEffect(() => {
    const mp = busca.get('mp');
    if (!mp) return;
    if (mp === 'ok') avisos.mostrar('Mercado Pago conectado! Agora as cobranças caem direto na sua conta.');
    else avisos.mostrar('Não deu pra conectar o Mercado Pago. Tenta de novo?', { tipo: 'erro' });
    setBusca({}, { replace: true });
    void cliente.invalidateQueries({ queryKey: chaves.grupo(slug) });
  }, [busca, setBusca, avisos, cliente, slug]);

  if (!grupo.data?.eu) return <Carregando />;
  const eu = grupo.data.eu;

  const conectar = async () => {
    try {
      const r = await api<{ url: string }>('GET', `/api/grupos/${slug}/mp/conectar`, { slug });
      window.location.href = r.url;
    } catch (e) {
      avisos.erro(e);
    }
  };

  const salvarToken = async () => {
    try {
      await api('POST', `/api/grupos/${slug}/mp/token`, { slug, corpo: { accessToken: token } });
      setToken('');
      avisos.mostrar('Mercado Pago conectado!');
      void cliente.invalidateQueries({ queryKey: chaves.grupo(slug) });
    } catch (e) {
      avisos.erro(e);
    }
  };

  const desconectar = async () => {
    await api('DELETE', `/api/grupos/${slug}/mp`, { slug }).catch(avisos.erro);
    void cliente.invalidateQueries({ queryKey: chaves.grupo(slug) });
  };

  const sair = async () => {
    if (!window.confirm('Sair do grupo neste aparelho? Pra voltar vai precisar do PIN.')) return;
    await api('POST', `/api/grupos/${slug}/sair`, { slug, corpo: {} }).catch(() => undefined);
    sessoes.remover(slug);
    cliente.clear();
    sessionStorage.setItem('saideira:ficou-no-inicio', '1');
    navegar('/');
  };

  return (
    <main className="pagina">
      <header className="cabecalho">
        <Link to={`/g/${slug}`} className="botao botao--icone" aria-label="Voltar">
          ‹
        </Link>
        <h1 className="letreiro">Você</h1>
      </header>

      <section className="vidro cartao">
        <FormMembro slug={slug} membro={eu} aoTerminar={() => void cliente.invalidateQueries({ queryKey: chaves.grupo(slug) })} />
      </section>

      <section className="secao">
        <h2>Receber pelo Mercado Pago</h2>
        <div className="vidro cartao coluna">
          {eu.mercadoPagoConectado ? (
            <>
              <span>✅ Conectado. Quando você pagar a conta, o Pix de cada um cai direto na sua conta e o app dá baixa sozinho.</span>
              <button className="botao botao--pequeno" onClick={() => void desconectar()}>
                Desconectar
              </button>
            </>
          ) : (
            <>
              <span className="discreto">Conecta pra mandar Pix com QR Code e saber na hora quando pagarem. Sem isso, vai sua chave Pix.</span>
              {grupo.data.recursos.mercadoPagoOauth ? (
                <button className="botao botao--chope" onClick={() => void conectar()}>
                  Conectar Mercado Pago
                </button>
              ) : (
                <>
                  <label className="campo">
                    <span>Access Token de produção (Mercado Pago → Suas integrações → Credenciais)</span>
                    <input className="entrada" placeholder="APP_USR-…" value={token} onChange={(e) => setToken(e.target.value)} />
                  </label>
                  <button className="botao botao--chope" disabled={token.length < 20} onClick={() => void salvarToken()}>
                    Salvar token
                  </button>
                  <span className="mini">O token fica cifrado no servidor e só é usado pra criar e consultar suas cobranças.</span>
                </>
              )}
            </>
          )}
        </div>
      </section>

      <section className="vidro cartao coluna">
        <Interruptor
          ligado={leve}
          aoMudar={(v) => {
            setLeve(v);
            preferencias.definirModoLeve(v);
          }}
          rotulo="Modo leve"
          descricao="Tira o desfoque do vidro. Liga se o app estiver lento no seu celular."
        />
      </section>

      <button className="botao botao--perigo" onClick={() => void sair()}>
        Sair do grupo neste aparelho
      </button>
    </main>
  );
}
