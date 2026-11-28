import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import type { Ambiente } from '../ambiente';
import { cobrancas, envios, grupos, membros } from '../db/schema';
import { rotuloTipoChave } from '../dominio/apresentar';
import { naoEncontrado } from '../erros';

/**
 * Página pessoal (/p/<token>) que vai no WhatsApp: sem PIN, só com o token
 * aleatório. Mostra apenas o que é da pessoa: a parte dela, o valor e como
 * pagar — nada do resto do grupo.
 */
export const rotasPublicas = new Hono<Ambiente>();

rotasPublicas.get('/api/p/:token', async (c) => {
  const { db, agora } = c.get('deps');
  const [envio] = await db.select().from(envios).where(eq(envios.tokenPublico, c.req.param('token'))).limit(1);
  if (!envio) throw naoEncontrado('Link');
  if (!envio.vistoEm) await db.update(envios).set({ vistoEm: agora() }).where(eq(envios.id, envio.id));

  const [[pessoa], [grupo]] = await Promise.all([
    db.select({ nome: membros.nome }).from(membros).where(eq(membros.id, envio.membroId)).limit(1),
    db.select({ nome: grupos.nome }).from(grupos).where(eq(grupos.id, envio.grupoId)).limit(1),
  ]);

  let cobranca = null;
  if (envio.cobrancaId) {
    let [cob] = await db.select().from(cobrancas).where(eq(cobrancas.id, envio.cobrancaId)).limit(1);
    // Se foi substituída, mostra a cobrança que vale agora (segue a corrente).
    for (let i = 0; cob && cob.status === 'substituida' && cob.substituidaPor && i < 10; i++) {
      [cob] = await db.select().from(cobrancas).where(eq(cobrancas.id, cob.substituidaPor)).limit(1);
    }
    if (cob) {
      const [credor] = await db.select().from(membros).where(eq(membros.id, cob.credorId)).limit(1);
      cobranca = {
        status: cob.status,
        substituida: cob.id !== envio.cobrancaId,
        valorCentavos: cob.valorCentavos,
        pagoCentavos: cob.pagoCentavos,
        metodo: cob.metodo,
        composicao: cob.composicao,
        pixCopiaECola: cob.status === 'pendente' ? cob.pixCopiaECola : null,
        pixQrBase64: cob.status === 'pendente' ? cob.pixQrBase64 : null,
        linkPagamento: cob.status === 'pendente' ? cob.mpTicketUrl : null,
        expiraEm: cob.expiraEm?.toISOString() ?? null,
        pagaEm: cob.pagaEm?.toISOString() ?? null,
        recebedor: credor
          ? {
              nome: credor.nomePix ?? credor.nome,
              chavePix: cob.metodo === 'chave' ? credor.chavePix : null,
              tipoChave: cob.metodo === 'chave' ? rotuloTipoChave(credor.tipoChavePix) : null,
            }
          : null,
      };
    }
  }

  return c.json({
    tipo: envio.tipo,
    nome: pessoa?.nome ?? '',
    grupo: grupo?.nome ?? '',
    detalhe: envio.detalhe,
    cobranca,
    criadoEm: envio.criadoEm.toISOString(),
  });
});
