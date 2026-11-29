import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { api } from '../../api/cliente';
import { chaves } from '../../api/consultas';
import type { RoleCompleto } from '../../api/tipos';
import { useAvisos } from '../../componentes/Avisos';
import { Icone } from '../../componentes/Icone';
import { useGravacao } from '../../util/gravacao';
import { useDitado } from '../../util/voz';

/**
 * O microfone: toca, fala "a pizza foi minha e da Ana, o chopp foi de todo
 * mundo", toca de novo. Quem ouve é a ElevenLabs (quando o servidor tem a
 * chave; senão o ditado do navegador) e quem entende é o Claude, que
 * distribui; dá pra desfazer. Sem microfone, vira uma caixinha pra escrever.
 */
export function Microfone({
  slug,
  roleId,
  aoAntes,
  compacto = false,
  transcricao = false,
}: {
  slug: string;
  roleId: string;
  aoAntes: () => Promise<void>;
  compacto?: boolean;
  /** O servidor transcreve com a ElevenLabs. */
  transcricao?: boolean;
}) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [pensando, setPensando] = useState(false);
  const [escrevendo, setEscrevendo] = useState(false);
  const [texto, setTexto] = useState('');
  const [transcrevendo, setTranscrevendo] = useState(false);
  const [ouvido, setOuvido] = useState('');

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
      try {
        await aoAntes();
        const r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/ia/atribuir`, { slug, corpo: { texto: frase } });
        cliente.setQueryData(chaves.role(slug, roleId), r);
        const n = r.ia?.atribuicoes.length ?? 0;
        if (n > 0) {
          const antes = r.ia?.desfazer ?? [];
          avisos.mostrar(`Anotei ${n} ${n === 1 ? 'item' : 'itens'}.`, { acao: antes.length ? { rotulo: 'Desfazer', fazer: () => void desfazer(antes) } : undefined });
          setTexto('');
          setEscrevendo(false);
        } else {
          avisos.mostrar(r.ia?.duvidas[0] ?? 'Não entendi. Fala o nome do item e de quem foi.', { tipo: 'erro', duracao: 6000 });
        }
      } catch (e) {
        avisos.erro(e);
      } finally {
        setPensando(false);
      }
    },
    [slug, roleId, cliente, avisos, aoAntes, desfazer],
  );

  const ditado = useDitado((falado) => void mandar(falado));

  const transcrever = useCallback(
    async (audio: { base64: string; tipoMidia: string }) => {
      setTranscrevendo(true);
      try {
        const r = await api<{ texto: string }>('POST', `/api/grupos/${slug}/roles/${roleId}/ia/transcrever`, { slug, corpo: audio });
        if (!r.texto) {
          avisos.mostrar('Não ouvi nada. Fala mais perto do celular.', { tipo: 'erro' });
          return;
        }
        setOuvido(r.texto);
        await mandar(r.texto);
      } catch (e) {
        avisos.erro(e);
      } finally {
        setTranscrevendo(false);
        setOuvido('');
      }
    },
    [slug, roleId, avisos, mandar],
  );
  const gravacao = useGravacao(
    (audio) => void transcrever(audio),
    (msg) => avisos.mostrar(msg, { tipo: 'erro' }),
  );
  const usarGravacao = transcricao && gravacao.disponivel;
  const ouvindo = usarGravacao ? gravacao.ouvindo : ditado.ouvindo;
  const ocupado = pensando || transcrevendo;

  const tocar = () => {
    if (ocupado) return;
    if (usarGravacao) {
      if (gravacao.ouvindo) gravacao.parar();
      else void gravacao.comecar();
      return;
    }
    if (!ditado.disponivel) {
      setEscrevendo((v) => !v);
      return;
    }
    if (ditado.ouvindo) ditado.parar();
    else ditado.comecar();
  };

  const legenda = transcrevendo
    ? 'ouvindo o que você disse…'
    : pensando
      ? ouvido
        ? `“${ouvido}”`
        : 'entendendo…'
      : ouvindo
        ? usarGravacao
          ? 'pode falar… toca de novo quando acabar'
          : ditado.parcial || 'pode falar…'
        : 'fala quem pediu o quê';
  const semMicrofone = !usarGravacao && !ditado.disponivel;

  return (
    <div className={`microfone-area ${compacto ? 'microfone-area--compacto' : ''}`}>
      {escrevendo && (
        <input
          className="entrada"
          autoFocus
          placeholder="a pizza foi minha e da Ana…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void mandar(texto)}
          disabled={pensando}
        />
      )}
      <button
        className={`microfone-grande ${ouvindo ? 'ouvindo' : ''} ${ocupado ? 'pensando' : ''}`}
        aria-pressed={ouvindo}
        aria-label={ouvindo ? 'Parar e mandar' : 'Falar quem pediu o quê'}
        onClick={tocar}
      >
        <Icone nome="microfone" tam={34} />
      </button>
      {!compacto && <span className="microfone-legenda">{escrevendo && semMicrofone ? 'escreve e dá enter' : legenda}</span>}
    </div>
  );
}
