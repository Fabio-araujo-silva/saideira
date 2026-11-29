import '@fontsource/cabin-sketch/400.css';
import '@fontsource/cabin-sketch/700.css';
import '@fontsource/patrick-hand/400.css';
import './estilos/base.css';
import './estilos/giz.css';
import './estilos/layout.css';
import './estilos/telas.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { clienteConsultas } from './api/consultas';
import { ProvedorAvisos } from './componentes/Avisos';
import { Fundo } from './componentes/Fundo';
import { roteador } from './rotas';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <QueryClientProvider client={clienteConsultas}>
      <ProvedorAvisos>
        <Fundo />
        <RouterProvider router={roteador} />
      </ProvedorAvisos>
    </QueryClientProvider>
  </StrictMode>,
);
