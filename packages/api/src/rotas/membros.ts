import { saldosDirecionados, separarPar } from '@saideira/nucleo';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { lerCorpo, membroObrigatorio, type Ambiente } from '../ambiente';
import { membros } from '../db/schema';
import { apresentarMembro, corDoNome } from '../dominio/apresentar';
import { registrarAtividade } from '../dominio/atividades';
import { livroDoGrupo, membroDoGrupo, membrosComMercadoPago, membrosDoGrupo } from '../dominio/carregar';
import { liberarTelefone } from '../dominio/allowlist';
import { EsquemaDadosMembro, normalizarDadosMembro } from '../dominio/membros';
import { conflito } from '../erros';

/** A galera do grupo. Montadas em /api/grupos/:slug/membros. */
export const rotasMembros = new Hono<Ambiente>();

rotasMembros.post('/', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const corpo = await lerCorpo(c, EsquemaDadosMembro);
  const dados = normalizarDadosMembro(corpo);
  const lista = await membrosDoGrupo(db, grupo.id);
  // Já veio de outro grupo pra algum rolê? Agora entra na galera de vez.
  const soDoRole = dados.telefone ? lista.find((m) => m.soDoRole && m.telefone === dados.telefone) : undefined;
  if (soDoRole) {
    const [promovido] = await db.update(membros).set({ ...dados, nome: corpo.nome, soDoRole: false }).where(eq(membros.id, soDoRole.id)).returning();
    await registrarAtividade(db, { grupoId: grupo.id, membroId: eu.id, tipo: 'membro_criado', dados: { membroId: promovido!.id, nome: promovido!.nome } });
    return c.json({ membro: apresentarMembro(promovido!) }, 201);
  }
  const cores = lista.map((m) => m.cor);
  try {
    const [novo] = await db
      .insert(membros)
      .values({ grupoId: grupo.id, nome: corpo.nome, cor: corDoNome(corpo.nome, cores), criadoPor: eu.id, ...dados })
      .returning();
    await registrarAtividade(db, { grupoId: grupo.id, membroId: eu.id, tipo: 'membro_criado', dados: { membroId: novo!.id, nome: novo!.nome } });
    await liberarTelefone(db, novo!.telefone, { nome: novo!.nome, convidadoPor: c.get('conta')?.telefone });
    return c.json({ membro: apresentarMembro(novo!) }, 201);
  } catch (erro) {
    throw telefoneRepetido(erro);
  }
});

rotasMembros.patch('/:membroId', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const alvo = await membroDoGrupo(db, grupo.id, c.req.param('membroId'));
  const corpo = await lerCorpo(c, EsquemaDadosMembro.partial());
  const dados = normalizarDadosMembro(corpo);
  try {
    const [atualizado] = await db.update(membros).set(dados).where(eq(membros.id, alvo.id)).returning();
    await liberarTelefone(db, atualizado!.telefone, { nome: atualizado!.nome, convidadoPor: c.get('conta')?.telefone });
    await registrarAtividade(db, {
      grupoId: grupo.id,
      membroId: eu.id,
      tipo: 'membro_editado',
      dados: { membroId: alvo.id, campos: Object.keys(dados) },
    });
    const comMp = await membrosComMercadoPago(db, [alvo.id]);
    return c.json({ membro: apresentarMembro(atualizado!, comMp.has(alvo.id)) });
  } catch (erro) {
    throw telefoneRepetido(erro);
  }
});

/**
 * Tira alguém do grupo (sem apagar histórico). Não deixa se a pessoa ainda
 * deve ou tem a receber: senão o dinheiro some da vista de todo mundo.
 */
rotasMembros.delete('/:membroId', async (c) => {
  const { db, agora } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const alvo = await membroDoGrupo(db, grupo.id, c.req.param('membroId'));
  const saldos = saldosDirecionados(await livroDoGrupo(db, grupo.id));
  const pendente = [...saldos].some(([k, v]) => {
    const { devedorId, credorId } = separarPar(k);
    return v !== 0 && (devedorId === alvo.id || credorId === alvo.id);
  });
  if (pendente) {
    throw conflito('membro_com_saldo', `${alvo.nome} ainda tem conta em aberto no grupo. Acerta primeiro (ou perdoa) e depois remove.`);
  }
  await db.update(membros).set({ ativo: false, removidoEm: agora() }).where(eq(membros.id, alvo.id));
  await registrarAtividade(db, { grupoId: grupo.id, membroId: eu.id, tipo: 'membro_removido', dados: { membroId: alvo.id, nome: alvo.nome } });
  return c.json({ ok: true });
});

function telefoneRepetido(erro: unknown): unknown {
  const texto = String((erro as { cause?: unknown })?.cause ?? erro);
  if (texto.includes('membros_grupo_telefone_uq')) {
    return conflito('telefone_repetido', 'Já tem alguém no grupo com esse WhatsApp.');
  }
  return erro;
}
