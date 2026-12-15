/* 仙境傭兵團 — 3D 畫面（照 RO 原版的做法：3D 地形 + 2D 角色）
 * ・遊戲邏輯完全不變：世界仍是 2800×2800 的 2D 座標，這裡只負責「畫」
 * ・地面：依 TER 格子產生高度（岩壁＝隆起的山脊、水＝下凹），草地用各主題的原版地面材質
 * ・岩壁斜面貼 RO 的岩壁帶材質；水面用原版 32 張水波動畫
 * ・地圖外圍、岩壁上放 RO 原版的 RSM 模型（樹、灌木、石頭…）當裝飾
 * ・角色／魔物／建築仍由 game.js 用 2D 畫在上層畫布，位置由 project() 投影過來（billboard）
 * 座標：3D X = 遊戲 x × K，3D Z = 遊戲 y × K，Y 朝上；K = 0.25（遊戲一格 40px = 10 單位）
 */
(function () {
'use strict';
const A = window.W3D_ASSETS;
const K = 0.25, S = 4, M = 14;             // 縮放、每格細分、外圍幾格（v0.2.12.0：8 → 14，再往外是一大片遠景地面）
const HB = 14, FAR = 60;                   // 外圍山丘頂的高度、遠景地面往外延伸幾格
const HC = 15, DW = 8, WY = -2.4;          // 岩壁高、水深、水面高度
const FOV = 26;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function makeNoise(r) {
  const N = 64, g = new Float32Array(N * N); for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1;
  const v = (x, y) => g[((y % N + N) % N) * N + ((x % N + N) % N)], sm = t => t * t * (3 - 2 * t);
  const n = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi); const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
  return (x, y, oct = 3) => { let s = 0, amp = 1, f = 1, tot = 0; for (let o = 0; o < oct; o++) { s += n(x * f + o * 17.3, y * f - o * 9.1) * amp; tot += amp; amp *= 0.5; f *= 2; } return s / tot; };
}

let renderer = null, scene, camera, sun, hemi, world = null, cv = null, ok = false;
let yaw = 0, pitch = 0.88, zoom = 1, yawT = 0, pitchT = 0.88, zoomT = 1;
const PITCH_MIN = 0.72, PITCH_MAX = 1.07, ZOOM_MIN = 0.6, ZOOM_MAX = 1.6;
let VW = 1, VH = 1, baseDist = 400, tgt = { x: 0, z: 0 };
const VP = new Float32Array(16);
let water = null, waterTex = [], waterFrame = -1, built = null;

function init(canvasEl) {
  if (renderer) return ok;
  cv = canvasEl;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  } catch (e) { console.warn('WebGL 無法使用', e); renderer = null; ok = false; return false; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // 地形與模型都不會動，影子只在換場景時算一次
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(FOV, 1, 10, 6000);
  hemi = new THREE.HemisphereLight(0xdfe8ff, 0x6a6048, 1.15); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
  sun.castShadow = true; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6; sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun); scene.add(sun.target);
  ok = true; resize(); return true;
}
function resize() {
  if (!renderer) return;
  VW = innerWidth; VH = innerHeight;
  renderer.setSize(VW, VH, false); camera.aspect = VW / VH; camera.updateProjectionMatrix();
  baseDist = K * (VH / 2) / Math.tan(FOV / 2 * Math.PI / 180);   // 鏡頭中心 1 遊戲像素 ≈ 1 螢幕像素（跟 2D 一樣大）
}

// ---------- 材質 ----------
const texCache = {};
function tex(id, o = {}) {
  const key = id + (o.repeat ? '_r' : '') + (o.mirror ? '_m' : '');
  if (texCache[key]) return texCache[key];
  const img = new Image(), t = new THREE.Texture(img);
  img.onload = () => { t.needsUpdate = true; };
  img.src = A.tex[id].src;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (o.mirror) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; }
  if (o.nearest) { t.magFilter = THREE.NearestFilter; }
  return (texCache[key] = t);
}
const matCache = {};
function modelMat(id) {
  if (matCache[id]) return matCache[id];
  const a = A.tex[id].alpha;
  return (matCache[id] = new THREE.MeshLambertMaterial({ map: tex(id), side: THREE.DoubleSide, alphaTest: a ? 0.5 : 0 }));
}
function b64f32(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); }
const geoCache = {};
function modelGeos(mid) {
  if (geoCache[mid]) return geoCache[mid];
  return (geoCache[mid] = A.models[mid].parts.map(p => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b64f32(p.p), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(b64f32(p.uv), 2));
    g.computeVertexNormals();
    return { geo: g, mat: modelMat(p.t) };
  }));
}

// ---------- 地形 ----------
// TER: Uint8Array(GN*GN)，TT: {GRASS,SAND,WATER,CLIFF}，T: 每格像素
let GN = 70, T = 40, TER = null, TT = null, NT = 0, NV = 0, H = null;
function ter(tx, ty) { if (tx < 0 || ty < 0 || tx >= GN || ty >= GN) return -1; return TER[ty * GN + tx]; }   // -1 = 地圖外（外圍裝飾區）
function distTo(px, py, test) {   // 點（格座標）到最近「test 不成立」的格子的距離（最多 1.5）
  let best = 1.5; const bx = Math.floor(px), by = Math.floor(py);
  for (let ty = by - 2; ty <= by + 1; ty++) for (let tx = bx - 2; tx <= bx + 1; tx++) {
    if (test(ter(tx, ty))) continue;
    const dx = Math.max(tx - px, 0, px - tx - 1), dy = Math.max(ty - py, 0, py - ty - 1), d = Math.hypot(dx, dy); if (d < best) best = d;
  }
  return best;
}
const vid = (i, j) => j * (NV + 1) + i;
function heightAtV(i, j) { return H[vid(clamp(i, 0, NV), clamp(j, 0, NV))]; }
function genHeights(seed) {
  const R = mulberry32(seed * 13 + 5), nz = makeNoise(R);
  NT = GN + M * 2; NV = NT * S; H = new Float32Array((NV + 1) * (NV + 1));
  const isC = v => v === TT.CLIFF, isW = v => v === TT.WATER;
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NV; i++) {
    const px = i / S - M, py = j / S - M; let h = 0;
    const out = Math.max(-px, -py, px - GN, py - GN);   // 超出地圖幾格
    if (out > 0) { h = HB * smooth(0, 7, out) + nz(px * 0.25, py * 0.25) * 2.4 * smooth(0, 2, out) * (1 - smooth(M - 2, M, out)); }
    else {
      const bx = Math.floor(px), by = Math.floor(py);
      let nearC = false, nearW = false;
      for (let ty = by - 1; ty <= by; ty++) for (let tx = bx - 1; tx <= bx; tx++) { const v = ter(tx, ty); if (isC(v)) nearC = true; if (isW(v)) nearW = true; }
      if (nearC) { const d = distTo(px, py, isC); if (d > 0) h += HC * smooth(0, 0.42, d) * (0.78 + 0.45 * (nz(px * 0.6, py * 0.6) * 0.5 + 0.5)); }
      if (nearW) { const d = distTo(px, py, isW); if (d > 0) h -= DW * smooth(0, 0.85, d + nz(px * 0.9 + 7, py * 0.9) * 0.32 - 0.05); }   // v0.2.12.0：加雜訊、坡度放緩，水岸不再是方格
    }
    H[vid(i, j)] = h;
  }
}
function cornerNormal(i, j) {
  const v = new THREE.Vector3(heightAtV(i - 1, j) - heightAtV(i + 1, j), 2 * (T * K / S), heightAtV(i, j - 1) - heightAtV(i, j + 1)); return v.normalize();
}
// 地面（v0.2.12.0 改寫）：
//   底圖：所有非岩壁的地方都鋪草地，密林用頂點色慢慢變暗（沒有方格硬邊）
//   疊層：沙地、水底用帶透明度的泥土貼圖蓋在上面，透明度用「格子中心值的雙線性內插 + 雜訊」算，邊緣自然模糊
//   岩壁：陡坡另外一組，貼岩壁帶材質
function tileField(F) { return (px, py) => { const x = px - 0.5, y = py - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const a = F(x0, y0), b = F(x0 + 1, y0), c = F(x0, y0 + 1), d = F(x0 + 1, y0 + 1); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; }; }
function buildGround(theme, seed) {
  const nz = makeNoise(mulberry32((seed || 1) * 7 + 11));
  const base = [], over = [], cliff = [];   // 每個頂點：x,y,z, nx,ny,nz, u,v, r,g,b,a
  const cs = T * K / S, px3 = i => (i / S - M) * T * K;
  const forestF = tileField((x, y) => { const v = ter(x, y); return v === -1 || v === TT.FOREST ? 1 : 0; });
  const dirtF = tileField((x, y) => { const v = ter(x, y); return v === TT.SAND || v === TT.WATER ? 1 : 0; });
  const cG = new THREE.Color(0xffffff), cF = new THREE.Color(0x6f8a62), cS = new THREE.Color(0xf4ecd8), cB = new THREE.Color(0x8a8068);
  const GP = 128 * K, DP = 48;
  const baseCol = (i, j) => { const px = i / S - M, py = j / S - M; const f = smooth(0.15, 0.85, clamp(forestF(px, py) + nz(px * 0.45, py * 0.45) * 0.25, 0, 1)); return [cG.r + (cF.r - cG.r) * f, cG.g + (cF.g - cG.g) * f, cG.b + (cF.b - cG.b) * f, 1]; };
  const dirtA = (i, j) => { const px = i / S - M, py = j / S - M, h = H[vid(i, j)]; if (h < -0.3) return 1; return smooth(0.3, 0.7, clamp(dirtF(px, py) + nz(px * 0.8 + 40, py * 0.8) * 0.28, 0, 1)); };
  const dirtCol = (i, j) => { const w = clamp(-H[vid(i, j)] / 2.5, 0, 1); return [cS.r + (cB.r - cS.r) * w, cS.g + (cB.g - cS.g) * w, cS.b + (cB.b - cS.b) * w, dirtA(i, j)]; };
  const push = (g, i, j, u, v, col) => { const n = cornerNormal(i, j); g.push(px3(i), H[vid(i, j)], px3(j), n.x, n.y, n.z, u, v, col[0], col[1], col[2], col[3]); };
  const QUAD = [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]];
  for (let ty = 0; ty < NT; ty++) for (let tx = 0; tx < NT; tx++) {
    const gx = tx - M, gy = ty - M, v = ter(gx, gy), i0 = tx * S, j0 = ty * S;
    let flat = true;
    for (let j = j0; j <= j0 + S && flat; j++) for (let i = i0; i <= i0 + S; i++) if (H[vid(i, j)] !== 0) { flat = false; break; }
    // 附近（3×3）有沙地／水 → 這格需要疊層
    let nearDirt = false; for (let y = gy - 1; y <= gy + 1 && !nearDirt; y++) for (let x = gx - 1; x <= gx + 1; x++) { const w = ter(x, y); if (w === TT.SAND || w === TT.WATER) { nearDirt = true; break; } }
    const st = v === -1 || (flat && !nearDirt) ? S : 1;
    for (let j = j0; j < j0 + S; j += st) for (let i = i0; i < i0 + S; i += st) {
      const hs = [H[vid(i, j)], H[vid(i + st, j)], H[vid(i, j + st)], H[vid(i + st, j + st)]];
      const mx = Math.max(...hs), mn = Math.min(...hs), steep = (mx - mn) / (cs * st);
      if (v !== -1 && mx > 2.5 && steep > 0.75) {   // 岩壁帶：沿著斜坡水平方向貼 u，高度貼 v
        const gxs = (hs[1] + hs[3]) - (hs[0] + hs[2]), gzs = (hs[2] + hs[3]) - (hs[0] + hs[1]);
        for (const [a, b] of QUAD) { const ii = i + a * st, jj = j + b * st, hh = H[vid(ii, jj)]; push(cliff, ii, jj, (Math.abs(gxs) > Math.abs(gzs) ? px3(jj) : px3(ii)) / 22, 0.09 + 0.72 * clamp(hh / HC, 0, 1.2), [1, 1, 1, 1]); }
        continue;
      }
      for (const [a, b] of QUAD) { const ii = i + a * st, jj = j + b * st; push(base, ii, jj, px3(ii) / GP, px3(jj) / GP, baseCol(ii, jj)); }
      if (nearDirt) {
        const al = [dirtA(i, j), dirtA(i + st, j), dirtA(i, j + st), dirtA(i + st, j + st)];
        if (Math.max(...al) > 0.01) for (const [a, b] of QUAD) { const ii = i + a * st, jj = j + b * st; push(over, ii, jj, px3(ii) / DP, px3(jj) / DP, dirtCol(ii, jj)); }
      }
    }
  }
  const TINT = [0xffffff, 0xf2e6cf, 0xe8f0e0][theme] || 0xffffff;
  const mk = (d, mat, o = {}) => {
    if (!d.length) return;
    const n = d.length / 12, P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 4);
    for (let q = 0; q < n; q++) { const b = q * 12; P[q * 3] = d[b]; P[q * 3 + 1] = d[b + 1] + (o.lift || 0); P[q * 3 + 2] = d[b + 2]; Nn[q * 3] = d[b + 3]; Nn[q * 3 + 1] = d[b + 4]; Nn[q * 3 + 2] = d[b + 5]; U[q * 2] = d[b + 6]; U[q * 2 + 1] = d[b + 7]; C[q * 4] = d[b + 8]; C[q * 4 + 1] = d[b + 9]; C[q * 4 + 2] = d[b + 10]; C[q * 4 + 3] = d[b + 11]; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    if (o.color) g.setAttribute('color', new THREE.BufferAttribute(C, 4));
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = !!o.cast; if (o.order) m.renderOrder = o.order; world.add(m);
  };
  mk(base, new THREE.MeshLambertMaterial({ map: tex('ground_t' + theme, { repeat: true }), vertexColors: true }), { color: true });
  mk(over, new THREE.MeshLambertMaterial({ map: tex('g_dirt', { repeat: true }), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { color: true, order: 1 });
  mk(cliff, new THREE.MeshLambertMaterial({ map: tex('g_cliff', { mirror: true }), color: TINT }), { cast: true });
  // 遠景地面：外圍山丘外面一大片暗綠色地面，接到霧裡，轉到哪裡都看不到地圖外的空白
  const E = px3(0) + 0.5, F = px3(NV) - 0.5, ext = FAR * T * K, farMat = new THREE.MeshLambertMaterial({ map: tex('ground_t' + theme, { repeat: true }), color: 0x6a8460 });
  for (const [x0, z0, x1, z1] of [[E - ext, E - ext, F + ext, E], [E - ext, F, F + ext, F + ext], [E - ext, E, E, F], [F, E, F + ext, F]]) {   // 只鋪地圖外面一圈（四塊）
    const w = x1 - x0, d = z1 - z0, fg = new THREE.PlaneGeometry(w, d, 1, 1); fg.rotateX(-Math.PI / 2); fg.translate((x0 + x1) / 2, HB - 1.2, (z0 + z1) / 2);
    const P = fg.attributes.position, uv = fg.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, P.getX(q) / GP, P.getZ(q) / GP);
    const far = new THREE.Mesh(fg, farMat); far.receiveShadow = true; world.add(far);
  }
}
function buildWater() {
  if (!waterTex.length) for (let f = 0; f < 32; f++) waterTex.push(tex('w' + f, { repeat: true }));
  const W = GN * T * K, g = new THREE.PlaneGeometry(W, W, 1, 1); g.rotateX(-Math.PI / 2); g.translate(W / 2, WY, W / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * W / 40, uv.getY(i) * W / 40);
  water = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: waterTex[0], transparent: true, opacity: 0.62, depthWrite: false }));
  water.receiveShadow = true; water.renderOrder = 2; world.add(water); waterFrame = -1;
}
function campDecal(cx, cy, r) {   // 營地土地（跟 2D 一樣的褐色漸層）
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 128 * 40 / r, 128, 128, 128);
  g.addColorStop(0, 'rgba(120,95,55,.38)'); g.addColorStop(0.7, 'rgba(120,95,55,.14)'); g.addColorStop(1, 'rgba(120,95,55,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(r * 2 * K, r * 2 * K); geo.rotateX(-Math.PI / 2); geo.translate(cx * K, 0.05, cy * K);
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.renderOrder = 1; world.add(m);
}

// ---------- 裝飾模型 ----------
function placeModels(seed, theme, avoid) {
  const R = mulberry32(seed * 31 + 7), nz = makeNoise(R), inst = {};
  const MS = 1.05;   // 原型裡角色 1px=0.143 單位，這裡 1px=0.25 → 模型放大讓比例一致
  const add = (mid, x, z, o = {}) => { (inst[mid] = inst[mid] || []).push({ x, z, y: o.y !== undefined ? o.y : -(o.sink || 0.6), r: R() * Math.PI * 2, s: (o.s || (0.85 + R() * 0.3)) * MS }); };
  const W = list => { let s = 0; for (const [, w] of list) s += w; let r = R() * s; for (const [m, w] of list) if ((r -= w) <= 0) return m; return list[0][0]; };
  const TREES = theme === 2 ? [['tree1', 3], ['tree3', 3], ['tree2', 3], ['pine', 4]] : theme === 1 ? [['tree3', 2], ['tree2', 2], ['stump1', 1.5]] : [['tree1', 6], ['tree3', 3], ['tree2', 2.5], ['pine', 1.2]];
  const BUSH = [['bush0', 2], ['bush1', 3], ['bush2', 3], ['bush5', 2], ['bush6', 2]];
  const SMALL = [['bush5', 3], ['bush6', 3], ['mush1', 1], ['mush2', 1], ['mush3', 1], ['log1', 0.6]];
  const tw = T * K;
  // 密林：離可走區域越遠樹越少（看不到的地方不用種滿，省效能）
  const FD = new Uint8Array(GN * GN).fill(255), q = [];
  for (let i = 0; i < GN * GN; i++) if (TER[i] !== TT.FOREST) { FD[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) { const i = q[h], x = i % GN, y = (i / GN) | 0; if (FD[i] >= 6) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= GN || ny >= GN) continue; const j = ny * GN + nx; if (FD[j] > FD[i] + 1) { FD[j] = FD[i] + 1; q.push(j); } } }
  for (let ty = -M; ty < GN + M; ty++) for (let tx = -M; tx < GN + M; tx++) {
    const v = ter(tx, ty), x = (tx + 0.2 + R() * 0.6) * tw, z = (ty + 0.2 + R() * 0.6) * tw;
    const i = Math.round((x / tw + M) * S), j = Math.round((z / tw + M) * S), y = H[vid(clamp(i, 0, NV), clamp(j, 0, NV))];
    if (v === -1 || v === TT.FOREST) {   // 外圍與密林：樹林
      const fd = v === TT.FOREST ? FD[ty * GN + tx] : 99, forest = nz(tx * 0.12, ty * 0.12);
      const p = v === TT.FOREST ? (fd <= 1 ? 0.5 : fd <= 3 ? 0.32 : 0.07) : 0.05;
      if (R() < p * (0.7 + forest * 0.6)) add(W(TREES), x, z, { y: y - 1 });
      else if (R() < 0.3) add(W(BUSH), x, z, { y: y - 0.6 });
      continue;
    }
    if (v === TT.CLIFF) { if (R() < 0.35) add(R() < 0.75 ? 'rock1' : 'rock2', x, z, { y: y - 3, s: 0.5 + R() * 0.45 }); else if (R() < 0.12) add(W(BUSH), x, z, { y: y - 0.6, s: 0.7 }); continue; }
    if (v !== TT.GRASS) continue;
    const gx = tx * T + T / 2, gy = ty * T + T / 2;
    if (avoid(gx, gy)) continue;
    if (R() < 0.035) add(W(SMALL), x, z, { sink: 0.3, s: 0.7 + R() * 0.3 });
  }
  { // 遠景地面上的樹（越遠越稀疏，交給霧遮住）
    const tw2 = T * K;
    for (let ty = -M - FAR; ty < GN + M + FAR; ty += 2) for (let tx = -M - FAR; tx < GN + M + FAR; tx += 2) {
      const out = Math.max(-tx - M, -ty - M, tx - GN - M + 1, ty - GN - M + 1); if (out <= 0) continue;
      const p = out < 6 ? 0.55 : out < 16 ? 0.3 : 0.12;
      if (R() < p * (0.6 + nz(tx * 0.1, ty * 0.1) * 0.8)) add(W(TREES), (tx + R() * 2) * tw2, (ty + R() * 2) * tw2, { y: HB - 2.2, s: 0.9 + R() * 0.5 });
    }
  }
  const dummy = new THREE.Object3D(); let count = 0;
  for (const mid in inst) {
    const L = inst[mid]; count += L.length;
    for (const { geo, mat } of modelGeos(mid)) {
      const im = new THREE.InstancedMesh(geo, mat, L.length);
      L.forEach((o, i) => { dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(0, o.r, 0); dummy.scale.setScalar(o.s); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
      im.castShadow = true; im.receiveShadow = true; world.add(im);
    }
  }
  return count;
}

// ---------- 建立整張地圖 ----------
function build(o) {   // o: { seed, theme, TER, TT, GN, T, avoid(x,y), camp:{x,y,r} }
  if (!ok) return false;
  if (world) { scene.remove(world); world.traverse(n => { if (n.geometry) n.geometry.dispose(); }); }
  world = new THREE.Group(); scene.add(world);
  GN = o.GN; T = o.T; TER = o.TER; TT = o.TT;
  genHeights(o.seed || 1);
  buildGround(o.theme || 0, o.seed || 1);
  buildWater();
  if (o.camp) campDecal(o.camp.x, o.camp.y, o.camp.r);
  const n = placeModels(o.seed || 1, o.theme || 0, o.avoid || (() => false));
  const W = GN * T * K, c = W / 2;
  const sc = sun.shadow.camera, half = W / 2 + M * T * K; sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 10; sc.far = 3000; sc.updateProjectionMatrix();
  sun.position.set(c - 500, 700, c + 350); sun.target.position.set(c, 0, c);
  const bg = [0x9fb8d8, 0xc8b898, 0x88a888][o.theme || 0];
  scene.background = new THREE.Color(bg); scene.fog = new THREE.Fog(bg, 800, 2300);
  hemi.color.set(o.theme === 1 ? 0xffe8d0 : 0xdfe8ff);
  built = { seed: o.seed, theme: o.theme, models: n }; renderer.shadowMap.needsUpdate = true;
  return true;
}

// ---------- 傭兵團駐地（大廳）----------
// 中心在遊戲座標 (0,0)；石板廣場、RO 原版的房子／攤位／路燈／長椅，外圍樹林。NPC 與成員由 game 端用 2D 畫上去
let hub = null, mode = 'game', gameLight = null;
function buildHub() {
  if (!ok) return false; if (hub) return true;
  hub = new THREE.Group(); hub.visible = false; scene.add(hub);
  const R = mulberry32(777);
  { // 草地
    const W = 1400, g = new THREE.PlaneGeometry(W, W, 1, 1); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * W / 32, uv.getY(i) * W / 32);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex('ground_t0', { repeat: true }) })); m.receiveShadow = true; hub.add(m);
  }
  { // 廣場（沙地圓）＋往北的路
    const mk = (geo, per) => { const uv = geo.attributes.uv, P = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, P.getX(i) / per, P.getZ(i) / per);
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex('g_dirt', { repeat: true }), color: 0xf0e6d0, polygonOffset: true, polygonOffsetFactor: -2 })); m.receiveShadow = true; hub.add(m); };
    // v0.2.12.0：沙地圓＋往北的路做成一整片網格，邊緣用頂點透明度淡出（不再是硬邊）
    const nzh = makeNoise(mulberry32(91));
    const g = new THREE.PlaneGeometry(260, 380, 104, 152); g.rotateX(-Math.PI / 2); g.translate(0, 0.04, -60);
    const P = g.attributes.position, C = new Float32Array(P.count * 4), sc = new THREE.Color(0xf0e6d0);
    for (let q = 0; q < P.count; q++) {
      const x = P.getX(q), z = P.getZ(q), n = nzh(x * 0.06, z * 0.06) * 7;
      const ac = 1 - smooth(84, 104, Math.hypot(x, z) + n);
      const ar = z < -60 && z > -232 ? (1 - smooth(15, 25, Math.abs(x) + n * 0.6)) * (1 - smooth(-215, -235, z + n)) : 0;
      C[q * 4] = sc.r; C[q * 4 + 1] = sc.g; C[q * 4 + 2] = sc.b; C[q * 4 + 3] = Math.max(ac, ar);
    }
    g.setAttribute('color', new THREE.BufferAttribute(C, 4));
    const uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, P.getX(q) / 40, P.getZ(q) / 40);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex('g_dirt', { repeat: true }), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.receiveShadow = true; m.renderOrder = 1; hub.add(m);
  }
  const inst = {}, MS = 1.05;
  const add = (mid, px, py, r = R() * Math.PI * 2, s = 1) => (inst[mid] = inst[mid] || []).push({ x: px * K, z: py * K, y: -0.4, r, s: s * MS });
  add('house1', -430, -560, 0.15, 1); add('shop1', 420, -520, -0.35, 1); add('shop1', -760, -120, 1.3, 0.95); add('shop1', 760, -120, -1.3, 0.95);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.39; add('lamp', Math.cos(a) * 400, Math.sin(a) * 400 * 0.85, -a, 1); }
  add('bench', -170, 340, 0, 1); add('bench', 170, 340, 0, 1); add('sign', 70, -560, 0.3, 1);
  const TREES = ['tree1', 'tree1', 'tree3', 'tree2', 'pine'];
  for (let i = 0; i < 150; i++) { const a = R() * Math.PI * 2, d = 900 + R() * 900; add(TREES[Math.floor(R() * TREES.length)], Math.cos(a) * d, Math.sin(a) * d * 0.9 - 100); }
  for (let i = 0; i < 40; i++) { const a = R() * Math.PI * 2, d = 520 + R() * 380; add(['bush0', 'bush1', 'bush2', 'bush5', 'bush6'][Math.floor(R() * 5)], Math.cos(a) * d, Math.sin(a) * d * 0.85, undefined, 0.8 + R() * 0.4); }
  for (let i = 0; i < 18; i++) { const a = R() * Math.PI * 2, d = 480 + R() * 300; add(['mush1', 'mush2', 'mush3', 'log1', 'stump1'][Math.floor(R() * 5)], Math.cos(a) * d, Math.sin(a) * d * 0.85, undefined, 0.7); }
  const dummy = new THREE.Object3D();
  for (const mid in inst) for (const { geo, mat } of modelGeos(mid)) {
    const L = inst[mid], im = new THREE.InstancedMesh(geo, mat, L.length);
    L.forEach((o, i) => { dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(0, o.r, 0); dummy.scale.setScalar(o.s); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    im.castShadow = true; im.receiveShadow = true; hub.add(im);
  }
  return true;
}
function setMode(m) {
  if (!ok) return; mode = m;
  if (world) world.visible = m === 'game';
  if (hub) hub.visible = m === 'hub';
  const sc = sun.shadow.camera;
  if (m === 'hub') {
    if (!gameLight) gameLight = { l: sc.left, r: sc.right, t: sc.top, b: sc.bottom, pos: sun.position.clone(), tgt: sun.target.position.clone(), bg: scene.background, fog: scene.fog };
    sc.left = -320; sc.right = 320; sc.top = 320; sc.bottom = -320; sc.updateProjectionMatrix();
    sun.position.set(-300, 600, 260); sun.target.position.set(0, 0, 0);
    scene.background = new THREE.Color(0x9fb8d8); scene.fog = new THREE.Fog(0x9fb8d8, 700, 1600); hemi.color.set(0xdfe8ff);
    renderer.shadowMap.needsUpdate = true;
  } else if (gameLight) {
    sc.left = gameLight.l; sc.right = gameLight.r; sc.top = gameLight.t; sc.bottom = gameLight.b; sc.updateProjectionMatrix();
    sun.position.copy(gameLight.pos); sun.target.position.copy(gameLight.tgt); scene.background = gameLight.bg; scene.fog = gameLight.fog; gameLight = null;
    renderer.shadowMap.needsUpdate = true;
  }
}

// ---------- 鏡頭 ----------
function camDist() { return baseDist * zoom; }
function update(dt, cx, cy) {
  const k = Math.min(1, dt * 9);
  yaw += (yawT - yaw) * k; pitch += (pitchT - pitch) * k; zoom += (zoomT - zoom) * k;
  tgt.x = cx * K; tgt.z = cy * K;
  const d = camDist();
  camera.position.set(tgt.x + Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, tgt.z + Math.cos(yaw) * Math.cos(pitch) * d);
  camera.lookAt(tgt.x, 0, tgt.z); camera.updateMatrixWorld();
  const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  VP.set(m.elements);
}
function render(t) {
  if (!ok || (mode === 'game' ? !world : !hub)) return;
  if (water) { const f = Math.floor(t * 18) % 32; if (f !== waterFrame) { waterFrame = f; water.material.map = waterTex[f]; } }
  renderer.render(scene, camera);
}
// 遊戲座標 (x, y) + 離地高度（遊戲像素）→ 螢幕座標與該處縮放（1 遊戲像素 = s 螢幕像素）
const PJ = { x: 0, y: 0, s: 1, w: 1 };
const PROJ_K = () => K * (VH / 2) / Math.tan(FOV / 2 * Math.PI / 180);
let projK = 1;
function project(x, y, up = 0, out = PJ) {
  const X = x * K, Y = up * K, Z = y * K, e = VP;
  const cx = e[0] * X + e[4] * Y + e[8] * Z + e[12], cy = e[1] * X + e[5] * Y + e[9] * Z + e[13], cw = e[3] * X + e[7] * Y + e[11] * Z + e[15];
  const w = Math.max(cw, 1);
  out.x = (cx / w * 0.5 + 0.5) * VW; out.y = (1 - (cy / w * 0.5 + 0.5)) * VH; out.w = cw; out.s = projK / w;
  return out;
}
// 螢幕座標 → 地面（高度 0）上的遊戲座標
const _r = new THREE.Raycaster(), _v = new THREE.Vector2(), _pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _hit = new THREE.Vector3();
function unproject(sx, sy) {
  _v.set(sx / VW * 2 - 1, -(sy / VH) * 2 + 1); _r.setFromCamera(_v, camera);
  if (!_r.ray.intersectPlane(_pl, _hit)) return null;
  return { x: _hit.x / K, y: _hit.z / K };
}
function rotate(dx, dy) { yawT -= dx * 0.0035; pitchT = clamp(pitchT + dy * 0.002, PITCH_MIN, PITCH_MAX); }
function zoomBy(dir) { zoomT = clamp(zoomT * (dir > 0 ? 1.1 : 1 / 1.1), ZOOM_MIN, ZOOM_MAX); }
function resetView() { yawT = Math.round(yawT / (Math.PI * 2)) * Math.PI * 2; pitchT = 0.88; zoomT = 1; }
function snap() { yaw = yawT; pitch = pitchT; zoom = zoomT; }

window.W3D = {
  init, resize, build, buildHub, setMode, update, render, project, unproject, rotate, zoomBy, resetView, snap,
  get ok() { return ok; }, get built() { return built; }, get mode() { return mode; },
  setView(y, p, z) { yaw = yawT = y; pitch = pitchT = p; zoom = zoomT = z; },
  get yaw() { return yaw; }, set yaw(v) { yaw = yawT = v; },
  frameStart() { projK = PROJ_K(); },
  _dbg() { return { scene, renderer, world, hub }; },
  setNight(k) { if (!ok) return; sun.intensity = 2.2 * (1 - k * 0.55); hemi.intensity = 1.15 * (1 - k * 0.4); },
};
})();
