import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useParams } from 'react-router';
import { useGrupo } from '../api/consultas';
import { sessoes } from '../api/sessoes';
import { Carregando } from '../componentes/Controles';
import { Icone } from '../componentes/Icone';
import { EntrarGrupo } from './EntrarGrupo';
import { QuemSouEu } from './QuemSouEu';

/**
 * Portão do grupo: sem token pede o PIN; sem "quem sou eu" pergunta; aí
 * mostra as telas com as abas de baixo.
 */
export function GrupoLayout() {
  const { slug = '' } = useParams();
  const [temSessao, setTemSessao] = useState(() => Boolean(sessoes.de(slug)));
  const cliente = useQueryClient();

  useEffect(() => {
    const saiu = (e: Event) => {
      if ((e as CustomEvent).detail === slug) {
        setTemSessao(false);
        cliente.removeQueries();
      }
    };
    window.addEventListener('saideira:saiu', saiu);
    return () => window.removeEventListener('saideira:saiu', saiu);
  }, [slug, cliente]);

  if (!temSessao) return <EntrarGrupo slug={slug} aoEntrar={() => setTemSessao(true)} />;
  return <GrupoComSessao slug={slug} />;
}

function GrupoComSessao({ slug }: { slug: string }) {
  const grupo = useGrupo(slug);
  const local = useLocation();

  useEffect(() => {
    if (grupo.data) sessoes.atualizar(slug, { nomeGrupo: grupo.data.grupo.nome, membroId: grupo.data.eu?.id ?? null });
  }, [grupo.data, slug]);

  if (grupo.isLoading) return <Carregando />;
  if (!grupo.data) return <Carregando texto="Não consegui abrir o grupo." />;
  if (!grupo.data.eu) return <QuemSouEu slug={slug} />;

  // No rolê aberto a barra de ação ocupa o lugar das abas.
  const semAbas = /\/r\/[^/]+(\/(fechar|enviar|pedido))?$/.test(local.pathname) || local.pathname.endsWith('/novo-role');

  return (
    <>
      <Outlet />
      {!semAbas && (
        <nav className="abas" aria-label="Seções">
          <NavLink to={`/g/${slug}`} end>
            <Icone nome="caneca" />
            Início
          </NavLink>
          <NavLink to={`/g/${slug}/roles`}>
            <Icone nome="comanda" />
            Rolês
          </NavLink>
          <NavLink to={`/g/${slug}/saldos`}>
            <Icone nome="moedas" />
            Saldos
          </NavLink>
          <NavLink to={`/g/${slug}/galera`}>
            <Icone nome="galera" />
            Galera
          </NavLink>
        </nav>
      )}
    </>
  );
}
