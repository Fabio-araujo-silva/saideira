import { calcularDivisao, type Porcao, type ResultadoDivisao } from '@saideira/nucleo';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/cliente';
import { chaves } from '../../api/consultas';
import type { ItemApi, RoleCompleto } from '../../api/tipos';
import { useAvisos } from '../../componentes/Avisos';

const ESPERA_MS = 350;

/**
 * Atribuição otimista: cada toque muda as porções na hora (e recalcula a
 * divisão com o mesmo núcleo do servidor), e os toques são salvos em lote
 * depois de uma pausa curta. Se o salvamento falhar, volta ao que o
 * servidor tem e avisa.
 */
export function useAtribuicao(slug: string, roleId: string, dados: RoleCompleto | undefined) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [locais, setLocais] = useState<Map<string, Porcao[]>>(new Map());
  const pendentes = useRef<Map<string, Porcao[]>>(new Map());
  const timer = useRef<number>(0);
  const [salvando, setSalvando] = useState(false);

  const enviar = useCallback(async () => {
    if (pendentes.current.size === 0) return;
    const lote = new Map(pendentes.current);
    pendentes.current.clear();
    setSalvando(true);
    try {
      const r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/atribuir`, {
        slug,
        corpo: { operacoes: [...lote].map(([itemId, porcoes]) => ({ itemId, porcoes })) },
      });
      cliente.setQueryData(chaves.role(slug, roleId), r);
      // tira do "local" o que já foi confirmado (se ninguém mexeu de novo)
      setLocais((atual) => {
        const novo = new Map(atual);
        for (const [id, porcoes] of lote) if (novo.get(id) === porcoes && !pendentes.current.has(id)) novo.delete(id);
        return novo;
      });
    } catch (e) {
      avisos.erro(e);
      setLocais(new Map());
      void cliente.invalidateQueries({ queryKey: chaves.role(slug, roleId) });
    } finally {
      setSalvando(false);
    }
  }, [slug, roleId, cliente, avisos]);

  const aplicar = useCallback(
    (itemId: string, porcoes: Porcao[]) => {
      setLocais((m) => new Map(m).set(itemId, porcoes));
      pendentes.current.set(itemId, porcoes);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void enviar(), ESPERA_MS);
    },
    [enviar],
  );

  // Salva o que faltar ao sair da tela.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      void enviar();
    },
    [enviar],
  );

  const itens: ItemApi[] = useMemo(
    () => (dados?.itens ?? []).map((i) => (locais.has(i.id) ? { ...i, porcoes: locais.get(i.id)!, sugeridoPorIa: false } : i)),
    [dados?.itens, locais],
  );

  const participantes = useMemo(() => dados?.participantes.map((p) => p.membroId) ?? [], [dados?.participantes]);

  const divisao: ResultadoDivisao | null = useMemo(() => {
    if (!dados) return null;
    return calcularDivisao({
      participantes,
      itens: itens.map((i) => ({ id: i.id, descricao: i.descricao, quantidade: i.quantidade, totalCentavos: i.totalCentavos, tipo: i.tipo, incideServico: i.incideServico, porcoes: i.porcoes })),
      config: dados.role.configDivisao,
    });
  }, [dados, itens, participantes]);

  return { itens, participantes, divisao, aplicar, salvando: salvando || locais.size > 0, salvarAgora: enviar };
}
