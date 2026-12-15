/* login_scene.js — 登入畫面（v0.2.22.2）
 * 布告欄：懸賞單（隨機魔物，點一下換一張）、最新消息（changelog 第一筆）、今日小提示（點一下下一條）
 * 背景：南門（prt_fild08）的地面＋營火＋到處走的魔物（點一下會跳起來逃走）；依電腦時間變成白天／黃昏／夜晚／清晨
 * 依賴 game.js 的全域：$, IMG, SHEETS, MOBS, Audio_, RoSprite, monAppear, toggleWin
 */
(function () {
  const BGM = '12.mp3';   // 南門（prt_fild08）的 BGM
  const TIPS = [
    '黃昏時，雇工會加速跑回工廠避難。',
    '工廠可以切換採集模式 ×2／×3，雇工會跑得更遠，但也會離開防禦塔的保護範圍。',
    '資源點只在天亮時重生，也就是每過一個晚上（三波）一次。',
    '主城水晶平常不顯示血量，被攻擊時才會出現並發出警示。',
    '按功能鍵打開快選輪盤。設定裡可以改成按住後滑動選擇、放開執行的滑動式操作。',
    '普通難度下，打開快選輪盤時遊戲會暫停。',
    '研究和生產都可以排隊，最多 3 格。',
    '圖鑑的魔物頁：同一種魔物打倒越多隻，看到的情報越多。',
    '頭上有「菁英」詞條的魔物，血量和攻擊力都比較高，掉落也比較好。',
    '建造時，角色和隊友身上帶著的材料也能直接拿來用。',
    '背包裡的資源雙擊可以丟掉，搬不動的時候先丟一些。',
    '設定裡可以自訂按鍵，重複的按鍵會標紅並告訴你和哪個功能重複。',
    '夜晚的每一波結束前，可能會觸發事件：有好有壞，也有改變規則的。',
    '雇工被攻擊時，畫面和小地圖都會跳出警示。',
  ];
  const WALKERS = ['poring', 'poring', 'poporing', 'lunatic', 'fabre', 'chocho', 'andre', 'pecopeco', 'savage_babe', 'rocker', 'creamy', 'spore'];
  let cv, cx, raf = 0, on = false, last = 0, T = 0, W = 0, H = 0;
  let mobs = [], parts = [], flies = [], leaves = [], bubbles = [], fire = { x: 100, y: 100 }, tipI = 0, wanted = null, pat = null;
  const has = id => MOBS[id] && SHEETS['mon/' + id] && IMG['mon/' + id] && IMG['mon/' + id].naturalWidth > 1;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];

  // ---- 時段（依電腦時間） ----
  function phase() {
    const d = new Date(), h = d.getHours() + d.getMinutes() / 60;
    if (h >= 6 && h < 16) return { k: 'day', dark: 0, tint: null };
    if (h >= 16 && h < 18.5) return { k: 'dusk', dark: 0.12, tint: 'rgba(255,120,40,.16)' };
    if (h >= 18.5 && h < 19.5) return { k: 'dusk', dark: 0.32, tint: 'rgba(200,80,60,.14)' };
    if (h >= 5 && h < 6) return { k: 'dawn', dark: 0.2, tint: 'rgba(255,170,130,.14)' };
    return { k: 'night', dark: 0.58, tint: 'rgba(30,40,110,.32)' };
  }
  let PH = phase();

  // ---- 魔物 ----
  function newMob() {
    const ids = WALKERS.filter(has); if (!ids.length) return null;
    const id = pick(ids), m = { id, x: rnd(40, W - 40), y: rnd(80, H - 30), tx: 0, ty: 0, st: 'idle', wait: rnd(0.5, 3), t0: rnd(0, 5), hop: 0, vy: 0, flee: 0, fx: 0, fy: 0, flip: false, hurt: 0, sq: 0 };
    return m;
  }
  function setTarget(m) { m.tx = Math.max(30, Math.min(W - 30, m.x + rnd(-260, 260))); m.ty = Math.max(70, Math.min(H - 20, m.y + rnd(-160, 160))); m.st = 'walk'; }
  function sc(m) { return 1.15 * (MOBS[m.id].sc || 1); }
  function updMob(m, dt) {
    if (m.hop > 0 || m.vy) { m.vy -= 900 * dt; m.hop += m.vy * dt; if (m.hop <= 0) { m.hop = 0; m.vy = 0; m.sq = 0.18; } }
    if (m.sq > 0) m.sq -= dt; if (m.hurt > 0) m.hurt -= dt;
    if (m.flee > 0) {
      m.flee -= dt; const dx = m.x - m.fx, dy = m.y - m.fy, d = Math.hypot(dx, dy) || 1, sp = 150;
      m.x = Math.max(20, Math.min(W - 20, m.x + dx / d * sp * dt)); m.y = Math.max(60, Math.min(H - 10, m.y + dy / d * sp * dt));
      m.flip = (dx > 0) !== !!MOBS[m.id].rflip; m.st = 'walk'; if (m.flee <= 0) { m.st = 'idle'; m.wait = rnd(1, 2.5); }
      return;
    }
    if (m.st === 'idle') { m.wait -= dt; if (m.wait <= 0) setTarget(m); return; }
    const dx = m.tx - m.x, dy = m.ty - m.y, d = Math.hypot(dx, dy), sp = Math.max(25, (MOBS[m.id].spd || 50) * 0.55);
    if (d < 4) { m.st = 'idle'; m.wait = rnd(1, 4); return; }
    m.x += dx / d * sp * dt; m.y += dy / d * sp * dt; m.flip = (dx > 0) !== !!MOBS[m.id].rflip;
  }
  function drawMob(m) {
    const key = 'mon/' + m.id, sh = SHEETS[key], s = sc(m), anim = m.hurt > 0 ? 'hurt' : m.st === 'walk' ? 'walk' : 'idle';
    cx.fillStyle = 'rgba(0,0,0,.25)'; cx.beginPath(); cx.ellipse(m.x, m.y, 14 * s * (1 - Math.min(m.hop, 60) / 120), 5 * s, 0, 0, Math.PI * 2); cx.fill();
    cx.save(); cx.translate(m.x, m.y - m.hop);
    if (m.sq > 0) cx.scale(1 + m.sq, 1 - m.sq * 1.4);
    RoSprite.draw(cx, IMG[key], sh, sh[anim] ? anim : 'idle', T + m.t0, 0, 0, { scale: s, flip: m.flip });
    cx.restore();
  }
  function hitMob(px, py) {
    let best = null;
    for (const m of mobs) {
      const a = SHEETS['mon/' + m.id].idle, s = sc(m), top = m.y - m.hop - a[4] * s, bot = top + a[2] * s;
      if (Math.abs(px - m.x) < a[1] * s / 2 + 6 && py > top - 4 && py < bot + 4 && (!best || m.y > best.y)) best = m;
    }
    return best;
  }
  function poke(m, px, py) {
    if (m.hop > 0) return;
    m.vy = 260; m.hop = 0.1; m.hurt = 0.45; m.flee = 1.6; m.fx = px; m.fy = py;
    bubbles.push({ x: m.x, y: m.y - SHEETS['mon/' + m.id].idle[4] * sc(m) - 10, t: 1.1, s: m.id.includes('poring') ? '♥' : pick(['!', '!?', '嚇！']) });
    try { Audio_.play(m.id.includes('poring') ? 'equip' : 'enemy_hit', 0.25); } catch (e) { }
  }

  // ---- 營火 ----
  function placeFire() {
    const b = document.getElementById('board'), r = b ? b.getBoundingClientRect() : { left: W / 2, right: W / 2, top: H / 2, bottom: H / 2 };
    if (r.left > 120) fire = { x: r.left / 2, y: H * 0.66 };
    else if (W - r.right > 120) fire = { x: r.right + (W - r.right) / 2, y: H * 0.66 };
    else if (H - r.bottom > 90) fire = { x: W * 0.16, y: r.bottom + (H - r.bottom) / 2 };
    else fire = { x: Math.max(70, W * 0.12), y: 74 };
  }
  function updFire(dt) {
    for (let i = 0; i < 45 * dt + (Math.random() < 45 * dt % 1 ? 1 : 0); i++) parts.push({ x: fire.x + rnd(-9, 9), y: fire.y - 4, vx: rnd(-8, 8), vy: rnd(-75, -40), l: rnd(0.45, 0.9), m: 0, r: rnd(4, 8), sp: false });
    if (Math.random() < dt * 3) parts.push({ x: fire.x + rnd(-5, 5), y: fire.y - 10, vx: rnd(-20, 20), vy: rnd(-120, -70), l: rnd(1, 1.8), m: 0, r: 1.5, sp: true });
    for (const p of parts) { p.m += dt; p.x += p.vx * dt + (p.sp ? Math.sin(T * 6 + p.y) * 0.4 : 0); p.y += p.vy * dt; }
    parts = parts.filter(p => p.m < p.l);
  }
  function drawFireBase() {
    const { x, y } = fire;
    cx.fillStyle = 'rgba(0,0,0,.3)'; cx.beginPath(); cx.ellipse(x, y + 2, 30, 11, 0, 0, Math.PI * 2); cx.fill();
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; cx.fillStyle = i % 2 ? '#7d7a72' : '#97938a'; cx.beginPath(); cx.ellipse(x + Math.cos(a) * 24, y + Math.sin(a) * 9, 7, 5, 0, 0, Math.PI * 2); cx.fill(); }
    cx.save(); cx.translate(x, y - 2);
    for (const r of [-0.5, 0.5, 0]) { cx.save(); cx.rotate(r); cx.fillStyle = '#5a3818'; cx.fillRect(-17, -3, 34, 6); cx.fillStyle = '#3a2210'; cx.fillRect(-17, -3, 4, 6); cx.fillRect(13, -3, 4, 6); cx.restore(); }
    cx.restore();
  }
  function drawFireGlow() {
    const fl = 0.85 + Math.sin(T * 13) * 0.06 + Math.sin(T * 7.3) * 0.05, R = (110 + PH.dark * 220) * fl;
    const g = cx.createRadialGradient(fire.x, fire.y - 8, 4, fire.x, fire.y - 8, R);
    g.addColorStop(0, `rgba(255,170,70,${0.30 + PH.dark * 0.45})`); g.addColorStop(1, 'rgba(255,120,30,0)');
    cx.globalCompositeOperation = 'lighter'; cx.fillStyle = g; cx.fillRect(fire.x - R, fire.y - 8 - R, R * 2, R * 2);
    for (const p of parts) {
      const k = p.m / p.l;
      if (p.sp) { cx.fillStyle = `rgba(255,200,90,${1 - k})`; cx.fillRect(p.x, p.y, 2, 2); continue; }
      const r = p.r * (1 - k * 0.7), c = k < 0.35 ? '255,230,120' : k < 0.7 ? '255,140,40' : '200,60,20';
      cx.fillStyle = `rgba(${c},${(1 - k) * 0.75})`; cx.beginPath(); cx.arc(p.x, p.y, r, 0, Math.PI * 2); cx.fill();
    }
    cx.globalCompositeOperation = 'source-over';
  }

  // ---- 螢火蟲（夜）／落葉（白天） ----
  function initAmb() {
    flies = Array.from({ length: 28 }, () => ({ x: rnd(0, W), y: rnd(0, H), p: rnd(0, 7), s: rnd(0.5, 1.2) }));
    leaves = Array.from({ length: 12 }, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(0, 6), v: rnd(18, 40), c: pick(['#8fb84a', '#c9b24a', '#b8862e', '#6fa040']) }));
  }
  function drawAmb(dt) {
    if (PH.dark > 0.3) {
      cx.globalCompositeOperation = 'lighter';
      for (const f of flies) {
        f.p += dt * f.s; f.x += Math.cos(f.p * 1.3) * 14 * dt; f.y += Math.sin(f.p) * 10 * dt;
        if (f.x < -10) f.x = W + 10; if (f.x > W + 10) f.x = -10; if (f.y < -10) f.y = H + 10; if (f.y > H + 10) f.y = -10;
        const a = Math.max(0, Math.sin(f.p * 2.2)) * 0.9;
        const g = cx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 9); g.addColorStop(0, `rgba(220,255,120,${a})`); g.addColorStop(1, 'rgba(220,255,120,0)');
        cx.fillStyle = g; cx.fillRect(f.x - 9, f.y - 9, 18, 18);
      }
      cx.globalCompositeOperation = 'source-over';
    } else {
      for (const l of leaves) {
        l.y += l.v * dt; l.x += Math.sin(T + l.r) * 20 * dt + 8 * dt; l.r += dt * 1.6;
        if (l.y > H + 10) { l.y = -10; l.x = rnd(0, W); } if (l.x > W + 10) l.x = -10;
        cx.save(); cx.translate(l.x, l.y); cx.rotate(l.r); cx.scale(1, Math.abs(Math.cos(l.r * 1.7)) * 0.8 + 0.2);
        cx.fillStyle = l.c; cx.beginPath(); cx.ellipse(0, 0, 5, 2.6, 0, 0, Math.PI * 2); cx.fill(); cx.restore();
      }
    }
  }

  // ---- 主迴圈 ----
  function resize() {
    if (!cv) return; W = cv.width = innerWidth; H = cv.height = innerHeight; cx.imageSmoothingEnabled = false;
    pat = IMG.ground0 && IMG.ground0.naturalWidth > 1 ? cx.createPattern(IMG.ground0, 'repeat') : null;
    placeFire();
    for (const m of mobs) { m.x = Math.min(m.x, W - 30); m.y = Math.min(m.y, H - 20); }
  }
  function frame(now) {
    if (!on) return;
    if (document.getElementById('login-wrap').classList.contains('hidden')) { stop(); return; }
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; T += dt;
    if (Math.floor(T) % 30 === 0 && Math.floor(T - dt) % 30 !== 0) PH = phase();
    cx.fillStyle = pat || '#7a8a4a'; cx.fillRect(0, 0, W, H);
    cx.fillStyle = 'rgba(40,30,10,.12)'; cx.fillRect(0, 0, W, H);
    for (const m of mobs) updMob(m, dt);
    updFire(dt);
    drawFireBase();
    for (const m of [...mobs].sort((a, b) => a.y - b.y)) drawMob(m);
    if (PH.dark) { cx.fillStyle = `rgba(8,10,28,${PH.dark})`; cx.fillRect(0, 0, W, H); }
    if (PH.tint) { cx.fillStyle = PH.tint; cx.fillRect(0, 0, W, H); }
    drawFireGlow();
    drawAmb(dt);
    cx.textAlign = 'center'; cx.font = 'bold 16px sans-serif';
    for (const b of bubbles) { b.t -= dt; b.y -= 18 * dt; cx.globalAlpha = Math.min(1, b.t * 2); cx.lineWidth = 3; cx.strokeStyle = '#fff'; cx.strokeText(b.s, b.x, b.y); cx.fillStyle = b.s === '♥' ? '#e0407a' : '#c03020'; cx.fillText(b.s, b.x, b.y); }
    cx.globalAlpha = 1; bubbles = bubbles.filter(b => b.t > 0);
    drawWanted();
    raf = requestAnimationFrame(frame);
  }

  // ---- 布告欄的紙 ----
  function bounty(m) { return Math.max(50, Math.round(m.hp * (m.atk + 5) / 40 / 10) * 10) * (m.boss ? 3 : 1); }
  function rollWanted() {
    const ids = Object.keys(MOBS).filter(id => has(id) && !MOBS[id].still);
    if (!ids.length) return;
    let id; do id = pick(ids); while (ids.length > 1 && wanted && id === wanted);
    wanted = id; const m = MOBS[id];
    const el = document.getElementById('lb-wanted');
    el.innerHTML = `<div class="w-h">懸 賞</div><div class="w-sub">WANTED</div><canvas id="lb-wcv" width="200" height="120"></canvas>
      <div class="w-name">${m.name}${m.boss ? '<span class="w-boss">首領</span>' : ''}</div>
      <div class="w-pr">賞金 <b>${bounty(m).toLocaleString()}</b> Zeny</div>`;
    el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip');
  }
  function drawWanted() {
    const c = document.getElementById('lb-wcv'); if (!c || !wanted) return;
    const g = c.getContext('2d'), key = 'mon/' + wanted, sh = SHEETS[key], a = sh.idle;
    const s = Math.min(2, (c.height - 10) / a[2], (c.width - 10) / a[1]);
    g.clearRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false;
    RoSprite.draw(g, IMG[key], sh, 'idle', T, c.width / 2, c.height - 6 - (a[2] - a[4]) * s, { scale: s, flip: !!MOBS[wanted].rflip });
  }
  function fillNews() {
    const L = window.RO_CHANGELOG || [], e = L[0], el = document.getElementById('lb-news'); if (!e) { el.classList.add('hidden'); return; }
    const short = t => { t = t.replace(/<[^>]+>/g, ''); const i = t.indexOf('：'); t = i > 0 && i < 30 ? t.slice(0, i) : t; return t.length > 34 ? t.slice(0, 33) + '…' : t; };
    el.innerHTML = `<div class="n-h">最新消息</div><div class="n-v">v${e.v}・${e.date || ''}</div><ul>${e.items.slice(0, 3).map(t => `<li>${short(t)}</li>`).join('')}</ul><a href="#" id="lb-news-more">看完整更新紀錄 ›</a>${installHTML()}`;
    wireInstall();
    document.getElementById('lb-news-more').onclick = ev => { ev.preventDefault(); try { toggleWin('changelog'); } catch (e) { } };
  }
  // ---- 安裝成 App（PWA） ----
  let deferred = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; const el = document.getElementById('lb-news'); if (el && on) fillNews(); });
  addEventListener('appinstalled', () => { deferred = null; try { toast('已安裝！之後可以從桌面／主畫面直接開啟。'); } catch (e) { } if (on) fillNews(); });
  const standalone = () => matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function installHTML() {
    if (standalone() || location.protocol === 'file:') return '';
    if (deferred) return '<button class="btn" id="lb-install">安裝成 App</button>';
    if (isIOS()) return '<div class="n-ios">iPhone／iPad：點 Safari 下方的「分享」→「加入主畫面」就能安裝。</div>';
    return '';
  }
  function wireInstall() {
    const b = document.getElementById('lb-install'); if (!b) return;
    b.onclick = async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (e) { } deferred = null; fillNews(); };
  }
  function fillTip(step) {
    tipI = (tipI + (step || 0) + TIPS.length) % TIPS.length;
    document.getElementById('lb-tip').innerHTML = `<div class="t-h">今日小提示</div><div class="t-b">${TIPS[tipI]}</div><div class="t-n">點一下看下一條・${tipI + 1}/${TIPS.length}</div>`;
  }

  function start() {
    cv = document.getElementById('login-bg'); cx = cv.getContext('2d');
    if (!cv._wired) {
      cv._wired = true;
      addEventListener('resize', () => on && resize());
      cv.addEventListener('pointerdown', e => { const m = hitMob(e.clientX, e.clientY); if (m) poke(m, e.clientX, e.clientY); });
      cv.addEventListener('pointermove', e => { cv.style.cursor = hitMob(e.clientX, e.clientY) ? 'pointer' : ''; });
      document.getElementById('lb-wanted').onclick = () => { rollWanted(); try { Audio_.play('equip', 0.2); } catch (e) { } };
      document.getElementById('lb-tip').onclick = () => fillTip(1);
    }
    document.getElementById('title').classList.add('login-mode');
    cv.classList.remove('hidden'); document.getElementById('login-wrap').classList.remove('leaving');
    PH = phase(); resize();
    if (!mobs.length) { for (let i = 0; i < 9; i++) { const m = newMob(); if (m) mobs.push(m); } initAmb(); }
    rollWanted(); fillNews(); tipI = Math.floor(Math.random() * TIPS.length); fillTip(0);
    requestAnimationFrame(() => placeFire());
    Audio_.music(BGM);
    if (!on) { on = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function stop() {
    on = false; cancelAnimationFrame(raf);
    if (cv) cv.classList.add('hidden');
    document.getElementById('title').classList.remove('login-mode');
  }
  function outro() {
    const w = document.getElementById('login-wrap'); if (w.classList.contains('hidden')) return Promise.resolve();
    w.classList.add('leaving'); try { Audio_.play('equip', 0.3); } catch (e) { }
    return new Promise(r => setTimeout(r, 520));
  }
  window.LoginScene = { start, stop, outro, TIPS, get mobs() { return mobs; } };
})();
