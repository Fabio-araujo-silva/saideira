import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { api } from '../../api/cliente';
import { chaves } from '../../api/consultas';
import type { RoleCompleto } from '../../api/tipos';
import { useAvisos } from '../../componentes/Avisos';
import { useDitado } from '../../util/voz';

/**
 * O garçom: fala ou escreve "a pizza foi minha e da Ana, o chopp foi
 * geral" e ele distribui. Também sugere pelo histórico de cada um.
 * Tudo com "desfazer".
 */
export function Garcom({ slug, roleId, aoAntes }: { slug: string; roleId: string; aoAntes: () => Promise<void> }) {
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const [duvidas, setDuvidas] = useState<string[]>([]);
  const cliente = useQueryClient();
  const avisos = useAvisos();

  const desfazer = useCallback(
    async (lista: { itemId: string; porcoes: unknown[] }[]) => {
      const r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/atribuir`, { slug, corpo: { operacoes: lista } });
      cliente.setQueryData(chaves.role(slug, roleId), r);
    },
    [slug, roleId, cliente],
  );

  const mandar = useCallback(
    async (frase: string) => {
      if (!frase.trim()) return;
      setPensando(true);
      setDuvidas([]);
      try {
        await aoAntes();
        const r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/ia/atribuir`, { slug, corpo: { texto: frase } });
        cliente.setQueryData(chaves.role(slug, roleId), r);
        const n = r.ia?.atribuicoes.length ?? 0;
        setDuvidas(r.ia?.duvidas ?? []);
        if (n > 0) {
          setTexto('');
          const antes = r.ia?.desfazer ?? [];
          avisos.mostrar(`Anotei ${n} ${n === 1 ? 'item' : 'itens'}.`, { acao: antes.length ? { rotulo: 'Desfazer', fazer: () => void desfazer(antes) } : undefined });
        } else if (!r.ia?.duvidas.length) {
          avisos.mostrar('Não entendi de qual item você falou. Tenta com o nome do item?', { tipo: 'erro' });
        }
      } catch (e) {
        avisos.erro(e);
      } finally {
        setPensando(false);
      }
    },
    [slug, roleId, cliente, avisos, aoAntes, desfazer],
  );

  const sugerir = async () => {
    setPensando(true);
    try {
      await aoAntes();
      const r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/ia/sugerir`, { slug, corpo: {} });
      cliente.setQueryData(chaves.role(slug, roleId), r);
      if (r.ia?.semHistorico) avisos.mostrar('Ainda não conheço a galera. Depois de uns rolês eu começo a sugerir.');
      else avisos.mostrar(r.ia?.atribuicoes.length ? `Sugeri ${r.ia.atribuicoes.length} itens (tracejados). Toque pra confirmar ou mudar.` : 'Nada que eu tenha certeza.');
    } catch (e) {
      avisos.erro(e);
    } finally {
      setPensando(false);
    }
  };

  const ditado = useDitado((falado) => {
    setTexto(falado);
    void mandar(falado);
  });

  return (
    <section className="lousa garcom">
      <div className="linha linha--entre">
        <span className="giz">🧑‍🍳 Fala pro garçom quem pediu o quê</span>
      </div>
      <div className="linha" style={{ gap: 8 }}>
        <input
          className="entrada"
          placeholder={ditado.ouvindo ? ditado.parcial || 'ouvindo…' : 'a pizza foi minha e da Ana…'}
          value={ditado.ouvindo ? ditado.parcial : texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void mandar(texto)}
          disabled={pensando}
        />
        {ditado.disponivel && (
          <button
            className="botao botao--icone microfone"
            aria-pressed={ditado.ouvindo}
            aria-label={ditado.ouvindo ? 'Parar de ouvir' : 'Falar'}
            onClick={() => (ditado.ouvindo ? ditado.parar() : ditado.comecar())}
            disabled={pensando}
          >
            🎙️
          </button>
        )}
        <button className="botao botao--icone" aria-label="Mandar" onClick={() => void mandar(texto)} disabled={pensando || !texto.trim()}>
          ➤
        </button>
      </div>
      {duvidas.length > 0 && (
        <div className="giz" style={{ fontSize: '1.1rem', color: '#ffd98a' }}>
          {duvidas.map((d, i) => (
            <div key={i}>🤔 {d}</div>
          ))}
        </div>
      )}
      <button className="botao botao--pequeno" onClick={() => void sugerir()} disabled={pensando} style={{ justifySelf: 'start' }}>
        {pensando ? 'Pensando…' : '💡 Adivinha pelo histórico'}
      </button>
    </section>
  );
}
