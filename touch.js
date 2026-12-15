/* touch.js — 手機／平板觸控操作（v0.2.26.0）
 * 只在觸控裝置啟用（或網址加 ?touch=1 強制開啟、?touch=0 關閉，會記在這個瀏覽器）。
 * - 畫面大小：手機橫向太矮時，把網頁的邏輯寬度放大，讓高度至少 600，原本為電腦設計的介面才放得下。直向時提示轉成橫向。
 * - 遠征中：左下半部按住出現虛擬搖桿（移動）；右下有「採集」（按住）與建造時的「取消」按鈕；技能自動瞄準最近的魔物。
 * - 點一下畫面 = 滑鼠左鍵點一下（選建築、鎖定樹精、找 NPC）；建造／藍圖／拆除模式下手指按住拖曳可以連續放置。
 * - 單指在搖桿以外的地方拖曳 = 轉動 3D 鏡頭；雙指捏合 = 縮放、雙指旋轉 = 轉鏡頭（遠征與駐地都可以）。
 * 做法：不改原本的滑鼠程式，觸控時自己產生對應的 mousemove／mousedown／mouseup 事件；移動用 window.TOUCH_MV 給 updatePlayer 讀。
 */
(function () {
  const G_ = () => (typeof G !== 'undefined' ? G : null);
  const q = new URLSearchParams(location.search).get('touch');
  if (q === '1' || q === '0') { try { localStorage.setItem('ro_touch', q); } catch (e) { } }
  let pref = null; try { pref = localStorage.getItem('ro_touch'); } catch (e) { }
  const ON = pref === '1' || (pref !== '0' && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1 && matchMedia('(hover: none)').matches));
  window.TOUCH = { on: ON };
  window.TOUCH_MV = { x: 0, y: 0 };
  if (!ON) return;
  document.body.classList.add('touch');

  // ---------- 畫面大小：邏輯高度至少 600 ----------
  const MIN_H = 600, MIN_W = 600;
  let vp = document.querySelector('meta[name=viewport]');
  if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; document.head.appendChild(vp); }
  function fitViewport() {
    const land = matchMedia('(orientation: landscape)').matches;
    const a = screen.width, b = screen.height, W = land ? Math.max(a, b) : Math.min(a, b), H = land ? Math.min(a, b) : Math.max(a, b);
    // 橫向：高度至少 MIN_H；直向（v0.2.27.0）：寬度至少 MIN_W，介面改用直向排版（body.portrait）
    const c = land ? (H < MIN_H ? `width=${Math.round(W * MIN_H / H)}, user-scalable=no, viewport-fit=cover` : 'width=device-width, initial-scale=1, user-scalable=no, viewport-fit=cover')
      : (W < MIN_W ? `width=${MIN_W}, user-scalable=no, viewport-fit=cover` : 'width=device-width, initial-scale=1, user-scalable=no, viewport-fit=cover');
    if (vp.content !== c) { vp.content = c; setTimeout(() => dispatchEvent(new Event('resize')), 60); }
    document.body.classList.toggle('portrait', !land);
  }
  fitViewport(); addEventListener('orientationchange', () => setTimeout(fitViewport, 150)); matchMedia('(orientation: landscape)').addEventListener('change', fitViewport);

  // ---------- 介面元素 ----------
  const el = (tag, id, html, parent = document.body) => { const e = document.createElement(tag); e.id = id; if (html) e.innerHTML = html; parent.appendChild(e); return e; };
    const joy = el('div', 'tjoy', '<i></i>');
  const knob = joy.firstChild;
  const hud = document.getElementById('hud') || document.body;
  const tb = el('div', 'tbtns', '<button class="tbtn" id="tb-gather">採集<small>按住</small></button><button class="tbtn hidden" id="tb-cancel">取消</button>', hud);
  const gatherBtn = tb.querySelector('#tb-gather'), cancelBtn = tb.querySelector('#tb-cancel');
  const holdKey = on => { if (KEYB && KEYB.gather) keys[KEYB.gather] = on; gatherBtn.classList.toggle('on', on); };
  gatherBtn.addEventListener('pointerdown', e => { e.preventDefault(); gatherBtn.setPointerCapture(e.pointerId); holdKey(true); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) gatherBtn.addEventListener(ev, () => holdKey(false));
  cancelBtn.addEventListener('click', () => { if (typeof setBuildSel === 'function') setBuildSel(null); demolish = false; bpMode = null; buildDirty = true; });
  { const tip = document.getElementById('hub-tip'); if (tip) tip.textContent = '點 NPC 使用各種功能・點成員設定隊伍或換裝備・單指拖曳旋轉、雙指縮放（3D）'; }
  setInterval(() => {   // 建造／藍圖／拆除模式時顯示「取消」
    const building = !!(G_() && (buildSel || bpMode || demolish));
    cancelBtn.classList.toggle('hidden', !building);
  }, 200);

  // ---------- 技能：自動瞄準 ----------
  if (typeof useSkill === 'function') {
    const orig = useSkill;
    useSkill = function (slot) {
      if (G_() && G.player) {
        const p = G.player, e = typeof nearestEnemy === 'function' ? nearestEnemy(p, 450) : null;
        if (e) { mouse.wx = e.x; mouse.wy = e.y; } else { mouse.wx = p.x + (p.flip ? -120 : 120); mouse.wy = p.y; }
      }
      return orig.apply(this, arguments);
    };
  }

  // ---------- 畫布上的手勢 ----------
  const cv = document.getElementById('game');
  const P = new Map();   // pointerId → { x, y, sx, sy, t, role }
  let joyId = null, joyO = null, gesture = null;
  const JOY_R = 60, TAP_MOVE = 14;
  const fire = (type, x, y, target = cv) => target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1, bubbles: true, cancelable: true }));
  const buildMode = () => !!(G_() && (buildSel || bpMode || demolish));
  const inJoyZone = (x, y) => {
    if (!G_() || G.over) return false;
    if (document.body.classList.contains('portrait')) return buildMode() ? x < innerWidth * 0.35 && y > innerHeight * 0.78 : x < innerWidth * 0.55 && y > innerHeight * 0.55;   // 直向：左下
    return buildMode() ? x < innerWidth * 0.22 && y > innerHeight * 0.55 : x < innerWidth * 0.42 && y > innerHeight * 0.3;
  };
  const cam3d = () => window.W3D && ((G_() && typeof R3D !== 'undefined' && R3D) || (!G_() && W3D.mode === 'hub'));

  function setJoy(x, y) {
    let dx = x - joyO.x, dy = y - joyO.y; const d = Math.hypot(dx, dy);
    if (d > JOY_R) { dx *= JOY_R / d; dy *= JOY_R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const k = Math.hypot(dx, dy) < 10 ? 0 : 1;
    TOUCH_MV.x = k * dx / JOY_R; TOUCH_MV.y = k * dy / JOY_R;
  }
  function endJoy() { joyId = null; TOUCH_MV.x = TOUCH_MV.y = 0; joy.classList.remove('on'); knob.style.transform = ''; }

  cv.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault(); cv.setPointerCapture(e.pointerId);
    const o = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), role: 'tap' };
    if (joyId === null && inJoyZone(e.clientX, e.clientY)) {
      // 搖桿區：先當成「可能是搖桿」，手指拖動了才變搖桿；沒拖動就放開 = 點一下（才能點到左邊的建築）
      o.role = 'joy?'; joyId = e.pointerId; joyO = { x: e.clientX, y: e.clientY };
      joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; joy.classList.add('on'); knob.style.transform = '';
    } else {
      const others = [...P.values()].filter(v => v.role !== 'joy' && v.role !== 'joy?');
      if (others.length >= 1) {   // 第二根手指：變成雙指手勢，原本那根的點擊取消
        for (const v of others) { if (v.role === 'place') fire('mouseup', v.x, v.y, window); v.role = 'pinch'; }
        o.role = 'pinch'; gesture = null;
      } else if (buildMode()) { o.role = 'place'; fire('mousemove', o.x, o.y); fire('mousedown', o.x, o.y); }
    }
    P.set(e.pointerId, o);
  }, { passive: false });

  cv.addEventListener('pointermove', e => {
    const o = P.get(e.pointerId); if (!o) return;
    e.preventDefault();
    const px = o.x, py = o.y; o.x = e.clientX; o.y = e.clientY;
    if (o.role === 'joy?' && Math.hypot(o.x - o.sx, o.y - o.sy) > 10) o.role = 'joy';
    if (o.role === 'joy?') return;
    if (o.role === 'joy') { setJoy(o.x, o.y); return; }
    if (o.role === 'place') { fire('mousemove', o.x, o.y); return; }
    if (o.role === 'tap' && Math.hypot(o.x - o.sx, o.y - o.sy) > TAP_MOVE) o.role = 'drag';
    if (o.role === 'drag') { if (cam3d()) W3D.rotate(o.x - px, o.y - py); return; }
    if (o.role === 'pinch') {
      const f = [...P.values()].filter(v => v.role === 'pinch'); if (f.length < 2) return;
      const [a, b] = f, dist = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x), my = (a.y + b.y) / 2;
      if (!gesture) { gesture = { dist, ang, my, acc: 0 }; return; }
      if (cam3d()) {
        gesture.acc += dist - gesture.dist;
        while (gesture.acc > 28) { W3D.zoomBy(-1); gesture.acc -= 28; }
        while (gesture.acc < -28) { W3D.zoomBy(1); gesture.acc += 28; }
        let da = ang - gesture.ang; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
        W3D.rotate(-da * 260, (my - gesture.my) * 0.8);
      }
      gesture.dist = dist; gesture.ang = ang; gesture.my = my;
    }
  }, { passive: false });

  function up(e) {
    const o = P.get(e.pointerId); if (!o) return;
    P.delete(e.pointerId);
    if (o.role === 'joy?') { endJoy(); if (e.type === 'pointerup' && performance.now() - o.t < 700) { fire('mousemove', o.x, o.y); fire('mousedown', o.x, o.y); fire('mouseup', o.x, o.y, window); } return; }
    if (o.role === 'joy') { endJoy(); return; }
    if (o.role === 'place') { fire('mouseup', o.x, o.y, window); return; }
    if (o.role === 'pinch') { if ([...P.values()].filter(v => v.role === 'pinch').length < 2) gesture = null; return; }
    if (o.role === 'tap' && e.type === 'pointerup' && performance.now() - o.t < 700) { fire('mousemove', o.x, o.y); fire('mousedown', o.x, o.y); fire('mouseup', o.x, o.y, window); }
  }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  addEventListener('blur', () => { endJoy(); holdKey(false); P.clear(); });
  // 離開遊戲畫面（例如開視窗、回駐地）時放開搖桿
  setInterval(() => { if (joyId !== null && (!G_() || G.over)) endJoy(); }, 300);
})();
