import '@fontsource/alfa-slab-one/400.css';
import '@fontsource-variable/inter';
import '@fontsource/caveat/500.css';
import './estilos/base.css';
import './estilos/vidro.css';
import './estilos/layout.css';
import './estilos/telas.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { clienteConsultas } from './api/consultas';
import { preferencias } from './api/sessoes';
import { ProvedorAvisos } from './componentes/Avisos';
import { Fundo } from './componentes/Fundo';
import { roteador } from './rotas';

document.documentElement.classList.toggle('leve', preferencias.modoLeve());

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
