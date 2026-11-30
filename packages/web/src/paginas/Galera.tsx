import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api } from '../api/cliente';
import { chaves, useGrupo } from '../api/consultas';
import type { Membro } from '../api/tipos';
import { Avatar } from '../componentes/Avatar';
import { useAvisos } from '../componentes/Avisos';
import { BotaoContatos } from '../componentes/Contatos';
import { Carregando, Folha } from '../componentes/Controles';
import { Icone } from '../componentes/Icone';
import { copiarTexto } from '../util/copiar';

/** A galera do grupo: cadastrar quem sempre sai junto e convidar pelo link. */
export function Galera() {
  const { slug = '' } = useParams();
  const [busca] = useSearchParams();
  const grupo = useGrupo(slug);
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [editando, setEditando] = useState<Membro | 'novo' | null>(null);

  if (!grupo.data) return <Carregando />;
  const link = `${window.location.origin}/g/${slug}`;

  const convidar = async () => {
    const texto = `Bora dividir as contas do *${grupo.data.grupo.nome}* no Saideira 🍻\n${link}\nO PIN eu te passo aqui.`;
    if (navigator.share) await navigator.share({ text: texto }).catch(() => undefined);
    else {
      if (await copiarTexto(texto)) avisos.mostrar('Convite copiado!');
      else avisos.mostrar('Não deu pra copiar aqui.', { tipo: 'erro' });
    }
  };

  return (
    <main className="pagina">
      <header className="cabecalho">
        <h1 className="letreiro">
          <span className="sobre">{grupo.data.grupo.nome}</span>
          Galera
        </h1>
        <Link to={`/g/${slug}/config`} className="botao botao--icone" aria-label="Configurações do grupo">
          <Icone nome="ajustes" />
        </Link>
      </header>

      {busca.get('novo') && (
        <div className="lousa">
          <p className="giz" style={{ margin: 0 }}>
            Grupo criado! Agora cadastra a galera que sempre vai com você (nome e WhatsApp). Ninguém precisa instalar nada.
          </p>
        </div>
      )}

      <section className="coluna" style={{ gap: 8 }}>
        {grupo.data.membros.filter((m) => !m.soDoRole).map((m) => (
          <button key={m.id} className="quadro cartao linha" style={{ textAlign: 'left' }} onClick={() => setEditando(m)}>
            <Avatar membro={m} tam={40} />
            <span style={{ flex: 1 }}>
              <strong>{m.nome}</strong>
              {m.id === grupo.data.eu?.id && <span className="etiqueta" style={{ marginLeft: 6 }}>você</span>}
              <div className="mini">
                {m.telefoneExibicao ?? 'sem WhatsApp'}
                {m.chavePixExibicao ? ' · tem Pix' : ''}
                {m.mercadoPagoConectado ? ' · Mercado Pago' : ''}
              </div>
            </span>
            <Icone nome="seguir" tam={22} />
          </button>
        ))}
      </section>

      <button className="botao botao--chope botao--grande" onClick={() => setEditando('novo')}>
        <Icone nome="mais" /> Cadastrar alguém
      </button>
      <button className="botao" onClick={() => void convidar()}>
        <Icone nome="zap" /> Convidar pelo link
      </button>

      <Folha aberta={editando != null} aoFechar={() => setEditando(null)} titulo={editando === 'novo' ? 'Nova pessoa' : 'Editar'}>
        {editando != null && (
          <FormMembro
            key={editando === 'novo' ? 'novo' : editando.id}
            slug={slug}
            membro={editando === 'novo' ? null : editando}
            aoTerminar={() => {
              setEditando(null);
              void cliente.invalidateQueries({ queryKey: chaves.grupo(slug) });
            }}
          />
        )}
      </Folha>
    </main>
  );
}

export function FormMembro({ slug, membro, aoTerminar }: { slug: string; membro: Membro | null; aoTerminar: () => void }) {
  const [nome, setNome] = useState(membro?.nome ?? '');
  const [telefone, setTelefone] = useState(membro?.telefoneExibicao ?? '');
  const [chavePix, setChavePix] = useState(membro?.chavePixExibicao ?? '');
  const [nomePix, setNomePix] = useState(membro?.nomePix ?? '');
  const [email, setEmail] = useState(membro?.email ?? '');
  const [emoji, setEmoji] = useState(membro?.emoji ?? '');
  const avisos = useAvisos();
  // Pessoa nova começa pelo número: se ela já existe no sistema, os dados vêm prontos.
  const [etapa, setEtapa] = useState<'numero' | 'dados'>(membro ? 'dados' : 'numero');
  const [achou, setAchou] = useState<string | null>(null);
  const [procurando, setProcurando] = useState(false);

  const procurar = async (numero = telefone) => {
    setProcurando(true);
    try {
      const r = await api<{ pessoa: { nome: string; emoji: string | null; chavePix: string | null; nomePix: string | null } | null }>(
        'GET',
        `/api/conta/numero/${encodeURIComponent(numero)}`,
      );
      if (r.pessoa) {
        setNome(r.pessoa.nome);
        setEmoji(r.pessoa.emoji ?? '');
        setChavePix(r.pessoa.chavePix ?? '');
        setNomePix(r.pessoa.nomePix ?? '');
        setAchou(r.pessoa.nome);
      } else setAchou(null);
      setEtapa('dados');
    } catch (e) {
      avisos.erro(e);
    } finally {
      setProcurando(false);
    }
  };

  const salvar = async () => {
    const corpo = { nome, telefone: telefone || null, chavePix: chavePix || null, nomePix: nomePix || null, email: email || null, emoji: emoji || null };
    try {
      if (membro) await api('PATCH', `/api/grupos/${slug}/membros/${membro.id}`, { slug, corpo });
      else await api('POST', `/api/grupos/${slug}/membros`, { slug, corpo });
      avisos.mostrar(membro ? 'Salvo!' : `${nome.split(' ')[0]} tá no grupo!`);
      aoTerminar();
    } catch (e) {
      avisos.erro(e);
    }
  };

  const remover = async () => {
    if (!membro || !window.confirm(`Tirar ${membro.nome} do grupo?`)) return;
    try {
      await api('DELETE', `/api/grupos/${slug}/membros/${membro.id}`, { slug });
      aoTerminar();
    } catch (e) {
      avisos.erro(e);
    }
  };

  if (etapa === 'numero') {
    return (
      <div className="coluna">
        <label className="campo">
          <span>WhatsApp da pessoa</span>
          <input
            className="entrada"
            inputMode="tel"
            placeholder="(16) 99123-4567"
            value={telefone}
            autoFocus
            onChange={(e) => setTelefone(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && telefone.replace(/\D/g, '').length >= 10 && void procurar()}
          />
        </label>
        <BotaoContatos
          aoEscolher={(c) => {
            setTelefone(c.telefone);
            if (c.nome) setNome(c.nome);
            void procurar(c.telefone);
          }}
        />
        <button className="botao botao--chope botao--grande" onClick={() => void procurar()} disabled={procurando || telefone.replace(/\D/g, '').length < 10}>
          {procurando ? 'Procurando…' : 'Continuar'} <Icone nome="seguir" />
        </button>
        <button className="botao botao--texto" onClick={() => setEtapa('dados')}>
          a pessoa não tem WhatsApp
        </button>
      </div>
    );
  }

  return (
    <div className="coluna">
      {!membro && (
        <p className="mini" style={{ margin: 0 }}>
          {achou ? `Achei: ${achou} já está na Saideira. Os dados vieram prontos.` : telefone ? 'Número novo por aqui. Qual o nome?' : 'Sem WhatsApp: só o nome já serve.'}
        </p>
      )}
      <div className="linha" style={{ alignItems: 'end' }}>
        <label className="campo" style={{ width: 76 }}>
          <span>Emoji</span>
          <input className="entrada" value={emoji} maxLength={4} onChange={(e) => setEmoji(e.target.value)} placeholder=":)" style={{ textAlign: 'center' }} />
        </label>
        <label className="campo" style={{ flex: 1 }}>
          <span>Nome</span>
          <input className="entrada" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus={!membro && !achou} />
        </label>
      </div>
      <label className="campo">
        <span>WhatsApp</span>
        <input className="entrada" inputMode="tel" placeholder="(16) 99123-4567" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
      </label>
      {membro && (
        <BotaoContatos
          aoEscolher={(c) => {
            setTelefone(c.telefone);
            if (c.nome && !nome.trim()) setNome(c.nome);
          }}
        />
      )}
      <label className="campo">
        <span>Chave Pix (pra quando ele pagar a conta)</span>
        <input className="entrada" placeholder="CPF, celular, e-mail ou aleatória" value={chavePix} onChange={(e) => setChavePix(e.target.value)} />
      </label>
      <label className="campo">
        <span>Nome do titular do Pix (opcional)</span>
        <input className="entrada" value={nomePix} onChange={(e) => setNomePix(e.target.value)} />
      </label>
      <label className="campo">
        <span>E-mail (opcional, vai no Pix do Mercado Pago)</span>
        <input className="entrada" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <button className="botao botao--chope botao--grande" onClick={() => void salvar()} disabled={!nome.trim()}>
        Salvar
      </button>
      {membro && (
        <button className="botao botao--perigo" onClick={() => void remover()}>
          Tirar do grupo
        </button>
      )}
    </div>
  );
}
