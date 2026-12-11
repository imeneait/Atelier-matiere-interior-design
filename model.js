function selectRegion(pixels, w, h, start, threshold) {
  // Étape 2 : sélection par propagation (flood fill) à partir du pixel de départ.
  const mask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  const s = 4 * start;
  const r0 = pixels[s], g0 = pixels[s + 1], b0 = pixels[s + 2];
  const limit = threshold * threshold;

  mask[start] = 1;
  queue[tail++] = start;

  // Teste un voisin : on compare toujours à la couleur du pixel de départ.
  function visit(n) {
    if (mask[n]) return;
    const k = 4 * n;
    const dr = pixels[k] - r0, dg = pixels[k + 1] - g0, db = pixels[k + 2] - b0;
    if (dr * dr + dg * dg + db * db <= limit) {
      mask[n] = 1;
      queue[tail++] = n;
    }
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) visit(p - 1);       // gauche
    if (x < w - 1) visit(p + 1);   // droite
    if (y > 0) visit(p - w);       // haut
    if (y < h - 1) visit(p + w);   // bas
  }
  return mask;
}

function composite(source, candidate, mask) {
  // Étape 3 : copie de la source, RGB du candidat là où mask vaut 1, alpha conservé.
  const out = new Uint8ClampedArray(source);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      const k = 4 * i;
      out[k] = candidate[k];
      out[k + 1] = candidate[k + 1];
      out[k + 2] = candidate[k + 2];
    }
  }
  return out;
}

function overlap(predicted, expected) {
  // Étape 4 : IoU = intersection / union (deux masques vides valent 1).
  let inter = 0, union = 0;
  const n = Math.max(predicted.length, expected.length);
  for (let i = 0; i < n; i++) {
    const a = predicted[i] ? 1 : 0, b = expected[i] ? 1 : 0;
    inter += a & b;
    union += a | b;
  }
  return union === 0 ? 1 : inter / union;
}