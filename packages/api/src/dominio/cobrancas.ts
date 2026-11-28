import { gerarBrCode, type InstrucaoPagamento } from '@saideira/nucleo';
import { and, eq, ne } from 'drizzle-orm';
import type { Dependencias, Grupo, Membro } from '../ambiente';
import type { Executor } from '../db/cliente';
import { cobrancas, lancamentos, type MeioPagamento } from '../db/schema';
import { ErroApi } from '../erros';
import { rotuloTipoChave } from './apresentar';
import type { Cobranca } from './carregar';
import { tokenMercadoPago } from './contaMp';

/** Quanto tempo um Pix do Mercado Pago vale antes de precisar reemitir. */
export const VALIDADE_PIX_MS = 7 * 86_400_000;

/** Como a pessoa paga esta cobrança (vai na mensagem e na página pública). */
export function instrucaoDaCobranca(c: Cobranca, credor: Membro, linkPagina: string | null): InstrucaoPagamento {
  if (c.metodo === 'mercadopago' && c.pixCopiaECola) {
    return { tipo: 'mercadopago', linkPagamento: c.mpTicketUrl ?? linkPagina ?? '', copiaECola: c.pixCopiaECola };
  }
  if (credor.chavePix) {
    return {
      tipo: 'chave',
      chaveExibicao: credor.chavePix,
      tipoChave: rotuloTipoChave(credor.tipoChavePix),
      nomeRecebedor: credor.nomePix ?? credor.nome,
      copiaECola: c.pixCopiaECola,
    };
  }
  return { tipo: 'nenhuma' };
}

/** Pix copia-e-cola estático com a chave do credor e o valor exato. */
export function brCodeDaChave(c: Pick<Cobranca, 'id' | 'valorCentavos'>, credor: Membro, grupo: Grupo, cidadePadrao: string, descricao: string): string | null {
  if (!credor.chavePix) return null;
  return gerarBrCode({
    chave: credor.chavePix,
    nome: credor.nomePix ?? credor.nome,
    cidade: grupo.config.cidade ?? cidadePadrao,
    valorCentavos: c.valorCentavos,
    txid: `SAIDEIRA${c.id.replace(/-/g, '').slice(0, 16)}`,
    descricao,
  });
}

/**
 * Gera o Pix no Mercado Pago, na conta do credor. Se ele não conectou ou o
 * MP falhar, cai para a chave Pix (copia-e-cola estático) — a cobrança não
 * pode deixar de sair por causa disso. Devolve um aviso quando cai.
 */
export async function emitirPix(
  deps: Dependencias,
  c: Cobranca,
  ctx: { credor: Membro; devedor: Membro; grupo: Grupo; descricao: string },
): Promise<{ cobranca: Cobranca; aviso: string | null }> {
  const { db, config, mp, agora } = deps;
  let aviso: string | null = null;

  if (c.metodo === 'mercadopago') {
    const token = await tokenMercadoPago(deps, ctx.credor.id);
    if (token) {
      try {
        const pix = await mp.criarPix({
          accessToken: token,
          valorCentavos: c.valorCentavos,
          descricao: ctx.descricao,
          idempotencia: c.idempotencia,
          referenciaExterna: c.id,
          urlNotificacao: config.urlPublica.startsWith('https://') ? `${config.urlPublica}/api/mp/webhook` : null,
          expiraEm: new Date(agora().getTime() + VALIDADE_PIX_MS),
          pagador: {
            email: ctx.devedor.email ?? `saideira+${ctx.devedor.id.slice(0, 8)}@example.com`,
            nome: ctx.devedor.nome,
          },
        });
        const [atualizada] = await db
          .update(cobrancas)
          .set({ mpPaymentId: pix.id, mpTicketUrl: pix.linkPagamento, pixCopiaECola: pix.copiaECola, pixQrBase64: pix.qrBase64, expiraEm: pix.expiraEm })
          .where(eq(cobrancas.id, c.id))
          .returning();
        return { cobranca: atualizada!, aviso: null };
      } catch (erro) {
        aviso = `Mercado Pago falhou para ${ctx.devedor.nome} (${erro instanceof ErroApi ? erro.message : 'erro'}); mandei com a chave Pix.`;
      }
    } else {
      aviso = `${ctx.credor.nome} não conectou o Mercado Pago; a cobrança de ${ctx.devedor.nome} foi com a chave Pix.`;
    }
  }

  const copia = brCodeDaChave(c, ctx.credor, ctx.grupo, config.cidadePadrao, ctx.descricao);
  const [atualizada] = await db
    .update(cobrancas)
    .set({ metodo: 'chave', pixCopiaECola: copia })
    .where(eq(cobrancas.id, c.id))
    .returning();
  if (!copia) aviso = `${ctx.credor.nome} não tem chave Pix cadastrada: a mensagem de ${ctx.devedor.nome} saiu sem dados de pagamento.`;
  return { cobranca: atualizada!, aviso };
}

/** Cancela o Pix no Mercado Pago (melhor esforço: se falhar, só registra). */
export async function cancelarPixNoMercadoPago(deps: Dependencias, c: Cobranca) {
  if (!c.mpPaymentId) return;
  try {
    const token = await tokenMercadoPago(deps, c.credorId);
    if (token) await deps.mp.cancelarPagamento(token, c.mpPaymentId);
  } catch (erro) {
    console.warn('[saideira] não cancelou o Pix no Mercado Pago', c.id, erro);
  }
}

/**
 * Registra dinheiro que entrou numa cobrança. Regras:
 * - vira lançamento de pagamento no livro (devedor → credor);
 * - cobrança fica paga quando o pago alcança o valor (parcial fica pendente);
 * - se a cobrança já estava substituída/cancelada (pagaram um Pix antigo),
 *   o pagamento vale mesmo assim e as cobranças abertas do par ficam
 *   marcadas como desatualizadas, para reemitir com o valor certo.
 */
export async function registrarPagamentoDeCobranca(
  tx: Executor,
  p: { cobranca: Cobranca; valorCentavos: number; meio: MeioPagamento; membroId: string | null; momento: Date; descricao?: string },
) {
  const { cobranca: c } = p;
  if (p.valorCentavos <= 0) throw new ErroApi(400, 'valor_invalido', 'Valor do pagamento precisa ser positivo.');
  await tx.insert(lancamentos).values({
    grupoId: c.grupoId,
    tipo: 'pagamento',
    devedorId: c.devedorId,
    credorId: c.credorId,
    valorCentavos: p.valorCentavos,
    cobrancaId: c.id,
    meio: p.meio,
    descricao: p.descricao ?? null,
    criadoPor: p.membroId,
    criadoEm: p.momento,
  });
  const pago = c.pagoCentavos + p.valorCentavos;
  const estavaAberta = c.status === 'pendente';
  await tx
    .update(cobrancas)
    .set({
      pagoCentavos: pago,
      ...(pago >= c.valorCentavos ? { status: 'paga' as const, pagaEm: p.momento, encerradaEm: p.momento } : {}),
    })
    .where(eq(cobrancas.id, c.id));
  if (!estavaAberta) {
    await tx
      .update(cobrancas)
      .set({ desatualizada: true })
      .where(
        and(
          eq(cobrancas.grupoId, c.grupoId),
          eq(cobrancas.devedorId, c.devedorId),
          eq(cobrancas.credorId, c.credorId),
          eq(cobrancas.status, 'pendente'),
          ne(cobrancas.id, c.id),
        ),
      );
  }
}
