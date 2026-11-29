import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api/cliente';
import { sessoes } from '../api/sessoes';
import type { Grupo, Membro, RoleCompleto } from '../api/tipos';
import { Avatar } from '../componentes/Avatar';
import { useAvisos } from '../componentes/Avisos';
import { Icone } from '../componentes/Icone';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export function nomeDoDia(): string {
  const agora = new Date();
  // madrugada ainda é o rolê da noite anterior
  const d = agora.getHours() < 6 ? new Date(agora.getTime() - 86_400_000) : agora;
  return `Rolê de ${DIAS[d.getDay()]}`;
}

export function senhaAleatoria(): string {
  return String(Math.floor(Math.random() * 10_000)).padStart(4, '0');
}

/**
 * Primeiro rolê: tudo numa tela só — nome do rolê, você, quem mais foi e
 * a senha da conta. A turma (grupo) é criada por trás, sem perguntar nada.
 */
export function NovoRoleRapido() {
  const [nomeRole, setNomeRole] = useState(nomeDoDia());
  const [meuNome, setMeuNome] = useState('');
  const [quem, setQuem] = useState<string[]>([]);
  const [novo, setNovo] = useState('');
  const [senha, setSenha] = useState(senhaAleatoria());
  const [criando, setCriando] = useState(false);
  const avisos = useAvisos();
  const navegar = useNavigate();

  const adicionar = () => {
    const nome = novo.trim();
    if (!nome) return;
    setQuem((l) => (l.some((x) => x.toLowerCase() === nome.toLowerCase()) ? l : [...l, nome]));
    setNovo('');
  };

  const pronto = meuNome.trim() && /^\d{4}$/.test(senha) && !criando;

  const criar = async () => {
    setCriando(true);
    try {
      const nomes = novo.trim() ? [...quem, novo.trim()] : quem;
      const g = await api<{ token: string; grupo: Grupo; eu: Membro }>('POST', '/api/grupos', {
        corpo: { nome: `Turma de ${meuNome.trim().split(/\s+/)[0]}`, voce: { nome: meuNome.trim() } },
      });
      sessoes.salvar({ slug: g.grupo.slug, token: g.token, nomeGrupo: g.grupo.nome, membroId: g.eu.id });
      const slug = g.grupo.slug;
      const ids = [g.eu.id];
      for (const nome of nomes) {
        const m = await api<{ membro: Membro }>('POST', `/api/grupos/${slug}/membros`, { slug, corpo: { nome } });
        ids.push(m.membro.id);
      }
      const r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles`, { slug, corpo: { nome: nomeRole.trim() || undefined, pin: senha, participantes: ids } });
      navegar(`/g/${slug}/r/${r.role.id}`, { replace: true });
    } catch (e) {
      avisos.erro(e);
      setCriando(false);
    }
  };

  return (
    <main className="pagina">
      <header className="cabecalho">
        <button className="botao botao--icone" onClick={() => navegar(-1)} aria-label="Voltar">
          <Icone nome="voltar" />
        </button>
        <h1 className="letreiro">Novo rolê</h1>
      </header>

      <label className="campo">
        <span>Nome do rolê</span>
        <input className="entrada" value={nomeRole} onChange={(e) => setNomeRole(e.target.value)} />
      </label>

      <label className="campo">
        <span>Seu nome</span>
        <input className="entrada" placeholder="como a galera te chama" value={meuNome} onChange={(e) => setMeuNome(e.target.value)} autoFocus />
      </label>

      <div className="campo">
        <span>Quem mais foi?</span>
        <div className="linha" style={{ gap: 8 }}>
          <input
            className="entrada"
            placeholder="nome e toca no +"
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                adicionar();
              }
            }}
          />
          <button className="botao botao--icone" onClick={adicionar} aria-label="Adicionar" disabled={!novo.trim()}>
            <Icone nome="mais" />
          </button>
        </div>
        {quem.length > 0 && (
          <div className="linha" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {quem.map((nome, i) => (
              <button key={nome} className="chip" aria-pressed="true" onClick={() => setQuem((l) => l.filter((x) => x !== nome))} title="Tirar">
                <Avatar membro={{ nome, cor: (i * 67 + 40) % 360, emoji: null }} tam={30} />
                {nome} <span className="mini">✕</span>
              </button>
            ))}
          </div>
        )}
      </div>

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

      <button className="botao botao--chope botao--grande" disabled={!pronto} onClick={() => void criar()}>
        {criando ? 'Puxando as cadeiras…' : 'Criar rolê'}
      </button>
      <p className="mini" style={{ textAlign: 'center', margin: 0 }}>
        WhatsApp e chave Pix de cada um dá pra pôr depois, na hora de cobrar.
      </p>
    </main>
  );
}
