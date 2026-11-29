import { ErroApi } from '../erros';

/** Áudio do microfone → texto. Injetado para os testes trocarem por um falso. */
export interface ServicoTranscricao {
  transcrever(audio: Buffer, tipoMidia: string): Promise<string>;
}

const URL_STT = 'https://api.elevenlabs.io/v1/speech-to-text';

/** Extensão que a ElevenLabs entende a partir do tipo do MediaRecorder. */
function extensao(tipoMidia: string): string {
  const t = tipoMidia.split(';')[0]!.trim();
  if (t.includes('webm')) return 'webm';
  if (t.includes('ogg')) return 'ogg';
  if (t.includes('mp4') || t.includes('m4a') || t.includes('aac')) return 'm4a';
  if (t.includes('mpeg') || t.includes('mp3')) return 'mp3';
  if (t.includes('wav')) return 'wav';
  return 'webm';
}

/**
 * Transcrição pela ElevenLabs (Scribe), em português. É quem ouve o "a pizza
 * foi minha e da Ana" no microfone; quem entende a frase continua sendo o Claude.
 */
export function criarServicoTranscricao(p: { apiKey: string; modelo: string; fetch?: typeof fetch }): ServicoTranscricao {
  const buscar = p.fetch ?? fetch;
  return {
    async transcrever(audio, tipoMidia) {
      const form = new FormData();
      form.append('model_id', p.modelo);
      form.append('language_code', 'por');
      form.append('tag_audio_events', 'false');
      form.append('file', new Blob([new Uint8Array(audio)], { type: tipoMidia.split(';')[0] }), `fala.${extensao(tipoMidia)}`);

      let r: Response;
      try {
        r = await buscar(URL_STT, { method: 'POST', headers: { 'xi-api-key': p.apiKey }, body: form, signal: AbortSignal.timeout(30_000) });
      } catch {
        throw new ErroApi(502, 'transcricao_falhou', 'Não consegui ouvir agora (sem conexão com a transcrição). Tenta de novo ou escreve.');
      }
      if (!r.ok) {
        const detalhe = await r.text().catch(() => '');
        console.warn(`ElevenLabs STT ${r.status}: ${detalhe.slice(0, 300)}`);
        if (r.status === 401) throw new ErroApi(503, 'transcricao_chave', 'A chave da ElevenLabs foi recusada. Confere a ELEVENLABS_API_KEY no .env.');
        throw new ErroApi(502, 'transcricao_falhou', 'Não consegui ouvir agora. Tenta de novo ou escreve.');
      }
      const corpo = (await r.json()) as { text?: string };
      return (corpo.text ?? '').trim();
    },
  };
}
