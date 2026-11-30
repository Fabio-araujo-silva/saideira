import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api/cliente';
import { chaves, useGrupo } from '../api/consultas';
import type { RoleCompleto } from '../api/tipos';
import { Avatar } from '../componentes/Avatar';
import { useAvisos } from '../componentes/Avisos';
import { Carregando } from '../componentes/Controles';
import { vibrar } from '../util/formato';
import { senhaAleatoria } from './NovoRoleRapido';
import { Icone } from '../componentes/Icone';
import { OutrosGrupos, usePessoasDeOutrosGrupos } from '../componentes/OutrosGrupos';

/**
 * Criar rolê em dois toques: a galera de sempre já vem marcada (pela
 * frequência e pelo dia da semana); tira quem não veio e vai.
 */
export function NovoRole() {
  const { slug = '' } = useParams();
  const grupo = useGrupo(slug);
  const sugestao = useQuery({
    queryKey: ['sugestao', slug],
    queryFn: () => api<{ sugestoes: { membroId: string; marcado: boolean; pontuacao: number }[]; nomeSugerido: string }>('GET', `/api/grupos/${slug}/roles/sugestao-participantes`, { slug }),
    staleTime: 0,
  });
  const [marcados, setMarcados] = useState<Set<string> | null>(null);
  const [nome, setNome] = useState('');
  const [local, setLocal] = useState('');
  const [senha, setSenha] = useState(senhaAleatoria);
  const [criando, setCriando] = useState(false);
  /** Gente de outros grupos chamada só pra este rolê. */
  const [deFora, setDeFora] = useState<Set<string>>(new Set());
  const pessoasDeFora = usePessoasDeOutrosGrupos(grupo.data?.membros ?? []);
  const navegar = useNavigate();
  const avisos = useAvisos();
  const cliente = useQueryClient();

  useEffect(() => {
    if (sugestao.data && marcados == null) {
      setMarcados(new Set(sugestao.data.sugestoes.filter((s) => s.marcado).map((s) => s.membroId)));
      setNome(sugestao.data.nomeSugerido);
    }
  }, [sugestao.data, marcados]);

  if (!grupo.data || !sugestao.data || !marcados) return <Carregando />;
  const ordem = sugestao.data.sugestoes.map((s) => s.membroId);
  const membros = grupo.data.membros.filter((m) => !m.soDoRole).sort((a, b) => ordem.indexOf(a.id) - ordem.indexOf(b.id));
  const euId = grupo.data.eu?.id;

  const criar = async () => {
    setCriando(true);
    try {
      let r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles`, { slug, corpo: { nome: nome.trim() || undefined, local: local.trim() || null, pin: senha, participantes: [...marcados] } });
      if (deFora.size > 0) {
        r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${r.role.id}/participantes`, { slug, corpo: { pessoas: [...deFora] } });
        void cliente.invalidateQueries({ queryKey: chaves.grupo(slug) });
      }
      cliente.setQueryData(chaves.role(slug, r.role.id), r);
      void cliente.invalidateQueries({ queryKey: chaves.roles(slug) });
      navegar(`/g/${slug}/r/${r.role.id}`, { replace: true });
    } catch (e) {
      avisos.erro(e);
      setCriando(false);
    }
  };

  return (
    <main className="pagina">
      <header className="cabecalho">
        <Link to={`/g/${slug}`} className="botao botao--icone" aria-label="Voltar">
          <Icone nome="voltar" />
        </Link>
        <h1 className="letreiro">Novo rolê</h1>
      </header>

      <section className="secao">
        <h2>Quem tá na mesa? ({marcados.size + deFora.size})</h2>
        <div className="quadro cartao linha" style={{ flexWrap: 'wrap', gap: 8 }}>
          {membros.map((m) => {
            const ativo = marcados.has(m.id);
            return (
              <button
                key={m.id}
                className="chip"
                aria-pressed={ativo}
                disabled={m.id === euId}
                onClick={() => {
                  vibrar();
                  setMarcados((s) => {
                    const novo = new Set(s);
                    if (ativo) novo.delete(m.id);
                    else novo.add(m.id);
                    return novo;
                  });
                }}
              >
                <Avatar membro={m} tam={32} />
                {m.nome}
              </button>
            );
          })}
          <Link to={`/g/${slug}/galera`} className="chip chip--sem-avatar" style={{ textDecoration: 'none', color: 'inherit' }}>
            <Icone nome="mais" tam={20} /> alguém novo
          </Link>
        </div>
        <OutrosGrupos
          pessoas={pessoasDeFora}
          marcadas={deFora}
          aoTocar={(p) => {
            vibrar();
            setDeFora((s) => {
              const novo = new Set(s);
              if (novo.has(p.id)) novo.delete(p.id);
              else novo.add(p.id);
              return novo;
            });
          }}
        />
        <p className="mini" style={{ padding: '0 4px' }}>
          Já marquei quem costuma vir. Dá pra tirar e pôr gente depois também.
        </p>
      </section>

      <section className="quadro cartao coluna">
        <label className="campo">
          <span>Nome</span>
          <input className="entrada" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label className="campo">
          <span>Onde (opcional — a comanda costuma dizer)</span>
          <input className="entrada" placeholder="Bar do Zé" value={local} onChange={(e) => setLocal(e.target.value)} />
        </label>
        <label className="campo">
          <span>Senha da conta (quem receber o link digita ela)</span>
          <input
            className="entrada dinheiro"
            inputMode="numeric"
            maxLength={4}
            value={senha}
            onChange={(e) => setSenha(e.target.value.replace(/\D/g, '').slice(0, 4))}
            style={{ letterSpacing: '0.4em', fontSize: '1.6rem', fontFamily: 'var(--fonte-titulo)' }}
          />
        </label>
      </section>

      <button className="botao botao--chope botao--grande" onClick={() => void criar()} disabled={criando || marcados.size === 0 || senha.length !== 4}>
        {criando ? 'Puxando as cadeiras…' : 'Bora'}
      </button>
    </main>
  );
}
