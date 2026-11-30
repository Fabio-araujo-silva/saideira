import { createBrowserRouter } from 'react-router';
import { AdminPatrao } from './paginas/AdminPatrao';
import { Config } from './paginas/Config';
import { ContaConvidado } from './paginas/ContaConvidado';
import { NovoRoleRapido } from './paginas/NovoRoleRapido';
import { Enviar } from './paginas/Enviar';
import { Eu } from './paginas/Eu';
import { Fechar } from './paginas/Fechar';
import { Galera } from './paginas/Galera';
import { GrupoInicio } from './paginas/GrupoInicio';
import { GrupoLayout } from './paginas/GrupoLayout';
import { Inicio } from './paginas/Inicio';
import { NovoRole } from './paginas/NovoRole';
import { PaginaPublica } from './paginas/PaginaPublica';
import { PortaoConta } from './paginas/PortaoConta';
import { RoleTela } from './paginas/role/RoleTela';
import { Roles } from './paginas/Roles';
import { Saldos } from './paginas/Saldos';
import { Pedido } from './paginas/pedido/Pedido';

export const roteador = createBrowserRouter([
  // abertos: a página do Pix de quem recebe e o painel do patrão
  { path: '/p/:token', element: <PaginaPublica /> },
  { path: '/administracaopatrao', element: <AdminPatrao /> },
  // o resto pede o número antes (beta fechado)
  {
    element: <PortaoConta />,
    children: [
      { path: '/', element: <Inicio /> },
      { path: '/novo', element: <NovoRoleRapido /> },
      { path: '/c/:codigo', element: <ContaConvidado /> },
      {
        path: '/g/:slug',
        element: <GrupoLayout />,
        children: [
          { index: true, element: <GrupoInicio /> },
          { path: 'roles', element: <Roles /> },
          { path: 'novo-role', element: <NovoRole /> },
          { path: 'r/:roleId', element: <RoleTela /> },
          { path: 'r/:roleId/pedido', element: <Pedido /> },
          { path: 'r/:roleId/fechar', element: <Fechar /> },
          { path: 'r/:roleId/enviar', element: <Enviar /> },
          { path: 'saldos', element: <Saldos /> },
          { path: 'galera', element: <Galera /> },
          { path: 'eu', element: <Eu /> },
          { path: 'config', element: <Config /> },
        ],
      },
      { path: '*', element: <Inicio /> },
    ],
  },
]);
