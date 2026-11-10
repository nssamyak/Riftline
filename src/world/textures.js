// All textures are painted at runtime on canvases: no external assets.
import * as THREE from 'three';
import { RNG, fbm2, noise1 } from '../core/rng.js';

export const ROAD_TEX_LEN = 24; // meters of road per texture repeat

function cvs(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
function rgba(r, g, b, a) { return `rgba(${r | 0},${g | 0},${b | 0},${a})`; }

function speckle(ctx, w, h, n, base, spread, rng, size = 2, alpha = 0.5) {
  for (let i = 0; i < n; i++) {
    const v = base + rng.range(-spread, spread);
    ctx.fillStyle = rgba(v, v, v, alpha * rng.next());
    const s = rng.range(0.6, size);
    ctx.fillRect(rng.next() * w, rng.next() * h, s, s);
  }
}
function blotches(ctx, w, h, n, color, rng, rMin, rMax, aMax) {
  for (let i = 0; i < n; i++) {
    const x = rng.next() * w, y = rng.next() * h, r = rng.range(rMin, rMax);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color.replace('A', String(rng.range(0.2, 1) * aMax)));
    g.addColorStop(1, color.replace('A', '0'));
    ctx.fillStyle = g;
    for (let dy = -1; dy <= 1; dy++) { ctx.save(); ctx.translate(0, dy * h); ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore(); }
  }
}
function cracks(ctx, w, h, n, style, rng, width = 1.2) {
  ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    let x = rng.next() * w, y = rng.next() * h, a = rng.next() * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    const steps = rng.int(6, 22);
    for (let s = 0; s < steps; s++) {
      a += rng.range(-0.7, 0.7);
      x += Math.cos(a) * rng.range(4, 12); y += Math.sin(a) * rng.range(4, 12);
      ctx.lineTo(x, y);
      if (rng.chance(0.12)) { ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y); a += rng.sign() * 1.2; }
    }
    ctx.stroke();
  }
}
function dashedLine(ctx, u, w, h, color, lw, dash, gap, offset = 0) {
  ctx.fillStyle = color;
  for (let y = offset; y < h; y += dash + gap) ctx.fillRect(u * w - lw / 2, y, lw, dash);
}
function solidLine(ctx, u, w, h, color, lw) { ctx.fillStyle = color; ctx.fillRect(u * w - lw / 2, 0, lw, h); }

function finishTex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// ------------------------------------------------------------------ roads
export function makeRoadTextures(id, anisotropy = 8) {
  const W = 512, H = 512;
  const rng = new RNG(id.length * 977 + 13);
  const [c, ctx] = cvs(W, H);
  let em = null, rough = null;
  const px = 512 / 24; // px per meter along v
  switch (id) {
    case 'forest': {
      ctx.fillStyle = '#3b3e3a'; ctx.fillRect(0, 0, W, H);
      speckle(ctx, W, H, 9000, 70, 30, rng, 2.2, 0.55);
      blotches(ctx, W, H, 30, 'rgba(20,24,18,A)', rng, 20, 70, 0.35);
      blotches(ctx, W, H, 18, 'rgba(90,96,84,A)', rng, 15, 50, 0.18);
      cracks(ctx, W, H, 10, 'rgba(15,15,15,0.55)', rng);
      // moss edges
      for (const e of [0, 1]) {
        const g = ctx.createLinearGradient(e ? W : 0, 0, e ? W - 40 : 40, 0);
        g.addColorStop(0, 'rgba(60,92,40,0.85)'); g.addColorStop(1, 'rgba(60,92,40,0)');
        ctx.fillStyle = g; ctx.fillRect(e ? W - 40 : 0, 0, 40, H);
      }
      solidLine(ctx, 0.06, W, H, 'rgba(235,235,225,0.85)', 6);
      solidLine(ctx, 0.94, W, H, 'rgba(235,235,225,0.85)', 6);
      solidLine(ctx, 0.49, W, H, 'rgba(240,190,40,0.9)', 5);
      solidLine(ctx, 0.51, W, H, 'rgba(240,190,40,0.9)', 5);
      dashedLine(ctx, 0.27, W, H, 'rgba(235,235,225,0.75)', 5, 3 * px, 3 * px, 10);
      dashedLine(ctx, 0.73, W, H, 'rgba(235,235,225,0.75)', 5, 3 * px, 3 * px, 10);
      // fallen leaves
      for (let i = 0; i < 220; i++) {
        const cols = ['#c8762a', '#e0a83a', '#8a3a1a', '#6a8a2a', '#b8541f'];
        ctx.fillStyle = rng.pick(cols); ctx.globalAlpha = rng.range(0.5, 0.95);
        const x = rng.next() < 0.6 ? (rng.next() < 0.5 ? rng.range(0, 90) : rng.range(W - 90, W)) : rng.range(0, W);
        ctx.save(); ctx.translate(x, rng.next() * H); ctx.rotate(rng.next() * 6.28);
        ctx.beginPath(); ctx.ellipse(0, 0, rng.range(3, 6), rng.range(1.5, 3), 0, 0, 6.28); ctx.fill(); ctx.restore();
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'ghats': {
      ctx.fillStyle = '#2a2c2e'; ctx.fillRect(0, 0, W, H);
      speckle(ctx, W, H, 9000, 60, 25, rng, 2, 0.5);
      blotches(ctx, W, H, 25, 'rgba(70,70,68,A)', rng, 20, 60, 0.3);
      cracks(ctx, W, H, 8, 'rgba(10,10,10,0.6)', rng);
      solidLine(ctx, 0.05, W, H, 'rgba(240,240,240,0.9)', 7);
      solidLine(ctx, 0.95, W, H, 'rgba(240,240,240,0.9)', 7);
      dashedLine(ctx, 0.5, W, H, 'rgba(240,240,240,0.85)', 7, 3 * px, 4 * px, 0);
      // roughness: wet = smooth. Dry patches rougher, puddles mirror-like
      const [rc, rctx] = cvs(W, H);
      rctx.fillStyle = 'rgb(70,70,70)'; rctx.fillRect(0, 0, W, H);
      blotches(rctx, W, H, 30, 'rgba(150,150,150,A)', rng, 20, 70, 0.7);
      blotches(rctx, W, H, 14, 'rgba(8,8,8,A)', rng, 15, 45, 0.9);
      speckle(rctx, W, H, 4000, 110, 40, rng, 2, 0.5);
      rough = finishTex(rc, { srgb: false });
      break;
    }
    case 'desert': {
      ctx.fillStyle = '#6e5e50'; ctx.fillRect(0, 0, W, H);
      speckle(ctx, W, H, 8000, 110, 30, rng, 2, 0.45);
      cracks(ctx, W, H, 18, 'rgba(40,30,25,0.5)', rng);
      dashedLine(ctx, 0.5, W, H, 'rgba(230,220,200,0.55)', 6, 3 * px, 4 * px, 0);
      solidLine(ctx, 0.05, W, H, 'rgba(230,220,200,0.45)', 6);
      solidLine(ctx, 0.95, W, H, 'rgba(230,220,200,0.45)', 6);
      // the middle of the road is clean and grippy; sand only lies on the shoulders (see road.softEdge),
      // in tongues that lick a little way in. Real drifts across the road are separate patches.
      for (let i = 0; i < 34; i++) {
        const side = rng.next() < 0.5;
        const x = side ? rng.range(0, 34) : rng.range(W - 34, W), y = rng.next() * H;
        const rx = rng.range(26, 52), ry = rng.range(14, 46);
        for (const dy of [-H, 0, H]) {
          ctx.save(); ctx.translate(x, y + dy); ctx.rotate(rng.range(-0.25, 0.25)); ctx.scale(1, ry / rx);
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
          g.addColorStop(0, `rgba(222,162,98,${rng.range(0.45, 0.75)})`); g.addColorStop(0.6, 'rgba(222,162,98,0.25)'); g.addColorStop(1, 'rgba(222,162,98,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
      }
      for (const e of [0, 1]) {
        const g = ctx.createLinearGradient(e ? W : 0, 0, e ? W - 62 : 62, 0);
        g.addColorStop(0, 'rgba(228,168,100,1)'); g.addColorStop(0.62, 'rgba(228,168,100,0.92)'); g.addColorStop(1, 'rgba(228,168,100,0)');
        ctx.fillStyle = g; ctx.fillRect(e ? W - 62 : 0, 0, 62, H);
      }
      speckle(ctx, W, H, 3000, 200, 30, rng, 1.5, 0.3);
      break;
    }
    case 'snow': {
      ctx.fillStyle = '#d8e2f0'; ctx.fillRect(0, 0, W, H);
      speckle(ctx, W, H, 6000, 225, 25, rng, 2, 0.5);
      // packed tyre tracks reveal dark asphalt + ice
      const tracks = [0.16, 0.34, 0.66, 0.84];
      for (const u of tracks) {
        for (let y = 0; y < H; y += 2) {
          const off = Math.sin(y * 0.03 + u * 9) * 4;
          ctx.fillStyle = rgba(90 + rng.range(-10, 10), 98, 112, 0.55 + rng.range(0, 0.25));
          ctx.fillRect(u * W - 16 + off, y, 32, 2);
        }
      }
      blotches(ctx, W, H, 26, 'rgba(160,200,235,A)', rng, 14, 40, 0.45);
      speckle(ctx, W, H, 2000, 255, 0, rng, 1.6, 0.8);
      const [rc, rctx] = cvs(W, H);
      rctx.fillStyle = 'rgb(200,200,200)'; rctx.fillRect(0, 0, W, H);
      for (const u of tracks) { rctx.fillStyle = 'rgb(60,60,60)'; rctx.fillRect(u * W - 14, 0, 28, H); }
      rough = finishTex(rc, { srgb: false });
      break;
    }
    case 'ash': {
      ctx.fillStyle = '#2a2624'; ctx.fillRect(0, 0, W, H);
      speckle(ctx, W, H, 9000, 55, 25, rng, 2.4, 0.55);
      blotches(ctx, W, H, 30, 'rgba(8,6,6,A)', rng, 20, 80, 0.6);
      blotches(ctx, W, H, 10, 'rgba(110,60,40,A)', rng, 15, 40, 0.25);
      dashedLine(ctx, 0.5, W, H, 'rgba(210,170,60,0.45)', 7, 3 * px, 4 * px, 0);
      solidLine(ctx, 0.06, W, H, 'rgba(200,200,190,0.3)', 6);
      solidLine(ctx, 0.94, W, H, 'rgba(200,200,190,0.3)', 6);
      const [ec, ectx] = cvs(W, H);
      ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
      const r2 = new RNG(77);
      ectx.shadowColor = 'rgba(255,90,20,1)'; ectx.shadowBlur = 8;
      cracks(ectx, W, H, 9, 'rgba(255,110,30,0.95)', r2, 2.2);
      ectx.shadowBlur = 0;
      cracks(ectx, W, H, 9, 'rgba(255,200,90,0.9)', new RNG(77), 0.8);
      cracks(ctx, W, H, 9, 'rgba(10,6,4,0.95)', new RNG(77), 4);
      em = finishTex(ec);
      break;
    }
    case 'lab': {
      ctx.fillStyle = '#5c636c'; ctx.fillRect(0, 0, W, H);
      speckle(ctx, W, H, 5000, 100, 20, rng, 1.5, 0.35);
      const plate = 128;
      for (let x = 0; x < W; x += plate) for (let y = 0; y < H; y += plate) {
        const v = rng.range(-12, 12);
        ctx.fillStyle = rgba(92 + v, 100 + v, 110 + v, 0.6); ctx.fillRect(x + 3, y + 3, plate - 6, plate - 6);
        ctx.strokeStyle = 'rgba(20,24,30,0.9)'; ctx.lineWidth = 3; ctx.strokeRect(x + 1.5, y + 1.5, plate - 3, plate - 3);
        ctx.strokeStyle = 'rgba(180,190,200,0.25)'; ctx.lineWidth = 1; ctx.strokeRect(x + 5, y + 5, plate - 10, plate - 10);
        ctx.fillStyle = 'rgba(30,34,40,0.9)';
        for (const [a, b] of [[10, 10], [plate - 10, 10], [10, plate - 10], [plate - 10, plate - 10]]) { ctx.beginPath(); ctx.arc(x + a, y + b, 3, 0, 6.28); ctx.fill(); }
        // tread pattern
        ctx.strokeStyle = 'rgba(40,46,52,0.35)'; ctx.lineWidth = 2;
        for (let k = 18; k < plate - 12; k += 14) { ctx.beginPath(); ctx.moveTo(x + k, y + 18); ctx.lineTo(x + k + 8, y + plate - 18); ctx.stroke(); }
      }
      // hazard stripes on both edges
      for (const e of [0, 1]) {
        const x0 = e ? W - 34 : 0;
        ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, 34, H); ctx.clip();
        ctx.fillStyle = '#e8b818'; ctx.fillRect(x0, 0, 34, H);
        ctx.fillStyle = '#16181a';
        for (let y = -40; y < H + 40; y += 28) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + 34, y + 20); ctx.lineTo(x0 + 34, y + 34); ctx.lineTo(x0, y + 14); ctx.fill(); }
        ctx.restore();
      }
      const [ec, ectx] = cvs(W, H);
      ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
      dashedLine(ectx, 0.5, W, H, '#38e8ff', 6, 2 * px, 2 * px, 0);
      for (let y = 8; y < H; y += 2 * px) { ectx.fillStyle = '#ff3040'; ectx.fillRect(40, y, 6, 6); ectx.fillRect(W - 46, y, 6, 6); }
      dashedLine(ctx, 0.5, W, H, '#7ff4ff', 6, 2 * px, 2 * px, 0);
      em = finishTex(ec);
      break;
    }
    case 'space': {
      ctx.fillStyle = '#0b0d1a'; ctx.fillRect(0, 0, W, H);
      speckle(ctx, W, H, 2500, 30, 15, rng, 1.5, 0.5);
      const [ec, ectx] = cvs(W, H);
      ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
      // hex grid
      const R = 22, hh = Math.sqrt(3) * R;
      ectx.lineWidth = 1.6;
      for (let row = -1; row < H / hh + 2; row++) for (let col = -1; col < W / (R * 1.5) + 2; col++) {
        const cx = col * R * 1.5, cy = row * hh + (col % 2 ? hh / 2 : 0);
        const a = 0.15 + 0.35 * Math.max(0, fbm2(cx * 0.01, cy * 0.01, 2, 3));
        ectx.strokeStyle = `rgba(140,90,255,${a})`;
        ectx.beginPath();
        for (let k = 0; k <= 6; k++) { const an = (k / 6) * Math.PI * 2; ectx.lineTo(cx + Math.cos(an) * R, cy + Math.sin(an) * R); }
        ectx.stroke();
        ctx.strokeStyle = 'rgba(60,50,110,0.35)'; ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = 0; k <= 6; k++) { const an = (k / 6) * Math.PI * 2; ctx.lineTo(cx + Math.cos(an) * R, cy + Math.sin(an) * R); }
        ctx.stroke();
      }
      for (const u of [0.03, 0.97]) { ectx.fillStyle = '#40d8ff'; ectx.fillRect(u * W - 5, 0, 10, H); }
      dashedLine(ectx, 0.5, W, H, '#ff50e0', 5, 1.5 * px, 2.5 * px, 0);
      em = finishTex(ec);
      break;
    }
    case 'sea': {
      ctx.fillStyle = '#9c8e72'; ctx.fillRect(0, 0, W, H);
      // sunken stone causeway tiles
      const tw = 64, th = 52;
      for (let y = 0; y < H; y += th) {
        const off = (y / th) % 2 ? tw / 2 : 0;
        for (let x = -tw; x < W + tw; x += tw) {
          const v = rng.range(-18, 18);
          ctx.fillStyle = rgba(150 + v, 140 + v, 112 + v, 1);
          ctx.fillRect(x + off + 2, y + 2, tw - 4, th - 4);
        }
      }
      speckle(ctx, W, H, 7000, 140, 40, rng, 2, 0.45);
      blotches(ctx, W, H, 26, 'rgba(70,110,80,A)', rng, 15, 45, 0.45);
      blotches(ctx, W, H, 26, 'rgba(210,200,170,A)', rng, 15, 60, 0.4);
      for (const e of [0, 1]) {
        const g = ctx.createLinearGradient(e ? W : 0, 0, e ? W - 60 : 60, 0);
        g.addColorStop(0, 'rgba(196,180,140,1)'); g.addColorStop(1, 'rgba(196,180,140,0)');
        ctx.fillStyle = g; ctx.fillRect(e ? W - 60 : 0, 0, 60, H);
      }
      const [ec, ectx] = cvs(W, H);
      ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
      for (let y = 26; y < H; y += 3 * px) for (const u of [0.07, 0.93]) {
        const g = ectx.createRadialGradient(u * W, y, 0, u * W, y, 10);
        g.addColorStop(0, 'rgba(80,255,220,1)'); g.addColorStop(1, 'rgba(80,255,220,0)');
        ectx.fillStyle = g; ectx.fillRect(u * W - 10, y - 10, 20, 20);
      }
      em = finishTex(ec);
      break;
    }
  }
  const map = finishTex(c);
  for (const t of [map, em, rough]) if (t) t.anisotropy = anisotropy;
  return { map, emissiveMap: em, roughnessMap: rough };
}

// ------------------------------------------------------------------ backdrop silhouettes (horizontally tileable)
function periodicNoise(x, period, seed, octaves = 4) {
  // x in [0, period): sample noise on a circle so it wraps
  let sum = 0, amp = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const f = Math.pow(2, o) * 2;
    const a = (x / period) * Math.PI * 2;
    sum += amp * fbm2(Math.cos(a) * f + seed, Math.sin(a) * f + seed * 0.7, 1, seed + o);
    norm += amp; amp *= 0.5;
  }
  return sum / norm;
}

export function makeBackdropTexture(id, fogHex) {
  const W = 2048, H = 512;
  const [c, ctx] = cvs(W, H);
  ctx.clearRect(0, 0, W, H);
  const fog = new THREE.Color(fogHex);
  const mix = (hexCol, t) => { const col = new THREE.Color(hexCol).lerp(fog, t); return '#' + col.getHexString(); };
  const rng = new RNG(id.length * 31 + 7);
  const layer = (color, baseY, amp, rough, seed, opts = {}) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) {
      let n = periodicNoise(x, W, seed, opts.oct || 5);
      if (opts.ridge) n = 1 - Math.abs(n) * 2;
      if (opts.mesa) n = Math.min(n * 2.2, 0.35) + (n > 0.15 ? 0.15 : 0);
      if (opts.dune) n = Math.abs(Math.sin(x * 0.006 + seed) * 0.6 + periodicNoise(x, W, seed + 3, 3) * 0.6);
      const y = baseY - n * amp - (opts.trees ? Math.abs(Math.sin(x * 0.9 + seed)) * rough : 0);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  };
  switch (id) {
    case 'forest':
      layer(mix(0x4a6a50, 0.65), 400, 140, 0, 1.3);
      layer(mix(0x3a5a38, 0.45), 440, 110, 6, 4.1, { trees: true });
      layer(mix(0x2a4628, 0.25), 480, 70, 10, 7.7, { trees: true });
      break;
    case 'ghats':
      layer(mix(0x4a5a58, 0.6), 380, 300, 0, 2.2, { ridge: true });
      // mist band
      { const g = ctx.createLinearGradient(0, 300, 0, 440); g.addColorStop(0, 'rgba(200,210,214,0)'); g.addColorStop(1, 'rgba(200,210,214,0.55)'); ctx.fillStyle = g; ctx.fillRect(0, 300, W, 140); }
      layer(mix(0x2a4a30, 0.35), 450, 220, 0, 5.5, { ridge: true });
      // waterfalls
      for (let i = 0; i < 9; i++) {
        const x = rng.range(0, W), y0 = rng.range(250, 360);
        const g = ctx.createLinearGradient(0, y0, 0, y0 + 120);
        g.addColorStop(0, 'rgba(235,245,250,0.85)'); g.addColorStop(1, 'rgba(235,245,250,0)');
        ctx.fillStyle = g; ctx.fillRect(x, y0, rng.range(2, 5), 120);
      }
      { const g = ctx.createLinearGradient(0, 420, 0, 512); g.addColorStop(0, 'rgba(180,192,196,0)'); g.addColorStop(1, 'rgba(180,192,196,0.7)'); ctx.fillStyle = g; ctx.fillRect(0, 420, W, 92); }
      layer(mix(0x1e3a22, 0.2), 500, 90, 8, 9.1, { trees: true });
      break;
    case 'desert':
      layer(mix(0x9a5a3a, 0.55), 420, 160, 0, 3.3, { mesa: true });
      layer(mix(0xc07a48, 0.35), 470, 70, 0, 6.1, { dune: true });
      layer(mix(0xd08a52, 0.15), 500, 40, 0, 8.4, { dune: true });
      break;
    case 'snow': {
      layer(mix(0x6a7a9a, 0.55), 390, 330, 0, 1.7, { ridge: true });
      // snowcaps: redraw the same far layer clipped near the top in white
      ctx.save(); ctx.globalCompositeOperation = 'source-atop';
      const g = ctx.createLinearGradient(0, 60, 0, 300); g.addColorStop(0, 'rgba(230,240,255,0.95)'); g.addColorStop(1, 'rgba(230,240,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, 300); ctx.restore();
      layer(mix(0x3a4660, 0.35), 460, 200, 0, 4.4, { ridge: true });
      layer(mix(0x1a2236, 0.2), 500, 80, 6, 8.8, { trees: true });
      break;
    }
    case 'ash': {
      // ruined skyline
      const far = mix(0x2a1a16, 0.5), near = mix(0x140c0a, 0.2);
      for (const [col, base, hMax, n] of [[far, 430, 260, 70], [near, 480, 200, 55]]) {
        ctx.fillStyle = col;
        for (let i = 0; i < n; i++) {
          const x = rng.range(0, W), bw = rng.range(20, 70), bh = rng.range(40, hMax);
          ctx.save(); ctx.translate(x, base); ctx.rotate(rng.chance(0.2) ? rng.range(-0.25, 0.25) : 0);
          ctx.beginPath(); ctx.moveTo(-bw / 2, 30); ctx.lineTo(-bw / 2, -bh);
          // broken top
          const steps = rng.int(2, 5);
          for (let k = 1; k <= steps; k++) ctx.lineTo(-bw / 2 + (bw * k) / steps, -bh + rng.range(-30, 40));
          ctx.lineTo(bw / 2, 30); ctx.fill();
          // a few lit windows
          ctx.fillStyle = 'rgba(255,140,60,0.5)';
          for (let k = 0; k < 4; k++) if (rng.chance(0.5)) ctx.fillRect(rng.range(-bw / 2 + 3, bw / 2 - 5), -rng.range(10, bh - 10), 3, 3);
          ctx.fillStyle = col;
          ctx.restore();
          if (x < 80) { ctx.save(); ctx.translate(W, 0); ctx.fillRect(x - bw / 2, base - bh, bw, bh + 30); ctx.restore(); }
        }
        ctx.fillRect(0, base, W, H - base);
      }
      // smoke plumes
      for (let i = 0; i < 7; i++) {
        const x = rng.range(0, W);
        for (let k = 0; k < 14; k++) {
          const y = 420 - k * 26, r = 20 + k * 7;
          const g = ctx.createRadialGradient(x + k * 6, y, 0, x + k * 6, y, r);
          g.addColorStop(0, `rgba(30,18,14,${0.45 - k * 0.025})`); g.addColorStop(1, 'rgba(30,18,14,0)');
          ctx.fillStyle = g; ctx.fillRect(x + k * 6 - r, y - r, r * 2, r * 2);
        }
      }
      break;
    }
    case 'sea':
      layer(mix(0x0a2a3a, 0.5), 420, 220, 0, 2.6, { ridge: true });
      layer(mix(0x061a26, 0.3), 470, 160, 0, 5.2, { ridge: true });
      break;
    default:
      return null;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// ------------------------------------------------------------------ icons (powerups) as canvases
export function drawIcon(type, size = 128, color = '#fff') {
  const [c, ctx] = cvs(size, size);
  const s = size / 128;
  ctx.scale(s, s);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.shadowColor = color; ctx.shadowBlur = 10;
  ctx.beginPath();
  switch (type) {
    case 'shield':
      ctx.moveTo(64, 18); ctx.lineTo(102, 32); ctx.quadraticCurveTo(100, 86, 64, 110); ctx.quadraticCurveTo(28, 86, 26, 32); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(64, 40); ctx.lineTo(64, 88); ctx.stroke();
      break;
    case 'overdrive':
      ctx.moveTo(74, 14); ctx.lineTo(36, 70); ctx.lineTo(62, 70); ctx.lineTo(52, 114); ctx.lineTo(92, 54); ctx.lineTo(66, 54); ctx.closePath(); ctx.fill();
      break;
    case 'magnet':
      ctx.lineWidth = 16; ctx.moveTo(34, 22); ctx.lineTo(34, 66); ctx.arc(64, 66, 30, Math.PI, 0, true); ctx.lineTo(94, 22); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(24, 16, 20, 14); ctx.fillRect(84, 16, 20, 14);
      break;
    case 'repair':
      ctx.lineWidth = 18; ctx.moveTo(64, 28); ctx.lineTo(64, 100); ctx.moveTo(28, 64); ctx.lineTo(100, 64); ctx.stroke();
      break;
    case 'chrono':
      ctx.moveTo(36, 20); ctx.lineTo(92, 20); ctx.moveTo(36, 108); ctx.lineTo(92, 108);
      ctx.moveTo(42, 22); ctx.quadraticCurveTo(42, 56, 64, 64); ctx.quadraticCurveTo(86, 56, 86, 22);
      ctx.moveTo(42, 106); ctx.quadraticCurveTo(42, 72, 64, 64); ctx.quadraticCurveTo(86, 72, 86, 106); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(52, 100); ctx.lineTo(76, 100); ctx.lineTo(64, 82); ctx.fill();
      break;
    case 'shockwave':
      ctx.arc(64, 64, 10, 0, 6.28); ctx.fill();
      ctx.beginPath(); ctx.arc(64, 64, 28, -0.9, 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(64, 64, 28, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(64, 64, 48, -0.7, 0.7); ctx.stroke();
      ctx.beginPath(); ctx.arc(64, 64, 48, Math.PI - 0.7, Math.PI + 0.7); ctx.stroke();
      break;
  }
  return c;
}

export function iconTexture(type, color) {
  const t = new THREE.CanvasTexture(drawIcon(type, 128, color));
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ signage / decals
export function textPanel(lines, { w = 512, h = 256, bg = '#111', fg = '#fff', font = 'bold 54px Rajdhani, sans-serif', border = null, glow = null, align = 'center' } = {}) {
  const [c, ctx] = cvs(w, h);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 10; ctx.strokeRect(8, 8, w - 16, h - 16); }
  ctx.fillStyle = fg; ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 18; }
  const lh = h / (lines.length + 1);
  lines.forEach((l, i) => ctx.fillText(l, align === 'center' ? w / 2 : 30, lh * (i + 1)));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function truckArtTexture(seed) {
  const rng = new RNG(seed);
  const [c, ctx] = cvs(512, 256);
  const pal = ['#e8452c', '#f2b51d', '#2a9d4a', '#1f6fd1', '#d63aa0', '#ff7a1a'];
  ctx.fillStyle = rng.pick(pal); ctx.fillRect(0, 0, 512, 256);
  // floral borders
  for (let x = 0; x < 512; x += 32) {
    ctx.fillStyle = rng.pick(pal);
    ctx.beginPath(); ctx.arc(x + 16, 16, 12, 0, 6.28); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 16, 240, 12, 0, 6.28); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 16, 16, 4, 0, 6.28); ctx.fill(); ctx.beginPath(); ctx.arc(x + 16, 240, 4, 0, 6.28); ctx.fill();
  }
  ctx.fillStyle = '#fff8e0'; ctx.fillRect(40, 60, 432, 136);
  ctx.strokeStyle = '#222'; ctx.lineWidth = 4; ctx.strokeRect(40, 60, 432, 136);
  ctx.fillStyle = '#c0182a'; ctx.font = 'bold 50px Rajdhani, Impact, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('HORN OK', 256, 118);
  ctx.fillStyle = '#1a3aa0'; ctx.fillText('PLEASE', 256, 172);
  // painted eyes / motifs
  ctx.fillStyle = '#111';
  ctx.beginPath(); ctx.ellipse(70, 128, 16, 10, 0, 0, 6.28); ctx.fill();
  ctx.beginPath(); ctx.ellipse(442, 128, 16, 10, 0, 0, 6.28); ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ planets
export function planetTexture(kind, seed = 1) {
  const W = 512, H = 256;
  const [c, ctx] = cvs(W, H);
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lon = (x / W) * Math.PI * 2, lat = (y / H) * Math.PI;
    const nx = Math.sin(lat) * Math.cos(lon), ny = Math.cos(lat), nz = Math.sin(lat) * Math.sin(lon);
    let r = 0, g = 0, b = 0;
    if (kind === 'earth') {
      const n = fbm2(nx * 2.2 + nz * 1.3 + seed, ny * 2.2 + nz * 0.7, 5, 11);
      const cl = fbm2(nx * 4 + 9, ny * 4 + nz * 3, 4, 5);
      if (n > 0.08) { const t = Math.min(1, (n - 0.08) * 4); r = 60 + t * 80; g = 110 + t * 40; b = 50 + t * 20; if (Math.abs(ny) > 0.82) { r = g = b = 235; } }
      else { r = 18; g = 60 + n * 60; b = 130 + n * 60; }
      if (cl > 0.15) { const t = Math.min(1, (cl - 0.15) * 3); r += (245 - r) * t; g += (248 - g) * t; b += (255 - b) * t; }
    } else if (kind === 'giant') {
      const band = Math.sin(ny * 22 + fbm2(nx * 3, nz * 3, 3, seed) * 3);
      const t = band * 0.5 + 0.5;
      r = 200 + t * 40; g = 140 + t * 50; b = 100 + t * 40;
      const storm = Math.hypot(nx - 0.6, ny + 0.25, nz - 0.7);
      if (storm < 0.18) { r = 210; g = 100; b = 70; }
    } else {
      const n = fbm2(nx * 4 + seed, ny * 4 + nz * 4, 5, 3);
      const v = 140 + n * 60;
      r = v; g = v * 0.97; b = v * 0.94;
      const cr = Math.abs(noise1(nx * 30 + ny * 17 + nz * 9, 4));
      if (cr > 0.85) { r *= 0.7; g *= 0.7; b *= 0.7; }
    }
    const o = (y * W + x) * 4;
    img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ windshield crack overlay
export class CrackLayer {
  constructor() {
    [this.canvas, this.ctx] = cvs(1024, 512);
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.amount = 0;
    this.clear();
  }
  clear() {
    this.ctx.clearRect(0, 0, 1024, 512);
    this.ctx.fillStyle = 'rgba(0,0,0,0)';
    this.amount = 0;
    this.tex.needsUpdate = true;
  }
  impact(severity = 1, rng = new RNG((Math.random() * 1e9) | 0)) {
    const ctx = this.ctx;
    const x = rng.range(150, 874), y = rng.range(80, 300);
    const rays = Math.floor(6 + severity * 8);
    ctx.lineCap = 'round';
    for (let i = 0; i < rays; i++) {
      let a = (i / rays) * Math.PI * 2 + rng.range(-0.2, 0.2);
      let px = x, py = y;
      const len = rng.range(40, 140) * (0.6 + severity);
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let d = 0; d < len; d += 10) {
        a += rng.range(-0.25, 0.25);
        px += Math.cos(a) * 10; py += Math.sin(a) * 10;
        ctx.lineTo(px, py);
      }
      ctx.strokeStyle = `rgba(255,255,255,${rng.range(0.5, 0.9)})`; ctx.lineWidth = rng.range(0.8, 2);
      ctx.stroke();
    }
    for (let ring = 1; ring <= 2; ring++) {
      ctx.beginPath();
      const rr = ring * rng.range(14, 26) * (0.5 + severity);
      for (let k = 0; k <= 14; k++) { const an = (k / 14) * Math.PI * 2; ctx.lineTo(x + Math.cos(an) * rr * rng.range(0.8, 1.2), y + Math.sin(an) * rr * rng.range(0.8, 1.2)); }
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    }
    const g = ctx.createRadialGradient(x, y, 0, x, y, 18);
    g.addColorStop(0, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 18, y - 18, 36, 36);
    this.amount = Math.min(1, this.amount + 0.35 * severity);
    this.tex.needsUpdate = true;
  }
}

export { cvs, hex };
