export type TipoChavePix = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';

export interface ChavePix {
  tipo: TipoChavePix;
  /** Valor no formato que vai dentro do BR Code. */
  valor: string;
  /** Como mostrar para gente ("(11) 98765-4321", "123.456.789-09"). */
  exibicao: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Reconhece e normaliza uma chave Pix digitada de qualquer jeito.
 * Ambiguidade conhecida: 11 dígitos podem ser CPF ou celular sem DDI.
 * Resolvemos pelo dígito verificador do CPF; se não fechar e parecer
 * celular (9 na terceira posição), é telefone. `tipoPreferido` desempata.
 */
export function normalizarChavePix(entrada: string, tipoPreferido?: TipoChavePix): ChavePix | null {
  const bruto = entrada.trim();
  if (!bruto) return null;

  if (UUID.test(bruto)) {
    const valor = bruto.toLowerCase();
    return { tipo: 'aleatoria', valor, exibicao: valor };
  }
  if (EMAIL.test(bruto)) {
    const valor = bruto.toLowerCase();
    return { tipo: 'email', valor, exibicao: valor };
  }

  const comMais = bruto.startsWith('+');
  const digitos = bruto.replace(/\D/g, '');

  if (comMais || tipoPreferido === 'telefone') {
    const tel = normalizarTelefoneChave(digitos);
    if (tel) return tel;
  }
  if (digitos.length === 14 && cnpjValido(digitos)) {
    return { tipo: 'cnpj', valor: digitos, exibicao: digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') };
  }
  if (digitos.length === 11 && tipoPreferido !== 'telefone' && cpfValido(digitos)) {
    return { tipo: 'cpf', valor: digitos, exibicao: digitos.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') };
  }
  return normalizarTelefoneChave(digitos);
}

function normalizarTelefoneChave(digitos: string): ChavePix | null {
  let d = digitos;
  if (d.length === 13 && d.startsWith('55')) d = d.slice(2);
  if (d.length === 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length !== 11 && d.length !== 10) return null;
  const ddd = d.slice(0, 2);
  const numero = d.slice(2);
  const exibicao = `(${ddd}) ${numero.length === 9 ? `${numero.slice(0, 5)}-${numero.slice(5)}` : `${numero.slice(0, 4)}-${numero.slice(4)}`}`;
  return { tipo: 'telefone', valor: `+55${d}`, exibicao };
}

export function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (base: string, pesoInicial: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return dv(cpf.slice(0, 9), 10) === Number(cpf[9]) && dv(cpf.slice(0, 10), 11) === Number(cpf[10]);
}

export function cnpjValido(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = [...base].reduce((s, c, i) => s + Number(c) * pesos[i]!, 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return dv(cnpj.slice(0, 12)) === Number(cnpj[12]) && dv(cnpj.slice(0, 13)) === Number(cnpj[13]);
}
