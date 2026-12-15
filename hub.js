/* 仙境傭兵團 — 傭兵團駐地（大廳）
 * 大廳變成一個小廣場：NPC 代表各種功能，點 NPC → RO 風格對話框 → 打開對應的面板
 * 傭兵團成員站在駐地裡：隊伍（隊長＋同行隊友）圍在營火旁，其他人站在招募官附近；點成員可以設隊長、加入／離開隊伍
 * 3D：world3d.js 的駐地場景；2D：俯視的地面 + 同樣的 NPC（試作，設定或 V 鍵切換）
 * 這個檔案在 game.js 之後載入，直接使用 game.js 的全域函式（GUILD、members、drawDoll、renderLobby…）
 */
const HUB_NPC = [
  { id: 'coach', spr: 'npc/1_m_jobguider', name: '車夫 羅伊', x: -70, y: -330,
    talk: () => readRun() ? ['你的隊伍還在戰場上呢。要我載你回去嗎？'] : ['馬車隨時可以出發！說吧，這次要去哪裡？', '大嘴鳥今天精神很好，跑得特別快。', '聽說吉芬那邊的獸人最近很不安分……要小心啊。'],
    opts: () => readRun() ? [['繼續遠征', 'cont'], ['放棄並結算', 'abandon'], ['更換坐騎・馬車', 'ride'], ['離開', '']] : [['選擇出征地點', 'p:exp'], ['更換坐騎・馬車', 'ride'], ['離開', '']] },
  { id: 'kafra', spr: 'npc/4_f_kafra7', name: '卡普拉職員 蒂娜', x: -300, y: -270,
    talk: () => ['歡迎使用卡普拉服務！傭兵團的物品都替您好好保管著喔。', '卡普拉服務永遠站在您這邊～', '倉庫裡的東西太多了嗎？不需要的可以分解換成資金喔。'],
    opts: () => [['使用倉庫', 'p:stash'], ['離開', '']] },
  { id: 'refine', spr: 'npc/2_m_oldblsmith', name: '鐵匠 霍爾德', x: 300, y: -270,
    talk: () => ['哼，又拿來一堆破銅爛鐵？……讓老夫看看。', '安全精煉值以內，老夫保證不會失手。超過了嘛……就看你的運氣。', '爐火正旺，要精煉還是要打新傢伙？', '自己打的裝備，可以刻上自己的名字。'],
    opts: () => [['精煉裝備', 'p:refine'], ['鑄造裝備', 'p:craft'], ['什麼是安全精煉值？', 'say:精煉值在安全範圍內一定成功；超過之後成功率會越來越低，失敗的話裝備會損壞。帶著「鐵匠的祝福」就只會掉一級。'], ['離開', '']] },
  { id: 'card', spr: 'npc/4_m_humerchant', name: '旅行商人 卡洛', x: -470, y: -60,
    talk: () => ['嘿嘿，卡片這玩意兒，插對了可是能改變命運的。', '集滿一整套的話……效果可不只是加起來那麼簡單。', '要插卡嗎？手續費嘛，好說好說。'],
    opts: () => [['插卡・拆卡', 'p:card'], ['離開', '']] },
  { id: 'recruit', spr: 'npc/1_m_knightmaster', name: '騎士團長 雷歐', x: -450, y: 200,
    talk: () => [`${GUILD.name}的名聲越來越響亮了。想再招募新人嗎？`, '我這邊有不少想出人頭地的年輕人。', '隊伍最多帶 2 名同行的隊友，選人要看清楚職業搭配。'],
    opts: () => [['招募新成員', 'new'], ['管理成員（裝備、解雇）', 'p:members'], ['離開', '']] },
  { id: 'style', spr: 'npc/1_f_maria', name: '造型師 瑪莉亞', x: 450, y: 200,
    talk: () => ['哎呀，頭髮亂糟糟的！讓我幫你打理一下吧～', '新的頭飾？戴上試試看，一定很好看！', '外觀要先拿到對應的頭飾或武器才能換喔。'],
    opts: () => [['變更外觀（隊長）', 'look'], ['離開', '']] },
  { id: 'lib', spr: 'npc/1_f_librarygirl', name: '圖書館員 艾琳', x: -250, y: 330,
    talk: () => ['這裡記錄著傭兵團見過的所有裝備、卡片與功績。', '每完成一項成就，傭兵團的名聲就會更響亮。', '安靜……這裡是圖書館喔。'],
    opts: () => [['圖鑑・成就', 'w:coll'], ['離開', '']] },
  { id: 'board', spr: 'npc/2_bulletin_board', name: '告示板', x: 250, y: 330, board: true,
    talk: () => [`傭兵團公告　目前版本 v${BOOT_VERSION}`],
    opts: () => [['更新紀錄', 'w:changelog'], ['遊戲說明', 'w:help'], ['設定', 'w:settings'], ['離開', '']] },
  { id: 'sage', spr: 'npc/4_m_oldscholar', name: '老學者 赫曼', x: 470, y: -60,
    talk: () => [`研究點數 ${fmt(GUILD.rp)} 點、硬木 ${(GUILD.mats && GUILD.mats.hard) || 0} 個……嗯，再給我一點時間整理資料。`, '傭兵團的科技樹還在研究中，之後就能用研究點數強化整個傭兵團了。'],
    opts: () => [['傭兵團科技樹（籌備中）', 'say:還在整理資料，之後開放。研究點數、成就點數和硬木都先好好存著吧。'], ['離開', '']] },
];
const HUB_WAGON = { x: 90, y: -345 }, HUB_PECO = { x: 18, y: -318 };

// ---------- 坐騎與馬車（v0.2.23.0：目前只是外觀，之後再加功能） ----------
// 存在 GUILD.ride = { mount, wagon }。駐地、出征前夜都會畫選好的坐騎和馬車。
const RIDE_MOUNTS = [
  { id: 'peco', name: '大嘴鳥', spr: 'npc/4_pecopeco', sc: 0.9, desc: '傭兵團的老夥伴，跑得快又可靠。' },
  { id: 'grand', name: '七彩大嘴鳥', spr: 'mon/grand_peco', sc: 0.85, desc: '羽毛五顏六色，走到哪裡都很顯眼。' },
  { id: 'tur', name: '火雞大嘴鳥', spr: 'mon/turpeco', sc: 0.9, desc: '節慶限定的打扮，尾巴的羽毛是驕傲。' },
  { id: 'camel', name: '駱駝', spr: 'npc/4_dst_camel', sc: 0.8, dx: -14, desc: '沙漠商隊的坐騎，背得動很多行李。' },
  { id: 'cow', name: '白牛', spr: 'npc/4_white_cow', sc: 0.85, dx: -8, desc: '力氣很大的老實傢伙，拉車又穩又慢。' },
];
// 馬車漆色：用合成模式上色（不讀像素，file:// 也能用）。[合成模式, 顏色]
const RIDE_WAGONS = [
  { id: 'plain', name: '原木馬車', desc: '最普通的木頭馬車。' },
  { id: 'walnut', name: '胡桃木馬車', tint: [['multiply', 'rgba(150,95,60,1)']], desc: '深色的胡桃木，看起來沉穩可靠。' },
  { id: 'red', name: '紅漆馬車', tint: [['color', 'rgba(190,45,35,.55)']], desc: '漆成鮮紅色，遠遠就認得出來。' },
  { id: 'blue', name: '皇家藍馬車', tint: [['color', 'rgba(45,90,200,.5)']], desc: '普隆德拉皇家風格的藍色。' },
  { id: 'green', name: '森林綠馬車', tint: [['color', 'rgba(55,140,70,.48)']], desc: '斐揚森林的顏色，不太顯眼。' },
  { id: 'black', name: '漆黑馬車', tint: [['color', 'rgba(60,60,70,.8)'], ['multiply', 'rgba(110,110,120,1)']], desc: '黑得發亮，有點神秘。' },
  { id: 'gold', name: '金飾馬車', tint: [['color', 'rgba(225,175,50,.6)'], ['screen', 'rgba(45,32,0,1)']], desc: '鑲上金邊的豪華馬車。' },
];
const RIDE_WAGON_SPR = 'npc/4_ep18_wagon';
function rideOf() {
  const r = (GUILD && GUILD.ride) || {};
  return { mount: RIDE_MOUNTS.find(x => x.id === r.mount) || RIDE_MOUNTS[0], wagon: RIDE_WAGONS.find(x => x.id === r.wagon) || RIDE_WAGONS[0] };
}
// 上色後的馬車圖：IMG / SHEETS 多一個 key（npc/4_ep18_wagon#red）
function rideWagonKey(w) {
  if (!w.tint) return RIDE_WAGON_SPR;
  const k = RIDE_WAGON_SPR + '#' + w.id, src = IMG[RIDE_WAGON_SPR];
  if (!IMG[k] && src && src.width) {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    for (const [op, col] of w.tint) { g.globalCompositeOperation = op; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); }
    g.globalCompositeOperation = 'destination-in'; g.drawImage(src, 0, 0);
    c.complete = true; c.naturalWidth = c.width;   // RoSprite.draw 會檢查這兩個（canvas 本身沒有）
    IMG[k] = c; SHEETS[k] = SHEETS[RIDE_WAGON_SPR];
  }
  return IMG[k] ? k : RIDE_WAGON_SPR;
}
// 在 (x, y) 畫馬車＋坐騎（馬車中心在 x；坐騎在左前方）。k = 整體縮放
function drawRide(g, t, x, y, k, r = rideOf()) {
  const wk = rideWagonKey(r.wagon), m = r.mount;
  const draw = (key, px, py, sc) => { const img = IMG[key]; if (img) RoSprite.draw(g, img, SHEETS[key], 'idle', t, px, py, { scale: sc }); };
  const sh = (px, py, s) => { g.save(); g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(px, py, 16 * s, 6 * s, 0, 0, Math.PI * 2); g.fill(); g.restore(); };
  sh(x, y, 2.2 * k); draw(wk, x, y, k);
  const mx = x + (-72 + (m.dx || 0)) * k, my = y + 27 * k;
  sh(mx, my, 1.2 * k * (m.sc / 0.9)); draw(m.spr, mx, my, m.sc * k);
}
// 選擇視窗
let rideTab = 'mount', rideRaf = 0;
function rideOpen() {
  hubCloseDlg();
  let el = $('#ride-dlg');
  if (!el) { el = document.createElement('div'); el.id = 'ride-dlg'; el.className = 'win'; $('#hub-ui').appendChild(el); }
  el.classList.remove('hidden'); rideRender();
  cancelAnimationFrame(rideRaf); const loop = ts => { if (!$('#ride-dlg') || $('#ride-dlg').classList.contains('hidden') || !hubOn) return; rideAnim(ts / 1000); rideRaf = requestAnimationFrame(loop); }; rideRaf = requestAnimationFrame(loop);
}
function rideClose() { const el = $('#ride-dlg'); if (el) el.classList.add('hidden'); cancelAnimationFrame(rideRaf); }
function rideRender() {
  const r = rideOf(), list = rideTab === 'mount' ? RIDE_MOUNTS : RIDE_WAGONS, cur = rideTab === 'mount' ? r.mount : r.wagon;
  $('#ride-dlg').innerHTML = `<div class="win-title">坐騎與馬車<span class="dim">出征時隊伍搭乘</span><span class="x" data-ride="close">✕</span></div>
    <div class="ride-body">
      <div class="ride-prev"><canvas id="ride-cv" width="300" height="170"></canvas><div class="ride-now"><b>${r.mount.name}</b>＋<b>${r.wagon.name}</b></div><div class="small dim">目前只是外觀，之後會加上各自的功能。</div></div>
      <div class="ride-pick">
        <div class="tabs"><button class="btn small ${rideTab === 'mount' ? 'on' : ''}" data-ride="tab:mount">坐騎</button><button class="btn small ${rideTab === 'wagon' ? 'on' : ''}" data-ride="tab:wagon">馬車</button></div>
        <div class="ride-list">${list.map(x => `<div class="ride-it ${x === cur ? 'on' : ''}" data-ride="set:${x.id}"><canvas width="96" height="80" data-rcv="${x.id}"></canvas><b>${x.name}</b><span class="small">${x.desc}</span></div>`).join('')}</div>
      </div>
    </div>`;
}
function rideAnim(t) {
  const cv = $('#ride-cv'); if (!cv) return;
  const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
  g.fillStyle = 'rgba(120,150,80,.35)'; g.beginPath(); g.ellipse(150, 128, 140, 36, 0, 0, Math.PI * 2); g.fill();
  drawRide(g, t, 185, 118, 1.15);
  const r = rideOf();
  for (const c of document.querySelectorAll('#ride-dlg [data-rcv]')) {
    const id = c.dataset.rcv, gg = c.getContext('2d'); gg.setTransform(1, 0, 0, 1, 0, 0); gg.clearRect(0, 0, c.width, c.height);
    if (rideTab === 'mount') { const m = RIDE_MOUNTS.find(x => x.id === id), img = IMG[m.spr]; if (img) RoSprite.draw(gg, img, SHEETS[m.spr], 'idle', t, 48, 72, { scale: 0.72 * m.sc / 0.9 }); }
    else { const w = RIDE_WAGONS.find(x => x.id === id), k = rideWagonKey(w); if (IMG[k]) RoSprite.draw(gg, IMG[k], SHEETS[k], 'idle', t, 50, 66, { scale: 0.68 }); }
  }
}
function rideAction(a) {
  const [k, v] = a.split(':');
  if (k === 'close') return rideClose();
  if (k === 'tab') { rideTab = v; return rideRender(); }
  if (k === 'set') { const r = rideOf(); GUILD.ride = { mount: r.mount.id, wagon: r.wagon.id, [rideTab]: v }; saveGuild(); Audio_.play('equip', 0.4); rideRender(); hubReact('coach', pick(['好眼光！', '這個不錯喔！', '換好了，隨時可以出發！'])); }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-ride]'); if (b && !G) rideAction(b.dataset.ride); });
const HUB_FIRE = { x: 0, y: 10 };
const hitS = s => (window.TOUCH && TOUCH.on ? Math.max(s, 1) : s);   // 觸控時點擊範圍不跟著縮小（手指比較好點）
function hubZoom2D() { return Math.min(1, VW / 1200); }
function hubZoom3D() { return VW < 800 ? 1.6 : 1; }   // 3D 駐地：畫面窄時鏡頭拉遠
let hubLeader = null, hubSig = '', hubOn = false, hubHit = [], hubHover = null, hubDlgFor = null, hubLastT = 0, hubSay = null;

function hub3D() { return SETTINGS.view3d && window.W3D && W3D.init($('#game3d')) && W3D.buildHub(); }
function hubEnter() {
  hubOn = true;
  $('#title').classList.add('hub'); $('#lobby').classList.add('hidden'); $('#hub-ui').classList.remove('hidden');
  if (GUILD.party) { if (members().some(x => x.id === GUILD.party.leader)) hubLeader = GUILD.party.leader; pickMercs = (GUILD.party.mates || []).filter(id => members().some(x => x.id === id)); pickGuards = (GUILD.party.guards || []).filter(id => members().some(x => x.id === id)); }
  fixLeader(); lobbySel = hubLeader;
  if (hub3D()) { W3D.setMode('hub'); W3D.setView(0, 0.92, hubZoom3D()); }
  for (const x of members()) preloadDoll(x.job, x.sex, x.look, x.equip);
  renderHubUI();
}
function hubLeave() { rideClose(); hubOn = false; $('#title').classList.remove('hub'); $('#hub-ui').classList.add('hidden'); hubCloseDlg(); }
function fixLeader() { const l = members(); if (!l.some(x => x.id === hubLeader)) hubLeader = l.length ? l[0].id : null; pickMercs = pickMercs.filter(id => id !== hubLeader && l.some(x => x.id === id)); pickGuards = pickGuards.filter(id => id !== hubLeader && !pickMercs.includes(id) && l.some(x => x.id === id)); }
function hubLeaderObj() { return members().find(x => x.id === hubLeader) || null; }
function saveParty() { if (hubLeader) { GUILD.party = { leader: hubLeader, mates: pickMercs.slice(), guards: pickGuards.slice() }; saveGuild(); } }

// ---------- 上方資訊列＋左下隊伍 ----------
function renderHubUI() {
  if (!hubOn) return;
  fixLeader(); const run = readRun(), h = hubLeaderObj();
  $('#hub-top').innerHTML = `<b>${GUILD.name}</b><span class="dim">傭兵團駐地</span><span class="sp"></span>
    <span>傭兵團資金 <b>${fmt(GUILD.funds)}</b></span><span>研究點數 <b>${fmt(GUILD.rp)}</b></span><span>成就點數 <b>${fmt(GUILD.ap || 0)}</b></span>
    <button class="btn small" data-hub="p:all">全部面板</button><button class="btn small" data-hub="view">${SETTINGS.view3d ? '切換 2D' : '切換 3D'}</button><button class="btn small" data-hub="w:settings">設定</button>`;
  let s = '<div class="coll-h">隊伍</div>';
  if (run) s += `<div class="small warnc">遠征中：${run.player.name}・第 ${run.day} 天（找傳送師繼續）</div>`;
  if (h) {
    s += `<div class="hp-row lead"><span class="crown">隊長</span><b>${h.name}</b><span class="dim">${JOBS[h.job].name} Lv${h.lv}</span></div>`;
    for (const id of pickMercs) { const x = members().find(m => m.id === id); if (x) s += `<div class="hp-row"><span class="mate">隊友</span><b>${x.name}</b><span class="dim">${JOBS[x.job].name} Lv${x.lv}</span><button class="btn tiny" data-hub="kick:${x.id}">離隊</button></div>`; }
    for (let i = pickMercs.length; i < MERC_MAX; i++) s += `<div class="hp-row empty small dim">（隊友空位：點駐地裡的成員加入）</div>`;
    for (const id of pickGuards) { const x = members().find(m => m.id === id); if (x) s += `<div class="hp-row"><span class="guard">守衛</span><b>${x.name}</b><span class="dim">${JOBS[x.job].name} Lv${x.lv}</span><button class="btn tiny" data-hub="unguard:${x.id}">取消</button></div>`; }
    for (let i = pickGuards.length; i < GUARD_MAX; i++) s += `<div class="hp-row empty small dim">（守衛空位：留守主城、清理附近資源）</div>`;
    s += `<div class="row"><button class="btn small" data-hub="p:exp" ${run ? 'disabled' : ''}>出征…</button><button class="btn small" data-hub="p:stash">成員裝備</button></div>`;
  } else s += '<div class="small dim">還沒有成員，找騎士團長招募吧。</div>';
  $('#hub-party').innerHTML = s;
}

// ---------- 面板（沿用原本的大廳視窗，只顯示需要的部分） ----------
const HUB_PANEL = { stash: ['卡普拉倉庫', 'equip'], refine: ['精煉', 'refine'], craft: ['鑄造', 'craft'], card: ['插卡', 'card'], members: ['傭兵團成員', null], exp: ['出征', null], all: ['傭兵團大廳', null] };
function hubPanel(k, viewId) {
  const L = $('#lobby'); hubCloseDlg(); fixLeader();
  lobbySel = k === 'exp' ? hubLeader : (viewId || hubLeader);
  L.className = 'win hubp m-' + k; const P = HUB_PANEL[k];
  if (P[1]) lobbyTab = P[1];
  $('#lb-ptitle').textContent = P[0];
  L.classList.remove('hidden'); renderLobby();
}
function hubClosePanel() { $('#lobby').classList.add('hidden'); fixLeader(); lobbySel = hubLeader; saveParty(); renderHubUI(); }

// ---------- 對話框 ----------
function hubTalk(n) {
  rideClose(); hubDlgFor = n; const lines = n.talk(), opts = n.opts();
  $('#hub-dlg').innerHTML = `<div class="hd-name">${n.name}</div><div class="hd-text">${pick(lines)}</div><div class="hd-opts">${opts.map(([t, a]) => `<button class="btn" data-hub="${a || 'close'}">${t}</button>`).join('')}</div>`;
  $('#hub-dlg').classList.remove('hidden'); Audio_.play('equip', 0.25);
}
function hubMemberMenu(x) {
  const run = readRun(), away = run && run.player.heroId === x.id, lead = x.id === hubLeader, mate = pickMercs.includes(x.id), grd = pickGuards.includes(x.id);
  hubDlgFor = { id: 'mem:' + x.id, name: `${x.name}（${JOBS[x.job].name} Lv${x.lv}）` };
  const say = lead ? pick(['隊長，下一場要去哪？', '我準備好了！', '大家跟上！']) : mate ? pick(['隨時可以出發。', '有我在，放心吧。', '這次也一起加油！']) : pick(['有什麼吩咐嗎？', '想帶我去冒險嗎？', '在駐地待太久，身體都生鏽了……']);
  const o = [];
  if (!lead) o.push(['設為隊長', 'lead:' + x.id]);
  if (!lead && !mate && pickMercs.length < MERC_MAX) o.push(['加入隊伍（隨行）', 'join:' + x.id]);
  if (!lead && !grd && pickGuards.length < GUARD_MAX) o.push(['擔任守衛（留守主城）', 'guard:' + x.id]);
  if (mate) o.push(['離開隊伍', 'kick:' + x.id]);
  if (grd) o.push(['取消守衛', 'unguard:' + x.id]);
  o.push(['查看裝備', 'eqof:' + x.id], ['外觀造型', 'lookof:' + x.id], ['離開', '']);
  $('#hub-dlg').innerHTML = `<div class="hd-name">${hubDlgFor.name}${lead ? '・隊長' : mate ? '・隊友' : grd ? '・守衛' : ''}</div><div class="hd-text">${away ? '（遠征中）' : say}</div><div class="hd-opts">${o.map(([t, a]) => `<button class="btn" data-hub="${a || 'close'}">${t}</button>`).join('')}</div>`;
  $('#hub-dlg').classList.remove('hidden');
}
function hubCloseDlg() { $('#hub-dlg').classList.add('hidden'); hubDlgFor = null; }
function hubAction(a) {
  const [k, v] = a.split(/:(.*)/s);
  if (k === 'campgo' || k === 'campback') return;
  if (k === 'close' || !a) return hubCloseDlg();
  if (k === 'p') return hubPanel(v);
  if (k === 'w') { hubCloseDlg(); openWin(v); return; }
  if (k === 'say') { $('#hub-dlg .hd-text').textContent = v; return; }
  if (k === 'view') { SETTINGS.view3d = !SETTINGS.view3d; saveSettings(); $('#set-3d').checked = SETTINGS.view3d; if (hub3D()) { W3D.setMode('hub'); W3D.setView(0, 0.92, hubZoom3D()); } renderHubUI(); return; }
  if (k === 'new') { hubCloseDlg(); lobbyAction('new'); return; }
  if (k === 'look') { hubCloseDlg(); lookMember = hubLeader; openWin('look'); return; }
  if (k === 'ride') { rideOpen(); return; }
  if (k === 'cont' || k === 'abandon') { hubCloseDlg(); lobbyAction(k); return; }
  const run = readRun();
  if (k === 'lead') { if (run) { toast('遠征進行中，結束後才能換隊長'); return; } pickMercs = pickMercs.filter(id => id !== v); pickGuards = pickGuards.filter(id => id !== v); hubLeader = lobbySel = v; saveParty(); hubCloseDlg(); renderHubUI(); toast('隊長換人了'); return; }
  if (k === 'join') { pickGuards = pickGuards.filter(id => id !== v); if (pickMercs.length < MERC_MAX && !pickMercs.includes(v)) pickMercs.push(v); saveParty(); hubCloseDlg(); renderHubUI(); return; }
  if (k === 'guard') { pickMercs = pickMercs.filter(id => id !== v); if (pickGuards.length < GUARD_MAX && !pickGuards.includes(v)) pickGuards.push(v); saveParty(); hubCloseDlg(); renderHubUI(); return; }
  if (k === 'unguard') { pickGuards = pickGuards.filter(id => id !== v); saveParty(); hubCloseDlg(); renderHubUI(); return; }
  if (k === 'kick') { pickMercs = pickMercs.filter(id => id !== v); saveParty(); hubCloseDlg(); renderHubUI(); return; }
  if (k === 'eqof') { hubPanel('stash', v); return; }
  if (k === 'lookof') { hubCloseDlg(); lookMember = v; openWin('look'); return; }
}
// NPC 對事件的反應（例如精煉成功／失敗），顯示在 NPC 頭上
function hubReact(id, text) { if (hubOn) hubSay = { id, text, t: performance.now() }; }

// ---------- 場景配置 ----------
function hubActors() {
  const run = readRun(), list = members().filter(x => !(run && run.player.heroId === x.id) && !(run && (run.mercs || []).includes(x.id)));
  const A = [], lead = list.find(x => x.id === hubLeader);
  if (lead) A.push({ m: lead, x: HUB_FIRE.x, y: HUB_FIRE.y + 140, role: 'lead' });
  pickMercs.forEach((id, i) => { const m = list.find(x => x.id === id); if (m) A.push({ m, x: HUB_FIRE.x + (i ? 95 : -95), y: HUB_FIRE.y + 70, role: 'mate', flip: !!i }); });
  pickGuards.forEach((id, i) => { const m = list.find(x => x.id === id); if (m) A.push({ m, x: [-170, 170, 0][i], y: [-40, -40, -95][i], role: 'guard', flip: i === 1 }); });
  const rest = list.filter(x => x !== lead && !pickMercs.includes(x.id) && !pickGuards.includes(x.id));
  rest.forEach((m, i) => A.push({ m, x: -300 + (i % 4) * 55 - Math.floor(i / 4) * 25, y: 120 + Math.floor(i / 4) * 45 + (i % 2) * 12, role: 'idle', flip: true }));
  return A;
}

// ---------- 每格繪製（由 lobbyLoop 呼叫） ----------
function hubFrame(ts) {
  if (!hubOn || !GUILD) return;   // v0.2.24.2：登入／登出切換帳號的空檔 GUILD 是 null
  if (camp) return campFrame(ts);
  { const sig = [members().map(x => x.id + x.lv).join(), hubLeader, pickMercs.join(), pickGuards.join(), GUILD.funds, GUILD.rp, !!readRun()].join('|'); if (sig !== hubSig) { hubSig = sig; renderHubUI(); } }
  const t = ts / 1000, use3D = SETTINGS.view3d && window.W3D && W3D.ok && W3D.mode === 'hub';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  let P;
  if (use3D) {
    const dt = Math.min(0.1, (ts - hubLastT) / 1000 || 0); hubLastT = ts;
    W3D.frameStart(); W3D.update(dt, 0, 40); W3D.render(t);
    ctx.drawImage($('#game3d'), 0, 0, VW, VH);
    P = (x, y) => W3D.project(x, y, 0, {});
  } else {
    const ox = VW / 2, oy = VH / 2 - 20, z = hubZoom2D();   // v0.2.27.0：畫面太窄（手機直向）時縮小，左右的 NPC 才看得到
    P = (x, y) => ({ x: x * z + ox, y: y * z + oy, s: z, w: -y });
    ctx.fillStyle = ctx.createPattern(IMG.ground0, 'repeat'); ctx.save(); ctx.translate(ox, oy); ctx.scale(z, z); ctx.fillRect(-ox / z, -oy / z, VW / z, VH / z);
    ctx.fillStyle = 'rgba(214,190,130,.75)'; ctx.beginPath(); ctx.ellipse(0, 0, 380, 330, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-80, -700, 160, 380);
    ctx.restore();
  }
  // 物件：營火、傳送陣、NPC、成員（由遠到近）
  const L = [], dlgId = hubDlgFor && hubDlgFor.id;
  L.push({ k: 'fire', x: HUB_FIRE.x, y: HUB_FIRE.y });
  { const m = rideOf().mount; L.push({ k: 'wagon', x: HUB_WAGON.x, y: HUB_WAGON.y }, { k: 'peco', x: HUB_PECO.x + (m.dx || 0), y: HUB_PECO.y }); }
  for (const n of HUB_NPC) L.push({ k: 'npc', n, x: n.x, y: n.y });
  for (const a of hubActors()) L.push({ k: 'mem', a, x: a.x, y: a.y });
  for (const o of L) o.q = P(o.x, o.y);
  L.sort((a, b) => b.q.w - a.q.w);
  hubHit = [];
  const at = (o) => { const q = o.q; ctx.setTransform(q.s, 0, 0, q.s, q.x - q.s * o.x, q.y - q.s * o.y); };
  for (const o of L) {
    at(o);
    if (o.k === 'fire') { drawSprite('npc/4_firering', 'idle', t, o.x, o.y + 4, { scale: 0.45 }); drawSprite('npc/4_bonfire', 'idle', t, o.x, o.y, { scale: 1.5 }); continue; }
    if (o.k === 'wagon' || o.k === 'peco') {   // v0.2.23.0：坐騎與馬車可以換（點一下開選擇視窗）
      const r = rideOf(), hv = hubHover === 'ride';
      if (hv) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,240,150,.22)'; ctx.beginPath(); ctx.ellipse(o.x, o.y, o.k === 'wagon' ? 44 : 26, o.k === 'wagon' ? 15 : 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
      if (o.k === 'wagon') { shadow(o.x, o.y, 2.2); drawSprite(rideWagonKey(r.wagon), 'idle', t, o.x, o.y, { scale: 1 }); hubHit.push({ ride: true, x0: o.q.x - 55 * hitS(o.q.s), x1: o.q.x + 55 * hitS(o.q.s), y0: o.q.y - 70 * hitS(o.q.s), y1: o.q.y + 20 * hitS(o.q.s), w: o.q.w }); }
      else { shadow(o.x, o.y, 1.2 * r.mount.sc / 0.9); drawSprite(r.mount.spr, 'idle', t, o.x, o.y, { scale: r.mount.sc }); hubHit.push({ ride: true, x0: o.q.x - 30 * hitS(o.q.s), x1: o.q.x + 30 * hitS(o.q.s), y0: o.q.y - 80 * hitS(o.q.s), y1: o.q.y + 15 * hitS(o.q.s), w: o.q.w }); }
      if (hv && o.k === 'wagon') nameTag(`${r.mount.name}＋${r.wagon.name}（點一下更換）`, o.x, o.y + 20, '#fff6a0');
      continue;
    }
    const hov = hubHover && (hubHover === o.n || hubHover === (o.a && o.a.m.id));
    if (o.k === 'npc') {
      const n = o.n; shadow(o.x, o.y, n.board ? 0.8 : 1);
      if (hov || dlgId === n.id) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,240,150,.25)'; ctx.beginPath(); ctx.ellipse(o.x, o.y, 26, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
      drawSprite(n.spr, 'idle', t, o.x, o.y, { scale: 1 });
      nameTag(n.name, o.x, o.y + 16, hov ? '#fff6a0' : '#ffffff');
      if (hubSay && hubSay.id === n.id && performance.now() - hubSay.t < 3500) bubble(hubSay.text, o.x, o.y - 115);
      const h = (SHEETS[n.spr].idle[2] || 100);
      hubHit.push({ n, x0: o.q.x - 28 * hitS(o.q.s), x1: o.q.x + 28 * hitS(o.q.s), y0: o.q.y - h * hitS(o.q.s), y1: o.q.y + 20 * hitS(o.q.s), w: o.q.w });
    } else {
      const { m, role, flip } = o.a;
      shadow(o.x, o.y);
      if (role === 'lead') { const pu = 0.55 + Math.sin(t * 4) * 0.2; ctx.save(); ctx.lineWidth = 2.5; ctx.strokeStyle = `rgba(80,230,255,${pu})`; ctx.fillStyle = 'rgba(80,230,255,.16)'; ctx.beginPath(); ctx.ellipse(o.x, o.y, 21, 8.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore(); }
      else if (role === 'guard') { ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,200,90,.6)'; ctx.beginPath(); ctx.ellipse(o.x, o.y, 19, 7.5, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
      else if (role === 'mate') { ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(140,255,150,.55)'; ctx.beginPath(); ctx.ellipse(o.x, o.y, 19, 7.5, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
      drawDoll(ctx, m.job, m.sex, m.look, m.equip, role === 'idle' ? 'idle' : 'ready', t + (m.id.length % 7) * 0.13, o.x, o.y, { flip: role === 'lead' ? false : flip });
      nameTag(m.name + (role === 'lead' ? '（隊長）' : role === 'mate' ? '（隊友）' : role === 'guard' ? '（守衛）' : ''), o.x, o.y + 16, role === 'lead' ? '#9ff0ff' : role === 'mate' ? '#b0ffb0' : role === 'guard' ? '#ffd88a' : hov ? '#fff6a0' : '#e8e8e8');
      hubHit.push({ mem: m.id, x0: o.q.x - 22 * hitS(o.q.s), x1: o.q.x + 22 * hitS(o.q.s), y0: o.q.y - 85 * hitS(o.q.s), y1: o.q.y + 20 * hitS(o.q.s), w: o.q.w });
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
// v0.2.27.0：字的大小不跟著駐地縮放變小（手機直向時駐地縮成約 0.55 倍）；觸控時字再大一點
function tagPx(px) { const a = ctx.getTransform().a || 1; return (window.TOUCH && TOUCH.on ? px * 1.5 : px) / a; }
function nameTag(s, x, y, col) { const f = tagPx(12); ctx.font = f + 'px "Microsoft JhengHei", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = f / 4; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y); }
function bubble(s, x, y) {
  const f = tagPx(12), k = f / 12; ctx.font = 'bold ' + f + 'px "Microsoft JhengHei", sans-serif'; const w = Math.min(260 * k, ctx.measureText(s).width + 18 * k);
  ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = '#6a7aa0'; ctx.lineWidth = 1.5 * k;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 26 * k, w, 24 * k, 6 * k); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#333'; ctx.textAlign = 'center'; ctx.fillText(s, x, y - 9 * k, w - 12 * k);
}
function hubPick(mx, my) { let best = null; for (const h of hubHit) if (mx >= h.x0 && mx <= h.x1 && my >= h.y0 && my <= h.y1 && (!best || h.w < best.w)) best = h; return best; }

// ---------- 輸入 ----------
(function setupHubInput() {
  const cv = document.getElementById('game');
  let drag = null;
  cv.addEventListener('mousemove', e => {
    if (G || !hubOn) return;
    if (drag && window.W3D && W3D.mode === 'hub') { W3D.rotate(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; }
    const h = hubPick(e.clientX, e.clientY); hubHover = h ? (h.n || h.mem || (h.ride && 'ride')) : null; cv.style.cursor = h ? 'pointer' : '';
  });
  cv.addEventListener('mousedown', e => {
    if (G || !hubOn) return;
    if (e.button === 2) { drag = { x: e.clientX, y: e.clientY }; return; }
    if (e.button === 1) { if (window.W3D && W3D.mode === 'hub') W3D.setView(0, 0.92, hubZoom3D()); e.preventDefault(); return; }
    if (!$('#lobby').classList.contains('hidden')) return;
    const h = hubPick(e.clientX, e.clientY);
    if (!h) { hubCloseDlg(); return; }
    if (h.ride) { rideOpen(); return; }
    if (h.n) hubTalk(h.n); else { const m = members().find(x => x.id === h.mem); if (m) hubMemberMenu(m); }
  });
  addEventListener('mouseup', () => { drag = null; });
  cv.addEventListener('wheel', e => { if (!G && hubOn && window.W3D && W3D.mode === 'hub') { W3D.zoomBy(e.deltaY); e.preventDefault(); } }, { passive: false });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-hub]'); if (b && !G) { hubAction(b.dataset.hub); return; }
    if (e.target.id === 'lb-close') hubClosePanel();
  });
  addEventListener('keydown', e => {
    if (G || !hubOn || e.target.tagName === 'INPUT') return;
    if (e.code === 'Escape') { if ($('#ride-dlg') && !$('#ride-dlg').classList.contains('hidden')) rideClose(); else if (!$('#lobby').classList.contains('hidden')) hubClosePanel(); else hubCloseDlg(); }
    if (e.code === 'KeyV') hubAction('view');
  });
})();

// ========================= 出征前夜（營火畫面） =========================
let camp = null, campSparks = [];
function campOpen(h, ids, dg, gids = []) { return Fade.run(() => campOpenNow(h, ids, dg, gids), { text: '出征前夜', sub: dgName(dg), out: 300, min: 700, in: 700 }); }   // v0.2.24.0：過場
function campOpenNow(h, ids, dg, gids = []) {
  camp = { h, ids, dg, gids }; campSparks = [];
  hubCloseDlg(); $('#lobby').classList.add('hidden'); $('#hub-ui').classList.add('hidden');
  for (const m of campParty()) preloadDoll(m.job, m.sex, m.look, m.equip);
  renderCampUI(); $('#camp-ui').classList.remove('hidden');
}
function campClose(now) { if (!now) return Fade.run(() => campClose(true), { out: 250, in: 400 }); camp = null; $('#camp-ui').classList.add('hidden'); $('#hub-ui').classList.remove('hidden'); hideTip(); renderHubUI(); }
function campGo() { const c = camp; if (!c || Fade.busy) return; hubLeader = lobbySel = c.h.id; pickMercs = c.ids.slice(); pickGuards = c.gids.slice(); lobbyAction('go', { campGo: true, campClose: () => campClose(true) }); }
function campParty() { if (!camp) return []; const L = [camp.h]; for (const id of [...camp.ids, ...camp.gids]) { const m = members().find(x => x.id === id); if (m) L.push(Object.assign(Object.create(m), { _guard: camp.gids.includes(id) })); } return L; }
function renderCampUI() {
  const c = camp, d = dgDef(c.dg), i = c.dg.diff, P = campParty();
  const eqHTML = m => EQUIP_SLOTS.map(s => { const it = m.equip[s]; return it ? `<span class="ci r${rarOf(it)}" data-tip="item:${it.uid}"><img src="${iconSrc(it.id)}">${it.rf ? `<i>+${it.rf}</i>` : ''}${it.cards && it.cards.length ? `<b class="cc">${it.cards.length}卡</b>` : ''}</span>` : `<span class="ci empty" title="${SLOT_NAME[s]}（空）"></span>`; }).join('');
  const pack = Object.entries(START_PACK).map(([k, n]) => k === 'zeny' ? `<span class="pk" title="Zeny"><span class="z">Z</span>${n}</span>` : `<span class="pk" title="${RES[k].name}"><img src="${iconSrc(RES[k].icon)}">${n}</span>`).join('');
  $('#camp-ui').innerHTML = `
    <div id="camp-top"><div class="ct-title">出征前夜</div>
      <div>目的地：<b style="color:${DIFFS[i].color}">${dgName(c.dg)}</b>・建議 Lv${d.rec[i]}・掉落 T${d.band[i][0]}～T${d.band[i][1]}（需要 Lv${d.req[i]}）・魔物強度 ×${DIFFS[i].hp}</div>
      ${c.h.lv < d.rec[i] ? `<div class="warnc">隊長 ${c.h.name} 的等級低於建議等級</div>` : ''}</div>
    <div id="camp-party">${P.map((m, k) => `<div class="cp-card"><div class="cp-h"><span class="${!k ? 'crown' : m._guard ? 'guard' : 'mate'}">${!k ? '隊長' : m._guard ? '守衛' : '隊友'}</span><b>${m.name}</b><span class="dim">${JOBS[m.job].name} Lv${m.lv}</span></div><div class="cp-eq">${eqHTML(m)}</div></div>`).join('')}</div>
    <div id="camp-pack"><div class="coll-h">行囊</div><div class="small dim">起始補給</div><div class="pk-row">${pack}</div>
      <div class="pk-slot lock"><span>🗿</span><div><b>神器・雕像</b><div class="small dim">整局生效的加成（籌備中）</div></div></div>
      <div class="pk-slot lock"><span>🐾</span><div><b>寵物</b><div class="small dim">一起出征的夥伴（籌備中）</div></div></div></div>
    <div id="camp-btns"><button class="btn" data-hub="campback">返回駐地</button><button class="btn big" data-hub="campgo">出發！</button></div>`;
}
function campFrame(ts) {
  const t = ts / 1000, W = VW, H = VH, cx = W / 2, cy = H * 0.52;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // 夜空、星星、遠方樹影
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.45); sky.addColorStop(0, '#060a1c'); sky.addColorStop(1, '#1c2440');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; for (let k = 0; k < 70; k++) { const x = (k * 137.5) % W, y = (k * 71.3) % (H * 0.32); ctx.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t * 0.7 + k)); ctx.fillRect(x, y, 1.5, 1.5); } ctx.globalAlpha = 1;
  ctx.fillStyle = '#0b1410'; ctx.beginPath(); ctx.moveTo(0, H * 0.42);
  for (let x = 0; x <= W; x += 30) ctx.lineTo(x, H * 0.33 + Math.sin(x * 0.013) * 18 + Math.sin(x * 0.051) * 10 - ((x * 7) % 23));
  ctx.lineTo(W, H * 0.42); ctx.closePath(); ctx.fill();
  // 地面
  ctx.save(); ctx.translate(0, H * 0.4); ctx.scale(1.6, 1.0); ctx.fillStyle = ctx.createPattern(IMG.ground2, 'repeat'); ctx.fillRect(0, 0, W, H); ctx.restore();
  // 物件（由後往前）：馬車、大嘴鳥、營火、隊伍
  const S = 1.7, P = campParty(), seats = [[-150, 30, true], [150, 30, false], [10, -62, false], [-300, -10, true], [300, -10, false], [-105, -95, true]];
  const wx = W * 0.9, wy = cy - 80;
  const L = [{ y: wy + 18, f: () => drawRide(ctx, t, wx, wy, 1.6) },   // v0.2.23.0：畫選好的坐騎與馬車
    { y: cy, f: () => { drawSprite('npc/4_firering', 'idle', t, cx, cy + 8, { scale: 0.9 }); drawSprite('npc/4_bonfire', 'idle', t, cx, cy, { scale: 2 }); } }];
  P.forEach((m, k) => { const [dx, dy, fl] = seats[k]; L.push({ y: cy + dy, f: () => {
    ctx.save(); ctx.translate(cx + dx, cy + dy); ctx.scale(S, S); shadow(0, 0, 1); drawDoll(ctx, m.job, m.sex, m.look, m.equip, 'sit', 0, 0, 0, { flip: fl }); ctx.restore();
    ctx.font = 'bold 13px "Microsoft JhengHei", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)'; const nm = m.name + (k ? (m._guard ? '（守衛）' : '') : '（隊長）');
    const ly = dy < 0 ? cy + dy - 100 : cy + dy + 24; ctx.strokeText(nm, cx + dx, ly); ctx.fillStyle = !k ? '#9ff0ff' : m._guard ? '#ffd88a' : '#b0ffb0'; ctx.fillText(nm, cx + dx, ly); } }); });
  L.sort((a, b) => a.y - b.y); for (const o of L) o.f();
  // 夜色＋營火光
  const lc = lightCtx; if (lightCv.width !== W || lightCv.height !== H) { lightCv.width = W; lightCv.height = H; }
  lc.globalCompositeOperation = 'source-over'; lc.clearRect(0, 0, W, H); lc.fillStyle = 'rgba(6,10,30,.62)'; lc.fillRect(0, 0, W, H);
  lc.globalCompositeOperation = 'destination-out';
  const fr = 340 + Math.sin(t * 9) * 8 + Math.sin(t * 23) * 4, g = lc.createRadialGradient(cx, cy - 20, 30, cx, cy - 20, fr); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  lc.fillStyle = g; lc.beginPath(); lc.arc(cx, cy - 20, fr, 0, Math.PI * 2); lc.fill();
  ctx.drawImage(lightCv, 0, 0);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g2 = ctx.createRadialGradient(cx, cy - 25, 5, cx, cy - 25, 210); g2.addColorStop(0, 'rgba(255,170,70,.35)'); g2.addColorStop(1, 'rgba(255,120,30,0)'); ctx.fillStyle = g2; ctx.fillRect(cx - 230, cy - 250, 460, 460);
  if (campSparks.length < 40 && Math.random() < 0.5) campSparks.push({ x: cx + rnd(-18, 18), y: cy - 40, vx: rnd(-12, 12), vy: rnd(-70, -40), life: rnd(1, 2.2), t0: t });
  for (const s of campSparks) { const a = t - s.t0; ctx.fillStyle = `rgba(255,${Math.max(60, 180 - a * 60) | 0},80,${Math.max(0, 1 - a / s.life)})`; ctx.fillRect(s.x + s.vx * a + Math.sin(a * 5 + s.x) * 6, s.y + s.vy * a, 2, 2); }
  campSparks = campSparks.filter(s => t - s.t0 < s.life);
  ctx.restore();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-hub]'); if (!b || G) return; if (b.dataset.hub === 'campgo') campGo(); else if (b.dataset.hub === 'campback') campClose(); });
addEventListener('keydown', e => { if (camp && !G && e.code === 'Escape') campClose(); });
