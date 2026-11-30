import { formatarTelefone, normalizarChavePix, type TipoChavePix } from '@saideira/nucleo';
import type { Grupo, Membro } from '../ambiente';

/** Como um membro aparece para quem está no grupo. */
export function apresentarMembro(m: Membro, comMercadoPago = false) {
  return {
    id: m.id,
    nome: m.nome,
    emoji: m.emoji,
    cor: m.cor,
    telefone: m.telefone,
    telefoneExibicao: m.telefone ? formatarTelefone(m.telefone) : null,
    chavePix: m.chavePix,
    tipoChavePix: m.tipoChavePix,
    chavePixExibicao: m.chavePix ? (normalizarChavePix(m.chavePix, (m.tipoChavePix as TipoChavePix) ?? undefined)?.exibicao ?? m.chavePix) : null,
    nomePix: m.nomePix,
    email: m.email,
    ativo: m.ativo,
    soDoRole: m.soDoRole,
    mercadoPagoConectado: comMercadoPago,
  };
}

export function apresentarGrupo(g: Grupo) {
  return { id: g.id, slug: g.slug, nome: g.nome, config: g.config, criadoEm: g.criadoEm.toISOString() };
}

/** Matiz de avatar estável e bem espalhada a partir de um texto. */
export function corDoNome(nome: string, ocupadas: number[] = []): number {
  let h = 0;
  for (const ch of nome) h = (h * 31 + ch.codePointAt(0)!) % 360;
  // afasta de cores já usadas no grupo para os avatares não se confundirem
  for (let tentativa = 0; tentativa < 12; tentativa++) {
    if (ocupadas.every((o) => Math.min(Math.abs(o - h), 360 - Math.abs(o - h)) >= 25)) break;
    h = (h + 137) % 360;
  }
  return h;
}

export function rotuloTipoChave(tipo: string | null): string {
  switch (tipo) {
    case 'cpf':
      return 'CPF';
    case 'cnpj':
      return 'CNPJ';
    case 'email':
      return 'e-mail';
    case 'telefone':
      return 'celular';
    case 'aleatoria':
      return 'aleatória';
    default:
      return 'Pix';
  }
}
