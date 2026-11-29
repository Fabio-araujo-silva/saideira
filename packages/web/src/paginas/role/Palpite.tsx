import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/cliente';
import { chaves } from '../../api/consultas';
import type { RoleCompleto } from '../../api/tipos';
import { useAvisos } from '../../componentes/Avisos';
import { Icone } from '../../componentes/Icone';

/**
 * Palpite pelo histórico: a IA olha o que cada um costuma pedir e chuta
 * quem consumiu os itens sem dono. Os chutes ficam marcados como "palpite"
 * até alguém confirmar tocando no item.
 */
export function Palpite({ slug, roleId, aoAntes }: { slug: string; roleId: string; aoAntes: () => Promise<void> }) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [pensando, setPensando] = useState(false);

  const sugerir = async () => {
    setPensando(true);
    try {
      await aoAntes();
      const r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/ia/sugerir`, { slug, corpo: {} });
      cliente.setQueryData(chaves.role(slug, roleId), r);
      const n = r.ia?.atribuicoes.length ?? 0;
      if (r.ia?.semHistorico) avisos.mostrar('Ainda não conheço a galera. Depois de uns rolês fechados eu começo a chutar.');
      else if (n === 0) avisos.mostrar('Pelo histórico não deu pra ter certeza de nenhum item.');
      else avisos.mostrar(`Chutei ${n} ${n === 1 ? 'item' : 'itens'}. Toca neles pra confirmar.`);
    } catch (e) {
      avisos.erro(e);
    } finally {
      setPensando(false);
    }
  };

  return (
    <button className={`botao botao--icone palpite ${pensando ? 'pensando' : ''}`} onClick={() => void sugerir()} disabled={pensando} aria-label="Chutar pelo histórico de consumo" title="Chutar pelo histórico">
      <Icone nome="lampada" />
    </button>
  );
}
