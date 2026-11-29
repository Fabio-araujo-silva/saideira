import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api/cliente';
import { sessoes } from '../api/sessoes';
import type { Grupo, Membro } from '../api/tipos';
import { useAvisos } from '../componentes/Avisos';
import { Icone } from '../componentes/Icone';

export function CriarGrupo() {
  const [nome, setNome] = useState('');
  const [pin, setPin] = useState('');
  const [meuNome, setMeuNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [chavePix, setChavePix] = useState('');
  const [enviando, setEnviando] = useState(false);
  const avisos = useAvisos();
  const navegar = useNavigate();

  const pronto = nome.trim() && /^\d{4}$/.test(pin) && meuNome.trim();

  const criar = async () => {
    setEnviando(true);
    try {
      const r = await api<{ token: string; grupo: Grupo; eu: Membro }>('POST', '/api/grupos', {
        corpo: { nome, pin, voce: { nome: meuNome, telefone: telefone || null, chavePix: chavePix || null } },
      });
      sessoes.salvar({ slug: r.grupo.slug, token: r.token, nomeGrupo: r.grupo.nome, membroId: r.eu.id });
      navegar(`/g/${r.grupo.slug}/galera?novo=1`, { replace: true });
    } catch (e) {
      avisos.erro(e);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="pagina">
      <header className="cabecalho">
        <button className="botao botao--icone" onClick={() => navegar(-1)} aria-label="Voltar">
          <Icone nome="voltar" />
        </button>
        <h1 className="letreiro">Novo grupo</h1>
      </header>

      <section className="quadro cartao coluna">
        <label className="campo">
          <span>Nome do grupo</span>
          <input className="entrada" placeholder="Quinta do bar do Zé" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
        </label>
        <label className="campo">
          <span>PIN de 4 números (pra galera entrar)</span>
          <input
            className="entrada dinheiro"
            inputMode="numeric"
            maxLength={4}
            placeholder="••••"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            style={{ letterSpacing: '0.6em', fontSize: '1.3rem' }}
          />
        </label>
      </section>

      <section className="quadro cartao coluna">
        <h2 className="mini" style={{ textTransform: 'uppercase', letterSpacing: '.1em' }}>
          Você
        </h2>
        <label className="campo">
          <span>Seu nome</span>
          <input className="entrada" placeholder="Como a galera te chama" value={meuNome} onChange={(e) => setMeuNome(e.target.value)} />
        </label>
        <label className="campo">
          <span>WhatsApp (opcional)</span>
          <input className="entrada" inputMode="tel" placeholder="(16) 99123-4567" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        </label>
        <label className="campo">
          <span>Sua chave Pix (pra receber quando você pagar a conta)</span>
          <input className="entrada" placeholder="CPF, celular, e-mail ou aleatória" value={chavePix} onChange={(e) => setChavePix(e.target.value)} />
        </label>
      </section>

      <button className="botao botao--chope botao--grande" disabled={!pronto || enviando} onClick={criar}>
        {enviando ? 'Abrindo o boteco…' : 'Criar e chamar a galera'}
      </button>
    </main>
  );
}
