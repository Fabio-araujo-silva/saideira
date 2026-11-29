/**
 * Copia texto pra área de transferência em qualquer lugar.
 *
 * `navigator.clipboard` só existe em página segura (https ou localhost): aberto
 * pelo IP da rede (http://192.168…) ele nem aparece. Aí cai no jeito antigo,
 * um textarea escondido + `execCommand('copy')`, que funciona no celular.
 */
export async function copiarTexto(texto: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch {
      // segue pro jeito antigo
    }
  }
  return copiarNoJeitoAntigo(texto);
}

function copiarNoJeitoAntigo(texto: string): boolean {
  const campo = document.createElement('textarea');
  campo.value = texto;
  campo.setAttribute('readonly', '');
  // fora da tela, mas sem display:none (senão não dá pra selecionar)
  Object.assign(campo.style, { position: 'fixed', top: '0', left: '-9999px', opacity: '0', fontSize: '16px' });
  document.body.appendChild(campo);
  const foco = document.activeElement as HTMLElement | null;
  campo.focus();
  campo.select();
  campo.setSelectionRange(0, texto.length); // iOS
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  campo.remove();
  foco?.focus?.();
  return ok;
}
