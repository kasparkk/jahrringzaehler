// Finds the pith (centre) of a disc from a grayscale image, off the main thread so the page stays responsive.
// Ring boundaries are locally straight; their gradient points along the radius, so all
// gradient lines cross near the pith. Robust least-squares intersection.
// In:  { id, g: Float32Array (gray), w, h, est: [x, y] start guess, N }
// Out: { id, est: [x, y] } or { id, error }
function blur2(a, w, h, sigma){
  const r = Math.ceil(sigma * 3), k = []; let ks = 0;
  for (let i = -r; i <= r; i++){ const v = Math.exp(-i * i / (2 * sigma * sigma)); k.push(v); ks += v; }
  for (let i = 0; i < k.length; i++) k[i] /= ks;
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ let s = 0; for (let j = -r; j <= r; j++){ const xx = Math.min(w - 1, Math.max(0, x + j)); s += a[y * w + xx] * k[j + r]; } t[y * w + x] = s; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ let s = 0; for (let j = -r; j <= r; j++){ const yy = Math.min(h - 1, Math.max(0, y + j)); s += t[yy * w + x] * k[j + r]; } o[y * w + x] = s; }
  return o;
}
function pithFeatures(G){
  const { w, h } = G, g = blur2(G.g, w, h, 1);
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
  const P = (x, y) => g[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    gx[y * w + x] = (P(x + 1, y - 1) + 2 * P(x + 1, y) + P(x + 1, y + 1)) - (P(x - 1, y - 1) + 2 * P(x - 1, y) + P(x - 1, y + 1));
    gy[y * w + x] = (P(x - 1, y + 1) + 2 * P(x, y + 1) + P(x + 1, y + 1)) - (P(x - 1, y - 1) + 2 * P(x, y - 1) + P(x + 1, y - 1));
  }
  const xx = new Float32Array(w * h), yy = new Float32Array(w * h), xy = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++){ xx[i] = gx[i] * gx[i]; yy[i] = gy[i] * gy[i]; xy[i] = gx[i] * gy[i]; }
  const Jxx = blur2(xx, w, h, 3), Jyy = blur2(yy, w, h, 3), Jxy = blur2(xy, w, h, 3);
  const n = w * h, T = new Float32Array(n), Wt = new Float32Array(n);
  for (let i = 0; i < n; i++){
    const a = Jxx[i] - Jyy[i], b = 2 * Jxy[i], tr = Jxx[i] + Jyy[i] + 1e-6, lam = Math.sqrt(a * a + b * b);
    T[i] = 0.5 * Math.atan2(b, a); Wt[i] = (lam / tr) * Math.sqrt(tr);
  }
  const srt = Float32Array.from(Wt).sort(), q = srt[Math.floor(n * 0.7)];
  const F = { x: [], y: [], nx: [], ny: [], w: [] };
  for (let i = 0; i < n; i++) if (Wt[i] > q){ F.x.push(i % w); F.y.push((i / w) | 0); F.nx.push(-Math.sin(T[i])); F.ny.push(Math.cos(T[i])); F.w.push(Wt[i]); }
  return F;
}
function pithIterate(F, est, N){
  let win = 0.5 * N, sig = 0.1 * N, w0 = null;
  for (let it = 0; it < 25; it++){
    let a = 0, b = 0, c = 0, bx = 0, by = 0, ws = 0;
    for (let i = 0; i < F.x.length; i++){
      const dx = est[0] - F.x[i], dy = est[1] - F.y[i], r = Math.hypot(dx, dy);
      if (r >= win || r <= 2) continue;
      const nx = F.nx[i], ny = F.ny[i], d = nx * dx + ny * dy;
      const ww = F.w[i] * Math.exp(-(d / sig) * (d / sig)); if (!ww) continue;
      const pr = nx * F.x[i] + ny * F.y[i];
      a += ww * nx * nx; b += ww * nx * ny; c += ww * ny * ny; bx += ww * nx * pr; by += ww * ny * pr; ws += ww;
    }
    if (w0 === null) w0 = ws;
    if (ws < 0.02 * w0) break;
    a += 1e-6; c += 1e-6;
    const det = a * c - b * b; if (Math.abs(det) < 1e-12) break;
    est = [(c * bx - b * by) / det, (a * by - b * bx) / det];
    win = Math.max(0.25 * N, win * 0.85); sig = Math.max(0.01 * N, sig * 0.8);
  }
  return est;
}

self.onmessage = e => {
  const { id, g, w, h, est, N } = e.data;
  try { self.postMessage({ id, est: pithIterate(pithFeatures({ g, w, h }), est, N) }); }
  catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
