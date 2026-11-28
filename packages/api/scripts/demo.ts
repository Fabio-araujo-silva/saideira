/**
 * Cria um grupo de demonstração com dados fictícios numa API rodando.
 * Uso: npx tsx scripts/demo.ts [http://localhost:8790]
 * Imprime o link do grupo e o PIN (1234).
 */
const base = (process.argv[2] ?? 'http://localhost:8790').replace(/\/$/, '');

async function chamar<T = any>(metodo: string, caminho: string, corpo?: unknown, token?: string): Promise<T> {
  const r = await fetch(`${base}${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const json = await r.json();
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${JSON.stringify(json)}`);
  return json as T;
}

const g = await chamar('POST', '/api/grupos', {
  nome: 'Quinta do Bar do Zé',
  pin: '1234',
  voce: { nome: 'Fabio', telefone: '16991230000', chavePix: 'fabio@exemplo.com' },
});
const { token } = g;
const slug: string = g.grupo.slug;
const ids: Record<string, string> = { Fabio: g.eu.id };
const galera: [string, string, string][] = [
  ['João Pedro', '16991230001', '🎸'],
  ['Maria Clara', '16991230002', '🌻'],
  ['Zé Carlos', '16991230003', ''],
  ['Ana Beatriz', '16991230004', '🍋'],
];
for (const [nome, telefone, emoji] of galera) {
  const m = await chamar('POST', `/api/grupos/${slug}/membros`, { nome, telefone, emoji: emoji || null }, token);
  ids[nome] = m.membro.id;
}

const role = await chamar('POST', `/api/grupos/${slug}/roles`, { local: 'Bar do Zé' }, token);
const rb = `/api/grupos/${slug}/roles/${role.role.id}`;
const itens = [
  { descricao: 'Chopp Brahma 300ml', quantidade: 8, valorUnitarioCentavos: 990 },
  { descricao: 'Porção de fritas com cheddar', totalCentavos: 4290 },
  { descricao: 'Isca de tilápia', totalCentavos: 5890 },
  { descricao: 'Caipirinha de limão', quantidade: 2, valorUnitarioCentavos: 2200 },
  { descricao: 'Coca-Cola lata', quantidade: 2, valorUnitarioCentavos: 700 },
  { descricao: 'Couvert artístico', quantidade: 5, valorUnitarioCentavos: 1500, tipo: 'couvert' },
];
for (const item of itens) await chamar('POST', `${rb}/itens`, item, token);

console.log(`Grupo: ${base.replace(':8790', ':5190')}/g/${slug}  (PIN 1234)`);
console.log(`Rolê:  ${base.replace(':8790', ':5190')}/g/${slug}/r/${role.role.id}`);
