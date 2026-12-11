import { Hono } from 'hono';
import { stream } from 'hono/streaming';
import { z } from 'zod';
import { lerCorpo, membroObrigatorio, type Ambiente } from '../ambiente';
import { gastarUsoIa } from '../dominio/allowlist';
import { roleDoGrupo } from '../dominio/carregar';
import { exigirAberto } from '../dominio/roles';
import type { ImagemComanda } from '../servicos/ia';
import { EsquemaImagem, iaObrigatoria, lerComandaNoRole } from './comanda';
import { lerCardapioAoVivo, temCardapio } from './pedido';

/**
 * Um botão de foto só: a IA olha e diz se é a comanda (vira a conta) ou o
 * cardápio (vira o pedido da mesa). Gasta UM uso de IA do visitante.
 * Montada em /api/grupos/:slug/roles/:roleId. Resposta ao vivo (NDJSON):
 *   { etapa: 'recebido', fotos } → { etapa: 'vendo' } → { etapa: 'tipo', tipo }
 *   cardápio: { etapa: 'lendo' } → { etapa: 'item', item }… → { etapa: 'pronto', tipo: 'cardapio', novos, total, estado }
 *   comanda:  { etapa: 'lendo' } → { etapa: 'pronto', tipo: 'comanda', role }
 *   ou { etapa: 'erro', mensagem }
 */
export const rotasFotos = new Hono<Ambiente>();

rotasFotos.post('/fotos', async (c) => {
  const { db } = c.get('deps');
  const ia = iaObrigatoria(c.get('deps').ia);
  membroObrigatorio(c);
  const role = await roleDoGrupo(db, c.get('grupo').id, c.req.param('roleId')!);
  exigirAberto(role);
  const { imagens } = await lerCorpo(c, z.object({ imagens: z.array(EsquemaImagem).min(1).max(6) }));
  const fotos = imagens as ImagemComanda[];

  await gastarUsoIa(c);
  c.header('Content-Type', 'application/x-ndjson; charset=utf-8');
  c.header('Cache-Control', 'no-cache, no-transform');
  c.header('X-Accel-Buffering', 'no');
  return stream(c, async (s) => {
    const enviar = (evento: Record<string, unknown>) => s.write(`${JSON.stringify(evento)}\n`);
    await enviar({ etapa: 'recebido', fotos: fotos.length });
    await enviar({ etapa: 'vendo' });
    let tipo;
    try {
      tipo = await ia.classificarFoto(fotos);
    } catch (erro) {
      await enviar({ etapa: 'erro', mensagem: erro instanceof Error ? erro.message : 'Não deu pra ver a foto agora.' });
      return;
    }
    await enviar({ etapa: 'tipo', tipo });

    if (tipo === 'outro') {
      await enviar({ etapa: 'erro', mensagem: 'Não parece comanda nem cardápio. Tenta uma foto mais de perto, com luz.' });
      return;
    }
    if (tipo === 'cardapio') {
      await lerCardapioAoVivo(c, ia, role.id, fotos, await temCardapio(db, role.id), enviar);
      return;
    }
    await enviar({ etapa: 'lendo' });
    try {
      const resultado = await lerComandaNoRole(c, ia, role, fotos.slice(0, 4));
      await enviar({ etapa: 'pronto', tipo: 'comanda', role: resultado });
    } catch (erro) {
      await enviar({ etapa: 'erro', mensagem: erro instanceof Error ? erro.message : 'Não deu pra ler a comanda agora.' });
    }
  });
});
