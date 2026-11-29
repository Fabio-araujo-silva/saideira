import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/cliente';
import { chaves, useGrupo } from '../api/consultas';
import { sessoes } from '../api/sessoes';
import type { Membro } from '../api/tipos';
import { Avatar } from '../componentes/Avatar';
import { useAvisos } from '../componentes/Avisos';
import { Icone } from '../componentes/Icone';
import { Carregando } from '../componentes/Controles';

/** Depois do PIN: "Quem é você?" — escolhe na lista ou se cadastra. */
export function QuemSouEu({ slug }: { slug: string }) {
  const grupo = useGrupo(slug);
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [novo, setNovo] = useState(false);
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');

  const escolher = async (corpo: { membroId: string } | { novo: { nome: string; telefone: string | null } }) => {
    try {
      const r = await api<{ eu: Membro }>('POST', `/api/grupos/${slug}/eu`, { slug, corpo });
      sessoes.atualizar(slug, { membroId: r.eu.id });
      await cliente.invalidateQueries({ queryKey: chaves.grupo(slug) });
    } catch (e) {
      avisos.erro(e);
    }
  };

  if (!grupo.data) return <Carregando />;

  return (
    <main className="pagina">
      <header style={{ textAlign: 'center', display: 'grid', gap: 6, paddingTop: 20 }}>
        <span className="mini" style={{ textTransform: 'uppercase', letterSpacing: '.12em' }}>
          {grupo.data.grupo.nome}
        </span>
        <h1 className="letreiro" style={{ fontSize: '2rem' }}>
          Quem é você?
        </h1>
      </header>

      <section className="coluna">
        {grupo.data.membros.map((m) => (
          <button key={m.id} className="quadro cartao linha" onClick={() => escolher({ membroId: m.id })} style={{ textAlign: 'left' }}>
            <Avatar membro={m} tam={40} />
            <span style={{ fontWeight: 650, fontSize: '1.05rem', flex: 1 }}>{m.nome}</span>
            <Icone nome="seguir" tam={22} />
          </button>
        ))}
      </section>

      {novo ? (
        <section className="quadro cartao coluna">
          <label className="campo">
            <span>Seu nome</span>
            <input className="entrada" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
          </label>
          <label className="campo">
            <span>WhatsApp</span>
            <input className="entrada" inputMode="tel" placeholder="(16) 99123-4567" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          </label>
          <button className="botao botao--chope" disabled={!nome.trim()} onClick={() => escolher({ novo: { nome, telefone: telefone || null } })}>
            Sou eu, bora
          </button>
        </section>
      ) : (
        <button className="botao" onClick={() => setNovo(true)}>
          Não estou na lista
        </button>
      )}
    </main>
  );
}
