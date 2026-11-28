/**
 * Normaliza um telefone brasileiro para o formato do WhatsApp (só dígitos,
 * com DDI 55): "(16) 99123-4567" → "5516991234567".
 * Aceita números estrangeiros se vierem com "+" e DDI.
 */
export function normalizarWhatsapp(entrada: string | null | undefined): string | null {
  if (!entrada) return null;
  const bruto = entrada.trim();
  const digitos = bruto.replace(/\D/g, '').replace(/^0+/, '');
  if (bruto.startsWith('+') && !digitos.startsWith('55')) {
    return digitos.length >= 8 && digitos.length <= 15 ? digitos : null;
  }
  let nacional = digitos.startsWith('55') && digitos.length >= 12 ? digitos.slice(2) : digitos;
  // operadora no começo ("0 15 16 99123-4567") — descarta o código
  if (nacional.length === 13) nacional = nacional.slice(2);
  if (nacional.length === 10) {
    // celular antigo sem o 9: o WhatsApp aceita, mas se o número começa com
    // 6-9 é celular e ganha o 9 na frente
    const ddd = nacional.slice(0, 2);
    const resto = nacional.slice(2);
    if (/^[6-9]/.test(resto)) nacional = `${ddd}9${resto}`;
  }
  if (nacional.length !== 11 && nacional.length !== 10) return null;
  if (!/^[1-9]{2}/.test(nacional)) return null;
  return `55${nacional}`;
}

/** "5516991234567" → "(16) 99123-4567". */
export function formatarTelefone(whatsapp: string): string {
  const d = whatsapp.startsWith('55') ? whatsapp.slice(2) : whatsapp;
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `+${whatsapp}`;
}

/**
 * Link que abre a conversa privada já com a mensagem escrita.
 * Sem telefone, abre o seletor de contatos do WhatsApp.
 */
export function linkWhatsapp(telefone: string | null, texto: string): string {
  const query = `text=${encodeURIComponent(texto)}`;
  return telefone ? `https://wa.me/${telefone}?${query}` : `https://wa.me/?${query}`;
}
