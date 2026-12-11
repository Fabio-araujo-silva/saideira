import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import type { Ambiente, Dependencias } from './ambiente';
import { corpoDoErro } from './erros';
import { exigirConta } from './middleware/conta';
import { exigirSessao } from './middleware/sessao';
import { rotasAdmin } from './rotas/admin';
import { rotasConta } from './rotas/conta';
import { rotasAcesso } from './rotas/acesso';
import { rotasGrupo } from './rotas/grupo';
import { rotasComanda } from './rotas/comanda';
import { rotasFotos } from './rotas/fotos';
import { rotasPedido } from './rotas/pedido';
import { rotasConvite } from './rotas/convite';
import { rotasDinheiro } from './rotas/dinheiro';
import { rotasFechamento } from './rotas/fechamento';
import { rotasItens } from './rotas/itens';
import { rotasMembros } from './rotas/membros';
import { rotasMercadoPagoGrupo, rotasMercadoPagoPublicas } from './rotas/mercadopago';
import { rotasPublicas } from './rotas/publico';
import { rotasRoles } from './rotas/roles';

/**
 * Monta a API com as dependências injetadas. Usado pelo servidor Node, pelo
 * handler serverless e pelos testes (com IA e Mercado Pago falsos).
 */
export function criarApp(deps: Dependencias) {
  const app = new Hono<Ambiente>();

  app.use('*', secureHeaders());
  // Fotos da comanda chegam em base64; o app reduz para ~1600 px antes.
  app.use('/api/*', bodyLimit({ maxSize: 12 * 1024 * 1024, onError: (c) => c.json({ erro: 'grande_demais', mensagem: 'Arquivo grande demais.' }, 413) }));
  app.use('*', async (c, next) => {
    c.set('deps', deps);
    await next();
  });

  app.onError((erro, c) => {
    const { status, corpo } = corpoDoErro(erro);
    if (status >= 500) console.error('[saideira]', c.req.method, c.req.path, erro);
    return c.json(corpo, status);
  });
  app.notFound((c) => c.json({ erro: 'nao_encontrado', mensagem: 'Rota não encontrada.' }, 404));

  // beta fechado: toda a API pede um número da allowlist (menos o Pix público e o admin)
  app.use('/api/*', exigirConta);
  app.route('/', rotasConta);
  app.route('/', rotasAdmin);

  app.get('/api/saude', (c) => c.json({ ok: true, ia: deps.ia != null, mercadoPagoOauth: deps.mp.oauthDisponivel }));

  app.route('/', rotasAcesso);
  app.route('/', rotasPublicas);
  app.route('/', rotasConvite as never);
  app.route('/', rotasMercadoPagoPublicas);

  const grupo = new Hono<Ambiente>();
  grupo.use('*', exigirSessao);
  grupo.route('/', rotasGrupo);
  grupo.route('/membros', rotasMembros);
  grupo.route('/roles', rotasRoles);
  grupo.route('/roles/:roleId', rotasItens);
  grupo.route('/roles/:roleId', rotasComanda);
  grupo.route('/roles/:roleId', rotasPedido);
  grupo.route('/roles/:roleId', rotasFotos);
  grupo.route('/roles/:roleId', rotasFechamento);
  grupo.route('/', rotasDinheiro);
  grupo.route('/mp', rotasMercadoPagoGrupo);
  app.route('/api/grupos/:slug', grupo);

  return app;
}

export type App = ReturnType<typeof criarApp>;
