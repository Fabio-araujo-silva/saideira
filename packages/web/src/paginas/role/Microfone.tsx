import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../api/cliente';
import { chaves } from '../../api/consultas';
import type { RoleCompleto } from '../../api/tipos';
import { useAvisos } from '../../componentes/Avisos';
import { Icone } from '../../componentes/Icone';
import { useGravacao } from '../../util/gravacao';
import { useDitado } from '../../util/voz';

type Etapa = 'parado' | 'ouvindo' | 'transcrevendo' | 'distribuindo' | 'pronto' | 'erro';

interface Estado {
  etapa: Etapa;
  /** O que a ElevenLabs (ou o navegador) entendeu. */
  ouvido: string;
  /** Duração do áudio enviado. */
  segundosAudio: number | null;
  /** Resultado: quantos itens o Claude anotou. */
  anotados: number;
  /** O que foi feito, em uma frase (outros usos do microfone). */
  resumo: string;
  mensagem: string;
}

const PARADO: Estado = { etapa: 'parado', ouvido: '', segundosAudio: null, anotados: 0, resumo: '', mensagem: '' };

/**
 * Outro uso do microfone (ex.: montar ou corrigir o cardápio): manda a
 * frase pra IA e diz quantas mudanças fez. As etapas na tela são as mesmas.
 */
export interface AcaoVoz {
  enviar: (frase: string) => Promise<{ feitos: number; resumo?: string; duvida?: string }>;
  legenda: string;
  /** Dica enquanto grava. */
  dica: string;
  placeholder: string;
  /** "corrigindo o cardápio (Claude)…" */
  fazendo: string;
}

/**
 * O microfone: toca, fala "a pizza foi minha e da Ana, o chopp foi de todo
 * mundo", toca de novo. Quem ouve é a ElevenLabs (quando o servidor tem a
 * chave; senão o ditado do navegador) e quem entende é o Claude, que
 * distribui; dá pra desfazer. Cada etapa aparece num quadro acima da barra:
 * gravando (com o volume ao vivo), transcrevendo, o que foi ouvido,
 * distribuindo e quantos itens foram anotados.
 */
export function Microfone({
  slug,
  roleId,
  aoAntes,
  compacto = false,
  transcricao = false,
  acao,
}: {
  slug: string;
  roleId: string;
  aoAntes: () => Promise<void>;
  compacto?: boolean;
  /** O servidor transcreve com a ElevenLabs. */
  transcricao?: boolean;
  /** Sem isso, a frase distribui os itens da comanda (o uso de sempre). */
  acao?: AcaoVoz;
}) {
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [escrevendo, setEscrevendo] = useState(false);
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState<Estado>(PARADO);
  const fechar = useRef<number>(0);

  const mudar = useCallback((parcial: Partial<Estado>) => setEstado((e) => ({ ...e, ...parcial })), []);
  const fecharDepois = useCallback((ms: number) => {
    window.clearTimeout(fechar.current);
    fechar.current = window.setTimeout(() => setEstado(PARADO), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(fechar.current), []);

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
      window.clearTimeout(fechar.current);
      mudar({ etapa: 'distribuindo', ouvido: frase.trim(), mensagem: '' });
      if (acao) {
        try {
          await aoAntes();
          const r = await acao.enviar(frase.trim());
          if (r.feitos > 0) {
            mudar({ etapa: 'pronto', anotados: r.feitos, resumo: r.resumo ?? '' });
            setTexto('');
            setEscrevendo(false);
            fecharDepois(7000);
          } else {
            mudar({ etapa: 'erro', mensagem: r.duvida ?? 'Entendi a frase, mas não achei o que mudar. Fala o nome do item e o que fazer com ele.' });
            fecharDepois(9000);
          }
        } catch (e) {
          mudar({ etapa: 'erro', mensagem: e instanceof Error ? e.message : 'Não deu agora. Tenta de novo?' });
          fecharDepois(9000);
        }
        return;
      }
      try {
        await aoAntes();
        const r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/ia/atribuir`, { slug, corpo: { texto: frase } });
        cliente.setQueryData(chaves.role(slug, roleId), r);
        const n = r.ia?.atribuicoes.length ?? 0;
        if (n > 0) {
          const antes = r.ia?.desfazer ?? [];
          mudar({ etapa: 'pronto', anotados: n });
          avisos.mostrar(`Anotei ${n} ${n === 1 ? 'item' : 'itens'}.`, { acao: antes.length ? { rotulo: 'Desfazer', fazer: () => void desfazer(antes) } : undefined });
          setTexto('');
          setEscrevendo(false);
          fecharDepois(6000);
        } else {
          mudar({ etapa: 'erro', mensagem: r.ia?.duvidas[0] ?? 'Entendi a frase, mas não achei de quem é cada item. Fala o nome do item e de quem foi.' });
          fecharDepois(9000);
        }
      } catch (e) {
        mudar({ etapa: 'erro', mensagem: e instanceof Error ? e.message : 'Não deu pra distribuir agora.' });
        fecharDepois(9000);
      }
    },
    [slug, roleId, cliente, avisos, aoAntes, desfazer, mudar, fecharDepois, acao],
  );

  const ditado = useDitado((falado) => void mandar(falado));

  const transcrever = useCallback(
    async (audio: { base64: string; tipoMidia: string; segundos: number }) => {
      mudar({ etapa: 'transcrevendo', segundosAudio: audio.segundos, ouvido: '', mensagem: '' });
      try {
        const r = await api<{ texto: string }>('POST', `/api/grupos/${slug}/roles/${roleId}/ia/transcrever`, {
          slug,
          corpo: { base64: audio.base64, tipoMidia: audio.tipoMidia },
        });
        if (!r.texto) {
          mudar({ etapa: 'erro', mensagem: 'O áudio chegou, mas não tinha fala. Fala mais perto do celular.' });
          fecharDepois(8000);
          return;
        }
        await mandar(r.texto);
      } catch (e) {
        mudar({ etapa: 'erro', mensagem: e instanceof Error ? e.message : 'Não consegui transcrever agora.' });
        fecharDepois(9000);
      }
    },
    [slug, roleId, mandar, mudar, fecharDepois],
  );
  const gravacao = useGravacao(
    (audio) => void transcrever(audio),
    (msg) => {
      mudar({ etapa: 'erro', mensagem: msg });
      fecharDepois(6000);
    },
  );
  const usarGravacao = transcricao && gravacao.disponivel;
  const ouvindo = usarGravacao ? gravacao.ouvindo : ditado.ouvindo;
  const ocupado = estado.etapa === 'transcrevendo' || estado.etapa === 'distribuindo';
  const semMicrofone = !usarGravacao && !ditado.disponivel;

  // gravando: o quadro abre na hora
  useEffect(() => {
    if (ouvindo) {
      window.clearTimeout(fechar.current);
      setEstado({ ...PARADO, etapa: 'ouvindo' });
    }
  }, [ouvindo]);

  const tocar = () => {
    if (ocupado) return;
    if (usarGravacao) {
      if (gravacao.ouvindo) gravacao.parar();
      else void gravacao.comecar();
      return;
    }
    if (semMicrofone) {
      setEscrevendo((v) => !v);
      return;
    }
    if (ditado.ouvindo) ditado.parar();
    else ditado.comecar();
  };

  const legenda =
    estado.etapa === 'ouvindo'
      ? 'toca de novo quando acabar'
      : estado.etapa === 'transcrevendo'
        ? 'transcrevendo…'
        : estado.etapa === 'distribuindo'
          ? acao
            ? 'pensando…'
            : 'distribuindo…'
          : (acao?.legenda ?? 'fala quem pediu o quê');

  return (
    <div className={`microfone-area ${compacto ? 'microfone-area--compacto' : ''}`}>
      {escrevendo && (
        <input
          className="entrada"
          autoFocus
          placeholder={acao?.placeholder ?? 'a pizza foi minha e da Ana…'}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void mandar(texto)}
          disabled={ocupado}
        />
      )}
      <button
        className={`microfone-grande ${ouvindo ? 'ouvindo' : ''} ${ocupado ? 'pensando' : ''}`}
        aria-pressed={ouvindo}
        aria-label={ouvindo ? 'Parar e mandar' : (acao?.legenda ?? 'Falar quem pediu o quê')}
        onClick={tocar}
        style={ouvindo && usarGravacao ? { boxShadow: `0 0 0 ${4 + gravacao.nivel * 18}px rgba(240, 138, 122, ${0.18 + gravacao.nivel * 0.3})` } : undefined}
      >
        <Icone nome="microfone" tam={compacto ? 28 : 34} />
      </button>
      {!compacto && <span className="microfone-legenda">{escrevendo && semMicrofone ? 'escreve e dá enter' : legenda}</span>}

      {estado.etapa !== 'parado' &&
        createPortal(
          <QuadroMicrofone
            estado={estado}
            compacto={compacto}
            aoVivo={usarGravacao ? { nivel: gravacao.nivel, segundos: gravacao.segundos, limite: gravacao.limiteSegundos, silencio: gravacao.silencio } : null}
            parcial={!usarGravacao ? ditado.parcial : ''}
            quemOuve={usarGravacao ? 'ElevenLabs' : 'navegador'}
            acao={acao}
            aoFechar={() => !ouvindo && !ocupado && setEstado(PARADO)}
            aoParar={ouvindo ? tocar : undefined}
          />,
          document.body,
        )}
    </div>
  );
}

const BARRAS = [0.55, 0.8, 1, 0.7, 0.95, 0.6, 0.85, 0.5, 0.75];

/** O quadro acima da barra: cada etapa do microfone, ao vivo. */
function QuadroMicrofone({
  estado,
  compacto,
  aoVivo,
  parcial,
  quemOuve,
  aoFechar,
  aoParar,
  acao,
}: {
  estado: Estado;
  compacto: boolean;
  aoVivo: { nivel: number; segundos: number; limite: number; silencio: boolean } | null;
  parcial: string;
  quemOuve: string;
  aoFechar: () => void;
  aoParar?: () => void;
  acao?: AcaoVoz;
}) {
  const { etapa } = estado;
  const passo = (feito: boolean, agora: boolean, texto: string) => (
    <li className={`mic-passo ${feito ? 'mic-passo--feito' : ''} ${agora ? 'mic-passo--agora' : ''}`}>
      <span className="mic-passo__marca">{feito ? '✓' : agora ? '' : '·'}</span>
      {texto}
    </li>
  );
  const gravado = etapa !== 'ouvindo';
  const transcrito = etapa === 'distribuindo' || etapa === 'pronto' || (etapa === 'erro' && estado.ouvido !== '');
  const distribuido = etapa === 'pronto';
  const relogio = (s: number) => `0:${String(s).padStart(2, '0')}`;

  return (
    <div className={`mic-quadro ${compacto ? 'mic-quadro--alto' : ''} mic-quadro--${etapa}`} role="status" aria-live="polite" onClick={aoFechar}>
      {etapa === 'ouvindo' && (
        <>
          <div className="mic-quadro__topo">
            <span className="mic-gravando">● gravando</span>
            {aoVivo && (
              <span className="dinheiro">
                {relogio(aoVivo.segundos)} <span className="mini">/ {relogio(aoVivo.limite)}</span>
              </span>
            )}
          </div>
          {aoVivo ? (
            <>
              <div className="mic-ondas" aria-hidden>
                {BARRAS.map((peso, i) => (
                  <span key={i} style={{ height: `${10 + Math.min(1, aoVivo.nivel * peso * 1.3) * 54}px` }} />
                ))}
              </div>
              <div className="mic-limite">
                <span style={{ width: `${Math.min(100, (aoVivo.segundos / aoVivo.limite) * 100)}%` }} />
              </div>
              <p className={`mic-dica ${aoVivo.silencio ? 'mic-dica--alerta' : ''}`}>
                {aoVivo.silencio ? 'Não tô ouvindo nada… fala mais perto do celular.' : (acao?.dica ?? 'Tô ouvindo! Fala quem pediu o quê.')}
              </p>
            </>
          ) : (
            <p className="mic-fala">{parcial ? `“${parcial}”` : 'pode falar…'}</p>
          )}
          {aoParar && (
            <button
              className="botao botao--chope"
              onClick={(e) => {
                e.stopPropagation();
                aoParar();
              }}
            >
              Pronto, pode mandar
            </button>
          )}
        </>
      )}

      {etapa !== 'ouvindo' && (
        <>
          <ol className="mic-passos">
            {passo(gravado, false, estado.segundosAudio != null ? `áudio de ${String(estado.segundosAudio).replace('.', ',')} s enviado` : 'frase recebida')}
            {passo(transcrito, etapa === 'transcrevendo', etapa === 'transcrevendo' ? `transcrevendo (${quemOuve})…` : `transcrito (${quemOuve})`)}
            {passo(
              distribuido,
              etapa === 'distribuindo',
              etapa === 'pronto'
                ? acao
                  ? estado.resumo || `${estado.anotados} ${estado.anotados === 1 ? 'mudança' : 'mudanças'}`
                  : `anotei ${estado.anotados} ${estado.anotados === 1 ? 'item' : 'itens'}`
                : (acao?.fazendo ?? 'distribuindo os itens (Claude)…'),
            )}
          </ol>
          {estado.ouvido && (
            <div className="mic-ouvi">
              <span className="mini">ouvi:</span>
              <p className="mic-fala">“{estado.ouvido}”</p>
            </div>
          )}
          {etapa === 'erro' && <p className="mic-dica mic-dica--alerta">{estado.mensagem}</p>}
          {(etapa === 'pronto' || etapa === 'erro') && <span className="mini">toca aqui pra fechar</span>}
        </>
      )}
    </div>
  );
}
