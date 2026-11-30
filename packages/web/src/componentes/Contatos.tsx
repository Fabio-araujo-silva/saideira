import { useAvisos } from './Avisos';
import { Icone } from './Icone';

/**
 * "Puxar dos contatos": abre a agenda do celular (Contact Picker API).
 * Só existe no Chrome do Android; no iPhone e no PC o botão nem aparece
 * e fica só o campo de digitar.
 */

interface ContatoEscolhido {
  name?: string[];
  tel?: string[];
}

interface AgendaDoNavegador {
  select(propriedades: ('name' | 'tel')[], opcoes?: { multiple?: boolean }): Promise<ContatoEscolhido[]>;
}

function agenda(): AgendaDoNavegador | null {
  const nav = navigator as Navigator & { contacts?: AgendaDoNavegador };
  return typeof window !== 'undefined' && 'ContactsManager' in window && nav.contacts ? nav.contacts : null;
}

export const temAgenda = () => agenda() != null;

/** "+55 (16) 99123-4567" → "16991234567"; tira o 55 e o 0 de operadora. */
export function telefoneDaAgenda(bruto: string): string {
  let d = bruto.replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length === 12 && d.startsWith('0')) d = d.slice(1);
  return d;
}

/** Entre vários números do contato, prefere o celular (DDD + 9 + 8 dígitos). */
function melhorTelefone(tels: string[]): string | null {
  const limpos = tels.map(telefoneDaAgenda).filter((t) => t.length >= 10);
  return limpos.find((t) => t.length === 11 && t[2] === '9') ?? limpos[0] ?? null;
}

export function BotaoContatos({ aoEscolher }: { aoEscolher: (c: { nome: string | null; telefone: string }) => void }) {
  const avisos = useAvisos();
  const a = agenda();
  if (!a) return null;
  const abrir = async () => {
    try {
      const [contato] = await a.select(['name', 'tel'], { multiple: false });
      if (!contato) return; // fechou sem escolher
      const telefone = melhorTelefone(contato.tel ?? []);
      if (!telefone) {
        avisos.mostrar('Esse contato não tem celular salvo.');
        return;
      }
      aoEscolher({ nome: contato.name?.[0]?.trim() || null, telefone });
    } catch {
      // Permissão negada ou agenda indisponível: segue digitando.
    }
  };
  return (
    <button type="button" className="botao botao--pequeno" onClick={() => void abrir()}>
      <Icone nome="agenda" tam={20} /> Puxar dos contatos
    </button>
  );
}
