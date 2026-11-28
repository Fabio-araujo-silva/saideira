import { and, eq, gt } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { lerCorpo, membroObrigatorio, type Ambiente } from '../ambiente';
import { cobrancas, contasMercadoPago, estadosOauth, eventosMercadoPago, lancamentos } from '../db/schema';
import { registrarAtividade } from '../dominio/atividades';
import { registrarPagamentoDeCobranca } from '../dominio/cobrancas';
import { salvarContaMercadoPago, tokenMercadoPago } from '../dominio/contaMp';
import { ErroApi, invalido } from '../erros';
import { gerarToken } from '../seguranca/tokens';
import { gerarPkce, STATUS_ENCERRADO_SEM_PAGAR, STATUS_PAGO } from '../servicos/mercadopago';

/** Conectar a conta de quem recebe. Montadas em /api/grupos/:slug/mp. */
export const rotasMercadoPagoGrupo = new Hono<Ambiente>();
/** Retorno do OAuth e webhook — sem sessão, em /api/mp. */
export const rotasMercadoPagoPublicas = new Hono<Ambiente>();

const VALIDADE_ESTADO_MS = 15 * 60_000;

rotasMercadoPagoGrupo.get('/conectar', async (c) => {
  const { db, mp, config } = c.get('deps');
  const eu = membroObrigatorio(c);
  if (!mp.oauthDisponivel) throw new ErroApi(503, 'mp_sem_oauth', 'Conexão automática com o Mercado Pago não está configurada neste servidor. Use o token manual.');
  const estado = gerarToken(24);
  const { verificador, desafio } = gerarPkce();
  await db.insert(estadosOauth).values({ estado, membroId: eu.id, verificador, voltarPara: `/g/${c.get('grupo').slug}/eu` });
  return c.json({ url: mp.urlAutorizacao({ estado, desafio, redirectUri: `${config.urlPublica}/api/mp/retorno` }) });
});

/** Para quem não tem OAuth configurado: cola o Access Token de produção. */
rotasMercadoPagoGrupo.post('/token', async (c) => {
  const deps = c.get('deps');
  const eu = membroObrigatorio(c);
  const { accessToken } = await lerCorpo(c, z.object({ accessToken: z.string().trim().min(20).max(300) }));
  if (!/^(APP_USR|TEST)-/.test(accessToken)) throw invalido('Esse não parece um Access Token do Mercado Pago (começa com APP_USR-).');
  await salvarContaMercadoPago(deps, eu.id, { accessToken, refreshToken: null, expiraEm: null, userId: null, origem: 'manual' });
  await registrarAtividade(deps.db, { grupoId: c.get('grupo').id, membroId: eu.id, tipo: 'mp_conectado', dados: { origem: 'manual' } });
  return c.json({ ok: true });
});

rotasMercadoPagoGrupo.delete('/', async (c) => {
  const { db } = c.get('deps');
  const eu = membroObrigatorio(c);
  await db.delete(contasMercadoPago).where(eq(contasMercadoPago.membroId, eu.id));
  await registrarAtividade(db, { grupoId: c.get('grupo').id, membroId: eu.id, tipo: 'mp_desconectado' });
  return c.json({ ok: true });
});

rotasMercadoPagoPublicas.get('/api/mp/retorno', async (c) => {
  const deps = c.get('deps');
  const { db, mp, config, agora } = deps;
  const codigo = c.req.query('code');
  const estado = c.req.query('state');
  if (!codigo || !estado) return c.redirect(`${config.urlPublica}/?mp=erro`);
  const [linha] = await db
    .select()
    .from(estadosOauth)
    .where(and(eq(estadosOauth.estado, estado), gt(estadosOauth.criadoEm, new Date(agora().getTime() - VALIDADE_ESTADO_MS))))
    .limit(1);
  if (!linha) return c.redirect(`${config.urlPublica}/?mp=expirou`);
  await db.delete(estadosOauth).where(eq(estadosOauth.estado, estado));
  try {
    const tokens = await mp.trocarCodigo({ codigo, verificador: linha.verificador, redirectUri: `${config.urlPublica}/api/mp/retorno` });
    await salvarContaMercadoPago(deps, linha.membroId, { ...tokens, origem: 'oauth' });
  } catch (erro) {
    console.error('[saideira] OAuth do Mercado Pago falhou', erro);
    return c.redirect(`${config.urlPublica}${linha.voltarPara ?? '/'}?mp=erro`);
  }
  return c.redirect(`${config.urlPublica}${linha.voltarPara ?? '/'}?mp=ok`);
});

/**
 * Webhook do Mercado Pago. Responde 200 rápido sempre que entendeu o aviso
 * (senão o MP fica reenviando); o pagamento é conferido na API do MP, nunca
 * confiando no corpo do aviso.
 */
rotasMercadoPagoPublicas.post('/api/mp/webhook', async (c) => {
  const deps = c.get('deps');
  const { db, mp, agora } = deps;
  let corpo: Record<string, any> = {};
  try {
    corpo = await c.req.json();
  } catch {
    /* MP às vezes manda só query string */
  }
  const tipo = String(corpo.type ?? c.req.query('type') ?? c.req.query('topic') ?? '');
  const dataId = String(corpo.data?.id ?? c.req.query('data.id') ?? c.req.query('id') ?? '');
  const assinatura = dataId ? mp.assinaturaValida({ xSignature: c.req.header('x-signature') ?? null, xRequestId: c.req.header('x-request-id') ?? null, dataId }) : false;
  const [evento] = await db
    .insert(eventosMercadoPago)
    .values({ tipo, dataId, corpo, assinaturaOk: assinatura !== false })
    .returning({ id: eventosMercadoPago.id });

  if (assinatura === false) return c.json({ ok: false, motivo: 'assinatura' }, 401);
  if (tipo !== 'payment' || !dataId) return c.json({ ok: true, ignorado: true });

  try {
    const [cob] = await db.select().from(cobrancas).where(eq(cobrancas.mpPaymentId, dataId)).limit(1);
    if (!cob) {
      await db.update(eventosMercadoPago).set({ erro: 'cobranca_desconhecida', processadoEm: agora() }).where(eq(eventosMercadoPago.id, evento!.id));
      return c.json({ ok: true, ignorado: true });
    }
    const token = await tokenMercadoPago(deps, cob.credorId);
    if (!token) throw new Error('credor sem token');
    const pag = await mp.consultarPagamento(token, dataId);
    if (STATUS_PAGO.has(pag.status)) {
      await db.transaction(async (tx) => {
        // Idempotência: o mesmo pagamento do MP só entra uma vez no livro.
        const [ja] = await tx
          .select({ id: lancamentos.id })
          .from(lancamentos)
          .where(and(eq(lancamentos.cobrancaId, cob.id), eq(lancamentos.meio, 'pix_mp')))
          .limit(1);
        if (ja) return;
        const [atual] = await tx.select().from(cobrancas).where(eq(cobrancas.id, cob.id)).for('update');
        await registrarPagamentoDeCobranca(tx, { cobranca: atual!, valorCentavos: pag.valorCentavos, meio: 'pix_mp', membroId: null, momento: pag.aprovadoEm ?? agora() });
        await registrarAtividade(tx, { grupoId: cob.grupoId, membroId: null, tipo: 'pagamento_registrado', dados: { cobrancaId: cob.id, valor: pag.valorCentavos, meio: 'pix_mp' } });
      });
    } else if (STATUS_ENCERRADO_SEM_PAGAR.has(pag.status) && cob.status === 'pendente' && pag.status === 'expired') {
      await db.update(cobrancas).set({ status: 'expirada', encerradaEm: agora() }).where(eq(cobrancas.id, cob.id));
    }
    await db.update(eventosMercadoPago).set({ processadoEm: agora() }).where(eq(eventosMercadoPago.id, evento!.id));
  } catch (erro) {
    await db
      .update(eventosMercadoPago)
      .set({ erro: erro instanceof Error ? erro.message : String(erro) })
      .where(eq(eventosMercadoPago.id, evento!.id));
    // 500 faz o Mercado Pago tentar de novo mais tarde.
    return c.json({ ok: false }, 500);
  }
  return c.json({ ok: true });
});
