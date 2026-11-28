/**
 * Reduz a foto da comanda no próprio celular antes de mandar: 1600 px no
 * lado maior e JPEG 0,85 bastam para a IA ler e cabem folgados no envio.
 */
export async function prepararFoto(arquivo: File, ladoMaximo = 1600): Promise<{ base64: string; tipoMidia: 'image/jpeg' }> {
  const bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }).catch(() => null);
  const fonte = bitmap ?? (await carregarImagem(arquivo));
  const largura = 'width' in fonte ? fonte.width : 0;
  const altura = 'height' in fonte ? fonte.height : 0;
  const escala = Math.min(1, ladoMaximo / Math.max(largura, altura));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(largura * escala);
  canvas.height = Math.round(altura * escala);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(fonte as CanvasImageSource, 0, 0, canvas.width, canvas.height);
  bitmap?.close();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  return { base64: dataUrl.slice(dataUrl.indexOf(',') + 1), tipoMidia: 'image/jpeg' };
}

function carregarImagem(arquivo: File): Promise<HTMLImageElement> {
  return new Promise((ok, falha) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => falha(new Error('Não consegui abrir essa imagem.'));
    img.src = URL.createObjectURL(arquivo);
  });
}
