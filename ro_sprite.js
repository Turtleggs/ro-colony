/* ro_sprite.js — 在 <canvas> 上播放素材庫的 sprite sheet（怪物 / NPC / 職業角色）
 *
 * 用法：
 *   const meta = { idle: [y, w, h, ax, ay, n, ms], walk: [...], ... };   // 取自 catalog_data.js 或 data/*_sheets.json
 *   const img = new Image(); img.src = 'assets/mon/poring.png';
 *   RoSprite.draw(ctx, img, meta, 'walk', timeSeconds, x, y, { flip: true, scale: 1, loop: true, alpha: 1 });
 *
 * (x, y) 是角色腳底的位置。素材原本朝左下（怪物）或右下（職業角色）；flip:true 左右翻轉。
 * data/*_sheets.json 是 {y,w,h,ax,ay,n,ms} 物件格式，本函式兩種格式都接受。
 */
(function (G) {
  function norm(a) { return Array.isArray(a) ? a : [a.y, a.w, a.h, a.ax, a.ay, a.n, a.ms]; }
  const RoSprite = {
    frame(meta, anim, t, loop = true) {
      const a = norm(meta[anim] || meta.idle || Object.values(meta)[0]);
      const i = Math.floor(t * 1000 / Math.max(a[6], 30));
      return loop ? i % a[5] : Math.min(i, a[5] - 1);
    },
    duration(meta, anim) { const a = norm(meta[anim]); return a[5] * a[6] / 1000; },
    draw(ctx, img, meta, anim, t, x, y, o = {}) {
      if (!img.complete || !img.naturalWidth) return;
      const a = norm(meta[anim] || meta.idle || Object.values(meta)[0]);
      const f = RoSprite.frame(meta, anim, t * (o.speed || 1), o.loop !== false), s = o.scale || 1;
      ctx.save(); ctx.translate(x, y); if (o.flip) ctx.scale(-1, 1); ctx.scale(s, s);
      if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, f * a[1], a[0], a[1], a[2], -a[3], -a[4], a[1], a[2]);
      ctx.restore();
    },
  };
  G.RoSprite = RoSprite;
})(typeof window !== 'undefined' ? window : globalThis);

/* RoDoll — 紙娃娃合成（身體 + 頭髮 + 頭飾 + 武器 + 披風），資料取自 data/doll.json
 *   layers: [{ kind: 'body'|'hair'|'hat'|'weapon'|'robe', img, meta }]  （meta = doll.json 的單筆資料）
 *   RoDoll.draw(ctx, layers, 'walk', t, x, y, { back: false, flip: false, scale: 1 })
 * 規則：頭髮／頭飾依「身體的附著點 − 自己的附著點」對齊；武器、披風與身體同原點。
 *       idle / sit 動作所有圖層固定第 0 格（第 1、2 格是頭轉向）。
 *       正面時披風畫在身體後面，背面時畫在最上層。
 */
(function (G) {
  const ORDER_FRONT = ['robe', 'body', 'hair', 'hat', 'weapon'], ORDER_BACK = ['weapon', 'body', 'hair', 'hat', 'robe'];
  function arr(a) { return Array.isArray(a) ? a : [a.y, a.w, a.h, a.ax, a.ay, a.n, a.ms, a.att]; }
  G.RoDoll = {
    draw(ctx, layers, anim, t, x, y, o = {}) {
      const name = anim + (o.back ? '_b' : ''), body = layers.find(l => l.kind === 'body');
      if (!body) return; const B = body.meta.anims[name]; if (!B) return;
      const b = arr(B), still = anim === 'idle' || anim === 'sit';
      const f = still ? 0 : Math.floor(t * 1000 / Math.max(b[6], 30)) % b[5];
      const batt = (b[7] && b[7][f]) || [0, 0];
      const order = o.back ? ORDER_BACK : ORDER_FRONT, s = o.scale || 1;
      ctx.save(); ctx.translate(x, y); if (o.flip) ctx.scale(-1, 1); ctx.scale(s, s); ctx.imageSmoothingEnabled = false;
      for (const kind of order) for (const L of layers) {
        if (L.kind !== kind || !L.img.complete) continue;
        const A = L.meta.anims[name]; if (!A) continue; const a = arr(A);
        const fi = still ? 0 : f % a[5]; let ox = 0, oy = 0;
        if (kind === 'hair' || kind === 'hat') { const at = (a[7] && a[7][fi]) || [0, 0]; ox = batt[0] - at[0]; oy = batt[1] - at[1]; }
        ctx.drawImage(L.img, fi * a[1], a[0], a[1], a[2], ox - a[3], oy - a[4], a[1], a[2]);
      }
      ctx.restore();
    },
  };
  /* RoFx — 播放技能特效 sheet（黑底，請用加色混合）
   *   RoFx.draw(ctx, img, fxMeta, t, x, y, { loop: false, scale: 1 })   fxMeta = data/fx.json 的 str 單筆資料
   *   (x, y) = 特效中心（通常是施法者腳下或目標位置）。回傳 false 表示播放結束。 */
  G.RoFx = {
    draw(ctx, img, m, t, x, y, o = {}) {
      if (!img.complete) return true; let f = Math.floor(t * m.fps);
      if (f >= m.n) { if (!o.loop) return false; f %= m.n; }
      const s = o.scale || 1, cx = (f % m.cols) * m.w, cy = Math.floor(f / m.cols) * m.h;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(img, cx, cy, m.w, m.h, x - m.ox * s, y - m.oy * s, m.w * s, m.h * s); ctx.restore(); return true;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
