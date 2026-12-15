/* 仙境傭兵團 — RO 風格殖民地生存原型
 * 白天：採集、建造、打怪升級；夜晚：魔物從地圖邊緣進攻主城。
 * 平衡數值集中在 CFG / MOBS / BUILD / EQ 這幾張表，方便之後調整。
 */
'use strict';

// ========================= 設定 =========================
const CFG = {
  WORLD: 5440, TILE: 40,               // 地圖格子上限（v0.2.11.0 再放大約 1.3 倍：4200 → 5440）
  WALK: [0.66, 0.82],                  // 每張地圖實際能走的區域佔上限的比例（外圍是走不進去的樹林），避免地圖真的大到跑不完
  DAY_LEN: 375, DUSK_LEN: 20,          // 秒（v0.2.17.0：一天 3 波，白天約 2.5 倍長）
  NIGHT_SPAWN_LEN: 45,                 // 每一波魔物陸續出現的時間
  NIGHT_LEN: 90,                       // 每一波的時限（秒）；首領波沒有時限，首領倒下才結束
  WAVES: 3, WAVE_LULL: 20,             // 一晚幾波、波與波之間休息幾秒（v0.2.17.0）
  RUSH: 2.5, RUSH_BOSS: 1.5,           // 夜晚魔物趕路的速度倍率（進入主城範圍、開始攻擊或被打到就結束）
  BUILD_RADIUS: 760,                   // 可建造範圍（距主城）
  CORE_HP: 3500,
  START_POINTS: 15, POINTS_PER_LV: 5, MAX_LV: 99,
  WIN_NIGHT: 15,                       // 勝利需要撐過的波數（5 晚 × 3 波）
  RESPAWN_TIME: 8,
  SAVE_KEY: 'ro_colony_save_v1',
};
const T = CFG.TILE, GN = CFG.WORLD / T, CX = CFG.WORLD / 2, CY = CFG.WORLD / 2;

// 資源（用 RO 道具圖示）
const RES = {
  wood: { name: '木材', icon: 1019 }, hard: { name: '硬木', icon: 7201 }, stone: { name: '石頭', icon: 7049 }, ore: { name: '鐵礦石', icon: 1002 },
  iron: { name: '鐵', icon: 998 }, herb: { name: '紅色藥草', icon: 507 }, jelly: { name: '傑勒比結晶', icon: 909 },
  oride: { name: '神之金屬', icon: 984 },
  pot_r: { name: '紅色藥水', icon: 501 }, pot_o: { name: '赤色藥水', icon: 502 }, pot_b: { name: '藍色藥水', icon: 505 },
};
// 每次出征的起始行囊（之後的神器／雕像、寵物也會放在這裡）
const START_PACK = { wood: 25, stone: 12, herb: 2, pot_r: 6, pot_b: 1, zeny: 300 };
const RES_SHOW = ['wood', 'hard', 'stone', 'ore', 'iron', 'herb', 'jelly', 'oride'];
// 負重與資源上限（v0.2.10.0）
const WEIGHT = { wood: 1, herb: 1, jelly: 1, stone: 2, ore: 3, hard: 3, iron: 3 };   // 有重量的資源先帶在身上，回主城／倉庫才入帳；Zeny、藥水、神之金屬直接入帳
const CARRY = { base: 20, perStr: 3 };                                               // 負重上限 = 20 + STR × 3
const RES_CAP = { wood: 150, stone: 120, ore: 80, iron: 60, jelly: 100, hard: 30 };   // 主城的基本上限
const STORE_ADD = { wood: 120, stone: 100, ore: 70, iron: 50, jelly: 80, hard: 25 }; // 每座倉庫每一級增加的上限
const DEPOT_R = { core: 130, storage: 100 };                                         // 走到這個距離內自動存入

// ========================= 職業與技能 =========================
const JOBS = {
  swordman: { name: '劍士', wtype: 'sword', range: 58, delay: 0.75, sfxAtk: 'atk_sword', sfxHit: 'hit_sword',
    desc: '近戰坦克。狂擊單體爆發、怒爆範圍擊退、霸體減傷。', base: { str: 5, agi: 2, vit: 4, int: 1, dex: 2, luk: 1 },
    start: 1101, skills: ['bash', 'magnum', 'endure'] },
  archer: { name: '弓箭手', wtype: 'bow', range: 270, delay: 0.85, sfxAtk: 'atk_bow', sfxHit: 'hit_arrow',
    desc: '遠程輸出。二連矢、箭雨覆蓋區域、心神凝聚提升攻速。', base: { str: 1, agi: 4, vit: 2, int: 1, dex: 6, luk: 1 },
    start: 1742, skills: ['double', 'shower', 'conc'] },
  mage: { name: '魔法師', wtype: 'rod', range: 230, delay: 1.0, sfxAtk: 'atk_rod', sfxHit: 'hit_rod',
    desc: '魔法範圍傷害。火箭術、雷擊術、火牆封路，擅長守夜。', base: { str: 1, agi: 2, vit: 2, int: 7, dex: 3, luk: 1 },
    start: 1639, skills: ['firebolt', 'thunder', 'firewall'] },
};
const SKILLS = {
  bash: { name: '狂擊', icon: 'SM_BASH', sp: 8, cd: 1.4, desc: '對游標附近的敵人造成 280% 物理傷害。' },
  magnum: { name: '怒爆', icon: 'SM_MAGNUM', sp: 16, cd: 6, desc: '以自身為中心爆炸，周圍敵人受 180% 火屬性傷害並被擊退。' },
  endure: { name: '霸體', icon: 'SM_ENDURE', sp: 20, cd: 25, desc: '12 秒內受到傷害 -35%，生命自然回復加倍。' },
  double: { name: '二連矢', icon: 'AC_DOUBLE', sp: 10, cd: 1.1, desc: '對游標附近的敵人連射兩箭，每箭 150% 傷害。' },
  shower: { name: '箭雨', icon: 'AC_SHOWER', sp: 18, cd: 5, desc: '在游標位置降下箭雨，範圍內敵人受 2 次 140% 傷害。' },
  conc: { name: '心神凝聚', icon: 'AC_CONCENTRATION', sp: 25, cd: 30, desc: '15 秒內 AGI、DEX +30%，攻擊速度大幅上升。' },
  firebolt: { name: '火箭術', icon: 'MG_FIREBOLT', sp: 12, cd: 1.0, cast: 0.6, desc: '詠唱後朝目標射出多發火箭（等級越高越多），每發 100% 魔攻。' },
  thunder: { name: '雷擊術', icon: 'MG_THUNDERSTORM', sp: 30, cd: 6, cast: 1.2, desc: '在游標位置召喚落雷 4 次，每次 90% 魔攻。' },
  firewall: { name: '火牆', icon: 'MG_FIREWALL', sp: 25, cd: 8, cast: 0.5, desc: '在游標位置立起一道火牆 8 秒，持續灼燒並推回敵人。' },
};

// ========================= 裝備 =========================
// slot: weapon shield head armor garment shoes acc；job: 限定職業（武器）
const EQ = {};
function eq(id, slot, tier, o) { EQ[id] = Object.assign({ id, slot, tier }, o); }
// 劍
eq(1101, 'weapon', 1, { job: 'swordman', atk: 25 }); eq(1104, 'weapon', 1, { job: 'swordman', atk: 36 });
eq(1107, 'weapon', 2, { job: 'swordman', atk: 55 }); eq(1110, 'weapon', 2, { job: 'swordman', atk: 66, bonus: { agi: 2 } });
eq(1113, 'weapon', 3, { job: 'swordman', atk: 92 }); eq(1119, 'weapon', 3, { job: 'swordman', atk: 110, bonus: { luk: 3 } });
eq(1123, 'weapon', 4, { job: 'swordman', atk: 140 }); eq(1148, 'weapon', 4, { job: 'swordman', atk: 150, bonus: { str: 3 } });
eq(1135, 'weapon', 5, { job: 'swordman', atk: 200, bonus: { str: 5, vit: 3 }, note: '狂擊傷害 +50%' });
// 弓
eq(1742, 'weapon', 1, { job: 'archer', atk: 29 }); eq(1721, 'weapon', 2, { job: 'archer', atk: 58 });
eq(1733, 'weapon', 2, { job: 'archer', atk: 52, bonus: { agi: 3 } }); eq(18167, 'weapon', 3, { job: 'archer', atk: 95 });
eq(1734, 'weapon', 3, { job: 'archer', atk: 108, bonus: { str: 2 } }); eq(18176, 'weapon', 4, { job: 'archer', atk: 135, bonus: { dex: 3 } });
eq(18181, 'weapon', 4, { job: 'archer', atk: 145 }); eq(1720, 'weapon', 5, { job: 'archer', atk: 185, bonus: { dex: 5, luk: 3 } });
eq(18189, 'weapon', 5, { job: 'archer', atk: 210, bonus: { agi: 4 }, note: '箭雨傷害 +40%' });
// 杖
eq(1639, 'weapon', 1, { job: 'mage', matk: 20 }); eq(1615, 'weapon', 2, { job: 'mage', matk: 45 });
eq(1629, 'weapon', 2, { job: 'mage', matk: 40, bonus: { int: 3 } }); eq(26140, 'weapon', 3, { job: 'mage', matk: 75, bonus: { agi: 2 } });
eq(26121, 'weapon', 3, { job: 'mage', matk: 85 }); eq(26138, 'weapon', 4, { job: 'mage', matk: 115, note: '火屬性魔法 +20%' });
eq(26139, 'weapon', 4, { job: 'mage', matk: 115, bonus: { int: 4 } }); eq(26153, 'weapon', 5, { job: 'mage', matk: 160, bonus: { int: 6, dex: 3 }, note: '詠唱時間 -25%' });
// 鎧甲
eq(2301, 'armor', 1, { def: 8 }); eq(2393, 'armor', 1, { def: 14, bonus: { vit: 1 } });
eq(15217, 'armor', 2, { def: 24 }); eq(15281, 'armor', 2, { def: 30, bonus: { str: 1 } });
eq(2355, 'armor', 3, { def: 32, bonus: { vit: 3 } }); eq(15220, 'armor', 3, { def: 42 });
eq(15221, 'armor', 4, { def: 55, bonus: { vit: 2 } }); eq(15223, 'armor', 5, { def: 72, bonus: { vit: 4 }, hp: 300 });
// 盾（弓箭手不能用）
eq(2109, 'shield', 1, { def: 6, bonus: { int: 1 } }); eq(2117, 'shield', 2, { def: 14 }); eq(2116, 'shield', 3, { def: 20, bonus: { vit: 2 } });
eq(28952, 'shield', 4, { def: 30 }); eq(28949, 'shield', 5, { def: 45, hp: 200 });
// 頭
eq(2222, 'head', 1, { def: 2 }); eq(2229, 'head', 2, { def: 7 }); eq(5045, 'head', 2, { def: 3, bonus: { int: 2 } });
eq(5017, 'head', 3, { def: 10 }); eq(2256, 'head', 3, { def: 8, bonus: { str: 2 } }); eq(5025, 'head', 4, { def: 10, bonus: { luk: 3, int: 2 } });
eq(5002, 'head', 5, { def: 12, bonus: { str: 2, agi: 2, vit: 2, int: 2, dex: 2, luk: 2 } });
// 披肩
eq(2522, 'garment', 1, { def: 2 }); eq(2521, 'garment', 2, { def: 4, bonus: { luk: 2 } }); eq(20864, 'garment', 2, { def: 7 });
eq(20868, 'garment', 3, { def: 11 }); eq(20870, 'garment', 4, { def: 15, bonus: { agi: 2 } }); eq(20946, 'garment', 5, { def: 20, bonus: { agi: 3, vit: 3 } });
// 鞋
eq(2407, 'shoes', 1, { def: 2, spd: 6 }); eq(2420, 'shoes', 2, { def: 4, spd: 8 }); eq(2417, 'shoes', 3, { def: 6, spd: 10, bonus: { agi: 2 } });
eq(2411, 'shoes', 3, { def: 12 }); eq(2421, 'shoes', 4, { def: 12, spd: 12, bonus: { dex: 2 } }); eq(22205, 'shoes', 5, { def: 15, spd: 20, hp: 400, sp: 80 });
// 飾品
eq(2607, 'acc', 1, { sp: 15 }); eq(2628, 'acc', 1, { hp: 40 });
eq(2601, 'acc', 2, { bonus: { str: 2 } }); eq(2602, 'acc', 2, { bonus: { int: 2 } }); eq(2603, 'acc', 2, { bonus: { vit: 2 } });
eq(2604, 'acc', 2, { bonus: { dex: 2 } }); eq(2625, 'acc', 2, { bonus: { agi: 2 } }); eq(2626, 'acc', 2, { bonus: { luk: 2 } });
eq(2615, 'acc', 3, { def: 6, bonus: { vit: 2 } }); eq(2619, 'acc', 4, { bonus: { dex: 3, agi: 2 } });
eq(28552, 'acc', 5, { bonus: { str: 4, int: 4 } });
// 頭飾裝備（頭上／頭中／頭下），由 build_hat_items.py 產生
for (const h of (window.HATITEMS || [])) { eq(h.id, h.slot, h.tier, Object.assign({ hat: [h.list, h.idx] }, h.def ? { def: h.def } : {}, h.bonus ? { bonus: h.bonus } : {})); ICONS[h.id] = 'hat_' + h.id; ITEMNAMES[h.id] = h.name; }
const SLOT_NAME = { weapon: '武器', shield: '盾牌', head: '頭上', mid: '頭中', low: '頭下', armor: '鎧甲', garment: '披肩', shoes: '鞋子', acc: '飾品', acc1: '飾品', acc2: '飾品' };
const EQUIP_SLOTS = ['head', 'mid', 'low', 'armor', 'weapon', 'shield', 'garment', 'shoes', 'acc1', 'acc2'];
const ALLSLOT_ORDER = ['weapon', 'head', 'mid', 'low', 'armor', 'shield', 'garment', 'shoes', 'acc'];
const EQ_LEFT = ['head', 'mid', 'low', 'armor', 'shield'], EQ_RIGHT = ['weapon', 'garment', 'shoes', 'acc1', 'acc2'];
// 插槽數：低階武器洞多（跟 RO 一樣），高階洞少
function eqSlots(e) { if (e.slot === 'mid' || e.slot === 'low') return 0; if (e.slot === 'weapon') return [3, 2, 2, 1, 1][e.tier - 1]; if (e.slot === 'acc') return e.tier <= 2 ? 1 : 0; return 1; }
function itemSlots(it) { return it.sl !== undefined ? it.sl : eqSlots(EQ[it.id]); }

// ========================= 稀有度與隨機詞條 =========================
// 白 0～1 條詞條、沒有洞；藍 1～2 條、有機會開洞；紫 2～3 條、原本的洞數；橙 = 首領專屬（固定效果 + 1～2 條）
const RARITY = [{ n: '普通', c: '#3a3a3a' }, { n: '精良', c: '#2a55c8' }, { n: '稀有', c: '#8a2ad0' }, { n: '傳說', c: '#d07a00' }];
const RAR_MUL = [1, 1, 1.25, 1.45];
const ALLSLOT = ['weapon', 'shield', 'head', 'mid', 'low', 'armor', 'garment', 'shoes', 'acc'];
const AFFIX = [ // k：效果鍵；v(t)：依裝備 T 等級給數值；s：可出現的部位；w：權重
  ...['str', 'agi', 'vit', 'int', 'dex', 'luk'].map(k => ({ k, v: t => rint(1, 1 + t), s: ALLSLOT, w: 2.2 })),
  { k: 'atk', v: t => rint(3 * t, 8 * t), s: ['weapon', 'acc', 'head'], w: 3 },
  { k: 'matk', v: t => rint(3 * t, 8 * t), s: ['weapon', 'acc', 'head'], w: 2 },
  { k: 'def', v: t => rint(t, 3 * t), s: ['armor', 'shield', 'head', 'garment', 'shoes'], w: 3 },
  { k: 'hp', v: t => rint(20 * t, 60 * t), s: ['shield', 'head', 'mid', 'low', 'armor', 'garment', 'shoes', 'acc'], w: 3 },
  { k: 'sp', v: t => rint(8 * t, 20 * t), s: ['head', 'armor', 'garment', 'acc'], w: 1.5 },
  { k: 'crit', v: t => rint(1, 1 + t), s: ['weapon', 'acc', 'head', 'mid', 'low'], w: 2 },
  { k: 'flee', v: t => rint(2, 2 + 2 * t), s: ['garment', 'shoes', 'acc'], w: 2 },
  { k: 'aspd', v: t => rint(2, 2 + t), s: ['weapon', 'acc', 'garment'], w: 1.5 },
  { k: 'dmg', v: t => rint(2, 1 + Math.round(t * 1.5)), s: ['weapon', 'acc'], w: 1 },
  { k: 'boss', v: t => rint(4, 3 + t * 2), s: ['weapon', 'shield'], w: 1 },
  { k: 'reduce', v: t => rint(2, 1 + t), s: ['armor', 'shield', 'garment'], w: 1 },
  { k: 'regen', v: t => rint(5, 5 + t * 4), s: ['armor', 'acc', 'shoes', 'head'], w: 1.5 },
  { k: 'spd', v: t => rint(3, 3 + t * 2), s: ['shoes'], w: 2.5 },
  { k: 'cardRate', v: t => rint(5, 5 + t * 3), s: ['acc', 'head'], w: 0.6 },
  { k: 'pickup', v: t => rint(15, 15 + t * 10), s: ['shoes', 'garment', 'acc', 'low'], w: 1.8 },
];
function rollAffix(e, n, mul) {
  const fx = {}, pool = AFFIX.filter(a => a.s.includes(e.slot));
  for (let i = 0; i < n && pool.length; i++) {
    let r = Math.random() * pool.reduce((a, b) => a + b.w, 0), k = 0; while ((r -= pool[k].w) > 0) k++;
    const a = pool.splice(k, 1)[0]; fx[a.k] = Math.max(1, Math.round(a.v(e.tier) * mul));
  }
  return fx;
}
// 產生一件掉落裝備（rar：0 白 1 藍 2 紫 3 橙）
function makeDropItem(e, rar, rf = 0) {
  const it = makeItem(e.id, rf), base = eqSlots(e);
  const mi = mapInfo(); it.rar = rar; it.req = mi.req; it.map = mi.name;
  it.sl = rar === 0 ? 0 : rar === 1 ? (Math.random() < 0.5 ? Math.min(1, base) : 0) : base;
  const n = rar === 0 ? (Math.random() < 0.35 ? 1 : 0) : rar === 1 ? rint(1, 2) : rar === 2 ? rint(2, 3) : rint(1, 2);
  it.fx = rollAffix(e, n, RAR_MUL[rar]);
  return it;
}
function rollRarity(bias) { // bias：0 一般、1 菁英、2 首領；困難／地獄再往上偏
  const W = [[78, 18, 4], [62, 28, 10], [45, 38, 17], [40, 42, 18], [25, 47, 28], [10, 50, 40], [0, 55, 45], [0, 45, 55], [0, 35, 65]][bias * 3 + (G && G.dg ? DIFFS[G.dg.diff].rar : 0)], r = Math.random() * 100;
  return r < W[0] ? 0 : r < W[0] + W[1] ? 1 : 2;
}
function rarOf(it) { return (it && it.rar) || 0; }
// 首領專屬（橙色）：只會從指定首領身上低機率掉落
const BOSS_ITEMS = { ork_hero: [1135, 28949], osiris: [5002, 20946], baphomet: [26153, 18189], dark_lord: [15223, 22205, 28552] };
const BOSS_DROP_RATE = 0.05;   // 首領每件掉落換成專屬裝備的機率（× 幸運）
const DROP_EQ = { day: 0.015, night: 0.02, danger: 0.08, elite: 0.25, boss: 3 };   // 裝備掉落率；boss = 首領掉幾件
for (const b in BOSS_ITEMS) for (const id of BOSS_ITEMS[b]) if (EQ[id]) EQ[id].boss = b;

// ========================= 卡片 =========================
// 效果鍵：str agi vit int dex luk atk matk def hp sp hpPct spPct crit flee aspd cast dmg boss orc ranged reduce regen spregen stun poison splash ironFind meteor revive cardRate
const CARDS = {}, MOBCARD = {};
function card(id, mob, slot, fx, desc) { CARDS[id] = { id, mob, slot, fx, desc }; MOBCARD[mob] = id; }
card(4001, 'poring', 'armor', { luk: 2, flee: 2 }, 'LUK+2、迴避+2');
card(4033, 'poporing', 'acc', { regen: 15 }, 'HP 自然回復 +15%');
card(4004, 'drops', 'weapon', { dex: 1, atk: 5 }, 'DEX+1、ATK+5');
card(4002, 'fabre', 'weapon', { vit: 1, hp: 100 }, 'VIT+1、MaxHP+100');
card(4003, 'pupa', 'armor', { hp: 350 }, 'MaxHP+350');
card(4006, 'lunatic', 'weapon', { luk: 1, crit: 2, flee: 1 }, 'LUK+1、爆擊+2%、迴避+1');
card(4009, 'chocho', 'shoes', { agi: 1, flee: 3 }, 'AGI+1、迴避+3');
card(4017, 'savage_babe', 'weapon', { stun: 5 }, '攻擊時 5% 機率使敵人暈眩 1.2 秒');
card(4022, 'spore', 'acc', { vit: 2 }, 'VIT+2');
card(4021, 'rocker', 'armor', { dex: 1, atk: 5 }, 'DEX+1、ATK+5');
card(4031, 'pecopeco', 'armor', { hpPct: 10 }, 'MaxHP+10%');
card(4019, 'hornet', 'weapon', { str: 1, atk: 5 }, 'STR+1、ATK+5');
card(4029, 'wolf', 'weapon', { atk: 15, crit: 1 }, 'ATK+15、爆擊+1%');
card(4078, 'savage', 'armor', { vit: 3 }, 'VIT+3');
card(4014, 'roda_frog', 'armor', { hp: 400, sp: 50 }, 'MaxHP+400、MaxSP+50');
card(4048, 'poison_spore', 'acc', { poison: 6 }, '攻擊時 6% 機率使敵人中毒（每秒損失 3% HP）');
card(4094, 'skel_archer', 'weapon', { ranged: 10 }, '遠距離攻擊傷害 +10%');
card(4038, 'zombie', 'shoes', { regen: 20 }, 'HP 自然回復 +20%');
card(4025, 'skeleton', 'weapon', { atk: 10, stun: 2 }, 'ATK+10、攻擊時 2% 機率暈眩');
card(4255, 'orc_lady', 'weapon', { orc: 30 }, '對獸人系魔物傷害 +30%');
card(4066, 'ork_warrior', 'shield', { reduce: 10 }, '受到的傷害 -10%');
card(4256, 'orc_archer', 'acc', { ironFind: 6 }, '擊倒魔物時 6% 機率獲得鐵');
card(4143, 'ork_hero', 'head', { vit: 3, hpPct: 5 }, 'VIT+3、MaxHP+5%');
card(4085, 'orc_skeleton', 'weapon', { boss: 15 }, '對首領傷害 +15%');
card(4071, 'orc_zombie', 'garment', { reduce: 6, flee: 5 }, '受到的傷害 -6%、迴避+5');
card(4090, 'munak', 'shield', { def: 5, hpPct: 5 }, 'DEF+5、MaxHP+5%');
card(4102, 'whisper', 'garment', { flee: 15 }, '迴避 +15');
card(4109, 'jakk', 'garment', { reduce: 8, flee: 5 }, '受到的傷害 -8%、迴避+5');
card(4113, 'marionette', 'garment', { spPct: 10, flee: 5 }, 'MaxSP+10%、迴避+5');
card(4122, 'deviruchi', 'head', { str: 2 }, 'STR+2');
card(4106, 'mummy', 'weapon', { dmg: 8 }, '造成的傷害 +8%');
card(4100, 'sohee', 'shoes', { spPct: 15, spregen: 10 }, 'MaxSP+15%、SP 回復 +10%');
card(4159, 'nine_tail', 'garment', { agi: 2, flee: 5 }, 'AGI+2、迴避+5');
card(4060, 'goblin_1', 'weapon', { atk: 20 }, 'ATK+20');
card(4126, 'minorous', 'weapon', { atk: 5, boss: 15 }, 'ATK+5、對首領傷害 +15%');
card(4136, 'khalitzburg', 'shield', { reduce: 15 }, '受到的傷害 -15%');
card(27208, 'osiris', 'acc', { revive: 1, regen: 20 }, '復活時 HP、SP 全滿；HP 自然回復 +20%');
card(4129, 'baphomet_', 'garment', { agi: 3, crit: 1 }, 'AGI+3、爆擊+1%');
card(4147, 'baphomet', 'weapon', { splash: 1 }, '普通攻擊變成範圍攻擊（周圍敵人受 60% 傷害）');
card(4168, 'dark_lord', 'shoes', { meteor: 8 }, '受到攻擊時 8% 機率召喚隕石轟炸周圍');
card(4197, 'mastering', 'garment', { luk: 2 }, 'LUK+2（與波利卡片組成套裝）');
card(4054, 'angeling', 'armor', { reduce: 8, regen: 15 }, '受到的傷害 -8%、HP 回復 +15%');
card(4047, 'ghostring', 'armor', { reduce: 20, regen: -25 }, '受到的傷害 -20%、HP 回復 -25%');
card(4010, 'wilow', 'head', { sp: 80 }, 'MaxSP+80');
card(4052, 'elder_wilow', 'head', { int: 2 }, 'INT+2');
const CARD_SLOT_NAME = { weapon: '武器', armor: '鎧甲', shield: '盾牌', head: '頭盔', garment: '披肩', shoes: '鞋子', acc: '飾品' };
const ORC = new Set(['ork_warrior', 'orc_lady', 'orc_archer', 'ork_hero', 'orc_skeleton', 'orc_zombie', 'high_orc']);
function cardName(id) { return ITEMNAMES[id] || ('卡片 ' + id); }
const CARD_ICON = 4001;

// ========================= 圖鑑（跨存檔保存） =========================
const COLL_KEY = 'ro_colony_collection';
let COLL = { eq: {}, card: {}, mon: {} };
function collTotal(kind) { return kind === 'eq' ? Object.keys(EQ).length : Object.keys(CARDS).length; }
function collCount(kind) { return Object.keys(COLL[kind]).filter(id => kind === 'eq' ? EQ[id] : CARDS[id]).length; }
let collMonDirty = false, collMonSaveT = 0;
function loadColl() { try { const s = JSON.parse(Store.get(COLL_KEY) || 'null'); if (s) COLL = { eq: s.eq || {}, card: s.card || {}, mon: s.mon || {} }; } catch (e) { } }
function saveColl() { try { Store.set(COLL_KEY, JSON.stringify(COLL)); } catch (e) { } }
function collect(kind, id) {
  if (COLL[kind][id]) return;
  COLL[kind][id] = Date.now(); saveColl(); collDirty = true;
  if (G) log(`【圖鑑】新登錄：${kind === 'eq' ? ITEMNAMES[id] : cardName(id)}（${collCount(kind)}/${collTotal(kind)}）`, 'coll');
}

// ========================= 卡片套裝 =========================
// 同一位角色身上同時插著整套卡片時，額外獲得套裝效果
const CARD_SETS = [
  { id: 'poring', name: '波利家族', cards: [4001, 4033, 4004], fx: { luk: 3, flee: 6, hp: 200 }, desc: 'LUK+3、迴避+6、MaxHP+200' },
  { id: 'mastering', name: '波利王的守護', cards: [4197, 4001], fx: { flee: 18 }, desc: '迴避+18' },
  { id: 'insect', name: '昆蟲大軍', cards: [4002, 4003, 4009, 4019], fx: { agi: 3, hp: 300, aspd: 5 }, desc: 'AGI+3、MaxHP+300、攻速+5%' },
  { id: 'orc', name: '獸人戰團', cards: [4255, 4066, 4143], fx: { atk: 25, orc: 20, reduce: 5 }, desc: 'ATK+25、對獸人再 +20%、受到傷害 -5%' },
  { id: 'undead', name: '不死軍團', cards: [4038, 4025, 4106], fx: { regen: 20, dmg: 6 }, desc: 'HP 回復 +20%、造成傷害 +6%' },
  { id: 'ghost', name: '幽魂', cards: [4047, 4102], fx: { flee: 10, regen: 30 }, desc: '迴避+10、HP 回復 +30%（抵消幽靈波利的回復懲罰）' },
  { id: 'devil', name: '惡魔之力', cards: [4147, 4129, 4122], fx: { dmg: 10, crit: 5 }, desc: '造成傷害 +10%、爆擊+5%' },
  { id: 'abyss', name: '冥界之主', cards: [4168, 27208, 4136], fx: { reduce: 10, boss: 15, hpPct: 10 }, desc: '受到傷害 -10%、對首領 +15%、MaxHP+10%' },
];
function equippedCards(equip) { const a = []; for (const s of EQUIP_SLOTS) { const it = equip && equip[s]; if (it && it.cards) a.push(...it.cards); } return a; }
function activeSets(equip) { const have = equippedCards(equip); return CARD_SETS.filter(s => s.cards.every(c => have.includes(c))); }
function setsOfCard(id) { return CARD_SETS.filter(s => s.cards.includes(+id)); }
function setHTML(id, equip) {
  const have = equip ? equippedCards(equip) : [];
  return setsOfCard(id).map(s => `<div class="setline">◇ 套裝【${s.name}】${s.cards.map(c => `<span class="${have.includes(c) ? 'on' : ''}">${cardName(c).replace('卡片', '')}</span>`).join('＋')}<br>　${s.desc}</div>`).join('');
}

// ========================= 成就（傭兵團共用） =========================
const ACH = [];
function ach(id, name, desc, pts, need, get) { ACH.push({ id, name, desc, pts, need, get }); }
const ST = k => () => (GUILD && GUILD.stats && GUILD.stats[k]) || 0;
[5, 10, 20, 30, 40, 50].forEach((n, i) => ach('ceq' + n, '裝備收藏家 ' + 'ⅠⅡⅢⅣⅤⅥ'[i], `圖鑑收集 ${n} 種裝備`, 5 + i * 5, n, () => collCount('eq')));
ach('ceqall', '裝備大全', '圖鑑收集全部裝備', 50, () => collTotal('eq'), () => collCount('eq'));
[3, 6, 10, 15, 20, 25, 30, 35].forEach((n, i) => ach('ccard' + n, '卡片收藏家 ' + 'ⅠⅡⅢⅣⅤⅥⅦⅧ'[i], `圖鑑收集 ${n} 種卡片`, 5 + i * 5, n, () => collCount('card')));
ach('ccardall', '卡片大全', '圖鑑收集全部卡片', 60, () => collTotal('card'), () => collCount('card'));
[100, 500, 2000, 5000].forEach((n, i) => ach('kill' + n, '魔物獵人 ' + 'ⅠⅡⅢⅣ'[i], `累計擊倒 ${n} 隻魔物`, 5 + i * 10, n, ST('kills')));
[1, 10, 50].forEach((n, i) => ach('boss' + n, '首領剋星 ' + 'ⅠⅡⅢ'[i], `累計擊敗 ${n} 隻首領`, 10 + i * 15, n, ST('bosses')));
[5, 10, 15].forEach((n, i) => ach('night' + n, '堅守 ' + n + ' 波', `單次遠征撐過 ${n} 波夜襲`, 10 + i * 10, n, ST('bestNights')));
[1, 5, 10].forEach((n, i) => ach('win' + n, '主城守護者 ' + 'ⅠⅡⅢ'[i], `遠征勝利 ${n} 次`, 20 + i * 15, n, ST('wins')));
[10, 50].forEach((n, i) => ach('run' + n, '老練的遠征隊 ' + 'ⅠⅡ'[i], `完成 ${n} 次遠征`, 10 + i * 15, n, ST('runs')));
[3, 6].forEach((n, i) => ach('mem' + n, '壯大的傭兵團 ' + 'ⅠⅡ'[i], `傭兵團成員達到 ${n} 人`, 10 + i * 10, n, () => loadHeroes().length));
[20, 40, 60, 99].forEach((n, i) => ach('lv' + n, '身經百戰 ' + 'ⅠⅡⅢⅣ'[i], `任一成員達到 Lv${n}`, 10 + i * 10, n, () => Math.max(0, ...loadHeroes().map(h => h.lv))));
[10, 100].forEach((n, i) => ach('dis' + n, '回收專家 ' + 'ⅠⅡ'[i], `累計分解 ${n} 件裝備`, 5 + i * 10, n, ST('dis')));
[1, 10].forEach((n, i) => ach('ins' + n, '插卡師 ' + 'ⅠⅡ'[i], `累計插入 ${n} 張卡片`, 5 + i * 10, n, ST('ins')));
[1, 20].forEach((n, i) => ach('ref' + n, '精煉師 ' + 'ⅠⅡ'[i], `累計精煉成功 ${n} 次`, 5 + i * 15, n, ST('refOk')));
ach('craft5', '鐵匠學徒', '在大廳鑄造 5 件裝備', 10, 5, ST('craft'));
ach('hard1', '挑戰者', '通關任一副本的困難難度', 30, 1, ST('winHard'));
ach('hell1', '地獄歸來', '通關任一副本的地獄難度', 60, 1, ST('winHell'));
ach('set1', '成套的力量', '任一成員啟動卡片套裝效果', 15, 1, () => loadHeroes().some(h => activeSets(h.equip).length) ? 1 : 0);
function achNeed(a) { return typeof a.need === 'function' ? a.need() : a.need; }
function addStat_(k, v) { if (!GUILD) return; GUILD.stats = GUILD.stats || {}; GUILD.stats[k] = (GUILD.stats[k] || 0) + v; }
function maxStat_(k, v) { if (!GUILD) return; GUILD.stats = GUILD.stats || {}; GUILD.stats[k] = Math.max(GUILD.stats[k] || 0, v); }
// 檢查成就，回傳這次新完成的
function checkAch() {
  if (!GUILD) return [];
  GUILD.ach = GUILD.ach || {}; GUILD.ap = GUILD.ap || 0; const got = [];
  for (const a of ACH) if (!GUILD.ach[a.id] && a.get() >= achNeed(a)) { GUILD.ach[a.id] = Date.now(); GUILD.ap += a.pts; got.push(a); }
  if (got.length) saveGuild();
  return got;
}
function announceAch(got) {
  if (!got.length) return;
  Audio_.play('levelup', 0.6);
  toast('🏆 達成成就：' + got.map(a => `${a.name}（+${a.pts} 點）`).join('、'), 3500);
}
let toastTO = null;
function toast(msg, ms = 1800) { const t = $('#toast'); t.innerHTML = msg; t.classList.remove('hidden'); clearTimeout(toastTO); toastTO = setTimeout(() => t.classList.add('hidden'), ms); }

// ========================= 魔物 =========================
// hp atk def spd exp zeny; r=遠程射程; sc=縮放; boss; ghost=穿牆; aggro=白天主動
const MOBS = {};
function mob(id, name, hp, atk, def, spd, exp, o = {}) { MOBS[id] = Object.assign({ id, name, hp, atk, def, spd, exp, zeny: Math.round(exp * 0.8), sc: 1 }, o); }
mob('poring', '波利', 45, 7, 0, 55, 6); mob('poporing', '波波利', 80, 10, 2, 55, 10); mob('drops', '菁英土波利', 70, 9, 1, 55, 9);
mob('elder_wilow', '長老樹精', 400, 30, 10, 45, 60, { sc: 1.1 });   // 危險點的守衛（v0.2.17.1），數值在 spawnGuard 依天數縮放
mob('fabre', '綠棉蟲', 50, 7, 0, 40, 6); mob('pupa', '蟲蛹', 140, 0, 8, 0, 9, { still: true });
mob('lunatic', '瘋兔', 60, 9, 0, 80, 8); mob('chocho', '蒼蠅', 75, 11, 0, 95, 11);
mob('savage_babe', '小野豬', 90, 12, 2, 85, 12); mob('spore', '魔菇', 150, 16, 4, 50, 18);
mob('rocker', '搖滾蝗蟲', 170, 18, 3, 70, 20, { sc: 0.85 }); mob('pecopeco', '大嘴鳥', 270, 23, 4, 95, 30);
mob('hornet', '蜂兵', 110, 15, 2, 100, 15, { aggro: true });
mob('wolf', '狼', 240, 28, 5, 115, 34, { aggro: true }); mob('savage', '野豬', 430, 35, 10, 80, 46);
mob('roda_frog', '羅達蛙', 210, 22, 4, 60, 26); mob('poison_spore', '毒魔菇', 300, 30, 6, 50, 36);
mob('skel_archer', '邪骸弓箭手', 330, 34, 8, 60, 50, { r: 230 });
mob('zombie', '腐屍', 540, 38, 6, 45, 55); mob('skeleton', '邪骸戰士', 460, 42, 12, 70, 56);
mob('orc_lady', '獸人女戰士', 620, 48, 12, 75, 70); mob('ork_warrior', '獸人戰士', 720, 56, 14, 75, 80);
mob('orc_archer', '獸人弓箭手', 540, 50, 10, 65, 80, { r: 250 });
mob('ork_hero', '獸人英雄', 7000, 95, 28, 72, 1500, { boss: true, sc: 1.35, summon: 'ork_warrior' });
mob('orc_skeleton', '邪骸獸人', 920, 70, 15, 75, 110); mob('orc_zombie', '獸人腐屍', 1050, 66, 12, 55, 110);
mob('munak', '殭屍', 980, 75, 14, 65, 120); mob('bon_gun', '僵屍', 1020, 80, 14, 70, 125);
mob('whisper', '白幽靈', 720, 72, 6, 100, 125, { ghost: true });
mob('jakk', '南瓜先生', 1450, 95, 18, 75, 170); mob('marionette', '傀儡娃娃', 1300, 92, 12, 70, 170, { r: 200, ghost: true });
mob('deviruchi', '小惡魔', 1550, 102, 16, 90, 190); mob('mummy', '木乃伊', 2100, 112, 20, 55, 210);
mob('sohee', '鬼女', 1850, 122, 16, 90, 230); mob('nine_tail', '九尾狐', 1950, 126, 18, 110, 240);
mob('goblin_1', '哥布靈', 570, 52, 5, 95, 74);   // v0.2.20.0：吉芬前期魔物，依原版換算（原本 1650／118）
mob('minorous', '米洛斯', 2600, 138, 28, 75, 360, { sc: 0.85 }); mob('high_orc', '高階獸人', 2500, 132, 26, 80, 330);
mob('khalitzburg', '卡利斯格', 3300, 152, 34, 70, 420, { sc: 0.85 });
mob('osiris', '俄塞里斯', 15000, 190, 40, 70, 3000, { boss: true, sc: 1.4, summon: 'mummy' });
mob('baphomet_', '小巴風特', 2600, 150, 25, 90, 300); mob('baphomet', '巴風特', 26000, 250, 50, 75, 6000, { boss: true, sc: 1.3, summon: 'baphomet_' });
mob('dark_lord', '黑暗之王', 45000, 360, 60, 65, 15000, { boss: true, sc: 1.05, summon: 'whisper' });
// v0.2.20.0 新增（原版各地區）：數值依 rAthena 前復興版換算（血量 ≈ 2 × 原版^0.8、攻擊 ≈ 3 × 原版^0.6），小頭目與首領對照現有首領另外定
mob('mandragora', '曼陀羅', 243, 21, 0, 0, 32, { still: true, r: 150 }); mob('creamy', '奶油蝶', 330, 32, 0, 93, 43);
mob('snake', '蟒蛇', 274, 30, 0, 70, 36); mob('smokie', '狸貓', 352, 35, 0, 70, 46); mob('bigfoot', '大腳熊', 740, 72, 5, 50, 96, { sc: 0.9 });
mob('dokebi', '鬼怪', 1108, 72, 0, 56, 144); mob('stem_worm', '蠕尾蟲', 2135, 90, 3, 70, 278); mob('kobold_1', '狗頭人', 1490, 85, 7, 93, 194);
mob('eclipse', '瘋兔王', 900, 25, 0, 80, 150, { elite: true }); mob('vocal', '蝗蟲王', 1300, 45, 5, 75, 200, { elite: true, sc: 0.85, summon: 'rocker' });
mob('vagabond_wolf', '流浪狼', 2600, 80, 5, 110, 350, { elite: true, aggro: true, summon: 'wolf' }); mob('toad', '蟾蜍王', 1600, 40, 0, 70, 220, { elite: true, summon: 'roda_frog' });
mob('goblin_leader', '哥布林首領', 4500, 140, 24, 90, 700, { elite: true, summon: 'goblin_1' }); mob('kobold_leader', '狗頭人首領', 4600, 145, 18, 95, 720, { elite: true, summon: 'kobold_1' });
mob('eddga', '虎王', 16000, 200, 30, 80, 3500, { boss: true, sc: 1.2, summon: 'bigfoot' });
mob('mastering', '波利之王', 1100, 45, 10, 60, 160, { elite: true, summon: 'poring' });
mob('angeling', '天使波利', 1600, 55, 20, 60, 260, { elite: true }); mob('deviling', '惡魔波利', 2200, 90, 20, 75, 380, { elite: true });
mob('ghostring', '幽靈波利', 1800, 70, 10, 70, 300, { elite: true, ghost: true });

// 魔物 AI 類型（v0.2.8.0）：main 主力（預設）｜thief 干擾（偷資源）｜hunter 追獵（找角色）｜healer 支援（治療）
for (const id of ['lunatic', 'chocho', 'goblin_1', 'deviruchi', 'smokie']) MOBS[id].ai = 'thief';
for (const id of ['wolf', 'orc_lady', 'sohee', 'nine_tail', 'minorous', 'vagabond_wolf']) MOBS[id].ai = 'hunter';
for (const id of ['spore', 'poison_spore', 'mummy', 'angeling']) MOBS[id].ai = 'healer';
const AI_NAME = { main: '主力', thief: '干擾', hunter: '追獵', healer: '支援' };
// ========================= 魔物詞條（v0.2.19.0） =========================
// 類別（ai：主力／干擾／追獵／支援）決定魔物想去哪裡；詞條決定魔物有什麼特性，一隻可以有好幾個。
// 詞條是功能模組：舊的設定（ghost、still、aggro、boss…）都由詞條決定；新詞條用 hook（spawn／tick／hurt／attack／death／dmg）實作。
// 之後的魔物技能、寵物也用這套。MOB_TRAITS 可以加詞條，'-詞條' 可以拿掉。
const TRAITS = {
  steal: { name: '小偷', desc: '夜晚去偷倉庫或主城的資源，偷到就逃走；打倒可以拿回來' },
  heal: { name: '治療', desc: '每 2.5 秒治療附近血量最低的夜晚魔物 12%（首領只回 2%）' },
  ghost: { name: '穿牆', desc: '可以穿過建築和地形', flag: 'ghost' },
  still: { name: '不動', desc: '不會移動，也不會參加夜襲', flag: 'still' },
  aggro: { name: '主動攻擊', desc: '白天會主動攻擊靠近的角色與雇傭工', flag: 'aggro' },
  ranged: { name: '遠程', desc: '從遠處射擊' },
  boss: { name: '首領', desc: '被擋住會往主城跳躍、落地造成範圍傷害；攻擊時可能放出範圍攻擊；倒下時其他魔物潰逃', flag: 'boss' },
  rare: { name: '稀有', desc: '白天野外偶爾出現，掉落比較好', flag: 'elite' },
  guard: { name: '守衛', desc: '駐守危險點，強度跟著天數成長；打倒掉落硬木' },
  elite: { name: '菁英', desc: '生命 ×3.5、攻擊 ×1.4、體型 ×1.2、經驗 ×3、Zeny ×2.5，裝備與原石掉落率大幅提高（任何魔物都可能以菁英出現）',
    spawn(e) { e.hp = e.maxhp = Math.round(e.maxhp * ELITE.hp); e.atk *= ELITE.atk; e.expMul = (e.expMul || 1) * ELITE.exp; e.zenyMul = (e.zenyMul || 1) * ELITE.zeny; } },
  // ---- 新詞條（模組已完成，等「魔物重新分配」時指派） ----
  berserk: { name: '狂暴', desc: '生命低於 30% 時攻擊 +50%、移動速度 +30%',
    tick(e) { if (!e.berserk && e.hp < e.maxhp * 0.3) { e.berserk = true; e.atk *= 1.5; e.spdMul = (e.spdMul || 1) * 1.3; G.floats.push({ x: e.x, y: e.y - 60 * e.d.sc, t: 0, text: '狂暴！', color: '#ff6040', small: true }); } } },
  regen: { name: '再生', desc: '3 秒沒受到攻擊時，每秒回復 3% 生命',
    tick(e, dt) { if (e.hp < e.maxhp && G.time - (e.lastHurt || -99) > 3) e.hp = Math.min(e.maxhp, e.hp + e.maxhp * 0.03 * dt); } },
  armor: { name: '硬殼', desc: '受到的物理傷害 -30%', dmg(e, v, dmg) { return dmg.magic ? v : v * 0.7; } },
  swift: { name: '迅捷', desc: '移動速度 +40%', spawn(e) { e.spdMul = (e.spdMul || 1) * 1.4; } },
  siege: { name: '攻城', desc: '對建築與主城的傷害 ×2', atkMul(e, tgt) { return tgt && tgt.type ? 2 : 1; } },
  lifesteal: { name: '吸血', desc: '攻擊角色或雇傭工時回復傷害的 25%', attack(e, tgt, dmg) { if (tgt && !tgt.type) e.hp = Math.min(e.maxhp, e.hp + dmg * 0.25); } },
  split: { name: '分裂', desc: '倒下時分裂成 2 隻較小的分身（35% 生命）',
    death(e) { if (e.splitChild) return; for (let i = 0; i < 2; i++) { const c = spawnEnemy(e.id, e.x + rnd(-20, 20), e.y + rnd(-12, 12), e.night, G.nightScale || 1, false); c.splitChild = true; c.hp = c.maxhp = Math.max(1, Math.round(e.maxhp * 0.35)); c.atk = e.atk * 0.6; c.scMul = 0.7; c.rush = e.rush; c.expMul = 0.2; if (e.night) G.nightTotal++; } } },
  explode: { name: '自爆', desc: '倒下時爆炸，對 90 範圍內的角色與建築造成傷害',
    death(e) { addFx('firehit1', e.x, e.y, 1); const v = e.atk * 1.5; if (dist(e, G.player) < 90 && G.player.dead <= 0) hurtPlayer(v); for (const m of G.mercs) if (m.dead <= 0 && dist(e, m) < 90) hurtMerc(m, v); for (const b of [...G.buildings]) if (dist(e, b) < 90) hurtBuilding(b, v); } },
  summon: { name: '召喚', desc: '每 10 秒召喚 2 隻手下（同時最多 4 隻）',
    tick(e, dt) { e.sumT = (e.sumT || 0) + dt; if (e.sumT < 10) return; e.sumT = 0; const own = G.enemies.filter(o => o.summoner === e.uid && o.hp > 0).length; for (let i = own; i < Math.min(4, own + 2); i++) { const c = spawnEnemy(e.d.summon || 'poring', e.x + rnd(-40, 40), e.y + rnd(-20, 20), e.night, G.nightScale || 1, false); c.summoner = e.uid; c.expMul = 0.3; c.hostile = true; if (e.night) { c.rush = e.rush; G.nightTotal++; } addFx('h_levelup', c.x, c.y, 0.5); } } },
};
const MOB_TRAITS = {   // 額外指派的詞條（舊設定會自動轉換，不用寫在這裡）。v0.2.20.0 暫定分配，之後再調
  elder_wilow: ['guard'],
  // 普隆德拉（新手，特殊種少）
  lunatic: ['swift'], savage_babe: ['berserk'], mastering: ['summon'], eclipse: ['swift', 'summon'], vocal: ['summon'], vagabond_wolf: ['berserk', 'summon'], baphomet: ['berserk', 'summon'],
  // 斐揚
  poporing: ['split'], poison_spore: ['explode'], zombie: ['regen'], skeleton: ['armor'], bigfoot: ['berserk'], dokebi: ['siege'], nine_tail: ['swift'], stem_worm: ['armor'], deviling: ['lifesteal'], eddga: ['berserk', 'summon'],
  // 吉芬
  roda_frog: ['regen'], ork_warrior: ['siege'], orc_zombie: ['regen', 'siege'], high_orc: ['siege', 'armor'], toad: ['summon'], goblin_leader: ['summon'], kobold_leader: ['summon'], ork_hero: ['summon'],
  // 其他地區（事件「魔物入侵」）
  savage: ['berserk', 'siege'], pecopeco: ['swift'], munak: ['lifesteal'], bon_gun: ['lifesteal'], sohee: ['lifesteal'], jakk: ['explode'], deviruchi: ['swift'], minorous: ['berserk'], khalitzburg: ['armor', 'siege'], baphomet_: ['lifesteal'], osiris: ['summon', 'regen'], dark_lord: ['summon', 'armor'],
};
function buildTraits() {
  for (const id in MOBS) {
    const d = MOBS[id], L = new Set();
    if (d.ai === 'thief') L.add('steal'); if (d.ai === 'healer') L.add('heal');
    if (d.ghost) L.add('ghost'); if (d.still) L.add('still'); if (d.aggro) L.add('aggro'); if (d.r) L.add('ranged'); if (d.boss) L.add('boss'); if (d.elite) L.add('rare');
    for (const t of MOB_TRAITS[id] || []) { if (t[0] === '-') L.delete(t.slice(1)); else L.add(t); }
    d.traits = [...L].filter(t => TRAITS[t]); d.tr = {}; for (const t of d.traits) d.tr[t] = true;
    for (const t in TRAITS) if (TRAITS[t].flag) d[TRAITS[t].flag] = !!d.tr[t];   // 詞條決定舊的旗標
  }
}
buildTraits();
function traitHook(e, k, ...a) { const T = e.d.traits; if (!T) return; for (const t of T) { const f = TRAITS[t][k]; if (f) f(e, ...a); } }
function traitDmg(e, v, dmg) { const T = e.d.traits; if (!T) return v; for (const t of T) { const f = TRAITS[t].dmg; if (f) v = f(e, v, dmg); } return v; }
function traitAtkMul(e, tgt) { let m = 1; const T = e.d.traits; if (T) for (const t of T) { const f = TRAITS[t].atkMul; if (f) m *= f(e, tgt); } return m; }
MOBS.poporing.rflip = true;
try { const o = JSON.parse(localStorage.getItem('ro_colony_rflip') || 'null'); if (o) for (const k in o) if (MOBS[k]) MOBS[k].rflip = !!o[k]; } catch (e) { }   // 用「魔物朝向檢查.html」修正的朝向   // 這張圖原本朝右，左右要反過來
// ========================= 地圖魔物池（v0.2.20.0）：依原版 RO 各地區分配；其他地區的魔物只會由事件「魔物入侵」帶來 =========================
// day：白天野外（依天數 3 階）；nights：第 1～15 波；rares：白天偶爾出現的稀有魔物；波數的 boss 可以是首領或小頭目。
const MAP_MOBS = {
  prt: {   // 普隆德拉平原（原野＋迷宮森林）：新手地圖，特殊種少
    day: [['poring', 'lunatic', 'pupa'], ['poring', 'lunatic', 'savage_babe', 'rocker', 'mandragora'], ['savage_babe', 'rocker', 'creamy', 'mandragora', 'pupa']],
    rares: ['mastering', 'eclipse', 'vocal'],
    nights: [null,
      { mobs: ['poring', 'lunatic'], n: 14 }, { mobs: ['poring', 'lunatic', 'savage_babe'], n: 20 }, { mobs: ['lunatic', 'savage_babe', 'rocker'], n: 24 },
      { mobs: ['savage_babe', 'rocker', 'creamy'], n: 28 }, { mobs: ['rocker', 'creamy', 'lunatic'], n: 30, boss: 'eclipse' }, { mobs: ['rocker', 'creamy', 'savage_babe'], n: 32 },
      { mobs: ['creamy', 'rocker', 'lunatic'], n: 34 }, { mobs: ['creamy', 'rocker', 'savage_babe'], n: 36 }, { mobs: ['creamy', 'rocker', 'lunatic'], n: 34, boss: 'vocal' },
      { mobs: ['creamy', 'rocker', 'savage_babe'], n: 34, boss: 'vagabond_wolf' }, { mobs: ['creamy', 'rocker', 'savage_babe'], n: 38 }, { mobs: ['creamy', 'rocker', 'lunatic'], n: 40 },
      { mobs: ['creamy', 'rocker', 'savage_babe'], n: 42, boss: 'vocal' }, { mobs: ['creamy', 'rocker', 'savage_babe'], n: 44, boss: 'vagabond_wolf' }, { mobs: ['creamy', 'rocker', 'savage_babe', 'lunatic'], n: 46, boss: 'baphomet' }],
  },
  pay: {   // 斐揚森林（原野＋部分斐揚洞窟）
    day: [['poporing', 'spore', 'snake'], ['spore', 'snake', 'smokie', 'wolf', 'poison_spore'], ['wolf', 'smokie', 'bigfoot', 'poison_spore', 'nine_tail']],
    rares: ['angeling', 'deviling', 'ghostring'],
    nights: [null,
      { mobs: ['poporing', 'spore'], n: 14 }, { mobs: ['poporing', 'spore', 'snake'], n: 20 }, { mobs: ['spore', 'snake', 'smokie', 'wolf'], n: 24 },
      { mobs: ['smokie', 'wolf', 'poison_spore', 'skeleton'], n: 28 }, { mobs: ['wolf', 'poison_spore', 'skeleton', 'skel_archer'], n: 30, boss: 'angeling' }, { mobs: ['skeleton', 'skel_archer', 'zombie', 'bigfoot'], n: 32 },
      { mobs: ['zombie', 'bigfoot', 'smokie', 'poison_spore'], n: 34 }, { mobs: ['bigfoot', 'zombie', 'skel_archer', 'dokebi'], n: 36 }, { mobs: ['dokebi', 'bigfoot', 'skeleton', 'wolf'], n: 34, boss: 'ghostring' },
      { mobs: ['dokebi', 'nine_tail', 'zombie'], n: 34, boss: 'deviling' }, { mobs: ['nine_tail', 'dokebi', 'bigfoot', 'skel_archer'], n: 38 }, { mobs: ['nine_tail', 'stem_worm', 'dokebi', 'zombie'], n: 40 },
      { mobs: ['stem_worm', 'nine_tail', 'bigfoot', 'skel_archer'], n: 42, boss: 'angeling' }, { mobs: ['stem_worm', 'nine_tail', 'dokebi', 'zombie'], n: 44, boss: 'deviling' }, { mobs: ['stem_worm', 'nine_tail', 'dokebi', 'bigfoot'], n: 46, boss: 'eddga' }],
  },
  gef: {   // 吉芬荒野（原野＋獸人村、獸人洞窟）
    day: [['fabre', 'chocho', 'roda_frog'], ['roda_frog', 'chocho', 'goblin_1'], ['goblin_1', 'ork_warrior', 'orc_lady', 'kobold_1']],
    rares: ['toad', 'goblin_leader', 'kobold_leader'],
    nights: [null,
      { mobs: ['fabre', 'chocho'], n: 14 }, { mobs: ['fabre', 'chocho', 'roda_frog'], n: 20 }, { mobs: ['chocho', 'roda_frog', 'goblin_1'], n: 24 },
      { mobs: ['roda_frog', 'goblin_1', 'ork_warrior'], n: 28 }, { mobs: ['goblin_1', 'ork_warrior', 'orc_lady'], n: 30, boss: 'toad' }, { mobs: ['ork_warrior', 'orc_lady', 'orc_archer', 'goblin_1'], n: 32 },
      { mobs: ['orc_zombie', 'orc_skeleton', 'orc_archer', 'kobold_1'], n: 34 }, { mobs: ['kobold_1', 'orc_lady', 'orc_zombie', 'orc_skeleton'], n: 36 }, { mobs: ['kobold_1', 'ork_warrior', 'orc_archer', 'goblin_1'], n: 34, boss: 'goblin_leader' },
      { mobs: ['high_orc', 'kobold_1', 'orc_lady'], n: 34, boss: 'kobold_leader' }, { mobs: ['high_orc', 'orc_skeleton', 'orc_zombie', 'kobold_1'], n: 38 }, { mobs: ['high_orc', 'ork_warrior', 'orc_archer', 'kobold_1'], n: 40 },
      { mobs: ['high_orc', 'orc_lady', 'orc_zombie', 'goblin_1'], n: 42, boss: 'goblin_leader' }, { mobs: ['high_orc', 'orc_skeleton', 'kobold_1', 'orc_archer'], n: 44, boss: 'kobold_leader' }, { mobs: ['high_orc', 'ork_warrior', 'orc_lady', 'kobold_1'], n: 46, boss: 'ork_hero' }],
  },
};
function mapMobs(dg) { return MAP_MOBS[(dg || (G && G.dg) || {}).id] || MAP_MOBS.prt; }
function dayPool(tierAdd = 0) { const D = mapMobs().day; return D[Math.min(D.length - 1, Math.floor((G.day - 1) / 3) + tierAdd)]; }
// 舊的共用表（DAY_MOBS／NIGHTS）留著給圖鑑判斷「其他地區」用
const DAY_MOBS = MAP_MOBS.prt.day;
const NIGHTS = MAP_MOBS.prt.nights;
function mapNightMobs(id) { const S = new Set(); for (const k in MAP_MOBS) { const M = MAP_MOBS[k]; M.day.forEach(t => t.forEach(x => S.add(x))); M.rares.forEach(x => S.add(x)); for (let n = 1; n < M.nights.length; n++) { M.nights[n].mobs.forEach(x => S.add(x)); if (M.nights[n].boss) S.add(M.nights[n].boss); } } return S; }
function nightDef(n) {
  const N = mapMobs().nights;
  if (n < N.length) return { ...N[n], scale: 1 };
  const base = N[11 + ((n - 11) % 5)], bosses = [...new Set(N.filter(x => x && x.boss).map(x => x.boss))];
  return { ...base, n: Math.min(70, base.n + (n - 15) * 2), boss: n % 5 === 0 ? bosses[(n / 5) % bosses.length] : null, scale: Math.pow(1.13, n - 15) * 1.15 };
}

// ========================= 副本與難度 =========================
// 每個副本有自己的地貌、偏好的魔物；難度影響魔物強度、掉落 T 等級範圍與裝備等級需求。
// 解鎖（每個角色各自）：普隆德拉平原・普通 一開始就能去；勝利 (副本, 難度) → 解鎖同副本下一難度 + 下一個副本的同難度。
const DIFFS = [
  { name: '普通', hp: 1, atk: 1, elite: 1, rar: 0, funds: 1, color: '#2a7a2a' },
  { name: '困難', hp: 1.9, atk: 1.5, elite: 1.6, rar: 1, funds: 1.6, color: '#c07a00' },
  { name: '地獄', hp: 3.2, atk: 2.2, elite: 2.3, rar: 2, funds: 2.4, color: '#c03030' },
];
const DUNGEONS = [
  { id: 'prt', name: '普隆德拉平原', theme: 0, desc: '新手的試煉場，波利與昆蟲成群。', favor: ['poring', 'poporing', 'fabre', 'lunatic', 'rocker', 'pecopeco', 'savage', 'wolf', 'skel_archer'],
    band: [[1, 2], [2, 3], [3, 4]], req: [1, 15, 30], rec: [1, 20, 35] },
  { id: 'pay', name: '斐揚森林', theme: 2, desc: '陰暗的森林，夜裡不死系與妖狐出沒。', favor: ['zombie', 'skeleton', 'munak', 'bon_gun', 'sohee', 'nine_tail', 'whisper', 'mummy'],
    band: [[2, 3], [3, 4], [4, 5]], req: [10, 25, 40], rec: [12, 28, 45] },
  { id: 'gef', name: '吉芬荒野', theme: 1, desc: '獸人與惡魔盤據的荒野，最危險的戰場。', favor: ['ork_warrior', 'orc_lady', 'orc_archer', 'orc_skeleton', 'orc_zombie', 'high_orc', 'deviruchi', 'baphomet_'],
    band: [[3, 4], [4, 5], [5, 5]], req: [20, 35, 50], rec: [25, 40, 55] },
];
// 地圖樣式（v0.2.12.0）：之後的「不同模式」才會用；主線固定用「中・隨機地形」（MAP_STYLE_UI = false 不顯示選項）
const MAP_STYLE_UI = false;
// 大小（可以走的區域佔地圖上限的比例）、平坦（不生成河流、湖泊、岩壁）
const MAP_SIZES = { s: { name: '小', walk: [0.40, 0.49] }, m: { name: '中', walk: [0.66, 0.82] }, l: { name: '大', walk: [0.88, 0.96] } };
const MAP_WALK_REF = 0.74;   // 「中」的平均比例；距離類數值依 sqrt(比例 / 0.74) 縮放（G.mapK）
function mapK() { return (G && G.mapK) || 1; }
function mapStyleName(dg) { return `${MAP_SIZES[(dg && dg.size) || 'm'].name}地圖${dg && dg.flat ? '・平坦' : ''}`; }
function dgDef(dg) { return DUNGEONS.find(d => d.id === (dg && dg.id)) || DUNGEONS[0]; }
function curDiff() { return DIFFS[(G && G.dg && G.dg.diff) || 0]; }
function dgName(dg) { return `${dgDef(dg).name}・${DIFFS[dg.diff || 0].name}`; }
function dgUnlocked(h, id, diff) { if (id === 'prt' && diff === 0) return true; const u = (h && h.unlock) || {}; return (u[id] !== undefined ? u[id] : -1) >= diff; }
function dgUnlockAfterWin(h, dg) {
  h.unlock = h.unlock || {}; const i = DUNGEONS.findIndex(d => d.id === dg.id), got = [];
  const up = (id, d) => { if (d > 2 || !id) return; if ((h.unlock[id] ?? -1) < d && !(id === 'prt' && d === 0)) { h.unlock[id] = d; got.push(`${DUNGEONS.find(x => x.id === id).name}・${DIFFS[d].name}`); } };
  up(dg.id, dg.diff + 1); if (DUNGEONS[i + 1]) up(DUNGEONS[i + 1].id, dg.diff);
  return got;
}
// 這一局掉落裝備的 T 等級：在副本難度的範圍內，隨天數往上
function tierCap() {
  const b = dgDef(G.dg).band[G.dg ? G.dg.diff : 0];
  return clamp(b[0] + Math.floor((G.day - 1) / Math.max(3, 15 / (b[1] - b[0] + 1))), b[0], b[1]);
}
function tierBandMax() { return dgDef(G.dg).band[G.dg ? G.dg.diff : 0][1]; }
function mapInfo() { if (!G || !G.dg) return { name: '普隆德拉平原', req: 1 }; const d = dgDef(G.dg); return { name: dgName(G.dg), req: d.req[G.dg.diff] }; }
// 夜晚魔物：v0.2.20.0 起每張地圖有自己的魔物池，直接從這一波的名單挑
function dgPickMob(list) { return pick(list); }

// ========================= 建築 =========================
const BUILD = {
  palisade: { name: '木柵欄', desc: '便宜的木牆，擋住魔物去路。', cost: { wood: 4 }, hp: 340, time: 1.5, up: [{ wood: 8, stone: 4 }, { stone: 12, iron: 2 }], hpMul: 2.2 },
  wall: { name: '石牆', desc: '堅固的路障，耐久是木柵欄的三倍以上。', cost: { wood: 2, stone: 7 }, hp: 1200, time: 3, up: [{ stone: 14, iron: 3 }, { stone: 24, iron: 8 }], hpMul: 2, sprite: 'mon/barricade', sc: 0.62 },
  archer: { name: '弓箭哨塔', desc: '駐守的弓箭手自動射擊範圍內魔物。', cost: { wood: 16, stone: 6 }, hp: 320, time: 5, range: 250, rate: 1.0, dmg: [22, 50, 105, 190, 320],
    up: [{ wood: 20, stone: 10, iron: 2 }, { wood: 30, stone: 20, iron: 6 }, { stone: 35, iron: 14, jelly: 10 }, { stone: 50, iron: 25, oride: 1 }], hpMul: 1.5 },
  magic: { name: '魔法塔', desc: '魔法師朝敵群投擲火球，造成範圍傷害。需要鍛造台。', cost: { stone: 18, iron: 4, jelly: 6 }, hp: 360, time: 6, range: 220, rate: 2.2, dmg: [32, 70, 140, 250, 420], aoe: 70, req: 'smithy',
    up: [{ stone: 20, iron: 6, jelly: 8 }, { stone: 30, iron: 12, jelly: 14 }, { stone: 45, iron: 20, jelly: 20 }, { stone: 60, iron: 30, oride: 2 }], hpMul: 1.5 },
  bonfire: { name: '營火', desc: '夜晚照亮周圍；站在旁邊生命回復 ×3。', cost: { wood: 6 }, hp: 150, time: 1.5, light: 230, sprite: 'npc/4_bonfire', sc: 1 },
  lumber: { name: '伐木場', desc: '可以生產雇傭工，白天自動砍伐附近的樹精。可以蓋在主城範圍外。', cost: { wood: 20, stone: 4 }, hp: 300, time: 5, work: 'tree', sprite: 'npc/4_woodpile', sc: 1,
    up: [{ wood: 25, stone: 10, iron: 2 }, { wood: 40, stone: 20, iron: 6 }], hpMul: 1.4 },
  quarry: { name: '採石場', desc: '可以生產雇傭工，白天自動開採附近的岩石。可以蓋在主城範圍外。', cost: { wood: 24, stone: 10 }, hp: 300, time: 5, work: 'rock', sprite: 'npc/4_m_einminer', sc: 0.6,
    up: [{ wood: 30, stone: 15, iron: 3 }, { wood: 40, stone: 30, iron: 8 }], hpMul: 1.4 },
  smithy: { name: '鍛造台', desc: '解鎖熔鐵、裝備製作與精煉。升級後可做更高階裝備。', cost: { wood: 25, stone: 20 }, hp: 500, time: 6, unique: true, sprite: 'npc/1_m_smith', sc: 0.85,
    up: [{ wood: 30, stone: 30, iron: 10 }, { stone: 50, iron: 25, jelly: 20 }], hpMul: 1.4 },
  chapel: { name: '祈禱所', desc: '服事每秒治療附近的你，並修理附近建築。', cost: { wood: 15, stone: 15, jelly: 6 }, hp: 350, time: 5, heal: 160, sprite: 'job/acolyte_f',
    up: [{ wood: 20, stone: 25, jelly: 12 }, { stone: 40, iron: 10, jelly: 20 }], hpMul: 1.4 },
};
BUILD.mine = { name: '鐵礦場', desc: '可以生產雇傭工，白天自動採集附近的鐵礦脈。可以蓋在主城範圍外。', cost: { wood: 30, stone: 20 }, hp: 320, time: 5, work: 'ore',
  up: [{ wood: 30, stone: 30, iron: 4 }, { wood: 40, stone: 45, iron: 10 }], hpMul: 1.4 };
BUILD.storage = { name: '倉庫', desc: '提高資源上限；玩家、隊友、雇傭工都可以在這裡存放資源。小偷會優先來偷倉庫。可以蓋在主城範圍外。', cost: { wood: 30, stone: 15 }, hp: 500, time: 6, sprite: 'npc/4_woodbox', sc: 1.1,
  up: [{ wood: 40, stone: 30, iron: 4 }, { wood: 60, stone: 50, iron: 12 }], hpMul: 1.4 };
const ECON = new Set(['lumber', 'quarry', 'mine', 'storage']);   // 可以蓋在主城範圍外的建築
const OUTPOST_R = 160;   // 倉庫周圍約 4 格也算建造範圍（前哨站）
function inBuildArea(x, y) { if (Math.hypot(x - CX, y - CY) <= CFG.BUILD_RADIUS) return true; for (const b of G.buildings) if (b.type === 'storage' && b.done >= 1 && Math.hypot(x - b.x, y - b.y) <= OUTPOST_R) return true; return false; }
BUILD.furnace = { name: '熔爐', desc: '自動把鐵礦石熔成鐵（2 礦石 + 1 木材 → 1 鐵），日夜運作。', cost: { stone: 25, wood: 10 }, hp: 380, time: 5, smelt: 6,
  up: [{ stone: 30, iron: 6 }, { stone: 45, iron: 12, jelly: 10 }], hpMul: 1.4 };
BUILD.market = { name: '商隊馬車', desc: '解鎖交易（買鐵、賣多餘資源）；每天黎明送來一批鐵。', cost: { wood: 40, stone: 20, jelly: 10 }, hp: 400, time: 6, unique: true, sprite: 'npc/4_ep18_wagon', sc: 0.75,
  up: [{ wood: 40, stone: 40, iron: 10 }, { stone: 60, iron: 20, jelly: 20 }], hpMul: 1.4 };
BUILD.watch = { name: '瞭望塔', desc: '白天過一半時自動回報今晚的來襲方向（Lv2 提早到 1/4）。', cost: { wood: 22, stone: 8 }, hp: 260, time: 4,
  up: [{ wood: 25, stone: 20, iron: 4 }], hpMul: 1.5 };
BUILD.lab = { name: '研究所', desc: '用鐵與傑勒比結晶研究強化（只在這一局有效）。點建築或按 U 開啟。', cost: { wood: 30, stone: 20, jelly: 5 }, hp: 420, time: 6, unique: true, sprite: 'job/mage_f', sc: 0.9,
  up: [{ stone: 40, iron: 10, jelly: 20 }], hpMul: 1.4 };
// 建築 Lv3 以上的升級需要硬木（硬木只在危險資源點、禁區取得）
for (const k in BUILD) { const u = BUILD[k].up; if (u) for (let i = 1; i < u.length; i++) u[i].hard = (u[i].hard || 0) + 4 + 3 * (i - 1); }
BUILD.palisade.up[1] = { stone: 6, hard: 6 }; BUILD.palisade.desc = '便宜的木牆，擋住魔物去路。Lv3 改用硬木加固，耐久大增。';
// ========================= 建築數量上限（v0.2.25.0） =========================
// [基本, 營地水晶每強化一級, 研究「城防規劃」每級, 研究「產業規劃」每級]；木柵欄和石牆共用「wall」的上限；unique 建築另外只能蓋一座
const BCAP = {
  wall: [24, 6, 8, 0], archer: [6, 2, 2, 0], magic: [3, 1, 1, 0], chapel: [2, 1, 1, 0], bonfire: [4, 1, 0, 0], watch: [2, 0, 0, 0],
  storage: [3, 0, 0, 1], lumber: [2, 0, 0, 1], quarry: [2, 0, 0, 1], mine: [2, 0, 0, 1], furnace: [2, 0, 0, 1],
};
const capGroup = t => t === 'palisade' ? 'wall' : t;
function bldCap(type) {
  const c = BCAP[capGroup(type)]; if (!c || !G) return Infinity;
  const lv = Math.max(0, ((G.core && G.core.lv) || 1) - 1);
  return c[0] + c[1] * lv + c[2] * rs('capDef') + c[3] * rs('capEco');
}
function bldCount(type) { const g = capGroup(type); let n = 0; for (const b of G.buildings) if (capGroup(b.type) === g) n++; return n; }
const BUILD_ORDER = ['palisade', 'wall', 'archer', 'magic', 'bonfire', 'watch', 'storage', 'lumber', 'quarry', 'mine', 'furnace', 'lab', 'market', 'smithy', 'chapel'];

// ========================= 研究所：科技樹（v0.2.18.0，只在這一局有效） =========================
// 三條線：防禦／經濟／戰鬥。節點可以有等級（I→II→III），有前置條件；研究隊列 3 格（排進去時先付材料，依序研究）。
// 經濟線用 Zeny／木材／石頭，防禦與戰鬥線用鐵／傑勒比結晶（高階加硬木）。工廠科技（舊 WTECH）已併入經濟線。
const RS_LINES = { def: '防禦', eco: '經濟', war: '戰鬥' };
const RS_QMAX = 3;
const RS_TIERS = {   // 每一階的花費與時間（秒）
  eco: { R: { zeny: 100, wood: 15, stone: 10 }, I: { zeny: 150, wood: 20, stone: 15 }, II: { zeny: 300, wood: 35, stone: 30 }, III: { zeny: 500, wood: 50, stone: 45, iron: 6 } },
  mil: { R: { iron: 4, jelly: 10 }, I: { iron: 6, jelly: 15 }, II: { iron: 12, jelly: 28 }, III: { iron: 20, jelly: 45, hard: 6 } },
};
const RS_TIME = { R: 40, I: 60, II: 100, III: 160 };
const RS_ROMAN = ['', 'I', 'II', 'III', 'IV'];
// n(id, 線, 名稱, 說明（{v} 會換成每級數值）, 每級的階 [..], 每級效果 fx, 前置 [[id, 等級] 或 ['any:a,b', 等級]], 位置 [欄, 列])
const RTREE = {};
function rn(id, line, name, desc, tiers, fx, req, pos, extra) { RTREE[id] = Object.assign({ id, line, name, desc, tiers, fx, req: req || [], pos }, extra || {}); }
// ---- 經濟 ----
rn('wtrain', 'eco', '雇傭工訓練', '每座工廠的雇傭工上限 +1', ['R'], { wcap: 1 }, [], [0, 2]);
rn('logi', 'eco', '後勤', '所有雇傭工搬運量 +5、移動速度 +15%（每級）', ['I', 'II', 'III'], { wcarry: 5, wspd: 0.15 }, [['wtrain', 1]], [1, 0]);
rn('wprod', 'eco', '工坊效率', '雇傭工採集速度 +30%', ['II'], { prod: 0.3 }, [['logi', 2]], [2, 0]);
rn('smelt', 'eco', '高溫熔爐', '熔爐熔鐵速度 +50%', ['II'], { smelt: 0.5 }, [['wprod', 1]], [3, 0]);
rn('hands', 'eco', '人手擴編', '每座工廠的雇傭工上限再 +1（每級）', ['II', 'III'], { wcap: 1 }, [['logi', 1]], [2, 1]);
rn('warmor', 'eco', '雇傭工護甲', '雇傭工生命 +50%、逃跑速度 +30%', ['I'], { whp: 0.5 }, [['wtrain', 1]], [1, 1]);
rn('rtree', 'eco', '伐木範圍', '伐木場搜尋範圍 +2 格（每級）', ['I', 'II', 'III'], { r_tree: 80 }, [['wtrain', 1]], [1, 2]);
rn('rrock', 'eco', '採石範圍', '採石場搜尋範圍 +2 格（每級）', ['I', 'II', 'III'], { r_rock: 80 }, [['wtrain', 1]], [1, 3]);
rn('rore', 'eco', '採礦範圍', '鐵礦場搜尋範圍 +2 格（每級）', ['I', 'II', 'III'], { r_ore: 80 }, [['wtrain', 1]], [1, 4]);
rn('reach2', 'eco', '擴張採集', '工廠可以切換「擴張」模式（範圍 ×2）', ['II'], { reach: 1 }, [['any:rtree,rrock,rore', 2]], [2, 3]);
rn('reach3', 'eco', '遠征採集', '工廠可以切換「遠征」模式（範圍 ×3）', ['III'], { reach: 1 }, [['reach2', 1], ['any:rtree,rrock,rore', 3]], [3, 3]);
rn('gtech', 'eco', '採集技巧', '你每次採集、砍樹精多拿 1 個，拾取距離 +40', ['R'], { gather: 1, pickR: 40 }, [], [0, 6]);
rn('jelly', 'eco', '傑勒比提煉', '魔物掉落的傑勒比結晶 +50%', ['II'], { jelly: 0.5 }, [['gtech', 1]], [1, 5]);
rn('intel', 'eco', '情報網', '偵察費用 -50%', ['I'], { scout: 0.5 }, [['gtech', 1]], [1, 6]);
rn('craft', 'eco', '建築工法', '建造速度 +30%', ['R'], { buildSpd: 0.3 }, [], [0, 8]);
rn('store', 'eco', '倉庫擴建', '所有資源上限 +20%', ['II'], { capMul: 0.2 }, [['craft', 1]], [1, 7]);
rn('indus', 'eco', '產業規劃', '建築上限：伐木場、採石場、鐵礦場、倉庫、熔爐各 +1（每級）', ['I', 'II'], { capEco: 1 }, [['store', 1]], [2, 7]);
rn('recycle', 'eco', '回收利用', '拆除建築返還 75%（原本 50%）', ['I'], { recycle: 0.25 }, [['craft', 1]], [1, 8]);
rn('trade', 'eco', '商路', '商隊馬車的交易價格 -15%', ['II'], { trade: 0.15 }, [['craft', 1]], [1, 9]);
// ---- 防禦 ----
rn('dbase', 'def', '城防基礎', '所有建築耐久 +10%', ['R'], { bldHp: 0.1 }, [], [0, 4]);
rn('fort', 'def', '加固工法', '木柵欄、石牆耐久 +15%（每級）', ['I', 'II', 'III'], { wallHp: 0.15 }, [['dbase', 1]], [1, 0]);
rn('regen', 'def', '自動修補', '建築沒被攻擊時每秒回復 0.5% 耐久', ['II'], { bldRegen: 0.005 }, [['fort', 2]], [2, 0]);
rn('thorns', 'def', '尖刺柵欄', '近戰攻擊木柵欄、石牆的魔物受到 30% 反傷', ['II'], { thorns: 0.3 }, [['fort', 1]], [2, 1]);
rn('arch', 'def', '弓術精進', '弓箭哨塔傷害 +10%（每級）', ['I', 'II', 'III'], { archDmg: 0.1 }, [['dbase', 1]], [1, 2]);
rn('eagle', 'def', '鷹眼哨兵', '弓箭哨塔、魔法塔射程 +15%', ['II'], { towerRange: 0.15 }, [['arch', 2]], [2, 2]);
rn('rapid', 'def', '連射機關', '弓箭哨塔攻擊速度 +25%', ['III'], { archRate: 0.25 }, [['arch', 2]], [2, 3]);
rn('mana', 'def', '魔力增幅', '魔法塔傷害 +10%（每級）', ['I', 'II', 'III'], { magDmg: 0.1 }, [['dbase', 1]], [1, 4]);
rn('blast', 'def', '爆裂魔法', '魔法塔爆炸範圍 +25%', ['II'], { aoe: 0.25 }, [['mana', 2]], [2, 4]);
rn('frost', 'def', '冰霜魔法', '魔法塔命中的魔物減速 2 秒', ['III'], { frost: 1 }, [['mana', 2]], [2, 5]);
rn('corer', 'def', '主城共鳴', '主城耐久 +15%，完成時完全修復（每級）', ['I', 'II'], { coreHp: 0.15 }, [['dbase', 1]], [1, 6]);
rn('repair', 'def', '緊急修理', '修理費用 -50%', ['I'], { repair: 0.5 }, [['dbase', 1]], [1, 7]);
rn('plan', 'def', '城防規劃', '建築上限：弓箭哨塔 +2、魔法塔 +1、祈禱所 +1、柵欄＋石牆 +8（每級）', ['I', 'II', 'III'], { capDef: 1 }, [['dbase', 1]], [1, 9]);
rn('alarm', 'def', '警報鐘', '任何建築被攻擊時，畫面與小地圖都會警示', ['I'], { alarm: 1 }, [['dbase', 1]], [1, 8]);
// ---- 戰鬥 ----
rn('wbase', 'war', '戰鬥訓練', '你與傭兵的 ATK、MATK +5%', ['R'], { atk: 0.05 }, [], [0, 3]);
rn('weap', 'war', '武器保養', 'ATK、MATK +5%（每級）', ['I', 'II', 'III'], { atk: 0.05 }, [['wbase', 1]], [1, 0]);
rn('hunt', 'war', '獵殺菁英', '對菁英、稀有魔物與首領傷害 +8%（每級）', ['II', 'III'], { elite: 0.08 }, [['weap', 1]], [2, 0]);
rn('med', 'war', '野戰醫療', '你的 HP 自然回復 +25%（每級）', ['I', 'II'], { regen: 0.25 }, [['wbase', 1]], [1, 2]);
rn('aid', 'war', '急救訓練', '藥水回復量 +30%', ['I'], { potion: 0.3 }, [['med', 1]], [2, 1]);
rn('revive', 'war', '快速歸隊', '你倒下後的復活時間 -40%', ['II'], { respawn: 0.4 }, [['med', 1]], [2, 2]);
rn('merc', 'war', '傭兵訓練', '傭兵攻擊、生命 +5%（每級）；III 級時傭兵倒下後歸隊時間減半', ['I', 'II', 'III'], { merc: 0.05 }, [['wbase', 1]], [1, 3]);
rn('loot', 'war', '戰利品嗅覺', '魔物掉落裝備的機率 +15%（每級）', ['I', 'II'], { drop: 0.15 }, [['wbase', 1]], [1, 4]);
rn('hexp', 'war', '狩獵本能', '擊殺經驗 +10%', ['II'], { exp: 0.1 }, [['wbase', 1]], [1, 5]);
rn('carry', 'war', '負重訓練', '你的負重上限 +15', ['I'], { carry: 15 }, [['wbase', 1]], [1, 6]);

function rsLv(id) { return (G && G.rs && G.rs.lv && G.rs.lv[id]) || 0; }
function rsMax(id) { return RTREE[id].tiers.length; }
function rsPlanned(id) { return rsLv(id) + ((G.rs && G.rs.q) || []).filter(q => q.id === id).length; }   // 研究完＋隊列中的等級
let rsCache = null;
function rs(k) {
  if (!G || !G.rs || !G.rs.lv) return 0;
  if (!rsCache || rsCache.g !== G.rs) { rsCache = { g: G.rs, v: {} }; for (const id in G.rs.lv) { const n = RTREE[id]; if (!n) continue; for (const f in n.fx) rsCache.v[f] = (rsCache.v[f] || 0) + n.fx[f] * G.rs.lv[id]; } }
  return rsCache.v[k] || 0;
}
function rsDirty() { rsCache = null; }
function rsDone(id) { return rsLv(id) > 0; }
function rsCostOf(id, lvTo) { const n = RTREE[id], t = n.tiers[lvTo - 1]; return { ...RS_TIERS[n.line === 'eco' ? 'eco' : 'mil'][t] }; }
function rsDurOf(id, lvTo) { const lab = labLv(); return RS_TIME[RTREE[id].tiers[lvTo - 1]] / (lab >= 2 ? 1.5 : 1); }
function rsReqOk(id, planned) {   // planned：連隊列中的也算（可以排程）
  const L = planned ? rsPlanned : rsLv;
  return RTREE[id].req.every(([r, lv]) => r.startsWith('any:') ? r.slice(4).split(',').some(x => L(x) >= lv) : L(r) >= lv);
}
function rsReqText(id) { return RTREE[id].req.map(([r, lv]) => r.startsWith('any:') ? `任一範圍研究到 ${RS_ROMAN[lv]}` : `${RTREE[r].name}${rsMax(r) > 1 ? ' ' + RS_ROMAN[lv] : ''}`).join('、'); }
function labLv() { const b = G.buildings.find(b => b.type === 'lab' && b.done >= 1); return b ? b.lv : 0; }
function startResearch(id) {
  if (!labLv()) return log('需要先建造研究所。', 'warn');
  const n = RTREE[id]; if (!n) return;
  if (G.rs.q.length >= RS_QMAX) return log(`研究隊列已滿（最多 ${RS_QMAX} 項）。`, 'warn');
  const lvTo = rsPlanned(id) + 1; if (lvTo > rsMax(id)) return;
  if (!rsReqOk(id, true)) return log(`要先研究：${rsReqText(id)}。`, 'warn');
  const c = rsCostOf(id, lvTo); if (!canAfford(c)) return log('材料不足。', 'warn');
  pay(c); G.rs.q.push({ id, lv: lvTo, t: 0, dur: rsDurOf(id, lvTo) }); Audio_.play('concentration', 0.5);
  log(`研究所：【${n.name}${rsMax(id) > 1 ? ' ' + RS_ROMAN[lvTo] : ''}】排進隊列。`, 'sys'); renderResearch();
}
function cancelResearch(i) {
  const q = G.rs.q[i]; if (!q) return;
  const c = rsCostOf(q.id, q.lv), part = i === 0 && q.t > 0 ? 0.5 : 1;
  for (const k in c) G.res[k] = (G.res[k] || 0) + Math.floor(c[k] * part);
  G.rs.q.splice(i, 1);
  // 之後排的項目如果前置條件不成立了，也一起取消（全額退還）
  for (let j = G.rs.q.length - 1; j >= i; j--) { const o = G.rs.q[j]; const save = G.rs.q.splice(j); const ok = rsReqOk(o.id, true) && rsPlanned(o.id) + 1 === o.lv; G.rs.q.push(...save); if (!ok) { const c2 = rsCostOf(o.id, o.lv); for (const k in c2) G.res[k] = (G.res[k] || 0) + c2[k]; G.rs.q.splice(j, 1); } }
  log(part < 1 ? '取消研究，退回一半材料。' : '取消排程，材料全額退回。', 'sys'); renderResearch();
}
function updateResearch(dt) {
  const c = G.rs && G.rs.q && G.rs.q[0]; if (!c || !labLv()) return;
  c.t += dt;
  if (c.t >= c.dur) { G.rs.q.shift(); completeResearch(c.id, c.lv); }
}
function completeResearch(id, lv) {
  G.rs.lv[id] = Math.max(rsLv(id), lv); rsDirty(); const n = RTREE[id];
  const nm = n.name + (rsMax(id) > 1 ? ' ' + RS_ROMAN[lv] : '');
  log(`【研究完成】${nm}：${n.desc}`, 'sys'); banner('研究完成', nm); Audio_.play('levelup', 0.6);
  if (n.fx.wallHp || n.fx.bldHp) for (const b of G.buildings) if (b.type !== 'core') { const m = bldMaxHp(b.type, b.lv); b.hp += m - b.maxhp; b.maxhp = m; }
  if (n.fx.coreHp) { G.core.maxhp = Math.round(G.core.maxhp * (1 + n.fx.coreHp)); G.core.hp = G.core.maxhp; }
  if (n.fx.whp) for (const w of G.workers || []) { w.maxhp = Math.round(WORK.hp * (1 + rs('whp'))); w.hp = w.maxhp; }
  recalc(); refreshMercs(); renderResearch(); if (selBld) renderBld(); buildDirty = true;
}
// 舊存檔：一條線 1～5 的研究、各工廠的科技 → 換成新的節點
function migrateResearch(s) {
  const R = s.rs || {}; if (R.lv) { R.q = R.q || []; return R; }
  const lv = {}, map = { d1: 'fort', d2: 'arch', d3: 'eagle', d4: 'corer', d5: 'regen', e1: 'gtech', e2: 'wprod', e3: 'smelt', e4: 'intel', e5: 'jelly', w1: 'weap', w2: 'med', w3: 'merc', w4: 'loot', w5: 'hunt' };
  for (const k in R.done || {}) if (map[k]) lv[map[k]] = 1;
  const W = s.wtc || {}; let carry = 0, cap = 0, reach = 0;
  for (const t in W) { carry = Math.max(carry, W[t].carry || 0, W[t].spd || 0); cap = Math.max(cap, W[t].cap || 0); reach = Math.max(reach, W[t].reach || 0); const r = { lumber: 'rtree', quarry: 'rrock', mine: 'rore' }[t]; if (r && W[t].range) lv[r] = Math.min(3, W[t].range); }
  if (carry) lv.logi = Math.min(3, carry); if (cap) { lv.wtrain = 1; if (cap > 1) lv.hands = Math.min(2, cap - 1); } if (reach >= 1) lv.reach2 = 1; if (reach >= 2) lv.reach3 = 1;
  for (const id in lv) for (const [r] of RTREE[id].req) if (!r.startsWith('any:') && !lv[r]) lv[r] = 1;   // 補上前置
  for (const id in lv) for (const [r] of RTREE[id].req) if (!r.startsWith('any:') && !lv[r]) lv[r] = 1;
  return { lv, q: [] };
}
let rsTab = 'eco';
function renderResearch() {
  if (!G || $('#win-research').classList.contains('hidden')) return;
  const lab = labLv(), Q = G.rs.q;
  let h = lab ? '' : '<div class="small" style="color:#c33">需要先建造研究所（B → 研究所）才能研究。</div>';
  h += `<div class="rs-qbox"><b>研究隊列</b> <span class="small dim">（最多 ${RS_QMAX} 項，排進去時先付材料；進行中的取消退一半，排隊中的全額退還${lab >= 2 ? '；研究所 Lv2 速度 ×1.5' : ''}）</span><div class="rs-q">`;
  for (let i = 0; i < RS_QMAX; i++) { const q = Q[i];
    h += q ? `<div class="rs-slot ${i === 0 ? 'on' : ''}"><b>${RTREE[q.id].name}${rsMax(q.id) > 1 ? ' ' + RS_ROMAN[q.lv] : ''}</b>${i === 0 ? `<div class="bar time" id="rs-qbar"><i style="width:${q.t / q.dur * 100}%"></i><span>${Math.ceil(q.dur - q.t)} 秒</span></div>` : `<div class="small dim">排隊中・${Math.round(q.dur)} 秒</div>`}<button class="btn small" data-rs="cancel:${i}">✕</button></div>` : `<div class="rs-slot empty">空</div>`; }
  h += `</div></div><div class="tabs">${Object.keys(RS_LINES).map(l => `<button class="btn small ${rsTab === l ? 'on' : ''}" data-rs="tab:${l}">${RS_LINES[l]}</button>`).join('')}</div>`;
  const N = Object.values(RTREE).filter(n => n.line === rsTab), CW = 172, RH = 64, NW = 150, NH = 56;
  const cols = Math.max(...N.map(n => n.pos[0])) + 1, rows = Math.max(...N.map(n => n.pos[1])) + 1, W = cols * CW, H = rows * RH;
  let svg = `<svg class="rs-lines" width="${W}" height="${H}">`;
  for (const n of N) for (const [r] of n.req) for (const pid of (r.startsWith('any:') ? r.slice(4).split(',') : [r])) { const p = RTREE[pid]; if (!p || p.line !== rsTab) continue;
    const x1 = p.pos[0] * CW + NW, y1 = p.pos[1] * RH + NH / 2, x2 = n.pos[0] * CW, y2 = n.pos[1] * RH + NH / 2, mx = (x1 + x2) / 2;
    svg += `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" class="${rsLv(pid) ? 'ok' : ''}"/>`; }
  svg += '</svg>';
  let nodes = '';
  for (const n of N) {
    const lv = rsLv(n.id), pl = rsPlanned(n.id), mx = rsMax(n.id), full = lv >= mx, inQ = pl > lv, reqOk = rsReqOk(n.id, true);
    const st = full ? 'done' : inQ && pl >= mx ? 'queued' : reqOk ? 'avail' : 'lock';
    const next = pl < mx ? pl + 1 : null, c = next ? rsCostOf(n.id, next) : null;
    const can = next && reqOk && lab && Q.length < RS_QMAX && canAfford(c);
    nodes += `<div class="rs-node ${st} ${can ? 'can' : ''}" data-rs="${next ? 'start:' + n.id : ''}" style="left:${n.pos[0] * CW}px;top:${n.pos[1] * RH}px;width:${NW}px;height:${NH}px" data-rtip="${n.id}">
      <div class="rn-h"><b>${n.name}</b><span>${mx > 1 ? `${lv}/${mx}` : lv ? '✔' : ''}${inQ ? `<em>+${pl - lv}</em>` : ''}</span></div>
      ${next ? `<div class="rn-c">${costHTML(c)}<span class="dim">${Math.round(rsDurOf(n.id, next))}s</span></div>` : `<div class="rn-c dim">${full ? '已完成' : '已排程'}</div>`}</div>`;
  }
  h += `<div id="rs-tipbox" class="small"><span class="dim">滑鼠移到節點上看說明；點一下可以排進研究隊列（前置條件在隊列中也算）。</span></div><div class="rs-tree" style="width:${W}px;height:${H}px">${svg}${nodes}</div>`;
  $('#research-body').innerHTML = h;
}
function rsTipText(id) {
  const n = RTREE[id], lv = rsLv(id), mx = rsMax(id), pl = rsPlanned(id);
  let t = `<b>${n.name}</b>${mx > 1 ? `（${lv}/${mx} 級）` : ''}：${n.desc}`;
  if (n.req.length) t += `<br><span class="${rsReqOk(id, true) ? 'dim' : 'no'}">前置：${rsReqText(id)}</span>`;
  if (pl < mx) t += `<br>${mx > 1 ? `下一級（${RS_ROMAN[pl + 1]}）` : ''}研究時間 ${Math.round(rsDurOf(id, pl + 1))} 秒；點一下排進隊列。`;
  return t;
}

// ========================= 工具函式 =========================
const $ = s => document.querySelector(s);
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => Math.floor(rnd(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const fmt = n => n >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1) + 'k' : String(Math.floor(n));
const iconSrc = id => 'assets/item/' + ICONS[id] + '.png';
const tileOf = v => Math.floor(v / T);
let uidSeq = 1;

// ========================= 素材載入 =========================
// 不在 data.js（build_assets.py）裡、之後補上的素材：雇傭工的螞蟻、RPG RTP 音效（v0.2.13.0）
Object.assign(SHEETS, {"mon/andre":{"idle":[0,53,40,26,28,11,50],"walk":[40,56,38,29,26,5,50],"atk":[78,46,53,19,41,6,62],"hurt":[131,65,46,26,34,8,50],"die":[177,66,52,27,34,11,50]},"mon/piere":{"idle":[0,53,40,26,28,11,50],"walk":[40,56,38,29,26,5,50],"atk":[78,46,53,19,41,6,50],"hurt":[131,65,46,26,34,8,50],"die":[177,66,52,27,34,11,50]},"mon/deniro":{"idle":[0,53,40,26,28,11,50],"walk":[40,56,38,29,26,5,50],"atk":[78,46,53,19,41,6,50],"hurt":[131,65,46,26,34,8,50],"die":[177,66,52,27,34,11,50]}});
Object.assign(SFX, { deposit: 'rtp_deposit', worker: 'rtp_worker' });
// v0.2.20.0：各地區新增的魔物（從素材庫 mon_0x.zip 取出）
Object.assign(SHEETS, {"mon/mandragora":{"idle":[0,97,74,48,59,6,100],"walk":[74,97,76,48,56,6,100],"atk":[150,100,73,51,56,8,100],"hurt":[223,111,92,48,75,6,100],"die":[315,107,93,50,76,4,100]},"mon/creamy":{"idle":[0,56,58,27,79,14,100],"walk":[58,56,58,27,79,14,100],"atk":[116,89,69,48,78,13,75],"hurt":[185,84,86,27,91,35,25],"die":[271,78,98,32,88,14,25]},"mon/eclipse":{"idle":[0,54,44,27,31,12,50],"walk":[44,52,63,26,48,15,25],"atk":[107,56,72,26,58,19,25],"hurt":[179,64,44,29,31,7,50],"die":[223,62,72,29,56,34,25]},"mon/vocal":{"idle":[0,65,121,33,103,22,75],"walk":[121,81,153,32,135,18,25],"atk":[274,122,115,79,88,27,25],"hurt":[389,104,105,39,89,8,62],"die":[494,180,109,75,86,18,62]},"mon/vagabond_wolf":{"idle":[0,83,69,48,52,11,75],"walk":[69,97,73,48,65,8,25],"atk":[142,121,108,80,90,27,25],"hurt":[250,78,73,34,56,6,75],"die":[323,115,122,29,101,23,25]},"mon/stem_worm":{"idle":[0,45,107,22,91,4,100],"walk":[107,41,111,20,98,4,100],"atk":[218,127,99,86,87,5,100],"hurt":[317,47,106,22,91,3,100],"die":[423,57,110,22,91,3,100]},"mon/snake":{"idle":[0,48,45,25,32,6,100],"walk":[45,71,41,35,33,6,100],"atk":[86,65,82,40,64,6,100],"hurt":[168,58,44,22,32,6,100],"die":[212,78,54,22,37,5,100]},"mon/smokie":{"idle":[0,46,53,19,38,17,112],"walk":[53,50,56,22,43,7,50],"atk":[109,58,74,30,60,12,50],"hurt":[183,56,60,17,42,7,62],"die":[243,53,168,23,142,47,25]},"mon/bigfoot":{"idle":[0,83,117,44,100,21,50],"walk":[117,94,128,46,103,14,25],"atk":[245,139,107,100,86,15,88],"hurt":[352,99,113,45,96,4,50],"die":[465,150,117,45,96,11,88]},"mon/dokebi":{"idle":[0,46,65,24,55,10,75],"walk":[65,39,77,19,68,10,50],"atk":[142,62,101,30,92,19,25],"hurt":[243,100,96,46,73,8,50],"die":[339,83,67,41,53,15,50]},"mon/eddga":{"idle":[0,155,113,117,99,15,38],"walk":[113,100,108,54,91,6,50],"atk":[221,153,180,68,160,28,25],"hurt":[401,111,118,57,105,9,50],"die":[519,125,141,79,97,29,50]},"mon/kobold_1":{"idle":[0,66,69,40,57,12,50],"walk":[69,71,67,43,53,6,50],"atk":[136,107,85,62,71,11,50],"hurt":[221,77,67,40,56,5,50],"die":[288,86,79,48,56,9,50]},"mon/toad":{"idle":[0,71,83,35,67,4,150],"walk":[83,102,145,55,127,20,25],"atk":[228,129,120,71,100,14,25],"hurt":[348,109,88,41,69,9,50],"die":[436,99,129,41,112,20,38]},"mon/goblin_leader":{"idle":[0,77,84,45,67,38,100],"walk":[84,80,87,46,68,16,100],"atk":[171,107,101,64,70,13,100],"hurt":[272,92,95,52,78,6,100],"die":[367,131,141,45,110,24,100]},"mon/kobold_leader":{"idle":[0,66,69,40,57,12,50],"walk":[69,71,67,43,53,6,50],"atk":[136,107,85,62,71,11,50],"hurt":[221,77,67,40,56,5,50],"die":[288,86,79,48,56,9,50]}});   // 存放資源（箱子闔上）、雇傭工生產完成（鈴聲）
const IMG = {};
function loadImg(key, src) {
  return new Promise(res => { const im = new Image(); im.onload = () => res(); im.onerror = () => { console.warn('img fail', src); res(); }; im.src = src; IMG[key] = im; });
}
async function loadAll() {
  const list = [];
  for (const k of Object.keys(SHEETS)) list.push([k, 'assets/' + k + '.png']);
  for (const k of Object.keys(FXMETA)) list.push(['fx/' + k, 'assets/fx/' + k + '.webp']);
  for (const k of Object.values(SKILLS)) list.push(['skill/' + k.icon, 'assets/skill/' + k.icon + '.png']);
  list.push(['ground0', 'assets/ground/prt_fild08.jpg'], ['ground1', 'assets/ground/gef_fild10.jpg'], ['ground2', 'assets/ground/pay_fild04.jpg'], ['shadow', 'assets/ui/shadow.png']);
  let n = 0;
  await Promise.all(list.map(([k, s]) => loadImg(k, s).then(() => { $('#load-n').textContent = ++n + ' / ' + list.length; })));
}

// ========================= 音效 =========================
const HUB_BGM = '08.mp3';   // 駐地：普隆德拉主題曲
addEventListener('pointerdown', () => Audio_.unlock(), true); addEventListener('keydown', () => Audio_.unlock(), true);
const SETTINGS = { autoGather: true, view3d: true, autoNight: false, autoDay: false, quickWheel: false, wheelAtCursor: false, keys: {} };
const Audio_ = {
  vol: 0.6, bgmVol: 0.4, bgmPath: 'bgm/', last: {}, bgm: null, bgmName: '',   // v0.2.21.0：預設讀遊戲資料夾裡的 bgm/（網頁版也能播）；v0.2.22.4 修正：註解原本把 last／bgm／bgmName 吃掉，播音效就當掉
  play(name, v = 1) {
    if (!SFX[name] || this.vol <= 0) return;
    const now = performance.now(); if (this.last[name] && now - this.last[name] < 60) return; this.last[name] = now;
    const a = new Audio('assets/sfx/' + SFX[name] + '.ogg'); a.volume = clamp(this.vol * v, 0, 1); a.play().catch(() => {});
  },
  music(file) {
    if (this.bgmName === file) return; this.bgmName = file;
    if (this.bgm) { this.bgm.pause(); this.bgm = null; }
    if (!file || this.bgmVol <= 0) return;
    let p = (this.bgmPath || 'bgm/').replace(/\\/g, '/'); if (!p.endsWith('/')) p += '/';
    if (/^[a-zA-Z]:/.test(p) && location.protocol !== 'file:') p = 'bgm/';   // 網頁版讀不到電腦上的磁碟路徑
    const url = /^[a-zA-Z]:/.test(p) ? 'file:///' + p + file : p + file;
    const a = new Audio(url); a.loop = true; a.volume = this.bgmVol; a.play().catch(() => { this.blocked = true; }); this.bgm = a;
  },
  unlock() { if (this.blocked && this.bgm) { this.blocked = false; this.bgm.play().catch(() => { this.blocked = true; }); } },   // 瀏覽器要等使用者點擊或按鍵後才准播放
  setBgmVol(v) { this.bgmVol = v; if (this.bgm) this.bgm.volume = v; if (v > 0 && !this.bgm && this.bgmName) { const f = this.bgmName; this.bgmName = ''; this.music(f); } },
};

// ========================= 紙娃娃 =========================
const DD = window.DOLLDATA;
const HAIR_COLORS = [['銀白', null], ['金色', '#ffd36a'], ['橙色', '#ff9a3c'], ['紅色', '#ff5a4a'], ['粉紅', '#ff8cc6'], ['紫色', '#b38cff'],
  ['藍色', '#6a95ff'], ['水藍', '#6fe2ff'], ['綠色', '#79d66a'], ['棕色', '#c08a55'], ['深棕', '#7d4f30'], ['黑色', '#55556a']];
const dollImgs = {}, tintCache = {};
function dollImg(k) { let im = dollImgs[k]; if (!im) { im = new Image(); im.src = 'assets/doll/' + k + '.png'; dollImgs[k] = im; } return im; }
function tinted(k, col) {
  if (!col) return dollImg(k);
  const key = k + col; if (tintCache[key]) return tintCache[key];
  const im = dollImg(k); if (!im.complete || !im.naturalWidth) return null;
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d');
  x.drawImage(im, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0);
  return (tintCache[key] = c);
}
function hairStyles(sex) { return Object.keys(DD.hair).filter(k => k[0] === sex).map(k => +k.slice(1)).sort((a, b) => a - b); }
function defaultLook(sex) { return { hair: sex === 'm' ? 2 : 5, hc: 0, top: -1, mid: -1, low: -1, wl: -1, pv: 2 }; }
// 髮色：hc 0～8 = 原版 9 色；hc 100+i = 染色（HAIR_COLORS[i]）。舊資料（pv 不是 2）自動轉換
const HP = window.HAIRPAL || { styles: {}, swatch: [] }, PAL_NAMES = ['預設', '金', '紫灰', '紅棕', '綠', '藍灰', '銀白', '深棕', '粉紅'];
function normLook(L) { if (L && L.pv !== 2) { L.hc = !L.hc ? 6 : 100 + L.hc; L.pv = 2; } return L; }
function hatKey(list, i, sex) { const h = DD.hats[list] && DD.hats[list][i]; return h ? (sex === 'm' ? h[1] : h[2]) : null; }
function dollLayers(job, sex, look, equip) {
  look = look || defaultLook(sex); equip = equip || {};
  const L = [];
  L.push({ kind: 'body', key: DD.body[job + '_' + sex] });
  const hk = DD.hair[sex + look.hair] || DD.hair[sex + hairStyles(sex)[0]];
  normLook(look);
  const ps = HP.styles[hk];
  if (look.hc < 100 && ps) L.push({ kind: 'hairpal', key: hk, file: ps.f, row: ps.have.includes(look.hc) ? look.hc : ps.have[0], h: ps.h });
  else L.push({ kind: 'hair', key: hk, col: (HAIR_COLORS[look.hc - 100] || HAIR_COLORS[0])[1] });
  const eqHat = (list, it) => { if (!it || !EQ[it.id]) return null; const e = EQ[it.id]; if (e.hat) return hatKey(list, e.hat[1], sex); if (list === 'top' && DD.headmap[it.id]) return hatKey('top', DD.hats.top.findIndex(h => h[0] === DD.headmap[it.id]), sex); return null; };
  const pickHat = (list, v, it) => v >= 0 ? hatKey(list, v, sex) : v === -2 ? null : eqHat(list, it);
  const top = pickHat('top', look.top, equip.head), mid = pickHat('mid', look.mid, equip.mid), low = pickHat('low', look.low, equip.low);
  if (low) L.push({ kind: 'hat', key: low }); if (mid) L.push({ kind: 'hat', key: mid }); if (top) L.push({ kind: 'hat', key: top });
  let wk = look.wl >= 0 && DD.wcos[job] && DD.wcos[job][look.wl] ? DD.wcos[job][look.wl][1] : (equip.weapon ? DD.wmap[equip.weapon.id] : null);
  if (wk) L.push({ kind: 'weapon', key: sex === 'm' ? wk : DD.wf[wk] });
  return L;
}
// 繪製紙娃娃：(x,y) 腳底；anim = idle walk ready atk cast hurt die
function drawDoll(c, job, sex, look, equip, anim, t, x, y, o = {}) {
  const L = dollLayers(job, sex, look, equip), body = L[0], BM = DD.meta[body.key]; if (!BM) return;
  const an = o.back && BM[anim + '_b'] ? anim + '_b' : anim;   // o.back：背面（RO 圖只有正面／背面兩組，左右靠翻轉）
  const B = BM[an] || BM.idle, still = anim === 'idle' || anim === 'sit';
  let f = still ? 0 : Math.floor(t * (o.speed || 1) * 1000 / Math.max(B[6], 30));
  f = o.loop === false ? Math.min(f, B[5] - 1) : f % B[5];
  const batt = (B[7] && B[7][f]) || [0, 0];
  c.save(); c.translate(x, y); if (o.flip) c.scale(-1, 1); if (o.scale) c.scale(o.scale, o.scale);
  if (o.alpha !== undefined) c.globalAlpha *= o.alpha; c.imageSmoothingEnabled = false;
  for (const l of L) {
    const M = DD.meta[l.key]; if (!M) continue; const A = M[an] || (anim === 'ready' ? M[an === anim ? 'idle' : 'idle_b'] : null); if (!A || A[1] <= 6) continue;
    const img = l.kind === 'hair' ? tinted(l.key, l.col) : l.kind === 'hairpal' ? dollImg(l.file) : dollImg(l.key);
    if (!img || (img.complete === false) || (img.naturalWidth === 0)) continue;
    const fi = still ? 0 : f % A[5]; let ox = 0, oy = 0;
    if (l.kind === 'hair' || l.kind === 'hairpal' || l.kind === 'hat') { const at = (A[7] && A[7][fi]) || [0, 0]; ox = batt[0] - at[0]; oy = batt[1] - at[1]; }
    if (l.kind === 'hair') { const face = dollImg(l.key + 'f'); if (face.complete && face.naturalWidth) c.drawImage(face, fi * A[1], A[0], A[1], A[2], ox - A[3], oy - A[4], A[1], A[2]); }
    c.drawImage(img, fi * A[1], A[0] + (l.kind === 'hairpal' ? l.row * l.h : 0), A[1], A[2], ox - A[3], oy - A[4], A[1], A[2]);
  }
  c.restore();
}
function preloadDoll(job, sex, look, equip) { for (const l of dollLayers(job, sex, look, equip)) { if (l.kind === 'hair') { tinted(l.key, l.col); dollImg(l.key + 'f'); } else if (l.kind === 'hairpal') dollImg(l.file); else dollImg(l.key); } }

// ---------- 外觀編輯（標題與遊戲中共用） ----------
let titleLook = null, lookAnim = 'walk', lookMemberCache = null, lookDir = 0;   // lookDir 0~3：正面左、正面右、背面右、背面左
const LOOK_DIRS = [{ flip: false, back: false }, { flip: true, back: false }, { flip: true, back: true }, { flip: false, back: true }];
function titleSex() { const r = document.querySelector('input[name=sex]:checked'); return r ? r.value : 'm'; }
function lookTarget() {
  if (G) return { job: G.player.job, sex: G.player.sex, look: G.player.look, equip: G.equip };
  if (lookMember) { const h = lookMemberCache && lookMemberCache.id === lookMember ? lookMemberCache : members().find(x => x.id === lookMember); if (h) { lookMemberCache = h; return { job: h.job, sex: h.sex, look: h.look, equip: h.equip }; } }
  if (!titleLook) titleLook = defaultLook(titleSex());
  return { job: chosenJob, sex: titleSex(), look: titleLook, equip: { weapon: { id: JOBS[chosenJob].start } } };
}
let lookTab = 'hair';
// 外觀收集：頭飾要拿過對應的裝備才能用；武器外觀要拿過同造型的武器（沒有對應武器的造型，收集該職業武器達一定數量後解鎖）
function hatItemId(list, idx) { const h = (window.HATITEMS || []).find(x => x.list === list && x.idx === idx); if (h) return h.id; if (list === 'top') { const n = DD.hats.top[idx] && DD.hats.top[idx][0]; for (const id in DD.headmap) if (DD.headmap[id] === n) return +id; } return null; }
function lookUnlock(tab, v, job) {
  if (v < 0 || tab === 'hair') return { ok: true };
  if (tab === 'wl') {
    const w = (DD.wcos[job] || [])[v]; if (!w) return { ok: false };
    const ids = Object.keys(DD.wmap).filter(id => DD.wmap[id] === w[1] && EQ[id]);
    if (ids.length) return ids.some(id => COLL.eq[id] !== undefined) ? { ok: true } : { ok: false, hint: `取得「${ITEMNAMES[ids[0]]}」後解鎖` };
    const unl = (DD.wcos[job] || []).filter(x => !Object.values(DD.wmap).includes(x[1])), k = unl.indexOf(w), need = 4 + k * 2;
    const have = Object.values(EQ).filter(e => e.slot === 'weapon' && e.job === job && COLL.eq[e.id] !== undefined).length;
    return have >= need ? { ok: true } : { ok: false, hint: `收集 ${need} 種${JOBS[job].name}武器後解鎖（目前 ${have}）` };
  }
  const id = hatItemId(tab, v); if (!id) return { ok: true };
  return COLL.eq[id] !== undefined ? { ok: true } : { ok: false, hint: `取得「${ITEMNAMES[id]}」後解鎖` };
}
function lookOptions(T_, tab) {
  if (tab === 'hair') return hairStyles(T_.sex).map(v => [v, '髮型 ' + v]);
  if (tab === 'top') return [[-1, '依裝備的頭盔'], [-2, '不顯示'], ...DD.hats.top.map((h, i) => [i, h[0]])];
  if (tab === 'mid' || tab === 'low') return [[-1, '依裝備'], [-2, '不顯示'], ...DD.hats[tab].map((h, i) => [i, h[0]])];
  return [[-1, '依裝備的武器'], ...(DD.wcos[T_.job] || []).map((w, i) => [i, w[0]])];
}
function renderLook() {
  const T_ = lookTarget(), L = T_.look;
  const tabs = [['hair', '髮型'], ['top', '頭上'], ['mid', '頭中'], ['low', '頭下'], ['wl', '武器外觀']];
  const opts = lookOptions(T_, lookTab), cur = L[lookTab], big = lookTab === 'wl';
  let h = `<div class="look-wrap"><div class="look-prev"><canvas id="look-cv" width="150" height="160" title="左右拖曳可以轉動角色"></canvas>
    <div class="row center"><button class="btn small" data-look="dir:-1" title="向左轉">⟲</button><span class="small dim">轉動角色（也可以拖曳）</span><button class="btn small" data-look="dir:1" title="向右轉">⟳</button></div>
    <div class="row center"><button class="btn small ${lookAnim === 'walk' ? 'on' : ''}" data-look="anim:walk">走路</button><button class="btn small ${lookAnim === 'ready' ? 'on' : ''}" data-look="anim:ready">備戰</button><button class="btn small ${lookAnim === 'atk' ? 'on' : ''}" data-look="anim:atk">攻擊</button></div>
    <div class="row center"><button class="btn small" data-look="rand:1">隨機搭配</button><button class="btn small" data-look="reset:1">重設</button></div></div>
    <div class="look-ctl">
      <div class="row"><span class="lbl">原版髮色</span><div class="swatches">${HP.swatch.map((c, i) => { const ps = HP.styles[DD.hair[T_.sex + L.hair]], ok = !ps || ps.have.includes(i); return `<span class="sw ${L.hc === i ? 'sel' : ''} ${ok ? '' : 'na'}" title="${PAL_NAMES[i]}${ok ? '' : '（這個髮型沒有此色）'}" data-look="hc:${i}" style="background:${c}"></span>`; }).join('')}</div></div>
      <div class="row"><span class="lbl">染色</span><div class="swatches">${HAIR_COLORS.map(([n, c], i) => `<span class="sw ${L.hc === 100 + i ? 'sel' : ''}" title="染色：${n}" data-look="hc:${100 + i}" style="background:${c || '#e8e8ee'}"></span>`).join('')}</div><span class="small dim">（染色是在銀白頭髮上疊色）</span></div>
      <div class="tabs">${tabs.map(([k, n]) => `<button class="btn small ${lookTab === k ? 'on' : ''}" data-look="tab:${k}">${n}</button>`).join('')}</div>
      <div class="look-grid ${big ? 'big' : ''}">${opts.map(([v, n]) => { const u = lookUnlock(lookTab, v, T_.job); return `<div class="lg ${cur === v ? 'sel' : ''} ${u.ok ? '' : 'lk'}" data-look="${u.ok ? `set:${lookTab}:${v}` : 'locked:' + (u.hint || '')}" title="${n}${u.ok ? '' : '：' + (u.hint || '尚未解鎖')}"><canvas width="${big ? 64 : 52}" height="${big ? 76 : 52}" data-lt="${v}"></canvas><span>${u.ok ? n : '🔒 ' + n}</span></div>`; }).join('')}</div>
      <div class="small dim">外觀只影響造型，不影響能力。「依裝備」會顯示身上的頭飾和武器。🔒 的造型要先取得對應裝備（圖鑑有登錄）才能使用。</div>
    </div></div>`;
  $('#look-body').innerHTML = h;
  preloadDoll(T_.job, T_.sex, L, T_.equip);
  const thumbs = () => {
    const T2 = lookTarget();
    for (const cv of document.querySelectorAll('#look-body canvas[data-lt]')) {
      const v = +cv.dataset.lt, lk = { ...T2.look, [lookTab]: v }, c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height);
      if (lookTab === 'wl') { preloadDoll(T2.job, T2.sex, lk, T2.equip); drawDoll(c, T2.job, T2.sex, lk, T2.equip, 'ready', 0, 32, 72, { scale: 0.62 }); }
      else { if (lookTab !== 'hair' && lookTab !== 'top') lk.top = -2; preloadDoll(T2.job, T2.sex, lk, {}); drawDoll(c, T2.job, T2.sex, lk, {}, 'idle', 0, 26, 106, { scale: 1.0 }); }
    }
  };
  thumbs(); setTimeout(thumbs, 250); setTimeout(thumbs, 900);
  if (!lookLoopOn) { lookLoopOn = true; requestAnimationFrame(lookLoop); }
}
let lookLoopOn = false;
function lookLoop(ts) {
  const cv = $('#look-cv');
  if (!cv || $('#win-look').classList.contains('hidden')) { lookLoopOn = false; return; }
  const T_ = lookTarget(), c = cv.getContext('2d'); c.clearRect(0, 0, 150, 160);
  c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(75, 146, 26, 9, 0, 0, Math.PI * 2); c.fill();
  drawDoll(c, T_.job, T_.sex, T_.look, T_.equip, lookAnim, ts / 1000, 75, 146, { scale: 1.6, ...LOOK_DIRS[lookDir] });
  requestAnimationFrame(lookLoop);
}
// 外觀預覽：左右拖曳轉動角色
{ let lx = null; document.addEventListener('mousedown', e => { if (e.target.id === 'look-cv') { lx = e.clientX; e.preventDefault(); } });
  document.addEventListener('mousemove', e => { if (lx === null) return; const d = e.clientX - lx; if (Math.abs(d) > 35) { lookDir = (lookDir + (d > 0 ? 1 : -1) + 4) % 4; lx = e.clientX; } });
  document.addEventListener('mouseup', () => { lx = null; }); }
function lookAction(a) {
  const [k, v] = a.split(':'), T_ = lookTarget(), L = T_.look;
  if (k === 'anim') lookAnim = v;
  else if (k === 'dir') { lookDir = (lookDir + +v + 4) % 4; return; }
  else if (k === 'tab') { lookTab = v; renderLook(); return; }
  else if (k === 'locked') { (G ? log : toast)('外觀尚未解鎖：' + a.slice(7)); return; }
  else if (k === 'set') { const [, f, val] = a.split(':'); L[f] = +val; preloadDoll(T_.job, T_.sex, L, T_.equip); for (const el of document.querySelectorAll('#look-body .lg')) el.classList.toggle('sel', el.dataset.look === a); onLookChanged(); return; }
  else if (k === 'hair') { const st = hairStyles(T_.sex); let i = st.indexOf(L.hair); i = (i + +v + st.length) % st.length; L.hair = st[i < 0 ? 0 : i]; }
  else if (k === 'hc') L.hc = +v;
  else if (k === 'rand') { const st = hairStyles(T_.sex); L.hair = pick(st); L.hc = Math.random() < 0.8 ? rint(0, 8) : 100 + rint(0, HAIR_COLORS.length - 1); const rp = (tab, n) => { const ok = []; for (let i = 0; i < n; i++) if (lookUnlock(tab, i, T_.job).ok) ok.push(i); return ok.length ? pick(ok) : -1; }; L.top = Math.random() < 0.6 ? rp('top', DD.hats.top.length) : -1; L.mid = Math.random() < 0.3 ? rp('mid', DD.hats.mid.length) : -1; L.low = Math.random() < 0.2 ? rp('low', DD.hats.low.length) : -1; }
  else if (k === 'reset') Object.assign(L, defaultLook(T_.sex));
  renderLook(); onLookChanged();
}
function onLookChanged() { if (G) { invDirty = true; registerHero('quiet'); } else if (lookMember && lookMemberCache) { const L = lookMemberCache.look; updateMember(lookMember, m => { m.look = { ...L }; }); } }

// ========================= 地形（每局隨機） =========================
const TERR = { GRASS: 0, WATER: 1, CLIFF: 2, SAND: 3, FOREST: 4 };   // FOREST：地圖外圍的密林（不能通行）
const THEMES = [{ name: '普隆德拉平原', ground: 'ground0' }, { name: '吉芬荒野', ground: 'ground1' }, { name: '斐揚森林', ground: 'ground2' }];
const SIDE_NAME = ['北', '東', '南', '西'];
let TER = new Uint8Array(0), FLOW = new Int32Array(0), terrCv = null, terrMini = null;
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function terAt(gx, gy) { if (gx < 0 || gy < 0 || gx >= GN || gy >= GN) return TERR.CLIFF; return TER[gy * GN + gx]; }
function solidTer(v) { return v === TERR.WATER || v === TERR.CLIFF || v === TERR.FOREST; }
function passable(x, y) { return !solidTer(terAt(tileOf(x), tileOf(y))); }
function genTerrain(seed) {
  TER = new Uint8Array(GN * GN);
  const R = mulberry32(seed || 1), ri = (a, b) => a + Math.floor(R() * (b - a + 1)), c = Math.floor(GN / 2);
  { const rt = seed ? ri(0, 2) : 0; G.theme = G.dg ? dgDef(G.dg).theme : rt; }
  const set = (x, y, v) => { if (x < 0 || y < 0 || x >= GN || y >= GN || Math.hypot(x - c, y - c) < 9) return; TER[y * GN + x] = v; };
  const flat = !!(G.dg && G.dg.flat), MS = MAP_SIZES[(G.dg && G.dg.size) || 'm'] || MAP_SIZES.m;
  if (seed) {
    if (!flat && R() < 0.75) { // 河流（有兩處淺灘可通行）
      const horiz = R() < 0.5, off = c + (R() < 0.5 ? -1 : 1) * ri(13, 24), amp = ri(2, 5), freq = R() * 0.12 + 0.07, ph = R() * 6, w = ri(2, 3);
      const fords = [ri(6, c - 8), ri(c + 8, GN - 7)];
      for (let i = 0; i < GN; i++) {
        const mid = Math.round(off + Math.sin(i * freq + ph) * amp), ford = fords.some(f => Math.abs(i - f) <= 1);
        for (let k = 0; k < w; k++) { const j = mid + k; if (horiz) set(i, j, ford ? TERR.SAND : TERR.WATER); else set(j, i, ford ? TERR.SAND : TERR.WATER); }
      }
    }
    const nl = flat ? 0 : ri(2, 5);
    for (let n = 0; n < nl; n++) { // 湖泊
      let cx, cy, tries = 0; do { cx = ri(5, GN - 6); cy = ri(5, GN - 6); } while (Math.hypot(cx - c, cy - c) < 14 && tries++ < 50);
      const blobs = ri(2, 4);
      for (let b = 0; b < blobs; b++) { const bx = cx + ri(-3, 3), by = cy + ri(-3, 3), r = ri(2, 4);
        for (let y = by - r; y <= by + r; y++) for (let x = bx - r; x <= bx + r; x++) if (Math.hypot(x - bx, y - by) <= r + R() * 0.6) set(x, y, TERR.WATER); }
    }
    const nc = flat ? 0 : ri(5, 10);
    for (let n = 0; n < nc; n++) { // 岩壁
      let x, y, tries = 0; do { x = ri(3, GN - 4); y = ri(3, GN - 4); } while (Math.hypot(x - c, y - c) < 12 && tries++ < 50);
      let a = R() * Math.PI * 2; const len = ri(6, 15);
      for (let i = 0; i < len; i++) { set(x, y, TERR.CLIFF); if (R() < 0.45) set(x + 1, y, TERR.CLIFF); a += (R() - 0.5) * 0.9; x = Math.round(x + Math.cos(a)); y = Math.round(y + Math.sin(a)); }
    }
    { // 可行走區域：中心向外的不規則形狀，外面是密林
      const f = MS.walk[0] + R() * (MS.walk[1] - MS.walk[0]), Rb = Math.sqrt(f * GN * GN / Math.PI); G.mapK = Math.sqrt(f / MAP_WALK_REF);
      const ph = [R() * 6.28, R() * 6.28, R() * 6.28], k = [ri(2, 3), ri(4, 5), ri(7, 9)];
      const Rt = a => Rb * (1 + 0.09 * Math.sin(k[0] * a + ph[0]) + 0.06 * Math.sin(k[1] * a + ph[1]) + 0.03 * Math.sin(k[2] * a + ph[2]));
      WALKR = Rt;
      for (let y = 0; y < GN; y++) for (let x = 0; x < GN; x++) { const dx = x + 0.5 - c, dy = y + 0.5 - c; if (Math.hypot(dx, dy) > Rt(Math.atan2(dy, dx)) || x < 1 || y < 1 || x > GN - 2 || y > GN - 2) TER[y * GN + x] = TERR.FOREST; }
    }
    for (let y = 0; y < GN; y++) for (let x = 0; x < GN; x++) { // 沙岸
      if (TER[y * GN + x] !== TERR.GRASS) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => terAt(x + dx, y + dy) === TERR.WATER) && R() < 0.85) TER[y * GN + x] = TERR.SAND;
    }
  }
  computeFlow();
  for (let side = 0; side < 4; side++) { // 確保四個方向都有路通到密林邊緣
    if (rimTiles(side).length >= 3) continue;
    const tx = [c, GN - 1, c, 0][side], ty = [0, c, GN - 1, c][side]; let x = c, y = c;
    while (x !== tx || y !== ty) { if (x !== tx) x += Math.sign(tx - x); if (y !== ty) y += Math.sign(ty - y); const v = TER[y * GN + x]; if (v === TERR.FOREST) break; if (solidTer(v)) TER[y * GN + x] = TERR.SAND; }
    computeFlow();
  }
  calcRim();
  renderTerrain(seed);
}
// 可行走區域的邊緣（旁邊就是密林或地圖邊界），依方向分組：0 北 1 東 2 南 3 西
function calcRim() {
  RIM = [0, 1, 2, 3].map(rimTiles);
  RIMC = RIM.map((L, s) => { if (!L.length) return [[CX, 0], [CFG.WORLD, CY], [CX, CFG.WORLD], [0, CY]][s]; let sx = 0, sy = 0; for (const i of L) { sx += i % GN; sy += (i / GN) | 0; } return [sx / L.length * T + T / 2, sy / L.length * T + T / 2]; });
}
let RIM = [[], [], [], []], RIMC = [], WALKR = null;
function rimTiles(side) {
  const c = GN / 2, dir = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][side], L = [];
  for (let i = 0; i < GN * GN; i++) {
    if (FLOW[i] < 0) continue; const x = i % GN, y = (i / GN) | 0;
    let d = Math.atan2(y + 0.5 - c, x + 0.5 - c) - dir; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > Math.PI / 4.5) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const v = terAt(x + dx, y + dy); return v === TERR.FOREST || x + dx < 0 || y + dy < 0 || x + dx >= GN || y + dy >= GN; })) L.push(i);
  }
  return L;
}
// 隨機找一個走得到（FLOW ≥ 0）的位置
function randomReach(minR, maxR, tries = 200) {
  for (let k = 0; k < tries; k++) { const a = rnd(0, Math.PI * 2), r = rnd(minR, maxR), x = CX + Math.cos(a) * r, y = CY + Math.sin(a) * r, gx = tileOf(x), gy = tileOf(y);
    if (gx < 0 || gy < 0 || gx >= GN || gy >= GN || FLOW[gy * GN + gx] < 0) continue; return { x, y }; }
  return null;
}
function edgeTiles(side) {
  const a = []; for (let i = Math.floor(GN * 0.2); i < Math.floor(GN * 0.8); i++) { const [x, y] = [[i, 0], [GN - 1, i], [i, GN - 1], [0, i]][side]; a.push(y * GN + x); } return a;
}
function computeFlow() {
  FLOW = new Int32Array(GN * GN).fill(-1);
  const c = tileOf(CX), q = [c * GN + c]; FLOW[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % GN, y = (i / GN) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= GN || ny >= GN) continue;
      const j = ny * GN + nx; if (FLOW[j] >= 0 || solidTer(TER[j])) continue; FLOW[j] = FLOW[i] + 1; q.push(j);
    }
  }
}
// 會看建築的尋路（v0.2.8.0）：建築格的通過代價很高，繞路比較近就繞，否則才拆（干擾類用）
let FLOWB = new Int32Array(0), flowBVer = -1, bVer = 0, flowBT = 0;
const FLOWB_COST = 14;   // 穿過一格建築 ≈ 多走 14 格
function computeFlowB() {
  const N = GN * GN; FLOWB = new Int32Array(N).fill(-1); const best = new Int32Array(N).fill(1e9);
  const c = tileOf(CX) * GN + tileOf(CX); best[c] = 0;
  const heap = [[0, c]];
  const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = k * 2 + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  while (heap.length) {
    const [d, i] = pop(); if (d > best[i]) continue; FLOWB[i] = d;
    const x = i % GN, y = (i / GN) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= GN || ny >= GN) continue;
      const j = ny * GN + nx; if (solidTer(TER[j])) continue;
      const nd = d + 1 + (G.grid[j] && G.grid[j] !== G.core.uid ? FLOWB_COST : 0);
      if (nd < best[j]) { best[j] = nd; push(nd, j); }
    }
  }
  flowBVer = bVer;
}
function flowAngleB(x, y) {
  if (flowBVer !== bVer && G.time - flowBT > 0.5) { flowBT = G.time; computeFlowB(); }
  if (FLOWB.length !== GN * GN) return flowAngle(x, y);
  const gx = tileOf(x), gy = tileOf(y), d0 = FLOWB[gy * GN + gx]; if (!(d0 > 1)) return null;
  let best = null, bd = d0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const nx = gx + dx, ny = gy + dy; if (nx < 0 || ny < 0 || nx >= GN || ny >= GN) continue;
    if (dx && dy && (solidTer(terAt(gx + dx, gy)) || solidTer(terAt(gx, gy + dy)) || G.grid[gy * GN + gx + dx] || G.grid[(gy + dy) * GN + gx])) continue;
    const d = FLOWB[ny * GN + nx]; if (d >= 0 && d < bd) { bd = d; best = [nx, ny]; }
  }
  return best ? Math.atan2(best[1] * T + T / 2 - y, best[0] * T + T / 2 - x) : null;
}
// 通用尋路（v0.2.9.0）：從目標格做 BFS 的距離場，blockB = 建築也當障礙（找缺口）。同一個 key 最多 0.5 秒重算一次
const PATHF = new Map();
function pathField(key, tx, ty, blockB) {
  const tg = tileOf(ty) * GN + tileOf(tx); let F = PATHF.get(key);
  if (F && (F.tg === tg || G.time - F.t < 0.5) && F.v === bVer) return F;
  if (F && F.tg === tg && F.v !== bVer && G.time - F.t < 0.5) return F;
  const d = new Int32Array(GN * GN).fill(-1); d[tg] = 0; const q = [tg];
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % GN, y = (i / GN) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= GN || ny >= GN) continue;
      const j = ny * GN + nx; if (d[j] >= 0 || solidTer(TER[j]) || (blockB && G.grid[j])) continue; d[j] = d[i] + 1; q.push(j);
    }
  }
  F = { d, tg, t: G.time, v: bVer }; PATHF.set(key, F);
  if (PATHF.size > 24) PATHF.delete(PATHF.keys().next().value);
  return F;
}
function lineClear(x0, y0, x1, y1, blockB) {
  const L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L / 16);
  for (let i = 1; i < n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; if (!passable(x, y)) return false; if (blockB && G.grid[tileOf(y) * GN + tileOf(x)]) return false; }
  return true;
}
// 往 (tx,ty) 走的角度：看得到就直走，否則沿距離場繞路；走不到回傳 null
function pathAngle(o, tx, ty, key, blockB) {
  if (Math.hypot(tx - o.x, ty - o.y) < 50 || lineClear(o.x, o.y, tx, ty, blockB)) return Math.atan2(ty - o.y, tx - o.x);
  const F = pathField(key, tx, ty, blockB), gx = tileOf(o.x), gy = tileOf(o.y), d0 = F.d[gy * GN + gx];
  if (d0 < 0) return null;
  let best = null, bd = d0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const nx = gx + dx, ny = gy + dy; if (nx < 0 || ny < 0 || nx >= GN || ny >= GN) continue;
    const blk = (i) => solidTer(TER[i]) || (blockB && G.grid[i]);
    if (dx && dy && (blk(gy * GN + gx + dx) || blk((gy + dy) * GN + gx))) continue;
    const v = F.d[ny * GN + nx]; if (v >= 0 && v < bd) { bd = v; best = [nx, ny]; }
  }
  return best ? Math.atan2(best[1] * T + T / 2 - o.y, best[0] * T + T / 2 - o.x) : null;
}
// 夜晚魔物沿著地形找路走向主城
function flowAngle(x, y) {
  const gx = tileOf(x), gy = tileOf(y), d0 = FLOW[gy * GN + gx]; if (!(d0 > 1)) return null;
  let best = null, bd = d0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const nx = gx + dx, ny = gy + dy; if (nx < 0 || ny < 0 || nx >= GN || ny >= GN) continue;
    if (dx && dy && (solidTer(terAt(gx + dx, gy)) || solidTer(terAt(gx, gy + dy)))) continue;
    const d = FLOW[ny * GN + nx]; if (d >= 0 && d < bd) { bd = d; best = [nx, ny]; }
  }
  return best ? Math.atan2(best[1] * T + T / 2 - y, best[0] * T + T / 2 - x) : null;
}
function renderTerrain(seed) {
  const W = CFG.WORLD; terrCv = document.createElement('canvas'); terrCv.width = W; terrCv.height = W;
  const c = terrCv.getContext('2d'), R = mulberry32((seed || 1) * 7 + 3);
  c.fillStyle = c.createPattern(IMG[THEMES[G.theme].ground], 'repeat'); c.fillRect(0, 0, W, W);
  for (let i = 0; i < 260; i++) { // 草叢、小花點綴
    const x = R() * W, y = R() * W; if (!passable(x, y)) continue;
    c.globalAlpha = 0.35; c.strokeStyle = R() < 0.5 ? '#2f5a1e' : '#4a7a2a'; c.lineWidth = 1.5;
    for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(x + k * 3, y); c.lineTo(x + k * 3 + R() * 4 - 2, y - 5 - R() * 5); c.stroke(); }
    if (R() < 0.3) { c.fillStyle = ['#ffe070', '#ff90b0', '#ffffff'][Math.floor(R() * 3)]; c.globalAlpha = 0.8; c.fillRect(x + 4, y - 8, 2, 2); }
  }
  c.globalAlpha = 1;
  for (let gy = 0; gy < GN; gy++) for (let gx = 0; gx < GN; gx++) {
    const v = TER[gy * GN + gx], x = gx * T, y = gy * T; if (v === TERR.GRASS) continue;
    if (v === TERR.FOREST) { c.fillStyle = '#1e3a18'; c.fillRect(x, y, T, T); c.fillStyle = 'rgba(40,90,30,.9)'; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + R() * T, y + R() * T, 10 + R() * 10, 0, Math.PI * 2); c.fill(); } continue; }
    if (v === TERR.SAND) { c.fillStyle = 'rgba(214,190,130,.75)'; c.fillRect(x, y, T, T); c.fillStyle = 'rgba(170,140,90,.35)'; for (let k = 0; k < 5; k++) c.fillRect(x + R() * T, y + R() * T, 2, 2); }
    if (v === TERR.WATER) {
      c.fillStyle = '#2d6aa6'; c.fillRect(x, y, T, T);
      c.fillStyle = 'rgba(20,50,110,.35)'; c.fillRect(x + 6, y + 6, T - 12, T - 12);
      const edge = [[0, -1, x, y, T, 6], [0, 1, x, y + T - 6, T, 6], [-1, 0, x, y, 6, T], [1, 0, x + T - 6, y, 6, T]];
      for (const [dx, dy, ex, ey, ew, eh] of edge) if (terAt(gx + dx, gy + dy) !== TERR.WATER) { c.fillStyle = 'rgba(160,210,240,.55)'; c.fillRect(ex, ey, ew, eh); }
    }
  }
  for (let gy = 0; gy < GN; gy++) for (let gx = 0; gx < GN; gx++) { // 岩壁（由上往下畫，產生立體感）
    if (TER[gy * GN + gx] !== TERR.CLIFF) continue;
    const x = gx * T + T / 2, y = gy * T + T - 4;
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(x, y + 2, 24, 9, 0, 0, Math.PI * 2); c.fill();
    for (let k = 0; k < 3; k++) {
      const ox = (k - 1) * 12 + (R() * 6 - 3), h = 26 + R() * 22, w = 13 + R() * 6;
      c.fillStyle = '#6e6458'; c.beginPath(); c.moveTo(x + ox - w, y); c.lineTo(x + ox - w * 0.6, y - h * 0.8); c.lineTo(x + ox, y - h); c.lineTo(x + ox + w * 0.7, y - h * 0.65); c.lineTo(x + ox + w, y); c.closePath(); c.fill();
      c.fillStyle = '#8f8476'; c.beginPath(); c.moveTo(x + ox - w * 0.6, y - h * 0.8); c.lineTo(x + ox, y - h); c.lineTo(x + ox + w * 0.7, y - h * 0.65); c.lineTo(x + ox + w * 0.1, y - h * 0.45); c.closePath(); c.fill();
      c.fillStyle = '#4e463e'; c.fillRect(x + ox - 2, y - h * 0.4, 2, h * 0.4);
    }
  }
  terrMini = document.createElement('canvas'); terrMini.width = 180; terrMini.height = 180;
  const m = terrMini.getContext('2d'), S = 180 / GN;
  m.fillStyle = ['#2c4a1e', '#3a4226', '#24401c'][G.theme]; m.fillRect(0, 0, 180, 180);
  for (let gy = 0; gy < GN; gy++) for (let gx = 0; gx < GN; gx++) {
    const v = TER[gy * GN + gx]; if (!v) continue;
    m.fillStyle = v === TERR.WATER ? '#3a7ac0' : v === TERR.CLIFF ? '#8a8070' : v === TERR.FOREST ? '#12240f' : '#b8a070'; m.fillRect(gx * S, gy * S, Math.ceil(S), Math.ceil(S));
  }
}
function drawWater() { // 水面波光
  const x0 = Math.max(0, tileOf(cam.x - VW / 2)), x1 = Math.min(GN - 1, tileOf(cam.x + VW / 2)), y0 = Math.max(0, tileOf(cam.y - VH / 2)), y1 = Math.min(GN - 1, tileOf(cam.y + VH / 2));
  ctx.strokeStyle = 'rgba(220,240,255,.35)'; ctx.lineWidth = 1.5; ctx.beginPath();
  for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
    if (TER[gy * GN + gx] !== TERR.WATER) continue;
    const h = (gx * 73 + gy * 151) % 97 / 97, ph = G.time * 0.8 + h * 6.28;
    const x = gx * T + 8 + ((G.time * 6 + h * 30) % 24), y = gy * T + 12 + h * 18 + Math.sin(ph) * 2;
    ctx.moveTo(x, y); ctx.lineTo(x + 7, y);
  }
  ctx.stroke();
}

// ========================= 遊戲狀態 =========================
let G = null;            // 目前遊戲
let canvas, ctx, mm, mmctx, lightCv, lightCtx, groundPat;
let VW = 0, VH = 0, cam = { x: CX, y: CY };
const keys = {}, mouse = { x: 0, y: 0, wx: 0, wy: 0, down: false };
let paused = false;

function newGame(name, job, sex, opts = {}) {
  G = {
    day: 1, phase: 'day', timer: CFG.DAY_LEN, time: 0, nightNo: 0,
    res: { ore: 0, iron: 0, jelly: 0, oride: 0, pot_o: 0, ...START_PACK },
    inv: [], equip: {}, cards: {},
    player: null, core: null, buildings: [], enemies: [], nodes: [], proj: [], fx: [], floats: [], drops: [], zones: [],
    grid: new Int32Array(GN * GN).fill(0), // 0 空, >0 建築 uid
    dg: opts.dg || { id: 'prt', diff: 0 }, spawnQueue: [], sides: [], kills: 0, won: false, over: false, timers: [], mercs: [], rs: { lv: {}, q: [] }, mats: { elu: 0, ori: 0, bless: 0 },
    seed: opts.seed !== undefined ? opts.seed : (1 + Math.floor(Math.random() * 2e9)), revealed: false,
  };
  const p = G.player = {
    name, job, sex, x: CX + 60, y: CY + 50, r: 12, lv: 1, exp: 0, points: CFG.START_POINTS,
    st: { ...JOBS[job].base }, hp: 1, sp: 1, flip: false, anim: 'idle', animT: 0, atkCd: 0, cds: {}, buffs: {}, dead: 0,
    cast: null, gatherT: 0, regenT: 0, hurtT: 0, heroId: newHeroId(), look: opts.look ? { ...opts.look } : defaultLook(sex),
  };
  // 起始裝備
  const w = makeItem(JOBS[job].start, 0); G.equip.weapon = w;
  G.equip.armor = makeItem(2301, 0);
  collect('eq', JOBS[job].start); collect('eq', 2301);
  recalc(); p.hp = p.maxhp; p.sp = p.maxsp;
  genTerrain(G.seed);
  placeCore();
  genSites(); wallZones();
  genNodes(true);
  rollSides();
  spawnDayMobs(); refreshSites('start'); spawnPacks();
  log(`歡迎來到仙境傭兵團，${name}！守住主城，撐過 ${CFG.WIN_NIGHT / CFG.WAVES} 個夜晚（每晚 ${CFG.WAVES} 波）。按 H 看說明。`, 'sys');
  log('先採集木材（按住空白鍵），再按 B 建造弓箭哨塔和柵欄。', 'sys');
  log(`本次遠征：【${dgName(G.dg)}】${mapStyleName(G.dg)}。${G.dg.flat ? '平坦地形，沒有河流、湖泊、岩壁。' : '河流、湖泊、岩壁無法通行，魔物會繞路或走淺灘。'}`, 'sys');
}

function makeItem(id, refine = 0) { return { uid: uidSeq++, id, rf: refine, cards: [], got: Date.now() }; }

// ========================= 地圖物件 =========================
function placeCore() {
  const gx = tileOf(CX), gy = tileOf(CY);
  G.core = { uid: uidSeq++, type: 'core', gx, gy, x: gx * T + T / 2, y: gy * T + T / 2, hp: CFG.CORE_HP, maxhp: CFG.CORE_HP, lv: 1, done: 1 };
  G.grid[gy * GN + gx] = G.core.uid;
  G.buildings.push(G.core);
}
// total：一個資源點（中型）總共能採多少；per：每次採集／每次砍擊得到多少（再乘上 STR 加成）
const NODE_TYPES = {
  tree: { name: '樹精', res: 'wood', total: 18, per: 2, sfx: 'wood', sprites: ['mon/wilow'] },   // 長老樹精只出現在危險資源點與禁區（產出硬木）
  rock: { name: '岩石', res: 'stone', total: 14, per: 2, sfx: 'stone' },
  ore: { name: '鐵礦脈', res: 'ore', total: 18, per: 2, sfx: 'stone' },
  herb: { name: '藥草', res: 'herb', total: 2, per: 1, sfx: 'herb', sprites: ['mon/red_plant', 'mon/green_plant', 'mon/yellow_plant', 'mon/blue_plant'] },
  crystal: { name: '魔力結晶', res: 'jelly', total: 8, per: 2, sfx: 'stone', sprites: ['mon/purplestone'] },
  vein: { name: '原石礦脈', res: null, total: 3, per: 1, sfx: 'stone' },   // 禁區限定：採到鋁原石／神之金屬原石（局外素材）
};
// 資源點大小：影響單次採集量、總量與外觀大小（w = 出現權重）
const NODE_SIZE = {
  s: { name: '小', per: 1, total: 0.55, sc: 0.8, w: 35 },
  m: { name: '', per: 1, total: 1, sc: 1, w: 45 },
  l: { name: '大', per: 1.5, total: 2, sc: 1.25, w: 20 },
};
function pickSize(type) {
  if (type === 'herb') return 'm';
  let r = Math.random() * 100; for (const k in NODE_SIZE) { r -= NODE_SIZE[k].w; if (r <= 0) return k; } return 'm';
}
function nodeTotal(type, size) { return Math.max(1, Math.round(NODE_TYPES[type].total * NODE_SIZE[size || 'm'].total)); }
const NODE_CAP = { tree: 148, rock: 91, ore: 59, herb: 59, crystal: 22 };   // v0.2.11.0：面積約 1.68 倍   // 地圖變大 → 資源約 1.6 倍
function genNodes(initial) {
  const cnt = {}; for (const n of G.nodes) if (n.site === undefined) cnt[n.type] = (cnt[n.type] || 0) + 1;
  const hubs = (G.sites || []).filter(s => s.tier === 0);
  for (const type of Object.keys(NODE_CAP)) {
    const capN = Math.round(NODE_CAP[type] * mapK() * mapK());
    let need = capN - (cnt[type] || 0); if (!initial) need = Math.min(need, Math.ceil(capN * 0.5));
    let tries = 0;
    while (need > 0 && tries++ < 400) {
      const minR = type === 'crystal' ? 650 : type === 'ore' ? 480 : 230;
      let gx, gy;
      if (hubs.length && type !== 'crystal' && type !== 'tree' && Math.random() < 0.4) { const s = pick(hubs), a = rnd(0, Math.PI * 2), r = rnd(30, s.r); gx = tileOf(s.x + Math.cos(a) * r); gy = tileOf(s.y + Math.sin(a) * r); }   // 資源聚集地（總量不變，只是集中）
      else { const a = rnd(0, Math.PI * 2), r = rnd(minR, CFG.WORLD / 2 - 80); gx = tileOf(CX + Math.cos(a) * r); gy = tileOf(CY + Math.sin(a) * r); }
      if (gx < 1 || gy < 1 || gx >= GN - 1 || gy >= GN - 1 || G.grid[gy * GN + gx] || solidTer(terAt(gx, gy)) || FLOW[gy * GN + gx] < 0) continue;
      if (G.nodes.some(n => n.gx === gx && n.gy === gy)) continue;
      const def = NODE_TYPES[type];
      const x = gx * T + T / 2 + rnd(-6, 6), y = gy * T + T / 2 + rnd(-4, 4);
      const size = pickSize(type), tot = nodeTotal(type, size);
      G.nodes.push({ type, gx, gy, x, y, hx: x, hy: y, r: 14, size, hp: tot, maxhp: tot,
        spr: def.sprites ? pick(def.sprites) : null, seed: Math.random(), shake: 0, animT: rnd(0, 3), wt: rnd(0, 4) });
      need--;
    }
  }
}
function nodeAt(gx, gy) { return G.nodes.find(n => !n.dying && ((n.type === 'tree' ? tileOf(n.x) === gx && tileOf(n.y) === gy : n.gx === gx && n.gy === gy))); }
function nodeName(n) { return (NODE_SIZE[n.size || 'm'].name ? NODE_SIZE[n.size || 'm'].name + '型' : '') + (n.type === 'tree' ? (n.hard ? '長老樹精' : n.spr === 'mon/elder_wilow' ? '長老樹精' : '樹精') : NODE_TYPES[n.type].name); }
// ========================= 資源點分級 =========================
// 0 資源聚集地：一般資源集中（算在地圖每日總量內）
// 1 危險資源點：額外的資源＋硬木，有主動攻擊的干擾怪（打倒就沒了，每天黎明出現新的一批）
// 2 禁區：原石礦脈（局外素材）＋硬木，由菁英守衛把守；守衛全倒之前礦脈被封印
// 危險資源點與禁區的資源每天黎明補滿，不算在地圖每日總量上限
const SITE_TIER = [
  { name: '資源聚集地', col: 'rgba(120,220,110,', mm: '#80ff80' },
  { name: '危險資源點', col: 'rgba(255,160,60,', mm: '#ffa040' },
  { name: '禁區', col: 'rgba(255,70,70,', mm: '#ff4040' },
];
function siteQuota(s) {
  const d = (G.dg && G.dg.diff) || 0;
  if (s.tier === 1) return [];   // v0.2.17.1：危險點沒有資源點，守衛全是長老樹精（打倒掉硬木）
  if (s.tier === 2) return [['vein', 2 + d], ['hard', 2], ['crystal', 1]];
  return [];
}
// 危險點夜襲（v0.2.5.0）：首領夜全部出動；其他夜晚每點出動 1 隻，每過一個首領夜 +2（1、3、5、7…）
function bossesBefore(n) { let b = 0; for (let i = 1; i < n; i++) if (nightDef(i).boss) b++; return b; }
function raidCount(n) { return nightDef(n).boss ? 999 : 1 + 2 * bossesBefore(n); }
function dangerPool(n) { return Math.max(6, 1 + 2 * bossesBefore(n) + 3); }   // 平常駐留的數量（含長老樹精）
function siteGuardCount(s) { const d = (G.dg && G.dg.diff) || 0; return s.tier === 1 ? dangerPool(G.day) - 1 : s.tier === 2 ? 2 + d + Math.floor(G.day / 6) : 0; }
function genSites() {
  G.sites = []; const d = (G.dg && G.dg.diff) || 0;
  const plan = [[0, rint(3, 4), 420, 1050], [1, 2 + d, 700, 1250], [2, 1 + (d >= 1 ? 1 : 0), 950, 1320]];
  for (const [tier, n] of plan) for (let k = 0; k < n; k++) { const pos = sitePos(tier); if (pos) G.sites.push({ id: G.sites.length, tier, x: pos.x, y: pos.y, r: tier === 0 ? 170 : 150 }); }
}
const SITE_RANGE = [[780, 1950], [1300, 2340], [1750, 2530]];
function sitePos(tier, self) {
  const [r0, r1] = SITE_RANGE[tier].map(v => v * mapK());
  for (let tries = 0; tries < 300; tries++) {
    const a = rnd(0, Math.PI * 2), r = rnd(r0, r1), x = CX + Math.cos(a) * r, y = CY + Math.sin(a) * r;
    if (x < 160 || y < 160 || x > CFG.WORLD - 160 || y > CFG.WORLD - 160 || !passable(x, y) || FLOW[tileOf(y) * GN + tileOf(x)] < 0) continue;
    if (G.sites.some(s => s !== self && Math.hypot(s.x - x, s.y - y) < 430)) continue;
    if (self && Math.hypot(self.x - x, self.y - y) < 500) continue;   // 換位置就換遠一點
    let open = 0; for (let i = 0; i < 12; i++) { const b = i / 12 * Math.PI * 2; if (passable(x + Math.cos(b) * 110, y + Math.sin(b) * 110)) open++; }
    if (open < 9) continue;
    return { x: Math.round(x), y: Math.round(y) };
  }
  return null;
}
// 黎明：資源聚集地與危險資源點換到新的位置（禁區不動）
function moveSites() {
  for (const s of G.sites || []) {
    if (s.tier === 2) continue;
    const pos = sitePos(s.tier, s); if (!pos) continue;
    if (s.tier === 1) { G.nodes = G.nodes.filter(n => n.site !== s.id); G.enemies = G.enemies.filter(e => e.site !== s.id); }   // 舊的危險點：剩下的資源與干擾怪一起消失
    s.x = pos.x; s.y = pos.y;
  }
}
// 禁區：外圍用小山（岩壁）圍一圈，只留一個朝向主城的入口（v0.2.5.0）
const ZONE_WALL = { pad: 50, thick: 1.4, gate: 1.6, lose: 10 };   // 圍牆離資源點邊緣的距離（像素）、厚度（格）、入口半寬（格，約 3 格寬）、允許被圍牆隔開的小角落格數
function reachCount() { let n = 0; for (let i = 0; i < FLOW.length; i++) if (FLOW[i] >= 0) n++; return n; }
function wallZone(s) {
  const cx = s.x / T, cy = s.y / T, R0 = (s.r + ZONE_WALL.pad) / T, base = Math.atan2(CY - s.y, CX - s.x), c = GN / 2;
  const before = reachCount();
  for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.6, -2.6, Math.PI]) {
    const ga = base + off, changed = [];
    const x0 = Math.max(1, Math.floor(cx - R0 - 3)), x1 = Math.min(GN - 2, Math.ceil(cx + R0 + 3)), y0 = Math.max(1, Math.floor(cy - R0 - 3)), y1 = Math.min(GN - 2, Math.ceil(cy + R0 + 3));
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      const dx = gx + 0.5 - cx, dy = gy + 0.5 - cy, d = Math.hypot(dx, dy);
      if (d < R0 - 0.5 || d > R0 + ZONE_WALL.thick - 0.5) continue;
      if (Math.hypot(gx + 0.5 - c, gy + 0.5 - c) < 9) continue;
      let da = Math.atan2(dy, dx) - ga; da = Math.atan2(Math.sin(da), Math.cos(da));
      const i = gy * GN + gx, v = TER[i];
      if (Math.abs(da) * d < ZONE_WALL.gate) { if (v === TERR.CLIFF) { changed.push([i, v]); TER[i] = TERR.GRASS; } continue; }   // 入口：清掉擋路的岩壁
      if (v !== TERR.GRASS && v !== TERR.SAND) continue;
      changed.push([i, v]); TER[i] = TERR.CLIFF;
    }
    computeFlow();
    const walls = changed.filter(([i]) => TER[i] === TERR.CLIFF).length, opened = changed.length - walls;
    if (FLOW[tileOf(s.y) * GN + tileOf(s.x)] >= 0 && reachCount() >= before - walls + opened - ZONE_WALL.lose) { s.gate = ga; return true; }
    for (const [i, v] of changed) TER[i] = v;   // 會切斷其他地方 → 換個入口方向再試
    computeFlow();
  }
  return false;
}
function wallZones() {
  for (const s of G.sites || []) if (s.tier === 2) wallZone(s);
  computeFlow(); calcRim(); renderTerrain(G.seed);
}
function siteGuarded(s) { return s.tier === 2 && G.enemies.some(e => e.site === s.id && e.hp > 0); }
function nodeSealed(n) { if (n.type === 'tree') return false; const s = n.site !== undefined && G.sites && G.sites[n.site]; return !!(s && s.guarded); }
function placeSiteNode(s, type) {
  for (let tries = 0; tries < 60; tries++) {
    const a = rnd(0, Math.PI * 2), r = rnd(20, s.r - 20), gx = tileOf(s.x + Math.cos(a) * r), gy = tileOf(s.y + Math.sin(a) * r);
    if (gx < 1 || gy < 1 || gx >= GN - 1 || gy >= GN - 1 || G.grid[gy * GN + gx] || solidTer(terAt(gx, gy))) continue;
    if (G.nodes.some(n => !n.dying && n.gx === gx && n.gy === gy)) continue;
    const hard = type === 'hard', tp = hard ? 'tree' : type, def = NODE_TYPES[tp];
    const x = gx * T + T / 2 + rnd(-6, 6), y = gy * T + T / 2 + rnd(-4, 4);
    const size = hard ? 'm' : type === 'vein' ? 'm' : (Math.random() < 0.5 ? 'l' : 'm');
    const tot = hard ? (s.tier === 1 ? 16 : 10) : nodeTotal(tp, size);
    G.nodes.push({ type: tp, gx, gy, x, y, hx: x, hy: y, r: 14, size, hp: tot, maxhp: tot, site: s.id, hard: hard || undefined,
      spr: hard ? 'mon/elder_wilow' : def.sprites ? pick(def.sprites) : null, seed: Math.random(), shake: 0, animT: rnd(0, 3), wt: rnd(0, 4) });
    return true;
  }
  return false;
}
const GUARD_BUFF = [null, { tier: 1, hp: 2.0, atk: 1.6, exp: 1.6 }, { tier: 1, hp: 1.8, atk: 1.5, exp: 1.5 }];   // 干擾怪：用高一階的魔物＋強化（大約第 3 天才比較安全）
function spawnGuard(s) {
  const B = GUARD_BUFF[s.tier], pool = dayPool(B.tier).filter(m => !MOBS[m].still);
  const a = rnd(0, Math.PI * 2), r = rnd(30, s.r - 30);
  let id = pick(pool);
  if (s.tier === 2) id = pool.slice().sort((x, y) => MOBS[y].exp - MOBS[x].exp)[rint(0, 2)];
  if (s.tier === 1) id = 'elder_wilow';
  const e = spawnEnemy(id, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, false, s.tier === 2 ? 1.2 : 1, s.tier === 2);
  if (s.tier === 1) {   // 長老樹精：強度跟著這個時期最強的白天魔物走（約 1.4 倍血量）
    const ref = pool.reduce((m, k) => MOBS[k].hp > MOBS[m].hp ? k : m, pool[0]), R = MOBS[ref], D = MOBS.elder_wilow, k = e.d.champ ? ELITE.hp : 1;
    e.hp = e.maxhp = Math.round(R.hp * 1.4 * k * curDiff().hp * B.hp); e.atk = R.atk * (e.d.champ ? ELITE.atk : 1) * curDiff().atk * B.atk; e.expMul = (e.d.champ ? ELITE.exp : 1) * B.exp * Math.max(1, R.exp * 1.4 / D.exp);
  } else { e.hp = e.maxhp = Math.round(e.maxhp * B.hp); e.atk *= B.atk; e.expMul = (e.expMul || 1) * B.exp; }
  e.site = s.id; e.guard = true; e.danger = s.tier === 1 || undefined; e.leash = s.r + 140; e.hx = s.x + Math.cos(a) * r * 0.5; e.hy = s.y + Math.sin(a) * r * 0.5;
  return e;
}
// 危險點：每天黎明補滿資源、換一批新的干擾怪
// 禁區：只在開局、以及「首領出現那一夜」之後的黎明刷新（減少每局原石產量）
// mode：'start' 開局｜'dawn' 黎明｜'load' 讀檔（只把存檔時還活著的干擾怪放回去，不補資源）
function refreshSites(mode, bossDawn) {
  if (!G.sites) return;
  let refZone = false;
  for (const s of G.sites) {
    if (s.tier === 0) continue;
    const full = mode === 'start' || (mode === 'dawn' && (s.tier === 1 || bossDawn));
    if (full) {
      for (const [type, n] of siteQuota(s)) {
        const have = G.nodes.filter(x => !x.dying && x.site === s.id && (type === 'hard' ? x.hard : !x.hard && x.type === type)).length;
        for (let i = have; i < n; i++) placeSiteNode(s, type);
      }
      const want = siteGuardCount(s), alive = G.enemies.filter(e => e.site === s.id && e.hp > 0).length;
      for (let i = alive; i < want; i++) spawnGuard(s);
      if (s.tier === 2) refZone = true;
    } else if (mode === 'load') for (let i = 0; i < (s.alive || 0); i++) spawnGuard(s);
    s.guarded = siteGuarded(s);
  }
  if (mode === 'dawn' && refZone) log('首領倒下後，被小山圍住的山谷裡，原石礦脈重新長出來，守衛也再度出現了。', 'card');
}
// 白天的怪群：給想刷怪的人（一般白天魔物，聚在一起；打一隻整群會圍上來）
function spawnPacks() {
  const pool = dayPool().filter(m => !MOBS[m].still);
  const n = 4 + Math.floor(G.day / 4);
  let made = G.enemies.filter(e => e.pack && e.hp > 0).reduce((a, e) => a.add(e.pack), new Set()).size;
  for (let k = made; k < n; k++) for (let tries = 0; tries < 60; tries++) {
    const q = randomReach(900 * mapK(), 2470 * mapK()); if (!q) break; const x = q.x, y = q.y;
    if (!passable(x, y) || (G.sites || []).some(s => Math.hypot(s.x - x, s.y - y) < s.r + 200)) continue;
    const pid = uidSeq++, id = pick(pool), cnt = rint(5, 8);
    for (let i = 0; i < cnt; i++) { const e = spawnEnemy(i === 0 && Math.random() < 0.6 ? pick(pool) : id, x + rnd(-70, 70), y + rnd(-50, 50), false, 1, i === 0 && Math.random() < 0.4 ? true : undefined); e.pack = pid; e.hx = x; e.hy = y; }
    break;
  }
}
function drawSites() {
  return;   // v0.2.5.0：資源點不再畫圈與名稱，讓玩家自己發現
  if (!G.sites) return;
  for (const s of G.sites) {
    const tt = SITE_TIER[s.tier], g = s.guarded;
    groundCircle(s.x, s.y, s.r, tt.col + (s.tier ? 0.08 : 0.05) + ')', tt.col + (s.tier ? 0.55 : 0.35) + ')', s.tier ? 2 : 1.5, [12, 8]);
    if (R3D) anchorAt(s.x, s.y);
    const label = tt.name + (s.tier === 2 ? (g ? `（守衛 ${G.enemies.filter(e => e.site === s.id && e.hp > 0).length}）` : G.nodes.some(n => n.site === s.id && !n.dying) ? '（已解封）' : '（已採完・首領夜後刷新）') : s.tier === 1 ? `（干擾 ${G.enemies.filter(e => e.site === s.id && e.hp > 0).length}）` : '');
    ctx.font = 'bold 12px "Microsoft JhengHei", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)';
    ctx.strokeText(label, s.x, s.y - s.r * 0.35); ctx.fillStyle = tt.mm; ctx.fillText(label, s.x, s.y - s.r * 0.35);
  }
}
// 採集經驗：比打怪少，跟著天數成長（以後多人模式，負責採集的人也能升級）
const GATHER_EXP = { wood: 0.6, stone: 0.6, ore: 0.9, herb: 1.5, jelly: 1.2, hard: 2.5, vein: 8 };
function gatherExp(k, amt) { return Math.max(1, Math.round((GATHER_EXP[k] || 0.6) * amt * (1 + (G.day - 1) * 0.12))); }

// 樹精會慢慢走動
function updateNodes(dt) {
  if (G.sites) for (const s of G.sites) if (s.tier === 2) { const was = s.guarded; s.guarded = siteGuarded(s); if (was && !s.guarded) { log('守衛全部倒下，掩埋礦脈的碎石崩落了！', 'card'); banner('碎石崩落', '原石礦脈露出來了'); Audio_.play('refine_ok', 0.7); for (const n of G.nodes) if (n.site === s.id && n.type !== 'tree') n.unsealT = 0.0001; } }
  for (const n of G.nodes) {
    n.shake = Math.max(0, n.shake - dt * 4);
    if (n.unsealT) { n.unsealT += dt; if (n.unsealT > 1.3) n.unsealT = 0; }
    if (n.type !== 'tree') continue;
    n.animT += dt; n.hurtT = Math.max(0, (n.hurtT || 0) - dt);
    if (n.dying) { n.dying += dt; continue; }
    if (n.hurtT > 0) { n.moving = false; continue; }
    n.wt -= dt;
    if (n.wt <= 0) {
      if (n.moving || Math.random() < 0.3) { n.moving = false; n.wt = rnd(1.5, 4); }
      else {   // 一般樹精到處亂走（長老樹精留在資源點附近）
        const a = rnd(0, Math.PI * 2), r = n.site !== undefined ? rnd(10, 60) : rnd(40, 160), bx = n.site !== undefined ? n.hx : n.x, by = n.site !== undefined ? n.hy : n.y;
        const tx = clamp(bx + Math.cos(a) * r, 60, CFG.WORLD - 60), ty = clamp(by + Math.sin(a) * r, 60, CFG.WORLD - 60);
        if (Math.hypot(tx - CX, ty - CY) > CFG.BUILD_RADIUS + 40 && passable(tx, ty)) { n.tx = tx; n.ty = ty; n.moving = true; n.wt = 8; } else n.wt = rnd(1, 3);
      }
    }
    if (n.moving) {
      const dx = n.tx - n.x, dy = n.ty - n.y, d = Math.hypot(dx, dy);
      if (d < 3) { n.moving = false; n.wt = rnd(2, 6); continue; }
      const sp = (n.site !== undefined ? 16 : 26) * dt; const hit = moveEntity(n, dx / d * sp, dy / d * sp, false);
      n.flip = dx > 0;
      if (hit) { n.moving = false; n.wt = rnd(1, 3); }
    }
  }
  G.nodes = G.nodes.filter(n => !(n.dying > 1.0));
}

function spawnDayMobs() {
  const pool = dayPool();
  const want = Math.round((50 + Math.min(40, G.day * 4)) * mapK() * mapK());
  let have = G.enemies.filter(e => !e.night && !e.site && !e.pack).length;
  while (have < want) {
    const q = randomReach(480, CFG.WORLD / 2); if (!q) break;
    spawnEnemy(pick(pool), q.x, q.y, false); have++;
  }
  if (G.day >= 2 && Math.random() < 0.6) { // 精英
    const q = randomReach(1430 * mapK(), CFG.WORLD / 2) || { x: CX + 1200, y: CY }, a = Math.atan2(q.y - CY, q.x - CX), r = Math.hypot(q.x - CX, q.y - CY);
    const R = mapMobs().rares, id = G.day < 5 ? R[0] : pick(R);
    spawnEnemy(id, CX + Math.cos(a) * r, CY + Math.sin(a) * r, false);
    log(`野外出現了稀有魔物【${MOBS[id].name}】！`, 'sys');
  }
}

const ELITE = { hp: 3.5, atk: 1.4, sc: 1.2, exp: 3, zeny: 2.5 };
function eliteChance(night) { return (night ? (0.05 + (G.nightNo || 0) * 0.006) * evMod('elite') : 0.04 + G.day * 0.004) * curDiff().elite; }
function spawnEnemy(id, x, y, night, scale = 1, champ) {
  let d = MOBS[id];
  if (champ === undefined) champ = !d.boss && !d.elite && !d.still && Math.random() < eliteChance(night);
  if (champ) d = Object.assign({}, d, { name: '菁英' + d.name, sc: d.sc * ELITE.sc, elite: true, champ: true, traits: [...(d.traits || []), 'elite'], tr: Object.assign({}, d.tr, { elite: true }) });   // v0.2.19.1：數值加成寫在「菁英」詞條（spawn hook），魔物本身的數值不變
  if (!d.ghost && !passable(x, y)) { // 往外找可站的位置
    for (let r = 1; r < 12; r++) { let ok = false; for (let k = 0; k < 8 * r; k++) { const a = k / (8 * r) * Math.PI * 2, nx = x + Math.cos(a) * r * T, ny = y + Math.sin(a) * r * T; if (passable(nx, ny) && nx > 20 && ny > 20 && nx < CFG.WORLD - 20 && ny < CFG.WORLD - 20) { x = nx; y = ny; ok = true; break; } } if (ok) break; }
  }
  const DF = curDiff(), hpScale = scale * DF.hp;
  const e = { uid: uidSeq++, id, d, x, y, hx: x, hy: y, hp: Math.round(d.hp * hpScale), maxhp: Math.round(d.hp * hpScale), atk: d.atk * Math.sqrt(scale) * DF.atk,
    night, anim: 'idle', animT: rnd(0, 2), flip: false, atkCd: rnd(0, 1), hostile: night || !!d.aggro, target: null, wander: null, hurtT: 0, dieT: 0, kb: null, slow: 0,
    r: 13 * d.sc + (d.boss ? 10 : 0) };
  G.enemies.push(e); traitHook(e, 'spawn');
  return e;
}

// ========================= 能力值計算 =========================
function statCost(v) { return Math.floor((v - 1) / 10) + 2; }
const EXP_CURVE = { base: 40, pow: 1.85, add: 20 };   // 升級經驗：base × Lv^pow + add（原本 25 × Lv^1.75 + 15）
function expNeed(lv) { return Math.floor(EXP_CURVE.base * Math.pow(lv, EXP_CURVE.pow) + EXP_CURVE.add); }
function addFx_(b, fx) { for (const k in fx) b[k] = (b[k] || 0) + fx[k]; }
function itemBonus(equip = G.equip, withColl = true) {
  const b = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0, atk: 0, matk: 0, def: 0, hp: 0, sp: 0, spd: 0,
    hpPct: 0, spPct: 0, crit: 0, flee: 0, aspd: 0, cast: 0, dmg: 0, boss: 0, orc: 0, ranged: 0, reduce: 0, regen: 0, spregen: 0, stun: 0, poison: 0, splash: 0, ironFind: 0, meteor: 0, revive: 0, cardRate: 0, pickup: 0 };
  const eqCards = [];
  for (const s of EQUIP_SLOTS) { const it = equip[s]; if (it && it.cards) for (const c of it.cards) if (CARDS[c]) { addFx_(b, CARDS[c].fx); eqCards.push(c); } }
  for (const st of CARD_SETS) if (st.cards.every(c => eqCards.includes(c))) addFx_(b, st.fx);
  for (const s of EQUIP_SLOTS) {
    const it = equip[s]; if (!it) continue; const e = EQ[it.id];
    if (e.atk) b.atk += Math.round(e.atk * (1 + it.rf * 0.08)); if (e.matk) b.matk += Math.round(e.matk * (1 + it.rf * 0.08));
    if (e.slot !== 'weapon') b.def += (e.def || 0) + it.rf * (e.slot === 'armor' || e.slot === 'shield' ? 3 : 2);
    if (e.hp) b.hp += e.hp; if (e.sp) b.sp += e.sp; if (e.spd) b.spd += e.spd;
    if (e.bonus) for (const k in e.bonus) b[k] += e.bonus[k];
    if (it.fx) for (const k in it.fx) b[k] = (b[k] || 0) + it.fx[k];
  }
  return b;
}
function recalc() { calcUnit(G.player, G.equip, true); statsDirty = true; }
function calcUnit(p, equip, withColl) {
  const b = itemBonus(equip, withColl), j = JOBS[p.job];
  const conc = p.buffs.conc > 0 ? 1.3 : 1;
  const S = { str: p.st.str + b.str, agi: Math.floor((p.st.agi + b.agi) * conc), vit: p.st.vit + b.vit, int: p.st.int + b.int, dex: Math.floor((p.st.dex + b.dex) * conc), luk: p.st.luk + b.luk };
  p.S = S; p.bonus = b;
  if (j.wtype === 'bow') p.atk = Math.round(b.atk + S.dex * 2 + Math.floor(S.dex * S.dex / 80) + S.str * 0.5 + p.lv);
  else p.atk = Math.round(b.atk + S.str * 2 + Math.floor(S.str * S.str / 80) + S.dex * 0.4 + p.lv);
  p.matk = Math.round(b.matk + S.int * 2 + Math.floor(S.int * S.int / 60) + p.lv);
  p.def = b.def + Math.floor(S.vit / 2);
  p.maxhp = Math.round(((70 + p.lv * 16 + (p.job === 'swordman' ? p.lv * 6 : 0)) * (1 + S.vit * 0.02) + b.hp) * (1 + b.hpPct / 100));
  p.maxsp = Math.round(((32 + p.lv * 3 + (p.job === 'mage' ? p.lv * 2 : 0)) * (1 + S.int * 0.02) + b.sp) * (1 + b.spPct / 100));
  p.delay = j.delay * Math.max(0.3, 1 - S.agi * 0.0075 - S.dex * 0.0015) / (1 + b.aspd / 100);
  p.flee = Math.min(70, S.agi * 0.55 + S.luk * 0.2 + p.lv * 0.25 + b.flee * 0.5);
  p.crit = Math.min(60, 1 + S.luk * 0.3 + b.crit);
  p.speed = 140 + Math.min(60, S.agi * 0.4) + b.spd;
  p.castMul = Math.max(0.2, 1 - S.dex / 140) * (equip.weapon && equip.weapon.id === 26153 ? 0.75 : 1);
  p.gatherDelay = Math.max(0.22, 0.55 - S.dex * 0.003 - S.str * 0.001);
  p.gatherAmt = 1 + Math.floor(S.str / 15) + (p === (G && G.player) ? rs('gather') : 0);
  if (G && rs('atk')) { p.atk = Math.round(p.atk * (1 + rs('atk'))); p.matk = Math.round(p.matk * (1 + rs('atk'))); }
  p.buildMul = Math.max(0.35, 1 - S.dex * 0.006);
  p.pickR = 110 + (b.pickup || 0) + (p === (G && G.player) ? rs('pickR') : 0);
  p.hp = Math.min(p.hp, p.maxhp); p.sp = Math.min(p.sp, p.maxsp);
}

// ========================= 主迴圈 =========================
let lastT = 0, hudT = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastT) / 1000 || 0); lastT = ts;
  if (G && !paused && !G.over && !wheelPause()) update(dt);
  if (wheel) wheelMouse();
  if (G) render();
  if (G && (ts - hudT > 100)) { hudT = ts; updateHUD(); }
  requestAnimationFrame(frame);
}

// 以遊戲時間排程（暫停時不會觸發）
function later(sec, fn) { G.timers.push({ t: G.time + sec, fn }); }
function runTimers() {
  if (!G.timers.length) return;
  const due = G.timers.filter(x => x.t <= G.time); if (!due.length) return;
  G.timers = G.timers.filter(x => x.t > G.time);
  for (const x of due) { try { x.fn(); } catch (err) { console.error(err); } }
}
function update(dt) {
  G.time += dt;
  runTimers();
  updatePhase(dt);
  updatePlayer(dt);
  for (const m of G.mercs) updateMerc(m, dt);
  for (const e of G.enemies) updateEnemy(e, dt);
  if (G.enemies.some(e => e.gone)) G.enemies = G.enemies.filter(e => !e.gone);
  G.enemies = G.enemies.filter(e => !(e.dieT > 0.9));
  separate();
  for (const b of G.buildings) updateBuilding(b, dt);
  updateResearch(dt);
  updateProj(dt);
  updateZones(dt);
  for (const f of G.fx) f.t += dt;
  G.fx = G.fx.filter(f => f.loop ? f.t < f.dur : f.t * FXMETA[f.k].fps < FXMETA[f.k].n);
  for (const f of G.floats) { f.t += dt; f.y -= dt * 40; }
  G.floats = G.floats.filter(f => f.t < 1.1);
  updateDrops(dt);
  if (G.puffs) { for (const q of G.puffs) q.t += dt; G.puffs = G.puffs.filter(q => q.t < 0.55); }
  updateNodes(dt);
  updatePlans(dt);
  if (G.player.dead <= 0 && nearDepot(G.player)) deposit(G.player);
  for (const m of G.mercs) if (m.dead <= 0 && m.carry && nearDepot(m)) deposit(m);
  updateWorkers(dt);
  if (collMonDirty && G.time - collMonSaveT > 5) { collMonSaveT = G.time; collMonDirty = false; saveColl(); }
  // 鏡頭
  const p = G.player;
  cam.x += (p.x - cam.x) * Math.min(1, dt * 8); cam.y += (p.y - cam.y) * Math.min(1, dt * 8);
  setMouseWorld();
  if (G.core.hp <= 0 && !G.over) gameOver();
}

// ---------- 日夜 ----------
function updatePhase(dt) {
  G.timer -= dt;
  if (G.phase === 'day') {
    const wr = watchRevealTime(); if (wr >= 0 && G.timer <= wr) { const lv = watchLv(); const L = lv >= 2 ? G.waves : [G.waves[0]]; if (L.some(W => !W.rev)) { L.forEach(W => W.rev = true); revealSides('瞭望塔'); } }
    if (!G.midDone && G.timer <= CFG.DAY_LEN / 2) { G.midDone = true; spawnDayMobs(); }   // 正午補野外魔物；資源點只在黎明重生
    if (SETTINGS.autoDay && G.revealed && G.timer > CFG.DUSK_LEN + 1) { log('已知今晚第 1 波的來襲方向，自動跳過白天。', 'sys'); skipToNight(); }
    if (G.timer <= CFG.DUSK_LEN) { G.phase = 'dusk'; if (!G.waves) rollWaves(); if (!G.waves[0].rev) { G.waves[0].rev = true; G.revealed = true; } banner('黃昏', '魔物即將從紅色箭頭方向來襲'); log('天色暗了下來……魔物正在集結。', 'warn'); }
  } else if (G.phase === 'dusk') {
    if (G.timer <= 0) startNight();
  } else if (G.phase === 'night') {
    if (G.lullT > 0) { G.lullT -= dt; if (G.lullT <= 0) startWave(G.waveK + 1); return; }
    if (G.waveDone) return;   // 最後一波結束，等天亮
    while (G.spawnQueue.length && G.spawnQueue[0].t <= G.time) { const s = G.spawnQueue.shift(); spawnNightMob(s); }
    const alive = G.enemies.some(e => e.night && e.hp > 0);
    if (!G.bossNight) { G.nightT -= dt; if (G.nightT <= 0 && !G.retreating) startRetreat('time'); }
    if (G.retreating) {
      G.retreatT = (G.retreatT || 0) + dt;
      for (const e of G.enemies) if (e.night && e.hp > 0 && !e.retreat) e.retreat = { t: 0, a: Math.atan2(e.y - CY, e.x - CX) };
      if (G.retreatT > 6) for (const e of G.enemies) if (e.night && e.hp > 0) { e.gone = true; e.night = false; }   // 保險：怎樣都不會卡在撤退
      if (!G.enemies.some(e => e.night && e.hp > 0 && !e.gone)) waveEnd(true);
    }
    else if (!G.spawnQueue.length && !alive) waveEnd(false);
  }
}
function chooseSides() { rollSides(); }
// 每天一開始就決定今晚的進攻方向，但要偵察（花錢）或蓋瞭望塔才會提早知道
// v0.2.17.0：一晚 3 波。G.day 仍是「波數」（舊制的夜數，1～15），所以魔物強度等公式不用改；畫面上的天數 = nightNo()
function wavesDone() { return G.day - 1 + (G.phase === 'night' ? (G.waveK || 0) + (G.waveDone || G.lullT > 0 ? 1 : 0) : 0); }
function nightNo(day) { return Math.floor(((day || G.day) - 1) / CFG.WAVES) + 1; }
function rollWaves() {
  G.waves = [];
  for (let k = 0; k < CFG.WAVES; k++) {
    const w = G.day + k, d = nightDef(w);
    const nm = w >= 7 ? 2 : 1, nmi = w >= 10 ? 4 - nm : w >= 4 ? 1 : 0;   // 主要方向數、少量方向數
    const all = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
    const list = []; for (let i = 0; i < d.n; i++) list.push(dgPickMob(d.mobs));
    G.waves.push({ w, main: all.slice(0, nm), minor: all.slice(nm, nm + nmi), list, boss: d.boss || null, rev: false, info: false });
  }
  G.revealed = false; G.sides = G.waves[0].main.concat(G.waves[0].minor); G.portals = [];
}
function rollSides() { rollWaves(); }
// 傳送門：地圖中間隨機出現的出生點（天數越後面越多），和地圖邊緣一起出怪
const PORTAL = { from: 999, share: 0.4, minR: 800, maxR: 1600 };   // v0.2.9.0：先取消（from 999），之後做成「每日事件」   // 第幾天開始、夜晚魔物從傳送門出來的比例、離主城的距離
function portalCount(day) { return day < PORTAL.from ? 0 : day < 7 ? 1 : day < 11 ? 2 : 3; }
function rollPortals() {
  G.portals = [];
  const want = portalCount(G.day);
  for (let tries = 0; G.portals.length < want && tries < 300; tries++) {
    const a = rnd(0, Math.PI * 2), r = rnd(PORTAL.minR, PORTAL.maxR), gx = tileOf(CX + Math.cos(a) * r), gy = tileOf(CY + Math.sin(a) * r);
    if (gx < 2 || gy < 2 || gx >= GN - 2 || gy >= GN - 2 || solidTer(terAt(gx, gy)) || G.grid[gy * GN + gx] || FLOW[gy * GN + gx] < 0) continue;
    const x = gx * T + T / 2, y = gy * T + T / 2;
    if (G.portals.some(p => Math.hypot(p.x - x, p.y - y) < 420)) continue;
    G.portals.push({ gx, gy, x, y });
  }
}
function dirName(x, y) { const a = Math.atan2(y - CY, x - CX) * 180 / Math.PI; return ['東', '東南', '南', '西南', '西', '西北', '北', '東北'][((Math.round(a / 45) % 8) + 8) % 8]; }
function sideText(W) { W = W || shownWave(); if (!W) return '？'; return W.main.map(s => SIDE_NAME[s]).join('、') + (W.minor.length ? `（少量：${W.minor.map(s => SIDE_NAME[s]).join('、')}）` : ''); }
function compText(W) {   // 偵察到的魔物組成
  const c = { thief: 0, hunter: 0, healer: 0, ghost: 0 }; for (const id of W.list) { const d = MOBS[id]; if (c[d.ai] !== undefined) c[d.ai]++; if (d.ghost) c.ghost++; }
  const L = [`共 ${W.list.length + (W.boss ? 1 : 0)} 隻`]; if (c.thief) L.push(`小偷 ${c.thief}`); if (c.hunter) L.push(`追獵 ${c.hunter}`); if (c.healer) L.push(`支援 ${c.healer}`); if (c.ghost) L.push(`穿牆 ${c.ghost}`); if (W.boss) L.push(`首領【${MOBS[W.boss].name}】`);
  return L.join('・');
}
function shownWave() {   // 現在畫面上要標示的那一波（白天、黃昏＝第 1 波；休息中＝下一波；戰鬥中＝這一波）
  if (!G.waves) return null;
  if (G.phase !== 'night') return G.waves[0].rev ? G.waves[0] : null;
  if (G.lullT > 0) return G.waves[G.waveK + 1] || null;
  if (G.waveDone) return null;
  if (G.ev && G.ev.id === 'fog') return null;
  return G.waves[G.waveK] || null;
}
function portalVisible() { return G.portals && G.portals.length && G.phase === 'night'; }
function drawPortal(pt) {
  const x = pt.x, y = pt.y, t = G.time, night = G.phase === 'night';
  ctx.save(); ctx.translate(x, y); ctx.scale(1.35, 1.35); ctx.translate(-x, -y); ctx.globalCompositeOperation = 'lighter';
  for (let i = 3; i >= 0; i--) { const r = 14 + i * 7 + Math.sin(t * 3 + i) * 2; ctx.fillStyle = `rgba(255,${40 + i * 25},${230 - i * 10},${0.22 + (night ? 0.1 : 0)})`; ctx.beginPath(); ctx.ellipse(x, y, r * 1.5, r * 0.6, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = 'rgba(255,120,255,.95)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y, 34, 13, 0, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 10; i++) { const a = t * 1.6 + i * 0.628, h = ((t * 40 + i * 23) % 70); ctx.fillStyle = `rgba(255,170,255,${0.9 - h / 80})`; ctx.fillRect(x + Math.cos(a) * 28 - 1.5, y + Math.sin(a) * 10 - h, 3, 3); }
  ctx.restore();
  ctx.fillStyle = '#d8e8ff'; ctx.font = 'bold 11px "Microsoft JhengHei", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText('魔物傳送門', x, y + 26); ctx.fillText('魔物傳送門', x, y + 26);
}
function revealSides(by) {
  G.revealed = !!(G.waves && G.waves[0].rev);
  if (by) { const L = G.waves.map((W, k) => W.rev ? `第 ${k + 1} 波：${sideText(W)}` : null).filter(Boolean); log(`【${by}】${L.join('；')}`, 'warn'); banner('偵察情報', L.join('　')); Audio_.play('concentration', 0.5); }
}
function scoutCost() { return Math.round((120 + G.day * 60) * (1 - rs('scout'))); }
function scout() {   // 偵察兵：今晚 3 波的方向與魔物組成全部知道
  if (G.phase === 'night' || !G.waves || G.waves.every(W => W.info)) return;
  const c = scoutCost(); if (G.res.zeny < c) { log(`偵察需要 ${c} Zeny。`, 'warn'); return; }
  G.res.zeny -= c; for (const W of G.waves) { W.rev = true; W.info = true; } revealSides('偵察兵');
}
function watchLv() { let best = 0; for (const b of G.buildings) if (b.type === 'watch' && b.done >= 1) best = Math.max(best, b.lv); return best; }
function watchRevealTime() { // 瞭望塔：白天過一半自動回報第 1 波（Lv2：過 1/4 就回報 3 波的方向）
  const best = watchLv(); if (!best) return -1; return best >= 2 ? CFG.DAY_LEN * 0.75 : CFG.DAY_LEN * 0.5;
}
function startNight() {
  G.phase = 'night'; if (!G.waves) rollWaves();
  G.enemies = G.enemies.filter(e => e.night || e.d.elite || e.site !== undefined);   // 白天魔物躲起來
  G.nightHadBoss = false; G.waveDone = false; G.cleared = false;
  banner(`第 ${nightNo()} 夜`, `今晚有 ${CFG.WAVES} 波魔物來襲！`); log(`第 ${nightNo()} 夜開始了！共 ${CFG.WAVES} 波。`, 'warn');
  startWave(0);
}
function startWave(k) {
  const W = G.waves[k]; if (!W) return;
  G.waveK = k; G.lullT = 0; W.rev = true; G.nightNo = W.w;
  const d = nightDef(W.w); G.nightScale = d.scale;
  G.nightT = CFG.NIGHT_LEN; G.retreating = false; G.retreatT = 0; G.cleared = false; G.bossNight = !!W.boss; if (W.boss) G.nightHadBoss = true;
  G.sides = W.main.concat(W.minor);
  const len = CFG.NIGHT_SPAWN_LEN; G.spawnQueue = [];
  W.list.forEach((id, i) => G.spawnQueue.push({ t: G.time + 2 + (i / W.list.length) * len + rnd(-1, 1), id }));
  if (W.boss) G.spawnQueue.push({ t: G.time + len * 0.6, id: W.boss, boss: true });
  G.ev = null; G.portals = [];
  const ev = rollEvent(W); G.nightTotal = G.spawnQueue.length;
  if (ev) startEvent(ev, W);
  if (k > 0) banner(`第 ${k + 1} 波`, W.boss ? `首領【${MOBS[W.boss].name}】將會出現！` : G.ev ? `事件：${EVENTS[G.ev.id].name}` : '守住主城！');
  else if (W.boss) later(2.5, () => banner(MOBS[W.boss].name, '首領將會出現！'));
  if (G.ev && k === 0) later(2.5, () => banner(`事件：${EVENTS[G.ev.id].name}`, EVENTS[G.ev.id].desc));
  log(`第 ${k + 1} 波來襲：${sideText(W)}${W.boss ? `，首領【${MOBS[W.boss].name}】` : ''}。`, 'warn');
  Audio_.music(W.boss ? '44.mp3' : '21.mp3');
}
function waveEnd(retreated) {
  if (G.ev) endEvent();
  const k = G.waveK;
  if (k < CFG.WAVES - 1) {
    G.lullT = CFG.WAVE_LULL; G.retreating = false; const nx = G.waves[k + 1]; nx.rev = true;
    banner(`第 ${k + 1} 波結束`, `${CFG.WAVE_LULL} 秒後第 ${k + 2} 波從「${sideText(nx)}」來襲`);
    log(`第 ${k + 1} 波結束。${CFG.WAVE_LULL} 秒後第 ${k + 2} 波從「${sideText(nx)}」來襲${nx.boss ? `，首領【${MOBS[nx.boss].name}】` : ''}（N 可以馬上開始）。`, 'sys');
    Audio_.music('21.mp3');
    return;
  }
  G.waveDone = true; G.cleared = true; G.retreating = false;
  if (retreated || SETTINGS.autoNight) dawn();
  else log(`第 ${nightNo()} 夜的魔物全部打倒了！可以按「天亮」（N）。`, 'sys');
}
function spawnNightMob(s) {
  const W = G.waves && G.waves[G.waveK];
  if (!s.boss && G.portals && G.portals.length && Math.random() < PORTAL.share) {
    const pt = pick(G.portals), e = spawnEnemy(s.id, pt.x + rnd(-24, 24), pt.y + rnd(-12, 12), true, G.nightScale); e.rush = true; evEnemy(e);
    addFx('h_levelup', e.x, e.y, 0.5);
    if (e.d.champ && Math.random() < 0.3) log(`精銳的【${e.d.name}】從傳送門現身！`, 'warn');
    return;
  }
  const side = W && W.minor.length && Math.random() < 0.3 ? pick(W.minor) : W ? pick(W.main) : pick(G.sides), ok = RIM[side] && RIM[side].length ? RIM[side] : null;
  let pos; if (ok) { const ti = pick(ok); pos = [(ti % GN) * T + T / 2 + rnd(-10, 10), ((ti / GN) | 0) * T + T / 2 + rnd(-10, 10)]; } else { const Wd = CFG.WORLD, m = 30, along = rnd(0.25, 0.75) * Wd; pos = [[along, m], [Wd - m, along], [along, Wd - m], [m, along]][side]; }
  const e = spawnEnemy(s.id, pos[0], pos[1], true, G.nightScale); e.rush = true; evEnemy(e);
  if (e.d.champ && Math.random() < 0.3) log(`精銳的【${e.d.name}】混在魔物群中！`, 'warn');
  if (s.boss) { log(`首領【${e.d.name}】出現了！`, 'warn'); banner(e.d.name, '首領來襲！'); }
}

// ========================= 事件（v0.2.17.0）：每一波開始時判定 =========================
// cat：pos 正面／neg 負面／rule 規則。首領波不出負面事件。
const EVENT_CHANCE = 0.4;
const EVENTS = {
  raid: { cat: 'neg', name: '危險點夜襲', desc: '危險點的強化魔物加入這一波進攻' },
  portal: { cat: 'neg', name: '魔物傳送門', desc: '地圖中出現傳送門，這一波約 40% 的魔物從傳送門出現' },
  elite: { cat: 'neg', name: '菁英來襲', desc: '這一波菁英魔物的出現率 ×3' },
  thieves: { cat: 'neg', name: '小偷集團', desc: '多了一批會偷資源的魔物' },
  invade: { cat: 'neg', name: '魔物入侵', desc: '其他地區的魔物闖進了這張地圖，加入這一波進攻' },
  moon: { cat: 'pos', name: '月光祝福', desc: '這一波你和傭兵的生命回復 ×3' },
  supply: { cat: 'pos', name: '商隊補給', desc: '路過的商隊送來木材、石頭和鐵' },
  holy: { cat: 'pos', name: '聖光加護', desc: '所有建築與主城立刻修復 30%' },
  blood: { cat: 'rule', name: '血月', desc: '魔物攻擊、移動速度 +20%；經驗與掉落 +50%' },
  fog: { cat: 'rule', name: '濃霧', desc: '塔的射程 -30%；看不到這一波的來襲方向' },
  tide: { cat: 'rule', name: '魔力潮汐', desc: '你的技能冷卻 -40%；魔物生命 +15%' },
};
const EV_CAT = { pos: ['正面事件', '#70e070'], neg: ['負面事件', '#ff7060'], rule: ['規則事件', '#c8a0ff'] };
function rollEvent(W) {
  if (W.w <= 1 || Math.random() >= EVENT_CHANCE) return null;
  const L = Object.keys(EVENTS).filter(id => !(W.boss && EVENTS[id].cat === 'neg') && !(id === 'raid' && !(G.sites || []).some(s => s.tier === 1 && G.enemies.some(e => e.site === s.id && e.hp > 0 && !e.d.still))));
  return L.length ? pick(L) : null;
}
function evMod(k) { const e = G && G.ev; if (!e) return 1; const M = { blood: { eatk: 1.2, espd: 1.2, exp: 1.5, drop: 1.5 }, elite: { elite: 3 }, fog: { trange: 0.7 }, tide: { cd: 0.6, ehp: 1.15 }, moon: { regen: 3 } }[e.id]; return (M && M[k]) || 1; }
function evEnemy(e) {   // 這一波的事件效果套用到新出現的魔物
  if (!G.ev) return;
  if (evMod('eatk') !== 1) e.atk *= evMod('eatk');
  if (evMod('espd') !== 1) e.spdMul = evMod('espd');
  if (evMod('exp') !== 1) e.expMul = (e.expMul || 1) * evMod('exp');
  if (evMod('drop') !== 1) e.dropMul = evMod('drop');
  if (evMod('ehp') !== 1) { e.hp = Math.round(e.hp * evMod('ehp')); e.maxhp = Math.round(e.maxhp * evMod('ehp')); }
}
function startEvent(id, W) {
  const E = EVENTS[id]; G.ev = { id };
  if (id === 'raid') {   // 原本每晚固定的危險點夜襲
    const k = raidCount(W.w); let raid = 0;
    for (const s of G.sites || []) if (s.tier === 1) {
      const L = G.enemies.filter(e => e.site === s.id && e.hp > 0 && !e.d.still).sort(() => Math.random() - 0.5).slice(0, k);
      for (const e of L) { e.night = true; e.raid = true; e.rush = true; e.guard = false; e.leash = undefined; e.site = undefined; e.hostile = true; e.target = null; e.wander = null; raid++; }
    }
    G.nightTotal += raid;
  } else if (id === 'portal') {
    const want = W.w < 7 ? 1 : W.w < 11 ? 2 : 3;
    for (let tries = 0; G.portals.length < want && tries < 300; tries++) {
      const a = rnd(0, Math.PI * 2), r = rnd(PORTAL.minR, PORTAL.maxR), gx = tileOf(CX + Math.cos(a) * r), gy = tileOf(CY + Math.sin(a) * r);
      if (gx < 2 || gy < 2 || gx >= GN - 2 || gy >= GN - 2 || solidTer(terAt(gx, gy)) || G.grid[gy * GN + gx] || FLOW[gy * GN + gx] < 0) continue;
      const x = gx * T + T / 2, y = gy * T + T / 2; if (G.portals.some(p => Math.hypot(p.x - x, p.y - y) < 420)) continue;
      G.portals.push({ gx, gy, x, y });
    }
  } else if (id === 'thieves') {
    const pool = Object.keys(MOBS).filter(m => MOBS[m].ai === 'thief'), n = 3 + Math.floor(W.w / 3);
    for (let i = 0; i < n; i++) G.spawnQueue.push({ t: G.time + 4 + i * 2.5, id: pick(pool) });
    G.nightTotal += n;
    G.spawnQueue.sort((a, b) => a.t - b.t);
  } else if (id === 'invade') {   // 其他地區的魔物：強度接近這一波最強的魔物
    const here = new Set(W.list), top = Math.max(...W.list.map(m => MOBS[m].hp)), M = mapMobs(), mine = new Set();
    M.day.forEach(t => t.forEach(x => mine.add(x))); M.rares.forEach(x => mine.add(x)); for (let n = 1; n < M.nights.length; n++) M.nights[n].mobs.forEach(x => mine.add(x));
    let pool = Object.keys(MOBS).filter(m => !mine.has(m) && !here.has(m) && !MOBS[m].boss && !MOBS[m].still && !MOBS[m].elite && m !== 'elder_wilow' && MOBS[m].hp >= top * 0.4 && MOBS[m].hp <= top * 1.6);
    if (!pool.length) pool = Object.keys(MOBS).filter(m => !mine.has(m) && !MOBS[m].boss && !MOBS[m].still && !MOBS[m].elite && m !== 'elder_wilow').sort((a, b) => Math.abs(MOBS[a].hp - top) - Math.abs(MOBS[b].hp - top)).slice(0, 3);
    const kinds = pool.sort(() => Math.random() - 0.5).slice(0, 2), n = 4 + Math.floor(W.w / 2);
    for (let i = 0; i < n; i++) G.spawnQueue.push({ t: G.time + 6 + i * 2, id: pick(kinds) });
    G.spawnQueue.sort((a, b) => a.t - b.t); G.nightTotal += n;
    later(1, () => log(`闖進來的是：${kinds.map(k => MOBS[k].name).join('、')}！`, 'warn'));
  } else if (id === 'supply') {
    const w = W.w; addRes('wood', 20 + w * 4); addRes('stone', 15 + w * 3); addRes('iron', 2 + Math.floor(w / 2));
  } else if (id === 'holy') {
    for (const b of G.buildings) b.hp = Math.min(b.maxhp, b.hp + b.maxhp * 0.3);
  }
  log(`【${EV_CAT[E.cat][0]}】${E.name}：${E.desc}`, E.cat === 'neg' ? 'warn' : 'sys');
}
function endEvent() { if (G.ev && G.ev.id === 'portal') G.portals = []; G.ev = null; }
function dawn() {
  const n = G.day, nn = nightNo(); G.day += CFG.WAVES; G.phase = 'day'; G.timer = CFG.DAY_LEN; G.midDone = false; G.lullT = 0; G.waveDone = false; if (G.ev) endEvent();
  let reward = 0, ironGift = 0; const mk = G.buildings.find(b => b.type === 'market' && b.done >= 1);
  for (let w = n; w < G.day; w++) { reward += 80 + w * 40; ironGift += 1 + Math.floor(w / 2) + (mk ? 3 + w + (mk.lv - 1) * 4 : 0); }
  G.res.zeny += reward;
  addRes('iron', ironGift); log(`黎明補給：鐵 ${ironGift}${mk ? '（含商隊馬車送貨）' : ''}`, 'item');
  for (const b of G.buildings) if (b.type === 'core') b.hp = Math.min(b.maxhp, b.hp + b.maxhp * 0.15);
  banner(`第 ${nightNo()} 天`, `撐過了第 ${nn} 夜！獲得 ${reward} Zeny`);
  log(`黎明到來。撐過第 ${nn} 夜，獲得 ${reward} Zeny。`, 'sys');
  { let nb = 0; for (const b of G.buildings) if (b.wm > 1 && !b.wmKeep) { b.wm = 1; nb++; } if (nb) log(`${nb} 座工廠的採集模式恢復為標準（勾「每天持續開啟」就不會恢復）。`, 'sys'); }
  const bossDawn = !!(G.nightHadBoss || G.bossNight); G.bossNight = false; G.nightHadBoss = false;
  rollWaves();
  moveSites();
  genNodes(false); spawnDayMobs(); refreshSites('dawn', bossDawn); spawnPacks();
  Audio_.music('12.mp3');
  if (G.day - 1 >= CFG.WIN_NIGHT && !G.won) { G.won = true; victory(); }
  saveGame('dawn');
}
function skipToNight() {
  if (G.phase === 'night') { if (G.lullT > 0) { G.lullT = 0.001; return; } if (G.waveDone) dawn(); return; }
  if (G.phase !== 'day') return;
  const bonus = Math.floor((G.timer - CFG.DUSK_LEN) * 0.6);
  if (bonus > 0) { G.res.zeny += bonus; log(`提早入夜，獲得 ${bonus} Zeny。`, 'sys'); }
  G.timer = CFG.DUSK_LEN;
}

// ---------- 玩家 ----------
function updatePlayer(dt) {
  const p = G.player;
  p.animT += dt; p.hurtT = Math.max(0, p.hurtT - dt);
  for (const k in p.cds) p.cds[k] = Math.max(0, p.cds[k] - dt);
  let buffChanged = false;
  for (const k in p.buffs) { if (p.buffs[k] > 0) { p.buffs[k] -= dt; if (p.buffs[k] <= 0) { buffChanged = true; if (k === 'conc') log('心神凝聚效果結束。'); if (k === 'endure') log('霸體效果結束。'); } } }
  if (buffChanged) recalc();
  if (p.dead > 0) {
    p.dead -= dt;
    if (p.dead <= 0) { p.x = G.core.x + 50; p.y = G.core.y + 40; recalc(); const full = p.bonus.revive > 0; p.hp = Math.round(p.maxhp * (full ? 1 : 0.6)); p.sp = Math.round(p.maxsp * (full ? 1 : 0.5)); log('你在主城旁復活了。', 'sys'); }
    return;
  }
  // 回復
  p.regenT += dt;
  if (p.regenT >= 1) {
    p.regenT -= 1;
    let hpR = p.maxhp * 0.006 + p.S.vit * 0.2 + 1, spR = p.maxsp * 0.01 + p.S.int * 0.12 + 0.5;
    if (p.buffs.endure > 0) hpR *= 2;
    hpR *= Math.max(0.2, 1 + p.bonus.regen / 100) * (1 + rs('regen')) * evMod('regen'); spR *= 1 + p.bonus.spregen / 100;
    if (G.buildings.some(b => b.type === 'bonfire' && b.done >= 1 && dist(b, p) < 120)) { hpR *= 3; spR *= 2; }
    if (!p.moving && !p.cast) { hpR *= 1.5; spR *= 1.5; }
    p.hp = Math.min(p.maxhp, p.hp + hpR); p.sp = Math.min(p.maxsp, p.sp + spR);
  }
  // 詠唱
  if (p.cast) {
    p.cast.t += dt; p.anim = 'cast';
    if (p.cast.t >= p.cast.dur) { const c = p.cast; p.cast = null; doSkill(c.id, c.x, c.y, true); }
    return;
  }
  // 移動
  let mx = 0, my = 0;
  if (keys.KeyW || keys.ArrowUp) my -= 1; if (keys.KeyS || keys.ArrowDown) my += 1;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1; if (keys.KeyD || keys.ArrowRight) mx += 1;
  if (window.TOUCH_MV && (TOUCH_MV.x || TOUCH_MV.y)) { mx = TOUCH_MV.x; my = TOUCH_MV.y; }   // v0.2.26.0：手機虛擬搖桿（touch.js）
  p.moving = !!(mx || my);
  if (p.moving) {
    const l = Math.hypot(mx, my); mx /= l; my /= l;
    if (R3D) { const c = Math.cos(W3D.yaw), s = Math.sin(W3D.yaw), wx = mx * c + my * s, wy = -mx * s + my * c; mx = wx; my = wy; }   // 3D：方向鍵跟著鏡頭轉
    moveEntity(p, mx * p.speed * dt, my * p.speed * dt, true);
    if (Math.abs(mx) > 0.2) p.flip = mx < 0;
  }
  // 採集（樹精改成用普通攻擊砍）
  const j = JOBS[p.job], autoG = SETTINGS.autoGather && !p.moving;
  const foe = nearestEnemy(p, j.range), danger = foe && p.hp < p.maxhp * 0.5;
  p.gathering = false;
  if (keys[KEYB.gather] || (autoG && !danger)) {   // 玩家：附近有資源就先採集，生命低於一半才優先打怪
    const n = nearestNode(p, 52, x => x.type !== 'tree');
    if (n) {
      p.gathering = true; p.gatherT += dt; p.flip = n.x < p.x;
      if (p.gatherT >= p.gatherDelay) { p.gatherT = 0; gather(n); }
    }
  }
  // 自動攻擊（沒有魔物時砍樹精：點選的樹精、或自動採集／按住空白鍵時附近的樹精）
  p.atkCd -= dt;
  if (p.treeTgt && (p.treeTgt.dying || p.treeTgt.hp <= 0 || !G.nodes.includes(p.treeTgt) || dist(p, p.treeTgt) > 600)) p.treeTgt = null;
  if (p.atkCd <= 0 && !p.gathering && !foe) {
    const treeR = j.wtype === 'sword' ? j.range + 10 : Math.min(j.range, 200);
    let tree = p.treeTgt && dist(p, p.treeTgt) <= treeR + 14 ? p.treeTgt : null;
    if (!tree && (keys[KEYB.gather] || autoG)) tree = nearestNode(p, keys[KEYB.gather] ? 70 : Math.min(treeR, 130), x => x.type === 'tree');   // 自動砍只找身邊的樹精
    if (tree) {
      p.atkCd = p.delay; p.atkAnim = Math.min(0.9, p.delay); p.animT = 0; p.anim = 'atk'; p.flip = tree.x < p.x; p.lastAtk = G.time;
      Audio_.play(j.sfxAtk, 0.4);
      if (j.wtype === 'sword') later(0.15, () => gather(tree));
      else G.proj.push({ kind: j.wtype === 'bow' ? 'arrow' : 'magic', from: 'player', x: p.x, y: p.y - 30, tgt: tree, node: true, spd: 650 });
    }
  }
  if (p.atkCd <= 0 && !p.gathering) {
    const tgt = foe;
    if (tgt) {
      p.atkCd = p.delay; p.atkAnim = Math.min(0.9, p.delay); p.animT = 0; p.anim = 'atk'; p.flip = tgt.x < p.x; p.lastAtk = G.time; p.lastTgt = tgt;
      Audio_.play(j.sfxAtk, 0.5);
      if (j.wtype === 'sword') later(0.15, () => { if (tgt.hp > 0) hitEnemy(tgt, physDmg(1, true), 'phys', j.sfxHit); });
      else if (j.wtype === 'bow') G.proj.push({ kind: 'arrow', from: 'player', x: p.x, y: p.y - 30, tgt, spd: 700, dmg: () => physDmg(1, true), sfx: j.sfxHit });
      else G.proj.push({ kind: 'magic', from: 'player', x: p.x, y: p.y - 40, tgt, spd: 520, dmg: () => Object.assign(magDmg(0.85), { auto: true }), sfx: j.sfxHit });
    }
  }
  if (p.anim === 'atk' && p.animT > (p.atkAnim || 0.6)) p.anim = 'idle';
  if (p.anim !== 'atk') p.anim = p.moving ? 'walk' : (p.gathering ? 'atk' : 'idle');
}
function physDmg(mul, auto) {
  const p = G.player, crit = Math.random() * 100 < p.crit;
  return { v: Math.max(1, Math.round(p.atk * mul * rnd(0.92, 1.08) * (crit ? 1.4 : 1))), crit, p: true, auto: !!auto, ranged: JOBS[p.job].wtype === 'bow' };
}
function magDmg(mul, fire) {
  const p = G.player; let m = p.matk * mul * rnd(0.9, 1.1);
  if (fire && G.equip.weapon && G.equip.weapon.id === 26138) m *= 1.2;
  return { v: Math.max(1, Math.round(m)), crit: false, magic: true, p: true };
}
function nearestEnemy(from, range, filter) {
  let best = null, bd = range;
  for (const e of G.enemies) { if (e.hp <= 0) continue; if (filter && !filter(e)) continue; const d = dist(from, e) - e.r; if (d < bd) { bd = d; best = e; } }
  return best;
}
function nearestNode(p, range, filter) {
  let best = null, bd = range;
  for (const n of G.nodes) { if (n.dying || nodeSealed(n)) continue; if (filter && !filter(n)) continue; const d = dist(p, n); if (d < bd) { bd = d; best = n; } }
  return best;
}
// 採集一次（或砍樹精一下）：拿 per × STR 加成，但不超過剩餘量
function gather(n, who) {
  if (n.dying || n.hp <= 0) return;
  const def = NODE_TYPES[n.type], p = who || G.player;
  if (nodeSealed(n)) { if (!n.sealMsg || G.time - n.sealMsg > 2) { n.sealMsg = G.time; G.floats.push({ x: n.x, y: n.y - 40, t: 0, text: '被碎石掩埋了：先打倒附近的守衛', color: '#ff9090', small: true }); } return; }
  { const rk0 = n.hard ? 'hard' : def.res; if (rk0 && WEIGHT[rk0] && carryRoom(p, rk0) < 1) { if (!p.isWorker && (!p.fullMsg2 || G.time - p.fullMsg2 > 2)) { p.fullMsg2 = G.time; G.floats.push({ x: p.x, y: p.y - 80, t: 0, text: '負重已滿：回主城或倉庫存放（點右上負重欄的圖示可以丟掉）', color: '#ffb070', small: true }); } return; } }
  n.shake = 1;
  let amt = Math.max(1, Math.round(def.per * NODE_SIZE[n.size || 'm'].per * (p.gatherAmt || 1)));
  if (n.type === 'herb') amt = 1 + (Math.random() < p.S.luk / 60 ? 1 : 0);
  if (n.hard || n.type === 'vein') amt = 1 + (Math.random() < ((p.gatherAmt || 1) - 1) * 0.25 ? 1 : 0);
  amt = Math.min(amt, Math.ceil(n.hp)); n.hp -= amt;
  const rk = n.hard ? 'hard' : n.type === 'vein' ? 'vein' : def.res;
  if (n.type === 'vein') {
    for (let i = 0; i < amt; i++) { const k = Math.random() < 0.65 ? 'elu' : 'ori'; G.mats[k] = (G.mats[k] || 0) + 1; G.siteMats = G.siteMats || {}; G.siteMats[k] = (G.siteMats[k] || 0) + 1; G.floats.push({ x: n.x, y: n.y - 30 - i * 14, t: 0, text: `+1 ${MATS[k].name}`, color: '#ffe080', small: true }); log(`採到 ${MATS[k].name}（戰利品，遠征結束後帶回；失敗只保留一半）`, 'item'); }
    invDirty = true;
  } else giveRes(p, rk, amt, n.x, n.y - 30);
  if (!p.isWorker) gainExp(Math.round(gatherExp(rk, amt) * (p === G.player ? 1 : 0.5)));
  if (n.type === 'rock' && Math.random() < 0.2) giveRes(p, 'ore', 1, n.x, n.y - 46);
  if (n.type === 'crystal' && Math.random() < 0.03 + p.S.luk / 1500) addRes('oride', 1, n.x, n.y - 46);
  if (!p.isWorker || dist(p, G.player) < 500) Audio_.play(def.sfx, p.isWorker ? 0.2 : 0.4);
  if (n.type === 'tree') { n.hurtT = 0.3; n.moving = false; }
  if (n.hp <= 0) {
    if (n.type === 'tree') {
      n.dying = 0.0001; n.animT = 0;
      const cid = MOBCARD[n.spr.slice(4)];
      if (cid && Math.random() < 0.02 * cardRateMul()) dropCard(cid, n.x, n.y);
    } else G.nodes.splice(G.nodes.indexOf(n), 1);
  }
}
let carryArm = null;   // 負重欄：第一次點擊記下要丟的資源
function capOf(k) {
  if (!(k in RES_CAP)) return Infinity;
  let c = RES_CAP[k]; for (const b of G.buildings) if (b.type === 'storage' && b.done >= 1) c += STORE_ADD[k] * b.lv;
  return Math.round(c * (1 + rs('capMul')));
}
// 直接進倉庫（建築產出、黎明補給、交易…）；超過上限的部分會浪費
function addRes(k, amt, x, y) {
  const room = Math.max(0, capOf(k) - (G.res[k] || 0)), put = Math.min(amt, room);
  G.res[k] = (G.res[k] || 0) + put;
  if (x !== undefined) G.floats.push({ x, y, t: 0, text: put < amt ? (put ? `+${put} ${RES[k].name}（已滿）` : `${RES[k] ? RES[k].name : k}已達上限`) : `+${amt} ${RES[k] ? RES[k].name : k}`, color: put < amt ? '#ffb070' : '#c8ffb0', small: true, icon: RES[k] && RES[k].icon });
  return amt - put;
}
function carryW(o) { let w = 0; for (const k in o.carry || {}) w += (WEIGHT[k] || 0) * o.carry[k]; return w; }
function carryMax(o) { return o.isWorker ? o.cap : CARRY.base + Math.floor(((o.S && o.S.str) || 1) * CARRY.perStr) + (o === G.player ? rs('carry') : 0); }
function carryRoom(o, k) { return WEIGHT[k] ? Math.floor((carryMax(o) - carryW(o)) / WEIGHT[k]) : Infinity; }
// 採集或撿到的資源：有重量的放身上，其他直接入帳。回傳放不下的數量
function giveRes(o, k, amt, x, y) {
  if (!WEIGHT[k]) { addRes(k, amt, x, y); return 0; }
  const take = Math.max(0, Math.min(amt, carryRoom(o, k)));
  if (take) { o.carry = o.carry || {}; o.carry[k] = (o.carry[k] || 0) + take; }
  if (x !== undefined && !o.isWorker) G.floats.push({ x, y, t: 0, text: take ? `+${take} ${RES[k].name}` : '負重已滿', color: take ? '#c8ffb0' : '#ffb070', small: true, icon: RES[k].icon });
  return amt - take;
}
function depots() { const L = [G.core]; for (const b of G.buildings) if (b.type === 'storage' && b.done >= 1) L.push(b); return L; }
function nearDepot(o) { for (const d of depots()) if (dist(o, d) < (d.type === 'core' ? DEPOT_R.core : DEPOT_R.storage)) return d; return null; }
function nearestDepot(o, maxD = Infinity, from = o) { let best = null, bd = maxD; for (const d of depots()) { const v = dist(from, d); if (v < bd) { bd = v; best = d; } } return best; }
// 身上的資源存進主城／倉庫（超過上限的留在身上）
function deposit(o) {
  if (!o.carry) return; let any = 0, full = false;
  for (const k in o.carry) {
    const n = o.carry[k]; if (!n) continue;
    const put = Math.min(n, Math.max(0, capOf(k) - (G.res[k] || 0)));
    if (put) { G.res[k] = (G.res[k] || 0) + put; o.carry[k] -= put; any += put; }
    if (o.carry[k] > 0 && o !== G.player) delete o.carry[k];   // 傭兵、雇傭工：放不下的直接丟掉，免得卡在身上不能採別的
    else if (o.carry[k] > 0) full = true; else delete o.carry[k];
  }
  if (any && o === G.player) { G.floats.push({ x: o.x, y: o.y - 90, t: 0, text: `存入 ${any} 個資源`, color: '#a8e8ff', small: true }); Audio_.play('deposit', 0.5); }
  if (full && o === G.player && (!o.fullMsg || G.time - o.fullMsg > 6)) { o.fullMsg = G.time; log('倉庫放不下了，多的資源還在身上。蓋倉庫或升級倉庫可以提高上限；用不到的可以點右上負重欄的圖示丟掉。', 'warn'); }
}
// 資源點產出的資源種類；是否已達上限
function nodeRes(n) { return n.hard ? 'hard' : (NODE_TYPES[n.type] && NODE_TYPES[n.type].res); }
function resFull(k) { return !!k && k in RES_CAP && (G.res[k] || 0) >= capOf(k); }
// 玩家丟掉身上的某種資源（負重欄點兩下）
function discardCarry(k) {
  const p = G.player, n = p.carry && p.carry[k]; if (!n) return;
  delete p.carry[k];
  G.floats.push({ x: p.x, y: p.y - 90, t: 0, text: `丟掉 ${n} ${RES[k].name}`, color: '#ffb070', small: true, icon: RES[k].icon });
  log(`丟掉身上的 ${RES[k].name} ×${n}。`, 'sys');
}
function dropCarry(o) { for (const k in o.carry || {}) if (o.carry[k] > 0) dropRes(k, o.carry[k], o.x, o.y); o.carry = {}; }

// 碰撞：建築佔格
function blockedAt(x, y, ghost, fly) {
  if (x < 10 || y < 10 || x > CFG.WORLD - 10 || y > CFG.WORLD - 10) return -1;
  if (!fly && !passable(x, y)) return -1;
  if (ghost) return 0;
  const g = G.grid[tileOf(y) * GN + tileOf(x)];
  return g;
}
function moveEntity(o, dx, dy, ghost, fly) {
  const r = o.r * 0.7;
  const tryX = o.x + dx, tryY = o.y + dy;
  let hitB = 0;
  const bx = blockedAt(tryX + Math.sign(dx) * r, o.y, ghost, fly);
  if (!bx) o.x = tryX; else hitB = bx;
  const by = blockedAt(o.x, tryY + Math.sign(dy) * r, ghost, fly);
  if (!by) o.y = tryY; else hitB = hitB || by;
  return hitB;
}

// ---------- 技能 ----------
function useSkill(slot) {
  const p = G.player; if (p.dead > 0 || p.cast || G.over) return;
  const id = JOBS[p.job].skills[slot], s = SKILLS[id];
  if (p.cds[id] > 0) return;
  if (p.sp < s.sp) { log('SP 不足。', 'warn'); return; }
  const mx = mouse.wx, my = mouse.wy;
  if (s.cast) {
    p.sp -= s.sp; p.cds[id] = s.cd * evMod('cd');
    p.cast = { id, t: 0, dur: s.cast * p.castMul, x: mx, y: my }; p.flip = mx < p.x;
    if (p.cast.dur < 0.05) { p.cast = null; doSkill(id, mx, my, true); }
    return;
  }
  if (doSkill(id, mx, my, false)) { p.sp -= s.sp; p.cds[id] = s.cd * evMod('cd'); }
}
function enemyNear(x, y, r, fromP, maxFromP) {
  let best = null, bd = r;
  for (const e of G.enemies) { if (e.hp <= 0) continue; const d = Math.hypot(e.x - x, e.y - y); if (d < bd && (!fromP || dist(fromP, e) < maxFromP)) { bd = d; best = e; } }
  return best;
}
function doSkill(id, mx, my, paid) {
  const p = G.player, j = JOBS[p.job];
  p.flip = mx < p.x; p.anim = 'atk'; p.animT = 0; p.atkAnim = 0.5;
  switch (id) {
    case 'bash': {
      const t = enemyNear(mx, my, 140, p, 90) || nearestEnemy(p, 80);
      if (!t) { log('附近沒有目標。'); return false; }
      const mul = 2.8 * (G.equip.weapon && G.equip.weapon.id === 1135 ? 1.5 : 1);
      hitEnemy(t, physDmg(mul), 'phys', 'bash'); addFx('hit', t.x, t.y - 20, 1.2); return true;
    }
    case 'magnum': {
      Audio_.play('magnum'); addFx('firehit1', p.x, p.y, 1.4);
      for (const e of G.enemies) if (e.hp > 0 && dist(e, p) < 115 + e.r) { hitEnemy(e, physDmg(1.8), 'phys'); knock(e, p, 45); }
      return true;
    }
    case 'endure': p.buffs.endure = 12; Audio_.play('endure'); addFx('safetywall', p.x, p.y, 1, { follow: true, loop: true, dur: 1.2 }); log('霸體！受到傷害降低 35%。', 'sys'); return true;
    case 'double': {
      const t = enemyNear(mx, my, 160, p, j.range + 40) || nearestEnemy(p, j.range);
      if (!t) { log('附近沒有目標。'); return false; }
      Audio_.play('double');
      for (let i = 0; i < 2; i++) later(i * 0.12, () => G.proj.push({ kind: 'arrow', from: 'player', x: p.x, y: p.y - 30, tgt: t, spd: 800, dmg: () => physDmg(1.5), sfx: 'hit_arrow', big: true }));
      return true;
    }
    case 'shower': {
      let x = mx, y = my; const d = Math.hypot(x - p.x, y - p.y); if (d > 320) { x = p.x + (x - p.x) / d * 320; y = p.y + (y - p.y) / d * 320; }
      Audio_.play('shower'); addFx('arrowstorm', x, y, 1.5);
      const mul = 1.4 * (G.equip.weapon && G.equip.weapon.id === 18189 ? 1.4 : 1);
      for (let k = 0; k < 2; k++) later(0.35 + k * 0.35, () => { for (const e of G.enemies) if (e.hp > 0 && Math.hypot(e.x - x, e.y - y) < 105 + e.r) hitEnemy(e, physDmg(mul), 'phys'); });
      return true;
    }
    case 'conc': p.buffs.conc = 15; recalc(); Audio_.play('concentration'); addFx('concentration', p.x, p.y, 1.3, { follow: true }); log('心神凝聚！AGI、DEX 提升。', 'sys'); return true;
    case 'firebolt': {
      const t = enemyNear(mx, my, 180, p, j.range + 80) || nearestEnemy(p, j.range + 40);
      if (!t) { log('附近沒有目標。'); return true; }
      const n = 3 + Math.floor(p.lv / 10);
      Audio_.play('firebolt');
      for (let i = 0; i < n; i++) later(i * 0.11, () => G.proj.push({ kind: 'fire', from: 'player', x: p.x + rnd(-10, 10), y: p.y - 50 + rnd(-10, 10), tgt: t, spd: 600, dmg: () => magDmg(1, true), sfx: 'firehit', fx: 'firehit' }));
      return true;
    }
    case 'thunder': {
      let x = mx, y = my; const d = Math.hypot(x - p.x, y - p.y); if (d > 330) { x = p.x + (x - p.x) / d * 330; y = p.y + (y - p.y) / d * 330; }
      Audio_.play('thunder'); addFx('thunderstorm', x, y, 1.2);
      for (let k = 0; k < 4; k++) later(0.15 + k * 0.23, () => { for (const e of G.enemies) if (e.hp > 0 && Math.hypot(e.x - x, e.y - y) < 120 + e.r) hitEnemy(e, magDmg(0.9), 'mag'); });
      return true;
    }
    case 'firewall': {
      let x = mx, y = my; const d = Math.hypot(x - p.x, y - p.y) || 1; if (d > 300) { x = p.x + (x - p.x) / d * 300; y = p.y + (y - p.y) / d * 300; }
      const nx = -(y - p.y) / d, ny = (x - p.x) / d; // 垂直方向
      Audio_.play('firewall');
      for (let i = -2; i <= 2; i++) G.zones.push({ kind: 'firewall', x: x + nx * i * 26, y: y + ny * i * 26, r: 22, t: 0, dur: 8, tick: 0, fx: rnd(0, 1) });
      return true;
    }
  }
  return false;
}
function knock(e, from, d) {
  if (e.d.boss) return; const a = Math.atan2(e.y - from.y, e.x - from.x);
  e.kb = { x: Math.cos(a) * d, y: Math.sin(a) * d, t: 0.18 };
}
function addFx(k, x, y, sc = 1, o = {}) { G.fx.push(Object.assign({ k, x, y, sc, t: 0 }, o)); }

// ---------- 傷害 ----------
function hitEnemy(e, dmg, kind, sfx) {
  if (!e || e.hp <= 0) return;
  let v = dmg.v;
  const b = dmg.bonus || (dmg.p ? G.player.bonus : null);
  if (b) {
    v *= 1 + (b.dmg + (e.d.boss ? b.boss : 0) + (ORC.has(e.id) ? b.orc : 0) + (dmg.ranged ? b.ranged : 0)) / 100;
    if (b.stun && !e.d.boss && Math.random() * 100 < b.stun) { e.stun = 1.2; G.floats.push({ x: e.x, y: e.y - 60 * e.d.sc, t: 0, text: '暈眩', color: '#ffe070', small: true }); }
    if (b.poison && Math.random() * 100 < b.poison) { e.poisonT = 5; }
    if (dmg.auto && b.splash) for (const o of G.enemies) if (o !== e && o.hp > 0 && dist(o, e) < 70 + o.r) hitEnemy(o, { v: Math.round(dmg.v * 0.6), crit: dmg.crit, magic: dmg.magic, p: dmg.p, bonus: dmg.bonus, merc: dmg.merc }, kind);
  }
  if (e.d.elite || e.d.boss) v *= 1 + rs('elite');
  v = traitDmg(e, v, dmg); e.lastHurt = G.time;
  if (!dmg.crit) v = Math.max(1, Math.round(v * 100 / (100 + e.d.def * (dmg.magic ? 0.5 : 1))));
  v = Math.round(v);
  e.hp -= v; e.hurtT = 0.22; e.hostile = true; e.rush = false;
  if (e.pack || e.site !== undefined) for (const o of G.enemies) if (o !== e && o.hp > 0 && !o.hostile && (o.pack ? o.pack === e.pack : o.site === e.site) && dist(o, e) < 320) { o.hostile = true; o.target = dmg.merc || G.player; }   // 打一隻，整群圍上來
  if (!e.night && (!e.target || !heroAlive(e.target))) e.target = dmg.merc || G.player;
  G.floats.push({ x: e.x + rnd(-8, 8), y: e.y - 40 * e.d.sc - 10, t: 0, text: String(v), color: dmg.crit ? '#ffe040' : (dmg.magic ? '#ffb0ff' : '#ffffff'), crit: dmg.crit, big: dmg.crit });
  if (sfx) Audio_.play(sfx, 0.45); else Audio_.play(Math.random() < 0.5 ? 'enemy_hit' : 'enemy_hit2', 0.3);
  const ms = SFX['m_' + e.id + '_damage']; if (ms && Math.random() < 0.3) Audio_.play('m_' + e.id + '_damage', 0.35);
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e, byTower) {
  e.hp = 0; e.anim = 'die'; e.animT = 0; e.dieT = 0.0001; G.kills++;
  COLL.mon = COLL.mon || {}; COLL.mon[e.id] = (COLL.mon[e.id] || 0) + 1; collMonDirty = true;
  traitHook(e, 'death');
  if (SFX['m_' + e.id + '_die']) Audio_.play('m_' + e.id + '_die', 0.5);
  const p = G.player;
  const exp = Math.round(e.d.exp * (e.expMul || 1) * (1 + rs('exp')) * (e.night ? 1.25 : 1) * (G.nightScale && e.night ? Math.sqrt(G.nightScale) : 1));
  gainExp(exp);
  // 掉落
  const luck = (1 + p.S.luk / 100) * (e.dropMul || 1);
  const z = Math.round(e.d.zeny * (e.zenyMul || 1) * rnd(0.6, 1.2)); if (z > 0) dropRes('zeny', z, e.x, e.y);
  if (e.loot && e.loot.n) { dropRes(e.loot.k, e.loot.n, e.x, e.y); log(`拿回了被偷走的 ${e.loot.n} ${RES[e.loot.k].name}！`, 'item'); e.loot = null; }
  if (e.d.boss && e.night && G.phase === 'night') later(0.8, () => { if (G && G.phase === 'night') startRetreat('boss'); });
  if (Math.random() < 0.45 * luck) { const jm = 1 + rs('jelly'), n = (1 + (e.d.exp > 100 ? rint(0, 2) : 0)) * jm; dropRes('jelly', Math.floor(n) + (Math.random() < n % 1 ? 1 : 0), e.x, e.y); }
  if (Math.random() < 0.08 * luck) dropRes('pot_r', 1, e.x, e.y);
  if (e.d.exp > 150 && Math.random() < 0.15 * luck) dropRes('ore', rint(1, 3), e.x, e.y);
  if (e.d.exp > 300 && Math.random() < 0.06 * luck) dropRes('pot_o', 1, e.x, e.y);
  if (e.id === 'pupa') dropRes('jelly', 2, e.x, e.y);
  if (e.id === 'elder_wilow') dropRes('hard', rint(2, 4) + (e.d.champ ? 2 : 0), e.x, e.y);   // 長老樹精掉硬木
  if (p.bonus.ironFind && Math.random() * 100 < p.bonus.ironFind) dropRes('iron', 1, e.x, e.y);
  if (e.night && Math.random() < 0.02 * luck) dropRes('iron', 1, e.x, e.y);   // 魔物很少掉鐵，鐵主要靠礦場
  const cid = MOBCARD[e.id];
  if (cid) { const base = e.d.boss ? 0.05 : e.d.elite ? 0.1 : 0.012; if (Math.random() < base * luck * cardRateMul()) dropCard(cid, e.x, e.y); }
  // 裝備掉落（v0.2.5.0 調低）：一般 白天 1.5%／夜晚 2%、危險點強化怪 8%、菁英 25%；首領另外算
  const EQD = DROP_EQ; let eqChance = e.d.elite ? EQD.elite : (e.danger || e.raid) ? EQD.danger : e.night ? EQD.night : EQD.day;
  eqChance *= luck * (1 + rs('drop'));
  if (!e.d.boss && Math.random() < eqChance) dropEquip(e.x, e.y, 0, e.d.elite ? 1 : 0);
  if (e.d.champ) dropRes('jelly', rint(2, 4), e.x, e.y);
  // 精煉材料（局外用）：菁英、稀有魔物、首領會掉原石；首領低機率掉鐵匠的祝福
  if (e.d.elite && !e.d.boss && Math.random() < 0.35 * luck) dropMat(Math.random() < 0.6 ? 'elu' : 'ori', 1, e.x, e.y);
  else if (e.night && Math.random() < 0.01 * luck) dropMat(Math.random() < 0.6 ? 'elu' : 'ori', 1, e.x, e.y);
  if (e.d.boss) { dropMat('elu', rint(1, 3), e.x, e.y); dropMat('ori', rint(1, 2), e.x, e.y); if (Math.random() < 0.05 * luck) dropMat('bless', 1, e.x, e.y); }
  if (e.d.boss) {
    for (let i = 0; i < DROP_EQ.boss; i++) { const x = e.x + rnd(-30, 30), y = e.y + rnd(-20, 20); if (!(Math.random() < BOSS_DROP_RATE * luck && dropBossItem(e.id, x, y))) dropEquip(x, y, 1, 2); }
    dropRes('oride', e.id === 'dark_lord' ? 4 : 2, e.x, e.y); dropRes('pot_o', 3, e.x, e.y); dropRes('iron', 4, e.x, e.y);
    log(`擊敗了首領【${e.d.name}】！`, 'sys'); G.bossKills = (G.bossKills || 0) + 1;
  }
}
function cardRateMul() { return 1 + ((G.player.bonus && G.player.bonus.cardRate) || 0) / 100; }
function dropCard(id, x, y) { G.drops.push({ kind: 'card', id, x: x + rnd(-10, 10), y: y + rnd(-8, 8), t: 0 }); Audio_.play('drop', 0.7); }
function dropEquip(x, y, bonusTier, bias = 0) {
  const cap = clamp(tierCap() + bonusTier, 1, tierBandMax());
  const tier = Math.random() < 0.55 ? cap : Math.max(1, cap - 1);
  const job = G.player.job;
  let pool = Object.values(EQ).filter(e => !e.boss && e.tier === tier && (!e.job || e.job === job || Math.random() < 0.25));
  if (job === 'archer' && Math.random() < 0.7) pool = pool.filter(e => e.slot !== 'shield');
  { const hats = pool.filter(e => e.hat), rest = pool.filter(e => !e.hat); pool = hats.length && (Math.random() < 0.25 || !rest.length) ? hats : rest; }   // 頭飾約佔 25%
  if (!pool.length) return;
  const e = pick(pool), r = Math.random();
  const rf = r < 0.75 ? 0 : r < 0.92 ? 1 : r < 0.98 ? 2 : 3;
  G.drops.push({ kind: 'item', item: makeDropItem(e, rollRarity(bias), rf), x: x + rnd(-15, 15), y: y + rnd(-10, 10), t: 0, vy: -120 });
  Audio_.play('drop', 0.5);
}
function dropBossItem(bossId, x, y) {
  const ids = (BOSS_ITEMS[bossId] || []).filter(id => EQ[id]); if (!ids.length) return false;   // 每件首領掉落有 BOSS_DROP_RATE 機率換成專屬裝備
  const id = pick(ids);
  G.drops.push({ kind: 'item', item: makeDropItem(EQ[id], 3, 0), x: x + rnd(-20, 20), y: y + rnd(-12, 12), t: 0, vy: -140 });
  log(`★★ 首領掉落了傳說裝備【${ITEMNAMES[id]}】！`, 'card'); Audio_.play('refine_ok', 0.9);
  return true;
}
function dropMat(k, n, x, y) { G.drops.push({ kind: 'mat', k, n, x: x + rnd(-18, 18), y: y + rnd(-12, 12), t: 0, vy: -100 }); }
function dropRes(k, n, x, y) { G.drops.push({ kind: 'res', k, n, x: x + rnd(-18, 18), y: y + rnd(-12, 12), t: 0, vy: -100 }); }
function updateDrops(dt) {
  const p = G.player;
  for (const d of G.drops) {
    d.t += dt; if (d.t < 0.35) continue;
    const dd = dist(d, p);
    const heavy = d.kind === 'res' && WEIGHT[d.k] && carryRoom(p, d.k) < 1;
    if (p.dead <= 0 && !heavy && dd < (p.pickR || 110)) { const a = Math.atan2(p.y - d.y, p.x - d.x); d.x += Math.cos(a) * 380 * dt; d.y += Math.sin(a) * 380 * dt; }
    if (p.dead <= 0 && !heavy && dd < 18) {
      d.gone = true;
      if (d.kind === 'res') {
        if (d.k === 'zeny') G.res.zeny += d.n;
        else if (WEIGHT[d.k]) { const left = giveRes(p, d.k, d.n); if (left) { d.n = left; d.gone = false; d.t = 0.2; } }
        else addRes(d.k, d.n);
        if (d.k !== 'zeny') log(`獲得 ${RES[d.k].name} ${d.n} 個。`, 'item');
      } else if (d.kind === 'mat') {
        G.mats[d.k] = (G.mats[d.k] || 0) + d.n; invDirty = true;
        log(`獲得 ${MATS[d.k].name} ×${d.n}（戰利品，遠征結束後帶回）`, d.k === 'bless' ? 'card' : 'item'); if (d.k === 'bless') Audio_.play('refine_ok', 0.8);
      } else if (d.kind === 'card') {
        G.cards[d.id] = (G.cards[d.id] || 0) + 1; invDirty = true; smithDirty = true;
        log(`★ 獲得 ${cardName(d.id)}！（戰利品，遠征結束後送回傭兵團）`, 'card'); Audio_.play('refine_ok', 0.8);
        G.floats.push({ x: p.x, y: p.y - 95, t: 0, text: cardName(d.id), color: '#ffd84a' });
        collect('card', d.id);
      } else {
        G.inv.push(d.item); collect('eq', d.item.id);
        log(`獲得戰利品 ${rarOf(d.item) ? '【' + RARITY[rarOf(d.item)].n + '】' : ''}${itemName(d.item)}`, rarOf(d.item) >= 2 ? 'card' : 'item'); invDirty = true;
      }
    }
    if (d.t > 90) d.gone = true;
  }
  G.drops = G.drops.filter(d => !d.gone);
}

function gainExp(v) {
  const p = G.player; if (p.lv >= CFG.MAX_LV) return;
  p.exp += v;
  while (p.exp >= expNeed(p.lv) && p.lv < CFG.MAX_LV) {
    p.exp -= expNeed(p.lv); p.lv++; p.points += CFG.POINTS_PER_LV + Math.floor(p.lv / 10);
    recalc(); p.hp = p.maxhp; p.sp = p.maxsp;
    addFx('h_levelup', p.x, p.y, 1, { follow: true }); Audio_.play('levelup'); refreshMercs();
    log(`等級提升！Lv ${p.lv}（獲得能力點數，按 C 分配）`, 'sys');
  }
}

function hurtPlayer(raw, src) {
  const p = G.player; if (p.dead > 0) return;
  if (Math.random() * 100 < p.flee) { G.floats.push({ x: p.x, y: p.y - 70, t: 0, text: 'Miss', color: '#a0d8ff' }); return; }
  let v = raw * rnd(0.9, 1.1) * 100 / (100 + p.def * 1.5);
  if (p.buffs.endure > 0) v *= 0.65;
  v *= 1 - Math.min(60, p.bonus.reduce) / 100;
  v = Math.max(1, Math.round(v));
  if (p.bonus.meteor && Math.random() * 100 < p.bonus.meteor) meteor();
  p.hp -= v; p.hurtT = 0.25;
  if (p.cast && Math.random() < 0.3 && p.buffs.endure <= 0) { /* 詠唱不中斷，保持手感 */ }
  G.floats.push({ x: p.x + rnd(-6, 6), y: p.y - 70, t: 0, text: String(v), color: '#ff5050' });
  Audio_.play(p.sex === 'f' ? 'player_hurt_f' : 'player_hurt_m', 0.35);
  if (p.hp <= 0) {
    p.hp = 0; p.dead = CFG.RESPAWN_TIME * (1 - rs('respawn')); p.anim = 'die'; p.cast = null; dropCarry(p);
    const lost = Math.floor(p.exp * 0.05); p.exp -= lost;
    log(`你倒下了……失去 ${lost} 經驗值，${Math.round(p.dead)} 秒後在主城旁復活。`, 'warn');
  }
}
function meteor() {
  const p = G.player, x = p.x + rnd(-40, 40), y = p.y + rnd(-30, 30);
  later(0.25, () => {
    addFx('firehit1', x, y, 1.7); Audio_.play('magnum', 0.6);
    const v = Math.round((p.atk + p.matk) * 1.5);
    for (const e of G.enemies) if (e.hp > 0 && Math.hypot(e.x - x, e.y - y) < 130 + e.r) hitEnemy(e, { v, magic: true, p: true }, 'mag');
  });
}
function hurtBuilding(b, raw) {
  b.lastHit = G.time;
  if (b.hp <= 0) return;
  const v = Math.max(1, Math.round(raw * rnd(0.9, 1.1) * (b.type === 'wall' ? 0.85 : b.type === 'core' ? 0.6 : 1)));
  b.hp -= v; b.hurtT = 0.2;
  if (b.type !== 'core' && rs('alarm') && b.uid) bldAlert(b);
  if (b.type === 'core') { G.coreHitT = G.time; if (!G.coreWarnT || G.time - G.coreWarnT > 8) { G.coreWarnT = G.time; log('⚠ 主城正在受到攻擊！', 'warn'); Audio_.play('enemy_hit2', 0.6); } }
  if (b.hp <= 0 && b.type !== 'core') destroyBuilding(b, true);
}
function destroyBuilding(b, byEnemy) {
  G.buildings.splice(G.buildings.indexOf(b), 1);
  G.grid[b.gy * GN + b.gx] = 0; bVer++; buildDirty = true;
  if (G.workers) for (const w of G.workers) if (w.home === b.uid) { w.dead = true; dropCarry(w); }
  if (byEnemy) { log(`${BUILD[b.type].name} 被摧毀了！`, 'warn'); Audio_.play('stone', 0.5); }
  if (selBld === b) closeWin('bld');
}

// ---------- 魔物 AI ----------
function updateEnemy(e, dt) {
  e.animT += dt; e.hurtT = Math.max(0, e.hurtT - dt);
  if (e.hp <= 0) { e.dieT += dt; return; }
  traitHook(e, 'tick', dt);
  if (e.poisonT > 0) {
    e.poisonT -= dt; e.pt = (e.pt || 0) + dt;
    if (e.pt >= 1) { e.pt = 0; const v = Math.max(1, Math.round(Math.min(e.maxhp * (e.d.boss ? 0.005 : 0.03), 400))); e.hp -= v; G.floats.push({ x: e.x, y: e.y - 40 * e.d.sc, t: 0, text: String(v), color: '#90ff70', small: true }); if (e.hp <= 0) { killEnemy(e); return; } }
  }
  if (e.retreat) { retreatStep(e, dt); return; }   // 撤退優先（v0.2.14.0：不會動、暈眩中的魔物原本不會撤退，夜晚卡住）
  if (e.stun > 0) { e.stun -= dt; e.anim = 'idle'; return; }
  if (e.kb) { e.kb.t -= dt; moveEntity(e, e.kb.x * dt / 0.18, e.kb.y * dt / 0.18, e.d.ghost, e.d.ghost); if (e.kb.t <= 0) e.kb = null; return; }
  if (e.d.still) { e.anim = 'idle'; return; }
  e.atkCd -= dt;
  const p = G.player, alive = p.dead <= 0;
  const range = e.d.r || (e.r + 26);
  let tgt = null;
  if (e.leap) { leapStep(e, dt); return; }
  if (e.night) {
    if (e.d.boss) bossStuckCheck(e, dt);
    if (e.d.tr && e.d.tr.heal) healerTick(e, dt);
    if (e.d.tr && e.d.tr.steal && e.loot) { thiefFlee(e, dt); return; }
    tgt = nightTarget(e);
    e.target = tgt;
  } else {
    if (e.hostile) {
      const h = isHero(e.target) && heroAlive(e.target) ? e.target : nearestHero(e, 600);
      const dp = h ? dist(e, h) : 1e9;
      if (h && dp < (e.d.aggro || e.guard ? 260 : 420) && Math.hypot(e.x - e.hx, e.y - e.hy) < (e.leash || 650)) tgt = h;
      else if (!e.d.aggro && !e.guard && dp > 600) e.hostile = false;
      else if (e.guard) e.hostile = false;
    }
    if (!tgt && e.wTgt && !e.wTgt.dead && !e.wTgt.inside && dist(e, e.wTgt) < 260) tgt = e.wTgt; else e.wTgt = null;
    if (!tgt) { // 閒晃
      const wr = e.guard ? 60 : e.pack ? 80 : 160;
      if (!e.wander || e.wander.t <= 0) e.wander = { x: e.hx + rnd(-wr, wr), y: e.hy + rnd(-wr, wr), t: rnd(2, 5), idle: Math.random() < 0.4 };
      e.wander.t -= dt;
      if (!e.wander.idle && Math.hypot(e.wander.x - e.x, e.wander.y - e.y) > 8) {
        const a = Math.atan2(e.wander.y - e.y, e.wander.x - e.x);
        moveEntity(e, Math.cos(a) * e.d.spd * 0.5 * dt, Math.sin(a) * e.d.spd * 0.5 * dt, e.d.ghost, e.d.ghost); e.flip = Math.cos(a) > 0; e.anim = 'walk';
      } else e.anim = 'idle';
      if ((e.d.aggro || e.guard) && nearestHero(e, e.guard ? 220 : 200)) e.hostile = true;
      if (e.d.aggro || e.guard) { const w = nearestWorker(e, 160); if (w) { e.wTgt = w; e.hostile = true; } }
      return;
    }
  }
  const isB = !isHero(tgt) && !tgt.isWorker;
  const d = isB ? Math.max(0, dist(e, tgt) - 22) : dist(e, tgt);
  if (d <= range) {
    e.flip = tgt.x > e.x; e.rush = false;
    if (e.night && e.d.tr && e.d.tr.steal && (tgt === G.core || tgt.type === 'storage')) { thiefSteal(e); return; }
    if (e.atkCd <= 0) {
      e.lastAtkT = G.time;
      e.atkCd = e.d.boss ? 1.4 : 1.6; e.anim = 'atk'; e.animT = 0;
      const dmg = e.atk * traitAtkMul(e, tgt); traitHook(e, 'attack', tgt, dmg);
      if (SFX['m_' + e.id + '_attack'] && Math.random() < 0.5) Audio_.play('m_' + e.id + '_attack', 0.35);
      if (e.d.r && !tgt.isWorker) G.proj.push({ kind: e.id === 'marionette' ? 'magic' : 'arrow', from: 'enemy', x: e.x, y: e.y - 30, tgt, spd: 420, dmg: () => dmg });
      else if (e.d.r) later(0.3, () => { if (e.hp > 0) hurtWorker(tgt, dmg); });
      else later(0.25, () => { if (e.hp <= 0) return; if (tgt.isWorker) { if (dist(e, tgt) < range + 20) hurtWorker(tgt, dmg); } else if (isHero(tgt)) { if (heroAlive(tgt) && dist(e, tgt) < range + 20) hurtUnit(tgt, dmg); } else { hurtBuilding(tgt, dmg); if (rs('thorns') && (tgt.type === 'palisade' || tgt.type === 'wall')) hitEnemy(e, { v: Math.round(dmg * rs('thorns')), crit: true }, 'thorns'); } });
      if (e.d.boss && Math.random() < 0.25) bossAoe(e);
    } else if (e.anim === 'atk' && e.animT > 0.8) e.anim = 'idle';
    return;
  }
  // 朝目標移動（走向主城時沿地形找路）
  let a = Math.atan2(tgt.y - e.y, tgt.x - e.x);
  if (!e.d.ghost) {
    const smart = e.night && (e.d.ai === 'thief');   // 干擾類：會找缺口繞路
    if (smart && tgt.type === 'storage') { const pa = pathAngle(e, tgt.x, tgt.y, 's:' + tgt.uid, true); if (pa !== null) a = pa; }
    else if (tgt === G.core) { const fa = smart ? flowAngleB(e.x, e.y) : flowAngle(e.x, e.y); if (fa !== null) a = fa; }
    else if (e.night && e.d.ai === 'hunter' && isHero(tgt)) { const pa = pathAngle(e, tgt.x, tgt.y, 'h:' + (tgt.heroId || tgt.uid || 'p'), true); if (pa !== null) a = pa; }   // 追獵：找缺口繞過去
    else if (!passable(e.x + Math.cos(a) * 24, e.y + Math.sin(a) * 24)) { const fa = flowAngle(e.x, e.y); if (fa !== null) a = fa; }
  }
  if (e.rush && Math.hypot(e.x - CX, e.y - CY) < CFG.BUILD_RADIUS) e.rush = false;
  if (e.rush && (e.puffT = (e.puffT || 0) - dt) <= 0) { e.puffT = 0.07; (G.puffs || (G.puffs = [])).push({ x: e.x - Math.cos(a) * 12 * e.d.sc + rnd(-5, 5), y: e.y + rnd(-3, 3), t: 0, s: rnd(0.8, 1.3) * Math.min(1.6, e.d.sc) }); }
  const spd = e.d.spd * (e.spdMul || 1) * (e.slow > 0 ? 0.5 : 1) * (e.rush ? (e.d.boss ? CFG.RUSH_BOSS : CFG.RUSH) : 1);
  e.slow = Math.max(0, e.slow - dt);
  const hit = moveEntity(e, Math.cos(a) * spd * dt, Math.sin(a) * spd * dt, e.d.ghost, e.d.ghost);
  e.flip = Math.cos(a) > 0; if (e.anim !== 'atk' || e.animT > 0.8) e.anim = 'walk';
  if (hit > 0 && e.night) {
    const b = G.buildings.find(b => b.uid === hit);
    if (b && e.d.ai === 'hunter' && isHero(tgt)) { e.blockT = (e.blockT || 0) + dt; if (e.blockT > 2.5) { e.blockT = 0; e.target = b; e.lockB = b; e.lockT = G.time + 3; } }   // 追獵：被擋住 2.5 秒還過不去才拆
    else if (b) { e.target = b; e.lockB = b; e.lockT = G.time + 3; }
  } else if (e.blockT) e.blockT = Math.max(0, e.blockT - dt * 0.5);   // 撞到建築：先專心拆 3 秒（修正在角色與牆之間來回切換而卡住）
  else if (hit > 0 && !e.night) { e.wander = null; }
}
function nightTarget(e) {
  const ai = e.d.ai || 'main';
  if (e.lockB && G.time < e.lockT && e.lockB.hp > 0 && G.buildings.includes(e.lockB)) return e.lockB;
  e.lockB = null;
  if (ai === 'hunter') {   // 追獵：優先找血量比例最低的角色
    if (isHero(e.target) && heroAlive(e.target) && dist(e, e.target) < 700) return e.target;
    let best = null, bs = 1e9;
    for (const h of heroUnits()) { const d = dist(e, h); if (d > 1400) continue; const s = d * (0.5 + h.hp / h.maxhp); if (s < bs) { bs = s; best = h; } }
    if (best) return best;
    return G.core;
  }
  if (ai === 'thief') { let best = null, bd = 1e9; for (const b of G.buildings) if (b.type === 'storage' && b.done >= 1) { const d = dist(e, b); if (d < bd) { bd = d; best = b; } } return best || G.core; }   // 干擾：優先偷倉庫，沒有倉庫才偷主城
  // 主力、支援：只打擋在面前的角色，不特意追
  if (isHero(e.target) && heroAlive(e.target) && dist(e, e.target) < 160) return e.target;
  const near = nearestHero(e, 110); if (near) return near;
  if (e.target && !isHero(e.target) && e.target.hp > 0 && G.buildings.includes(e.target) && dist(e, e.target) < 120) return e.target;
  if (e.d.r) for (const b of G.buildings) if (b.type !== 'palisade' && b.type !== 'wall' && dist(b, e) < e.d.r) return b;   // 遠程魔物會攻擊射程內的建築
  return G.core;
}
// 干擾：碰到主城就偷走資源，然後逃到遠處徘徊；打倒會掉回來，夜晚結束就帶著逃走
const THIEF_RES = ['wood', 'stone', 'ore', 'iron', 'jelly'];
function thiefSteal(e) {
  const k = THIEF_RES.slice().sort((a, b) => (G.res[b] || 0) - (G.res[a] || 0))[0];
  const n = Math.min(G.res[k] || 0, Math.round(8 + G.day * 3));
  if (n > 0) { G.res[k] -= n; e.loot = { k, n }; G.floats.push({ x: e.x, y: e.y - 50, t: 0, text: `偷走 ${n} ${RES[k].name}！`, color: '#ffb040' }); log(`【${e.d.name}】從${e.target && e.target.type === 'storage' ? '倉庫' : '主城'}偷走了 ${n} ${RES[k].name}！打倒牠就能拿回來。`, 'warn'); Audio_.play('drop', 0.6); }
  else e.loot = { k, n: 0 };
  const q = randomReach(1430 * mapK(), 2470 * mapK()) || { x: e.x, y: e.y }; e.hx = q.x; e.hy = q.y; e.wander = null; e.rush = false;
}
function thiefFlee(e, dt) {
  let tx = e.hx, ty = e.hy;
  if (Math.hypot(tx - e.x, ty - e.y) < 30) { if (!e.wander || e.wander.t <= 0) e.wander = { x: e.hx + rnd(-160, 160), y: e.hy + rnd(-160, 160), t: rnd(2, 4) }; e.wander.t -= dt; tx = e.wander.x; ty = e.wander.y; }
  const a = Math.atan2(ty - e.y, tx - e.x);
  if (Math.hypot(tx - e.x, ty - e.y) > 8) { moveEntity(e, Math.cos(a) * e.d.spd * 1.1 * dt, Math.sin(a) * e.d.spd * 1.1 * dt, e.d.ghost, e.d.ghost); e.flip = Math.cos(a) > 0; e.anim = 'walk'; } else e.anim = 'idle';
}
// 支援：每 2.5 秒治療附近血量比例最低的魔物
function healerTick(e, dt) {
  e.healT = (e.healT || 0) - dt; if (e.healT > 0) return; e.healT = 2.5;
  let best = null, br = 0.95;
  for (const o of G.enemies) { if (o.hp <= 0 || !o.night || o === e || dist(o, e) > 220) continue; const r = o.hp / o.maxhp; if (r < br) { br = r; best = o; } }
  if (!best) return;
  const v = Math.round(best.maxhp * (best.d.boss ? 0.02 : 0.12));
  best.hp = Math.min(best.maxhp, best.hp + v);
  G.floats.push({ x: best.x, y: best.y - 50 * best.d.sc, t: 0, text: '+' + v, color: '#70ff90', small: true });
  addFx('h_levelup', best.x, best.y, 0.45); e.anim = 'atk'; e.animT = 0;
}
// 首領卡住（4 秒內沒有往主城前進）就往主城方向跳 3～4 格，落地造成範圍傷害
function bossStuckCheck(e, dt) {
  const f = FLOW[tileOf(e.y) * GN + tileOf(e.x)];
  if (e.bestF === undefined || f < e.bestF - 1) { e.bestF = f; e.stuckT = 0; return; }
  if (Math.hypot(e.x - CX, e.y - CY) < 90) return;
  e.stuckT = (e.stuckT || 0) + dt;
  if (e.stuckT < 4 || G.time < (e.leapCd || 0)) return;
  const dc = Math.hypot(CX - e.x, CY - e.y), ang = Math.atan2(CY - e.y, CX - e.x);
  let land = null;
  for (let r = Math.min(150, dc - 60); r >= 50; r -= 10) { const x = e.x + Math.cos(ang) * r, y = e.y + Math.sin(ang) * r; if (passable(x, y) && !G.grid[tileOf(y) * GN + tileOf(x)]) { land = { x, y }; break; } }
  e.stuckT = 0; e.leapCd = G.time + 6;
  if (!land) return;
  e.leap = { t: 0, dur: 0.7, x0: e.x, y0: e.y, x1: land.x, y1: land.y }; e.anim = 'walk';
  log(`首領【${e.d.name}】躍起！`, 'warn');
}
function leapStep(e, dt) {
  const L = e.leap; L.t += dt; const k = Math.min(1, L.t / L.dur);
  e.x = L.x0 + (L.x1 - L.x0) * k; e.y = L.y0 + (L.y1 - L.y0) * k; e.z = Math.sin(k * Math.PI) * 90; e.flip = L.x1 > L.x0;
  if (k < 1) return;
  e.leap = null; e.z = 0; e.bestF = undefined;
  addFx(e.id === 'ork_hero' ? 'firehit1' : 'thunderstorm', e.x, e.y, 1.2); Audio_.play('stone', 0.7);
  for (const h of heroUnits()) if (dist(e, h) < 120) hurtUnit(h, e.atk * 1.2);
  for (const b of [...G.buildings]) if (dist(e, b) < 120) hurtBuilding(b, e.atk * 1.0);
}
// 撤退：夜晚時間到、或首領倒下時，剩下的魔物往外跑並淡出消失
function startRetreat(why) {
  if (G.retreating) return; G.retreating = true; G.spawnQueue = [];
  let n = 0, lost = 0;
  for (const e of G.enemies) if (e.night && e.hp > 0) { e.retreat = { t: 0, a: Math.atan2(e.y - CY, e.x - CX) }; n++; if (e.loot && e.loot.n) { lost += e.loot.n; } }
  if (why === 'boss') { banner('首領倒下了！', n ? '魔物群潰逃了' : ''); log('首領倒下，剩下的魔物潰逃了！', 'sys'); }
  else if (n) { banner('魔物撤退了', G.waveK < CFG.WAVES - 1 ? '下一波即將來襲' : '天快亮了'); log(`這一波的時間到了，${n} 隻魔物撤退了。`, 'sys'); }
  if (lost) log('小偷帶著偷走的資源逃走了……', 'warn');
}
function retreatStep(e, dt) {
  const R = e.retreat; R.t += dt;
  const sp = e.d.spd * 1.6 * dt; e.x += Math.cos(R.a) * sp; e.y += Math.sin(R.a) * sp; e.flip = Math.cos(R.a) > 0; e.anim = 'walk';
  if (R.t > 2) { if (!R.puff) { R.puff = true; addFx('hit', e.x, e.y, 0.8); } e.gone = true; }
}
function bossAoe(e) {
  const p = G.player;
  addFx(e.id === 'ork_hero' ? 'firehit1' : 'thunderstorm', e.x, e.y, 1.3);
  later(0.4, () => {
    if (e.hp <= 0) return;
    if (dist(e, p) < 150) hurtPlayer(e.atk * 0.8);
    for (const m of G.mercs) if (m.dead <= 0 && dist(e, m) < 150) hurtMerc(m, e.atk * 0.8);
    for (const b of [...G.buildings]) if (dist(e, b) < 150) hurtBuilding(b, e.atk * 0.6);
  });
}
function separate() {
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) {
    const a = es[i]; if (a.hp <= 0) continue;
    for (let j = i + 1; j < es.length; j++) {
      const b = es[j]; if (b.hp <= 0) continue;
      const dx = b.x - a.x, dy = b.y - a.y, rr = (a.r + b.r) * 0.75;
      if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
      const d = Math.hypot(dx, dy) || 0.01; if (d >= rr) continue;
      const push = (rr - d) / 2, ux = dx / d, uy = dy / d;
      if (!a.d.still) moveEntity(a, -ux * push, -uy * push, a.d.ghost, a.d.ghost);
      if (!b.d.still) moveEntity(b, ux * push, uy * push, b.d.ghost, b.d.ghost);
    }
  }
}

// ---------- 建築 ----------
function updateBuilding(b, dt) {
  b.hurtT = Math.max(0, (b.hurtT || 0) - dt); b.animT = (b.animT || 0) + dt;
  const regen = rs('bldRegen'); if (regen && b.done >= 1 && b.hp < b.maxhp && !(b.hurtT > 0) && G.time - (b.lastHit || -99) > 5) b.hp = Math.min(b.maxhp, b.hp + b.maxhp * regen * dt);
  if (b.type === 'core') return;
  const def = BUILD[b.type];
  if (b.done < 1) { b.done = Math.min(1, b.done + dt / (def.time * G.player.buildMul / (1 + rs('buildSpd')))); b.hp = Math.max(b.hp, Math.round(b.maxhp * b.done)); if (b.done >= 1) { Audio_.play('build', 0.4); firstFactoryBonus(b); } return; }
  if (def.dmg) {
    b.cd = (b.cd || 0) - dt;
    if (b.cd <= 0) {
      const t = nearestEnemy(b, def.range * (1 + rs('towerRange')) * evMod('trange'), e => e.hostile || e.night);
      if (t) {
        b.cd = def.rate / (b.type === 'archer' ? 1 + rs('archRate') : 1); b.atkT = 0; b.flip = t.x < b.x;
        const dmg = def.dmg[b.lv - 1] * (1 + rs(b.type === 'archer' ? 'archDmg' : 'magDmg'));
        if (b.type === 'archer') { G.proj.push({ kind: 'arrow', from: 'tower', x: b.x, y: b.y - 50, tgt: t, spd: 650, dmg: () => ({ v: Math.round(dmg * rnd(0.9, 1.1)) }) }); Audio_.play('atk_bow', 0.25); }
        else G.proj.push({ kind: 'fire', from: 'tower', x: b.x, y: b.y - 60, tgt: t, spd: 450, aoe: def.aoe * (1 + rs('aoe')), slow: rs('frost') ? 2 : 0, dmg: () => ({ v: Math.round(dmg * rnd(0.9, 1.1)), magic: true }), fx: 'firehit', sfx: 'firehit' });
      }
    }
    b.atkT = (b.atkT || 0) + dt;
  }
  if (def.smelt && b.on !== false) {
    b.st = (b.st || 0) + dt;
    if (b.st >= def.smelt / (1 + (b.lv - 1) * 0.7) / (1 + rs('smelt'))) {
      b.st = 0;
      if (G.res.ore >= 2 && G.res.wood >= 1 && (G.res.iron || 0) < capOf('iron')) { G.res.ore -= 2; G.res.wood -= 1; addRes('iron', b.lv >= 3 ? 2 : 1, b.x, b.y - 55); b.burn = 1.5; }
    }
    b.burn = Math.max(0, (b.burn || 0) - dt);
  }

  if (def.heal) {
    b.ht = (b.ht || 0) + dt;
    if (b.ht >= 1) {
      b.ht = 0; const p = G.player, mul = 1 + (b.lv - 1) * 0.6;
      if (p.dead <= 0 && dist(p, b) < def.heal && p.hp < p.maxhp) { const h = Math.round(p.maxhp * 0.03 * mul); p.hp = Math.min(p.maxhp, p.hp + h); G.floats.push({ x: p.x, y: p.y - 80, t: 0, text: '+' + h, color: '#80ff90' }); }
      for (const o of G.buildings) if (o !== b && o.done >= 1 && o.hp < o.maxhp && dist(o, b) < def.heal) o.hp = Math.min(o.maxhp, o.hp + Math.max(2, o.maxhp * 0.012 * mul));
    }
  }
}
function bldMaxHp(type, lv) { const d = BUILD[type]; return Math.round(d.hp * Math.pow(d.hpMul || 1, lv - 1) * (type === 'palisade' || type === 'wall' ? 1 + rs('wallHp') : 1) * (1 + rs('bldHp'))); }
// 可用數量＝倉庫＋玩家身上帶的（v0.2.13.1：蓋建築、升級、研究等都能直接用身上的材料）
function haveRes(k) { const c = G.player && G.player.dead <= 0 && G.player.carry; return (G.res[k] || 0) + ((c && c[k]) || 0); }
function canAfford(cost) { for (const k in cost) if (haveRes(k) < cost[k]) return false; return true; }
function pay(cost) {   // 先扣倉庫，不夠的從身上扣
  for (const k in cost) {
    const fromRes = Math.min(cost[k], Math.max(0, G.res[k] || 0)); G.res[k] = (G.res[k] || 0) - fromRes;
    let rest = cost[k] - fromRes; const c = G.player.carry;
    if (rest > 0 && c && c[k]) { const t = Math.min(rest, c[k]); c[k] -= t; rest -= t; if (!c[k]) delete c[k]; }
    if (rest > 0) G.res[k] -= rest;
  }
}
function hasBuilding(t) { return G.buildings.some(b => b.type === t && b.done >= 1); }
function smithLv() { const s = G.buildings.find(b => b.type === 'smithy' && b.done >= 1); return s ? s.lv : 0; }

let buildSel = null, demolish = false;
function canPlace(type, gx, gy) {
  if (gx < 1 || gy < 1 || gx >= GN - 1 || gy >= GN - 1) return '超出地圖';
  if (G.grid[gy * GN + gx]) return '已有建築';
  if (solidTer(terAt(gx, gy))) return '地形無法建造';
  if (nodeAt(gx, gy)) return '有資源點';
  if ((G.portals || []).some(p => Math.abs(p.gx - gx) <= 1 && Math.abs(p.gy - gy) <= 1)) return '傳送門附近不能建造';
  const x = gx * T + T / 2, y = gy * T + T / 2;
  if (ECON.has(type)) { if (FLOW[gy * GN + gx] < 0) return '走不到的地方'; }
  else if (!inBuildArea(x, y)) return '超出主城範圍';
  for (const e of G.enemies) if (e.hp > 0 && Math.abs(e.x - x) < T / 2 + 6 && Math.abs(e.y - y) < T / 2 + 6) return '有魔物';
  const def = BUILD[type];
  if (def.unique && G.buildings.some(b => b.type === type)) return '只能蓋一座';
  if (bldCount(type) >= bldCap(type)) return '已達上限';
  if (def.req && !hasBuilding(def.req)) return '需要' + BUILD[def.req].name;
  if (!canAfford(def.cost)) return '資源不足';
  return null;
}
// ========================= 雇傭工（v0.2.10.0） =========================
// 伐木場／採石場／鐵礦場可以生產雇傭工：白天採集工廠附近（WORK.r）的資源，送到最近的主城或倉庫；晚上回工廠休息。
// 會被魔物攻擊（被打就逃回工廠），倒下要重新生產。工廠科技：搬運量、移動速度、雇傭工上限。
const WORK = { r: 400, cost: { zeny: 50 }, time: 8, hp: 90, spd: 70, carry: 10, capBase: 3, gatherEvery: 1.3, share: 2 };   // r：搜尋半徑（v0.2.13.1 240 → 400，約 10 格）；share：一個資源點最多幾隻一起採
const WORK_RES = { tree: '木材', rock: '石頭', ore: '鐵礦石' };
const WTECH = {
  carry: { name: '搬運量', desc: '每級 +5 負重', max: 3, cost: l => ({ zeny: 120 * l, wood: 15 * l }) },
  spd: { name: '移動速度', desc: '每級 +15%', max: 3, cost: l => ({ zeny: 120 * l, stone: 12 * l }) },
  cap: { name: '雇傭工上限', desc: '每座工廠每級 +1 名', max: 3, cost: l => ({ zeny: 200 * l, wood: 20 * l, stone: 20 * l }) },
  range: { name: '搜尋範圍', desc: '每級 +2 格', max: 3, cost: l => ({ zeny: 150 * l, wood: 10 * l, stone: 10 * l }) },
  reach: { name: '採集模式', desc: 'Lv1 解鎖擴張（範圍 ×2）、Lv2 解鎖遠征（×3）', max: 2, cost: l => ({ zeny: 250 * l, wood: 25 * l, stone: 25 * l }) },
};
// 採集模式（v0.2.15.0）：每座工廠各自切換，開啟後持續到隔天黎明（勾「每天持續開啟」就不會恢復）。範圍外沒有防禦塔保護，是風險與收益的取捨
const WMODE = { 1: { name: '標準', mul: 1 }, 2: { name: '擴張', mul: 2 }, 3: { name: '遠征', mul: 3 } };
const WORK_SEE = 210;   // 雇傭工發現主動攻擊的魔物、會撤退的距離
const WTECH_TIME = [30, 50, 80];   // 第 1～3 級要花的秒數（同一種工廠一次研究一項）
// 工廠科技存在 G.wtc[工廠種類]，同種工廠全部共用；研究中的存在 G.wtr[工廠種類] = { k, t, dur }
function wtech(b, k) {   // v0.2.18.0：工廠科技併入研究所（經濟線）
  const w = BUILD[b.type] && BUILD[b.type].work;
  if (k === 'carry' || k === 'spd') return rsLv('logi');
  if (k === 'cap') return rsLv('wtrain') + rsLv('hands');
  if (k === 'range') return rsLv({ tree: 'rtree', rock: 'rrock', ore: 'rore' }[w]);
  if (k === 'reach') return rsLv('reach2') + rsLv('reach3');
  return 0;
}
function workR(b, base) { return (WORK.r + wtech(b, 'range') * 80) * (base ? 1 : WMODE[b.wm || 1].mul); }
function dangerFoe(e) { return e.hp > 0 && !e.retreat && (e.night || e.guard || e.d.aggro || e.hostile); }   // 會主動攻擊的魔物
function nodesInWork(type, x, y, r) { const w = BUILD[type].work; return G.nodes.filter(n => n.type === w && !n.hard && !n.dying && !nodeSealed(n) && Math.hypot(n.x - x, n.y - y) < r).length; }
function startWtech(b, k) {
  const T_ = WTECH[k], lv = wtech(b, k); if (lv >= T_.max) return;
  G.wtr = G.wtr || {}; if (G.wtr[b.type]) return log('同一種工廠一次只能研究一項。', 'warn');
  const c = T_.cost(lv + 1); if (!canAfford(c)) return log('資源不足。', 'warn');
  pay(c); G.wtr[b.type] = { k, t: 0, dur: WTECH_TIME[lv] }; Audio_.play('build', 0.5);
  log(`${BUILD[b.type].name}：開始研究 ${T_.name} Lv${lv + 1}（${WTECH_TIME[lv]} 秒，所有${BUILD[b.type].name}共用）。`, 'sys');
}
function cancelWtech(type) {
  const r = G.wtr && G.wtr[type]; if (!r) return;
  const c = WTECH[r.k].cost(((G.wtc && G.wtc[type] && G.wtc[type][r.k]) || 0) + 1);
  for (const k in c) addRes(k, Math.floor(c[k] / 2)); delete G.wtr[type]; log('取消工廠科技研究，退回一半材料。', 'sys');
}
function updateWtech(dt) {
  for (const type in G.wtr || {}) {
    const r = G.wtr[type]; if (!G.buildings.some(b => b.type === type && b.done >= 1)) continue;   // 沒有完工的工廠就暫停
    r.t += dt;
    if (r.t >= r.dur) {
      delete G.wtr[type]; G.wtc = G.wtc || {}; const tc = G.wtc[type] = G.wtc[type] || {}; tc[r.k] = (tc[r.k] || 0) + 1;
      Audio_.play('refine_ok', 0.5); log(`${BUILD[type].name}：${WTECH[r.k].name} 提升到 Lv${tc[r.k]}（所有${BUILD[type].name}都生效）。`, 'sys');
      const b0 = G.buildings.find(b => b.type === type); if (b0) G.floats.push({ x: b0.x, y: b0.y - 50, t: 0, text: `${WTECH[r.k].name} Lv${tc[r.k]}！`, color: '#ffe0a0', small: true });
      if (selBld && selBld.type === type) renderBld();
    }
  }
}
// 每一局，三種工廠各自的第一棟蓋好時免費附送雇傭工（v0.2.18.1；之後會併進傭兵團科技，到時改成讀科技等級）
function firstWorkerBonus() { return 1; }
function firstFactoryBonus(b) {
  if (!BUILD[b.type] || !BUILD[b.type].work) return;
  G.firstW = G.firstW || {}; if (G.firstW[b.type]) return; G.firstW[b.type] = true;
  const n = Math.min(firstWorkerBonus(), workerCap(b)); for (let i = 0; i < n; i++) spawnWorker(b);
  if (n) { Audio_.play('worker', 0.45); G.floats.push({ x: b.x, y: b.y - 50, t: 0, text: `雇傭工報到！（第一座${BUILD[b.type].name}附送）`, color: '#ffe0a0', small: true }); log(`第一座${BUILD[b.type].name}蓋好了，附送 ${n} 名雇傭工。`, 'sys'); }
}
function workerCap(b) { return WORK.capBase + wtech(b, 'cap'); }
function workersOf(b) { return (G.workers || []).filter(w => w.home === b.uid); }
// 雇傭工外觀：螞蟻（伐木場＝迪尼羅、採石場＝安卓斯、鐵礦場＝比爾）；頭上顯示目前在做什麼
const WORK_ANT = { tree: 'deniro', rock: 'andre', ore: 'piere' };
const WORK_RK = { tree: 'wood', rock: 'stone', ore: 'ore' };
const WST = {   // 狀態：文字、顏色
  go: ['前往', '#d8f0ff'], gather: ['採集中', '#b8ffa0'], haul: ['搬運', '#a8e8ff'], home: ['回家休息', '#c8c0ff'],
  flee: ['逃跑！', '#ff8070'], idle: ['範圍內沒資源', '#c0c0c0'], full: ['倉庫已滿', '#ffb070'],
};
function spawnWorker(b) {
  if (!G.workers) G.workers = [];
  const w = { isWorker: true, uid: uidSeq++, home: b.uid, ant: WORK_ANT[BUILD[b.type].work] || 'andre', x: b.x + rnd(-20, 20), y: b.y + 24, hp: Math.round(WORK.hp * (1 + rs('whp'))), maxhp: Math.round(WORK.hp * (1 + rs('whp'))), carry: {}, cap: WORK.carry + wtech(b, 'carry') * 5, spd: WORK.spd * (1 + wtech(b, 'spd') * 0.15), flip: false, anim: 'idle', animT: 0, gt: 0, st: 'idle', S: { luk: 0, str: 1 }, gatherAmt: 1, r: 12 };
  G.workers.push(w); return w;
}
function updateWorkers(dt) {
  updateWtech(dt);
  for (const b of G.buildings) {   // 生產中
    if (!BUILD[b.type] || !BUILD[b.type].work || b.done < 1 || !b.wq) continue;
    b.wt = (b.wt || 0) + dt;
    if (b.wt >= WORK.time) { b.wt = 0; b.wq--; spawnWorker(b); Audio_.play('worker', 0.45); G.floats.push({ x: b.x, y: b.y - 50, t: 0, text: '雇傭工報到！', color: '#ffe0a0', small: true }); if (selBld === b) renderBld(); }
  }
  if (!G.workers || !G.workers.length) return;
  const day = G.phase === 'day';
  for (const w of G.workers) {
    const home = G.buildings.find(b => b.uid === w.home);
    if (!home) { w.dead = true; continue; }
    w.animT += dt; w.hurtT = Math.max(0, (w.hurtT || 0) - dt); w.cap = WORK.carry + wtech(home, 'carry') * 5; w.spd = WORK.spd * (1 + wtech(home, 'spd') * 0.15);
    const move = (tx, ty, sp) => { const d = Math.hypot(tx - w.x, ty - w.y); if (d < 6) return true; let a = Math.atan2(ty - w.y, tx - w.x); if (d > 45) { const pa = pathAngle(w, tx, ty, 'w:' + (tileOf(ty) * GN + tileOf(tx)), false); if (pa !== null) a = pa; } moveEntity(w, Math.cos(a) * Math.min(d, sp * dt), Math.sin(a) * Math.min(d, sp * dt), true); w.flip = Math.cos(a) > 0; w.anim = 'walk'; return false; };   // flip：魔物圖規則（true＝朝右）
    w.anim = 'idle';
    const rushing = (w.flee > 0 || !day) && dist(w, home) > 160;   // 黃昏、晚上或逃跑時離工廠遠：像夜晚魔物一樣趕路
    if (rushing && (w.puffT = (w.puffT || 0) - dt) <= 0) { w.puffT = 0.09; (G.puffs || (G.puffs = [])).push({ x: w.x + rnd(-5, 5), y: w.y + rnd(-3, 3), t: 0, s: 0.8 }); }
    if (w.flee > 0) { w.st = 'flee'; w.flee -= dt; if (move(home.x, home.y + 24, w.spd * (rushing ? CFG.RUSH : 1.4) * (1 + (rs('whp') ? 0.3 : 0)))) w.flee = 0; continue; }
    if (!day) { w.st = 'home'; w.node = null; w.inside = move(home.x, home.y + 10, w.spd * (rushing ? CFG.RUSH : 1)); continue; }   // 黃昏開始就收工回工廠（遠的會衝刺）
    if ((w.seeT = (w.seeT || 0) - dt) <= 0) {   // 每 0.3 秒看一下附近有沒有會主動攻擊的魔物：有就撤退，那個資源點 25 秒內不去
      w.seeT = 0.3;
      const foe = G.enemies.find(e => dangerFoe(e) && Math.abs(e.x - w.x) < WORK_SEE && Math.abs(e.y - w.y) < WORK_SEE && dist(e, w) < WORK_SEE);
      if (foe && dist(w, home) > 120) {
        if (w.node) w.node.dangerT = G.time + 25; for (const n of G.nodes) if (dist(n, foe) < WORK_SEE) n.dangerT = G.time + 25;
        w.node = null; w.flee = 5; G.floats.push({ x: w.x, y: w.y - 60, t: 0, text: '發現敵人！撤退', color: '#ffb070', small: true }); continue;
      }
    }
    w.inside = false;
    const rk = WORK_RK[BUILD[home.type].work], full = carryW(w) >= w.cap || carryRoom(w, rk) < 1;   // 鐵礦石重 3：剩不到 3 點就算滿
    if (full || (w.back && carryW(w) > 0)) {   // 送去最近的主城或倉庫
      w.st = 'haul'; w.back = true; const dp = nearestDepot(w);
      if (dp && move(dp.x, dp.y + 24, w.spd)) { deposit(w); w.back = carryW(w) > 0; if (w.back) w.anim = 'idle'; }
      continue;
    }
    if (resFull(rk)) {   // 這種資源已達上限：身上有的先送去，沒有就在工廠旁等
      w.node = null;
      if (carryW(w) > 0) { w.back = true; continue; }
      w.st = 'full'; move(home.x + 22, home.y + 30, w.spd); continue;
    }
    if (w.node && (w.node.dying || w.node.hp <= 0 || !G.nodes.includes(w.node) || nodeSealed(w.node))) w.node = null;
    if (!w.node) {
      const taken = new Map(); for (const o of G.workers) if (o !== w && o.node) taken.set(o.node, (taken.get(o.node) || 0) + 1);
      w.node = nearestNode(home, workR(home), n => n.type === BUILD[home.type].work && !n.hard && (taken.get(n) || 0) < WORK.share && !(n.dangerT > G.time));
      if (!w.node) { if (carryW(w) > 0) w.back = true; else { w.st = 'idle'; move(home.x - 22, home.y + 30, w.spd); } continue; }
    }
    const n = w.node;
    if (dist(w, n) > 34) { w.st = 'go'; move(n.x + (w.x < n.x ? -24 : 24), n.y + 6, w.spd); continue; }
    w.st = 'gather'; w.flip = n.x > w.x; w.gt += dt;
    if (w.gt >= WORK.gatherEvery / (1 + rs('prod'))) { w.gt = 0; w.anim = 'atk'; w.animT = 0; gather(n, w); if (n.type === 'tree') { n.hurtT = 0.3; if (n.hp <= 0 && !n.dying) n.dying = 0.0001; } }
    else if (w.gt < 0.5) w.anim = 'atk';
  }
  if (G.workers.some(w => w.dead)) G.workers = G.workers.filter(w => !w.dead);
}
function hurtWorker(w, raw) {
  if (w.dead || w.inside) return;
  w.hp -= Math.max(1, Math.round(raw)); w.hurtT = 0.25; w.flee = 5; if (w.node) w.node.dangerT = G.time + 25; w.node = null;
  workerAlert(w);
  if (w.hp <= 0) { w.dead = true; dropCarry(w); log('一名雇傭工倒下了……回工廠可以重新生產。', 'warn'); }
}
// 雇傭工受到攻擊：畫面（位置閃紅圈、畫面外有箭頭）與小地圖警示，訊息欄提示
function workerAlert(w) {
  G.walerts = G.walerts || [];
  const a = G.walerts.find(q => q.w === w); if (a) { a.t = G.time; return; }
  G.walerts.push({ w, x: w.x, y: w.y, t: G.time });
  if (!G.walertLog || G.time - G.walertLog > 4) {
    G.walertLog = G.time; const home = G.buildings.find(b => b.uid === w.home);
    log(`⚠ ${home ? BUILD[home.type].name : ''}的雇傭工遭到攻擊！（小地圖上閃紅圈的位置）`, 'warn'); Audio_.play('enemy_hit2', 0.5);
  }
}
function bldAlert(b) {   // 研究「警報鐘」：建築被攻擊時警示
  G.walerts = G.walerts || [];
  const a = G.walerts.find(q => q.w === b); if (a) { a.t = G.time; return; }
  G.walerts.push({ w: b, x: b.x, y: b.y, t: G.time, label: '建築遇襲' });
  if (!G.balertLog || G.time - G.balertLog > 5) { G.balertLog = G.time; log(`⚠ ${BUILD[b.type].name}遭到攻擊！`, 'warn'); }
}
function liveAlerts() {
  if (!G.walerts) return [];
  G.walerts = G.walerts.filter(q => G.time - q.t < 5);
  for (const q of G.walerts) if (!q.w.dead && !q.w.inside && (!q.w.uid || !BUILD[q.w.type] || G.buildings.includes(q.w))) { q.x = q.w.x; q.y = q.w.y; }
  return G.walerts;
}
function drawWorkerAlerts() {   // 在世界座標：位置上的紅圈
  if (G.coreHitT !== undefined && G.time - G.coreHitT < 1.5) { const k = (G.time * 1.6) % 1; groundCircle(G.core.x, G.core.y, 50 + k * 70, null, `rgba(255,40,40,${0.9 * (1 - k)})`, 4); }
  for (const q of liveAlerts()) { const k = (G.time * 2) % 1; groundCircle(q.x, q.y, 20 + k * 40, null, `rgba(255,60,40,${0.9 * (1 - k)})`, 3); }
}
function drawCoreAlert() {   // 主城被攻擊：畫面外時邊緣出現紅色警示箭頭
  if (G.coreHitT === undefined || G.time - G.coreHitT > 3) return;
  const { x: sx, y: sy } = toScreen(G.core.x, G.core.y); if (sx > 0 && sx < VW && sy > 0 && sy < VH) return;
  const a = Math.atan2(sy - VH / 2, sx - VW / 2), ex = clamp(VW / 2 + Math.cos(a) * VW, 60, VW - 60), ey = clamp(VH / 2 + Math.sin(a) * VH, 60, VH - 60);
  ctx.save(); ctx.translate(ex, ey); ctx.globalAlpha = 0.6 + Math.sin(G.time * 10) * 0.4;
  ctx.save(); ctx.rotate(a); ctx.fillStyle = '#ff2020'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(-10, -17); ctx.lineTo(-4, 0); ctx.lineTo(-10, 17); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.fillStyle = '#ff9090'; ctx.strokeText('主城遇襲', -Math.cos(a) * 34, -Math.sin(a) * 26 + 4); ctx.fillText('主城遇襲', -Math.cos(a) * 34, -Math.sin(a) * 26 + 4);
  ctx.restore();
}
function drawWorkerAlertArrows() {   // 螢幕座標：畫面外的警示箭頭
  drawCoreAlert();
  const pulse = 0.6 + Math.sin(G.time * 8) * 0.4;
  for (const q of liveAlerts()) {
    const { x: sx, y: sy } = toScreen(q.x, q.y);
    if (sx > 0 && sx < VW && sy > 0 && sy < VH) continue;
    const a = Math.atan2(sy - VH / 2, sx - VW / 2), ex = clamp(VW / 2 + Math.cos(a) * VW, 50, VW - 50), ey = clamp(VH / 2 + Math.sin(a) * VH, 50, VH - 50);
    ctx.save(); ctx.translate(ex, ey); ctx.globalAlpha = pulse;
    ctx.save(); ctx.rotate(a); ctx.fillStyle = '#ffa030'; ctx.strokeStyle = '#401800'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-8, -13); ctx.lineTo(-3, 0); ctx.lineTo(-8, 13); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.fillStyle = '#ffd080';
    const lb = q.label || '雇傭工遇襲'; ctx.strokeText(lb, -Math.cos(a) * 30, -Math.sin(a) * 22 + 4); ctx.fillText(lb, -Math.cos(a) * 30, -Math.sin(a) * 22 + 4);
    ctx.restore();
  }
}
function nearestWorker(e, r) { let best = null, bd = r; for (const w of G.workers || []) { if (w.dead || w.inside) continue; const d = dist(e, w); if (d < bd) { bd = d; best = w; } } return best; }
function drawWorker(w) {
  if (w.inside) return;
  shadow(w.x, w.y, 0.8);
  const anim = w.hurtT > 0 ? 'hurt' : w.anim, tt = anim === 'walk' ? G.time + w.uid * 0.37 : anim === 'atk' ? w.animT : G.time + w.uid * 0.37;
  drawSprite('mon/' + (w.ant || 'andre'), anim, tt, w.x, w.y, { flip: !!w.flip, scale: 0.9, speed: anim === 'atk' ? 1.6 : 1 });
  if (w.hp < w.maxhp) bar(w.x, w.y + 6, 26, w.hp / w.maxhp, '#a0e070');
  // 頭上的狀態標籤：資源圖示＋文字
  const st = WST[w.st] || WST.idle, c = Object.keys(w.carry).find(k => w.carry[k] > 0);
  const ik = w.st === 'haul' ? c : (w.st === 'go' || w.st === 'gather' || w.st === 'full') ? WORK_RK[(BUILD[(G.buildings.find(b => b.uid === w.home) || {}).type] || {}).work] : null;
  const im = ik && RES[ik] ? iconImg(RES[ik].icon) : null, hasIm = im && im.complete && im.naturalWidth;
  ctx.save(); ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(st[0]).width, bw = tw + (hasIm ? 16 : 0) + 8, bx = Math.round(w.x - bw / 2), by = Math.round(w.y - 52);
  ctx.fillStyle = 'rgba(12,16,26,.72)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, by - 7, bw, 14, 4); else ctx.rect(bx, by - 7, bw, 14); ctx.fill();
  if (hasIm) ctx.drawImage(im, bx + 3, by - 6, 12, 12);
  ctx.fillStyle = st[1]; ctx.fillText(st[0], bx + 4 + (hasIm ? 14 : 0), by + 0.5);
  if (w.st === 'gather') { ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(bx + 2, by + 5, bw - 4, 2); ctx.fillStyle = '#b8ffa0'; ctx.fillRect(bx + 2, by + 5, (bw - 4) * clamp(w.gt / WORK.gatherEvery, 0, 1), 2); }
  ctx.restore();
}
function workerSummary(b) {
  const cnt = {}; for (const w of workersOf(b)) cnt[w.st] = (cnt[w.st] || 0) + 1;
  const L = Object.keys(WST).filter(k => cnt[k]).map(k => `<span style="color:${WST[k][1] === '#c0c0c0' ? '#888' : ''}">${WST[k][0]} ${cnt[k]}</span>`);
  return L.length ? L.join('・') : '還沒有雇傭工';
}
function workerPanel(b) {
  const L = workersOf(b), cap = workerCap(b), r = workR(b), nn = nodesInWork(b.type, b.x, b.y, r), nm = BUILD[b.type].name, wm = b.wm || 1;
  let h = `<div class="small">雇傭工 <b>${L.length}</b> / ${cap}・採集範圍內的${WORK_RES[BUILD[b.type].work]}，送到最近的主城或倉庫</div>`;
  h += `<div class="small">搜尋範圍 <b>${Math.round(r / T)}</b> 格${wm > 1 ? `（${WMODE[wm].name}，平常 ${Math.round(workR(b, true) / T)} 格）` : ''}・範圍內有 <b class="${nn ? '' : 'no'}">${nn}</b> 個${NODE_TYPES[BUILD[b.type].work].name}${nn ? '' : '（雇傭工會沒事做）'}</div>`;
  h += `<div class="small">目前：<span id="w-sum">${workerSummary(b)}</span></div>`;
  if (b.wq) h += `<div class="small">生產中（排隊 ${b.wq} 名）</div><div class="bar time" id="wq-bar"><i style="width:${(b.wt || 0) / WORK.time * 100}%"></i><span>${Math.ceil(WORK.time - (b.wt || 0))} 秒</span></div>`;
  h += `<div class="row"><button class="btn" data-bact="hire" data-lock="0" ${b.done < 1 || L.length + (b.wq || 0) >= cap || (b.wq || 0) >= RS_QMAX || !canAfford(WORK.cost) ? 'disabled' : ''}>生產雇傭工</button> ${costHTML(WORK.cost)}<span class="wq-slots">${[0, 1, 2].map(i => `<i class="${i < (b.wq || 0) ? 'on' : ''}"></i>`).join('')}</span></div>`;
  { const rl = wtech(b, 'reach'), m = b.wm || 1;
    h += `<div class="small" style="margin-top:4px"><b>採集模式</b> <span class="dim">（這座工廠；範圍外沒有防禦塔保護）</span></div><div class="row">` + [1, 2, 3].map(k => `<button class="btn small ${m === k ? 'on' : ''}" data-bact="wm${k}" data-lock="${k > rl + 1 ? 1 : 0}" ${k > rl + 1 ? 'disabled title="要先在研究所研究擴張／遠征採集"' : ''}>${WMODE[k].name}${k > 1 ? ' ×' + k : ''}</button>`).join('') + `</div>`;
    h += `<div class="row small"><label><input type="checkbox" data-bact="wmkeep" ${b.wmKeep ? 'checked' : ''}> 每天持續開啟</label><span class="dim">${m > 1 ? (b.wmKeep ? '會一直維持' : '到明天黎明恢復標準') : ''}</span></div>`; }
  h += `<div class="small" style="margin-top:4px"><b>工坊科技</b> <span class="dim">（在研究所的經濟線研究）</span></div><div class="small">後勤 ${rsLv('logi')}/3・搜尋範圍 ${wtech(b, 'range')}/3・雇傭工上限 +${wtech(b, 'cap')}・採集模式 ${['未解鎖', '擴張', '擴張、遠征'][wtech(b, 'reach')]}</div><div class="row"><button class="btn small" data-open="research">開啟研究所（U）</button></div>`;
  return h;
}
// ========================= 藍圖與施工預定（v0.2.6.0） =========================
// 藍圖存在傭兵團（GUILD.blueprints，跨局共用），只記建築種類與相對位置，一律蓋 Lv1。
// 放下藍圖時每一格變成「施工預定」（G.plans），材料夠才依序開工（離基地近的先蓋），不夠就等。
let bpMode = null;   // null｜{ save: true, a: [gx, gy] }｜{ bp, rot }
const PLAN_DROP = ['已有建築', '只能蓋一座', '已達上限', '地形無法建造', '超出主城範圍', '走不到的地方', '超出地圖'];   // 這些原因會讓預定直接取消
function blueprints() { if (!GUILD) return []; if (!GUILD.blueprints) GUILD.blueprints = []; return GUILD.blueprints; }
function bpCells(bp, rot) {
  const cx = Math.floor((bp.w - 1) / 2), cy = Math.floor((bp.h - 1) / 2);
  return bp.items.map(it => { let x = it.dx - cx, y = it.dy - cy; for (let r = 0; r < (rot || 0); r++) [x, y] = [-y, x]; return { t: it.t, dx: x, dy: y }; });
}
function planAt(gx, gy) { return (G.plans || []).find(q => q.gx === gx && q.gy === gy); }
function planWhy(type, gx, gy) {   // 不看材料：能不能預定在這一格
  if (planAt(gx, gy)) return '已有預定';
  if (BUILD[type].unique && (G.plans || []).some(q => q.t === type)) return '只能蓋一座';
  const why = canPlace(type, gx, gy);
  return why === '資源不足' || (why && why.startsWith('需要')) ? null : why;
}
function bpSaveRect(a, b) {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  const L = G.buildings.filter(o => o.type !== 'core' && o.gx >= x0 && o.gx <= x1 && o.gy >= y0 && o.gy <= y1);
  if (!L.length) { log('框選範圍內沒有建築，沒有存成藍圖。', 'warn'); return; }
  const gx0 = Math.min(...L.map(o => o.gx)), gy0 = Math.min(...L.map(o => o.gy));
  const bps = blueprints(), n = bps.length + 1;
  const bp = { id: 'bp' + Date.now().toString(36), name: '藍圖 ' + n, w: Math.max(...L.map(o => o.gx)) - gx0 + 1, h: Math.max(...L.map(o => o.gy)) - gy0 + 1, items: L.map(o => ({ t: o.type, dx: o.gx - gx0, dy: o.gy - gy0 })) };
  bps.push(bp); saveGuild(); buildDirty = true;
  log(`存成藍圖【${bp.name}】：${L.length} 棟建築（只記位置，放置時一律蓋 Lv1）。`, 'sys'); Audio_.play('build', 0.5);
}
function bpPlaceAt(gx, gy) {
  const { bp, rot } = bpMode; if (!G.plans) G.plans = [];
  let ok = 0, skip = 0;
  for (const c of bpCells(bp, rot)) { const x = gx + c.dx, y = gy + c.dy; if (planWhy(c.t, x, y)) { skip++; continue; } G.plans.push({ t: c.t, gx: x, gy: y }); ok++; }
  G.plans.sort((p, q) => Math.hypot(p.gx * T - CX, p.gy * T - CY) - Math.hypot(q.gx * T - CX, q.gy * T - CY));
  buildDirty = true;
  if (ok) { log(`放下藍圖【${bp.name}】：${ok} 處施工預定${skip ? `（${skip} 處不能蓋，略過）` : ''}。材料夠就會自動開工。`, 'sys'); Audio_.play('build', 0.4); }
  else log('這裡不能放這張藍圖。', 'warn');
}
function updatePlans(dt) {
  if (!G.plans || !G.plans.length) return;
  G.planT = (G.planT || 0) - dt; if (G.planT > 0) return; G.planT = 0.25;
  for (let i = 0; i < G.plans.length; i++) {
    const q = G.plans[i], why = canPlace(q.t, q.gx, q.gy);
    if (!why) { G.plans.splice(i, 1); placeBuilding(q.t, q.gx, q.gy); buildDirty = true; return; }   // 一次開工一棟
    if (PLAN_DROP.includes(why)) { G.plans.splice(i--, 1); buildDirty = true; }
  }
}
function drawPlans() {
  for (const q of G.plans || []) {
    const x = q.gx * T + T / 2, y = q.gy * T + T / 2;
    groundRect(q.gx * T + 2, q.gy * T + 2, T - 4, T - 4, 'rgba(90,170,255,.16)', 'rgba(130,195,255,.75)', 1.5);
    if (R3D) anchorAt(x, y); ctx.globalAlpha = 0.3; drawBuilding({ type: q.t, x, y, gx: q.gx, gy: q.gy, lv: 1, done: 1, hp: 1, maxhp: 1, animT: 0, uid: 0 }); ctx.globalAlpha = 1;
  }
}
function drawBpGhost() {
  const gx = tileOf(mouse.wx), gy = tileOf(mouse.wy);
  if (bpMode.save) {
    const a = bpMode.a || [gx, gy], x0 = Math.min(a[0], gx), x1 = Math.max(a[0], gx), y0 = Math.min(a[1], gy), y1 = Math.max(a[1], gy);
    groundRect(x0 * T, y0 * T, (x1 - x0 + 1) * T, (y1 - y0 + 1) * T, 'rgba(255,230,120,.12)', 'rgba(255,230,120,.95)', 2);
    for (const o of G.buildings) if (o.type !== 'core' && o.gx >= x0 && o.gx <= x1 && o.gy >= y0 && o.gy <= y1) groundRect(o.gx * T + 3, o.gy * T + 3, T - 6, T - 6, 'rgba(255,230,120,.25)');
    return;
  }
  for (const c of bpCells(bpMode.bp, bpMode.rot)) {
    const tx = gx + c.dx, ty = gy + c.dy, x = tx * T + T / 2, y = ty * T + T / 2, why = planWhy(c.t, tx, ty);
    groundRect(tx * T, ty * T, T, T, why ? 'rgba(255,60,60,.3)' : 'rgba(80,255,120,.25)');
    if (R3D) anchorAt(x, y); ctx.globalAlpha = why ? 0.3 : 0.55; drawBuilding({ type: c.t, x, y, gx: tx, gy: ty, lv: 1, done: 1, hp: 1, maxhp: 1, animT: G.time, uid: 0 }); ctx.globalAlpha = 1;
  }
}
function bpAction(s) {
  const [a, id] = s.split(':'), bps = blueprints(), bp = bps.find(x => x.id === id);
  if (a === 'save') { bpMode = { save: true, a: null }; buildSel = null; demolish = false; log('框選存藍圖：在地圖上拖曳出一個範圍（右鍵 / Esc 取消）。', 'sys'); }
  else if (a === 'cancelplans') { const n = (G.plans || []).length; G.plans = []; if (n) log(`取消了 ${n} 處施工預定。`, 'sys'); }
  else if (!bp) return;
  else if (a === 'place') { bpMode = { bp, rot: 0 }; buildSel = null; demolish = false; }
  else if (a === 'rename') { const nm = prompt('藍圖名稱', bp.name); if (nm && nm.trim()) { bp.name = nm.trim().slice(0, 20); saveGuild(); } }
  else if (a === 'del') { if (!confirm(`刪除藍圖【${bp.name}】？`)) return; bps.splice(bps.indexOf(bp), 1); saveGuild(); if (bpMode && bpMode.bp === bp) bpMode = null; }
  buildDirty = true; renderBuild();
}
function bpBuildHTML() {
  const bps = blueprints(), np = (G.plans || []).length;
  let h = `<div class="bp-box"><div class="row"><b>藍圖</b><span class="small dim" style="flex:1">只記位置，一律蓋 Lv1</span><button class="btn small ${bpMode && bpMode.save ? 'on' : ''}" data-bp="save">框選存藍圖</button></div>`;
  h += bps.length ? bps.map(bp => `<div class="row bp-row ${bpMode && bpMode.bp === bp ? 'sel' : ''}"><span style="flex:1">${bp.name} <span class="small dim">${bp.items.length} 棟・${bp.w}×${bp.h}</span></span><button class="btn small" data-bp="place:${bp.id}">放置</button><button class="btn small" data-bp="rename:${bp.id}">改名</button><button class="btn small" data-bp="del:${bp.id}">刪除</button></div>`).join('') : '<div class="small dim">還沒有藍圖。按「框選存藍圖」，在地圖上拖曳框住已蓋好的建築。</div>';
  if (np) h += `<div class="row"><span class="small" style="flex:1">施工預定 <b>${np}</b> 處（材料夠就依序開工）</span><button class="btn small" data-bp="cancelplans">取消全部預定</button></div>`;
  return h + '</div>';
}
function placeBuilding(type, gx, gy) {
  const why = canPlace(type, gx, gy); if (why) return why;
  if (G.plans) { const q = planAt(gx, gy); if (q) G.plans.splice(G.plans.indexOf(q), 1); }
  const def = BUILD[type]; pay(def.cost);
  const b = { uid: uidSeq++, type, gx, gy, x: gx * T + T / 2, y: gy * T + T / 2, lv: 1, maxhp: def.hp, hp: 1, done: 0 };
  G.buildings.push(b); G.grid[gy * GN + gx] = b.uid; bVer++;
  Audio_.play('build', 0.4);
  if (def.unique) setBuildSel(null);
  buildDirty = true;
  return null;
}

// ---------- 投射物、區域 ----------
function updateProj(dt) {
  for (const pr of G.proj) {
    const t = pr.tgt;
    if (!t || (t.hp !== undefined && t.hp <= 0 && pr.from !== 'enemy') || (pr.node && t.dying)) { pr.dead = true; continue; }
    const ty = t.y - (pr.from === 'enemy' ? (isHero(t) ? 30 : 20) : pr.node ? 35 : 25 * (t.d ? t.d.sc : 1));
    const dx = t.x - pr.x, dy = ty - pr.y, d = Math.hypot(dx, dy);
    pr.ang = Math.atan2(dy, dx);
    if (d < pr.spd * dt + 6) {
      pr.dead = true;
      if (pr.node) { gather(t); continue; }
      if (pr.from === 'enemy') { if (isHero(t)) { if (heroAlive(t)) hurtUnit(t, pr.dmg()); } else hurtBuilding(t, pr.dmg()); continue; }
      if (pr.aoe) { for (const e of G.enemies) if (e.hp > 0 && dist(e, t) < pr.aoe + e.r) { hitEnemy(e, pr.dmg(), 'mag'); if (pr.slow) e.slow = Math.max(e.slow || 0, pr.slow); } }
      else hitEnemy(t, pr.dmg(), pr.kind, pr.sfx);
      if (pr.fx) addFx(pr.fx, t.x, t.y - 10, pr.aoe ? 0.9 : 0.55);
      if (pr.sfx && pr.aoe) Audio_.play(pr.sfx, 0.3);
      continue;
    }
    pr.x += dx / d * pr.spd * dt; pr.y += dy / d * pr.spd * dt;
  }
  G.proj = G.proj.filter(p => !p.dead);
}
function updateZones(dt) {
  for (const z of G.zones) {
    z.t += dt; z.tick -= dt;
    if (z.kind === 'firewall') {
      for (const e of G.enemies) {
        if (e.hp <= 0 || Math.hypot(e.x - z.x, e.y - z.y) > z.r + e.r) continue;
        if (z.tick <= 0) { hitEnemy(e, magDmg(0.6, true), 'mag'); knock(e, z, 22); }
      }
      if (z.tick <= 0) z.tick = 0.35;
    }
  }
  G.zones = G.zones.filter(z => z.t < z.dur);
}

// ========================= 角色名冊與傭兵 =========================
const GUARD_MAX = 3, GUARD_R = 620, GUARD_ROAM = 230, GUARD_HOLD = 300;   // 守衛：採集範圍、平時漫遊半徑（約 5～6 格）、遠程守衛戰鬥時不超出的範圍   // 留守的隊友：不會離開主城太遠，會清掉這個範圍內的資源
const HERO_KEY = 'ro_colony_heroes', MERC_MAX = 2, MERC_REVIVE = 20, MERC_TP_DIST = 520, MERC_TP_TIME = 3;
function newHeroId() { return 'h' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
function loadHeroes() { try { return JSON.parse(Store.get(HERO_KEY) || '[]'); } catch (e) { return []; } }
function saveHeroes(list) { try { if (!Store.acc) return false; Store.set(HERO_KEY, JSON.stringify(list)); return true; } catch (e) { return false; } }
const clone = o => JSON.parse(JSON.stringify(o));
// 把目前出征成員的等級、能力值、外觀寫回傭兵團成員資料（裝備在遠征中不會變動）
function registerHero(mode) {
  if (!G) return;
  const p = G.player, list = loadHeroes(), h = list.find(x => x.id === p.heroId); if (!h) return;
  Object.assign(h, { lv: p.lv, exp: p.exp, points: p.points, st: { ...p.st }, look: { ...p.look }, best: Math.max(h.best || 0, G.day - 1), won: h.won || G.won, savedAt: Date.now() });
  saveHeroes(list);
}
function heroUnits() { const a = []; if (G.player.dead <= 0) a.push(G.player); for (const m of G.mercs) if (m.dead <= 0) a.push(m); return a; }
function nearestHero(e, r) { let best = null, bd = r; for (const h of heroUnits()) { const d = dist(e, h); if (d < bd) { bd = d; best = h; } } return best; }
function isHero(t) { return !!t && (t === G.player || t.isMerc === true); }
function heroAlive(t) { if (!t) return false; if (t === G.player) return t.dead <= 0; return !!t.isMerc && t.dead <= 0 && G.mercs.includes(t); }
function hurtUnit(t, raw) { if (t === G.player) hurtPlayer(raw); else if (t.isMerc) hurtMerc(t, raw); }
function mercCost(h) { return 30 * h.lv; }
function mercPower(h) { return Math.min(1, (G.player.lv + 5) / h.lv); }
function applyMercStats(m) {
  const hpF = m.maxhp ? m.hp / m.maxhp : 1;
  calcUnit(m, m.equip, false);
  m.pow = mercPower(m);
  const tr = 1 + rs('merc');
  m.atk = Math.round(m.atk * m.pow * 0.8 * tr); m.matk = Math.round(m.matk * m.pow * 0.8 * tr);
  m.maxhp = Math.round(m.maxhp * m.pow * tr); m.def = Math.round(m.def * m.pow);
  m.hp = m.maxhp * hpF;
}
function refreshMercs() { if (G) for (const m of G.mercs) applyMercStats(m); }
function summonMerc(id, free, guard) {
  const h = loadHeroes().find(x => x.id === id); if (!h) return false;
  if (h.id === G.player.heroId) return false;
  if (G.mercs.some(m => m.heroId === id)) return false;
  if (guard ? G.mercs.filter(m => m.guard).length >= GUARD_MAX : G.mercs.filter(m => !m.guard).length >= MERC_MAX) { log(guard ? `最多 ${GUARD_MAX} 名守衛。` : `最多同時召喚 ${MERC_MAX} 名傭兵。`, 'warn'); return false; }
  if (!free) { if (G.res.zeny < mercCost(h)) { log('Zeny 不足。', 'warn'); return false; } G.res.zeny -= mercCost(h); }
  const p = G.player, a = rnd(0, Math.PI * 2);
  const m = { isMerc: true, heroId: h.id, name: h.name, job: h.job, sex: h.sex, lv: h.lv, st: { ...h.st }, equip: clone(h.equip), look: h.look || defaultLook(h.sex),
    x: p.x + Math.cos(a) * 50, y: p.y + Math.sin(a) * 40, r: 12, buffs: {}, cds: {}, hp: 1, maxhp: 0, sp: 0, dead: 0,
    flip: false, anim: 'idle', animT: 0, atkCd: 0.5, hurtT: 0, tgt: null, idx: G.mercs.length, guard: !!guard };
  if (guard) { const k = G.mercs.filter(o => o.guard).length, a2 = k * 2.1 + 0.6; m.x = G.core.x + Math.cos(a2) * 70; m.y = G.core.y + Math.sin(a2) * 45; m.gidx = k; }
  applyMercStats(m); m.hp = m.maxhp;
  G.mercs.push(m);
  addFx('h_levelup', m.x, m.y, 1); Audio_.play('levelup', 0.5);
  if (!free) log(`傭兵 ${m.name}（${JOBS[m.job].name} Lv${m.lv}）加入了！${m.pow < 1 ? `（等級壓制：強度 ${Math.round(m.pow * 100)}%）` : ''}`, 'sys');
  return true;
}
function dismissMerc(id) { const i = G.mercs.findIndex(m => m.heroId === id); if (i < 0) return; log(`傭兵 ${G.mercs[i].name} 離開了。`); G.mercs.splice(i, 1); G.mercs.forEach((m, k) => m.idx = k); }
function mercDmg(m, mul, magic, auto) {
  const crit = !magic && Math.random() * 100 < m.crit;
  const base = magic ? m.matk : m.atk;
  return { v: Math.max(1, Math.round(base * mul * rnd(0.92, 1.08) * (crit ? 1.4 : 1))), crit, magic: !!magic, bonus: m.bonus, merc: m, auto: !!auto, ranged: JOBS[m.job].wtype === 'bow' };
}
function hurtMerc(m, raw) {
  if (m.dead > 0) return;
  if (Math.random() * 100 < m.flee) { G.floats.push({ x: m.x, y: m.y - 70, t: 0, text: 'Miss', color: '#a0d8ff' }); return; }
  let v = raw * rnd(0.9, 1.1) * 100 / (100 + m.def * 1.5) * (1 - Math.min(60, m.bonus.reduce) / 100);
  v = Math.max(1, Math.round(v)); m.hp -= v; m.hurtT = 0.25;
  G.floats.push({ x: m.x + rnd(-6, 6), y: m.y - 70, t: 0, text: String(v), color: '#ff9070' });
  if (m.hp <= 0) { m.hp = 0; m.dead = MERC_REVIVE * (rsLv('merc') >= 3 ? 0.5 : 1); m.anim = 'die'; m.tgt = null; dropCarry(m); log(`傭兵 ${m.name} 倒下了，${MERC_REVIVE} 秒後在主城旁歸隊。`, 'warn'); }
}
function enemiesNear(x, y, r) { let n = 0; for (const e of G.enemies) if (e.hp > 0 && Math.hypot(e.x - x, e.y - y) < r + e.r) n++; return n; }
function mercSkill(m, t) {
  const j = m.job, cd = m.cds;
  const ready = k => !(cd[k] > 0);
  const anim = () => { m.anim = 'atk'; m.animT = 0; m.atkAnim = 0.5; m.flip = t.x < m.x; };
  if (j === 'swordman') {
    if (ready('magnum') && enemiesNear(m.x, m.y, 110) >= 3) { cd.magnum = 8; anim(); Audio_.play('magnum', 0.4); addFx('firehit1', m.x, m.y, 1.3); for (const e of G.enemies) if (e.hp > 0 && dist(e, m) < 115 + e.r) { hitEnemy(e, mercDmg(m, 1.8), 'phys'); knock(e, m, 40); } return true; }
    if (ready('bash') && dist(m, t) - t.r < 70) { cd.bash = 4; anim(); hitEnemy(t, mercDmg(m, 2.8), 'phys', 'bash'); addFx('hit', t.x, t.y - 20, 1.1); return true; }
  } else if (j === 'archer') {
    if (ready('shower') && enemiesNear(t.x, t.y, 105) >= 3) { cd.shower = 7; anim(); const x = t.x, y = t.y; Audio_.play('shower', 0.4); addFx('arrowstorm', x, y, 1.4);
      for (let k = 0; k < 2; k++) later(0.35 + k * 0.35, () => { for (const e of G.enemies) if (e.hp > 0 && Math.hypot(e.x - x, e.y - y) < 105 + e.r) hitEnemy(e, mercDmg(m, 1.4), 'phys'); }); return true; }
    if (ready('double')) { cd.double = 3.5; anim(); for (let i = 0; i < 2; i++) later(i * 0.12, () => G.proj.push({ kind: 'arrow', from: 'player', x: m.x, y: m.y - 30, tgt: t, spd: 800, dmg: () => mercDmg(m, 1.5), sfx: 'hit_arrow', big: true })); return true; }
  } else if (j === 'mage') {
    if (ready('thunder') && enemiesNear(t.x, t.y, 120) >= 3) { cd.thunder = 9; anim(); const x = t.x, y = t.y; Audio_.play('thunder', 0.4); addFx('thunderstorm', x, y, 1.1);
      for (let k = 0; k < 4; k++) later(0.15 + k * 0.23, () => { for (const e of G.enemies) if (e.hp > 0 && Math.hypot(e.x - x, e.y - y) < 120 + e.r) hitEnemy(e, mercDmg(m, 0.9, true), 'mag'); }); return true; }
    if (ready('firebolt')) { cd.firebolt = 4; anim(); const n = 3 + Math.floor(m.lv / 10);
      for (let i = 0; i < n; i++) later(i * 0.11, () => G.proj.push({ kind: 'fire', from: 'player', x: m.x + rnd(-10, 10), y: m.y - 50, tgt: t, spd: 600, dmg: () => mercDmg(m, 1, true), sfx: 'firehit', fx: 'firehit' })); return true; }
  }
  return false;
}
function updateMerc(m, dt) {
  m.animT += dt; m.hurtT = Math.max(0, m.hurtT - dt);
  for (const k in m.cds) m.cds[k] = Math.max(0, m.cds[k] - dt);
  if (m.dead > 0) {
    m.dead -= dt;
    if (m.dead <= 0) { m.x = G.core.x - 50 + m.idx * 30; m.y = G.core.y + 45; m.hp = m.maxhp; m.anim = 'idle'; log(`傭兵 ${m.name} 歸隊了。`, 'sys'); }
    return;
  }
  m.hp = Math.min(m.maxhp, m.hp + (m.maxhp * 0.006 + m.S.vit * 0.2) * dt * Math.max(0.2, 1 + m.bonus.regen / 100));
  const p = G.player, anchor = m.guard || p.dead > 0 ? G.core : p, j = JOBS[m.job];
  // 離主角太遠（多半是被地形卡住）超過幾秒 → 傳送回主角身邊（守衛：回主城）
  if (dist(m, anchor) > (m.guard ? GUARD_R + 260 : MERC_TP_DIST)) m.farT = (m.farT || 0) + dt; else m.farT = 0;
  if (m.tryT > 1.5) { const net = m.tryP ? Math.hypot(m.x - m.tryP.x, m.y - m.tryP.y) : 99; if ((m.movedD < 12 || net < 10) && dist(m, anchor) > 90) m.farT = MERC_TP_TIME + 1; m.tryT = 0; m.movedD = 0; m.tryP = null; }   // v0.2.23.1：也看實際位移（來回抖動時總路程很長但沒前進）   // 想走卻 1.5 秒幾乎沒動 → 卡住了，傳送
  if (m.farT > MERC_TP_TIME) {
    const a = rnd(0, Math.PI * 2); let nx = anchor.x + Math.cos(a) * 45, ny = anchor.y + Math.sin(a) * 30;
    if (blockedAt(nx, ny, true)) { nx = anchor.x; ny = anchor.y + 20; }
    m.x = nx; m.y = ny; m.farT = 0; m.tgt = null; addFx('h_levelup', m.x, m.y, 0.6);
  }
  const gHold = m.guard && j.range > 100 ? GUARD_HOLD : 1e9;   // 遠程守衛：戰鬥時不離開主城 GUARD_HOLD 以外（避免跑出城牆）
  // v0.2.23.1：遠程守衛只挑「站在 GUARD_HOLD 邊上打得到」的目標，打不到的暫時略過（原本會在範圍邊緣來回抖動）
  const reachOk = e => (gHold > 1e8 || dist(e, G.core) < gHold + j.range * 0.9 + (e.r || 0)) && !(m.skipE === e && G.time < m.skipT);
  let t = m.tgt && m.tgt.hp > 0 && dist(m.tgt, anchor) < (m.guard ? GUARD_R + 120 : 480) && (!m.guard || reachOk(m.tgt)) ? m.tgt : null;
  if (!t && m.guard) { t = nearestEnemy(m, GUARD_R + 200, e => dist(e, G.core) < GUARD_R + 100 && (e.hostile || e.night || dist(e, G.core) < 320) && reachOk(e)); m.tgt = t; }
  else if (!t) {
    const pt = p.lastTgt && p.lastTgt.hp > 0 && dist(p.lastTgt, anchor) < 450 ? p.lastTgt : null;   // 協助主角正在打的魔物
    const fighting = G.time - (p.lastAtk || -99) < 4;
    t = pt || nearestEnemy(m, 330, e => (e.hostile || e.night || (fighting && dist(e, anchor) < 260)) && dist(e, anchor) < 450); m.tgt = t;
  }
  m.atkCd -= dt;
  let moving = false;
  const go = (tx, ty, sp) => {
    const dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy); if (d < 4) return;
    let a = Math.atan2(dy, dx);
    if (d > 45) { const pa = pathAngle(m, tx, ty, 'm' + m.idx + ':' + tileOf(ty) * GN + tileOf(tx), false); if (pa !== null) a = pa; }   // 被岩石擋住時沿路繞過去
    const s = Math.min(d, sp * dt), ox = m.x, oy = m.y; moveEntity(m, Math.cos(a) * s, Math.sin(a) * s, true); m.flip = Math.cos(a) < 0; moving = true;
    if (!m.tryP) m.tryP = { x: ox, y: oy }; m.tryT = (m.tryT || 0) + dt; m.movedD = (m.movedD || 0) + Math.hypot(m.x - ox, m.y - oy);
  };
  if (t) {
    const d = dist(m, t) - t.r;
    if (d > j.range * 0.9) {
      const dc = dist(m, G.core);
      if (dc < gHold || dist(t, G.core) < dc) go(t.x, t.y, m.speed);
      else if (dc > gHold + 40) { const a = Math.atan2(G.core.y - m.y, G.core.x - m.x); go(m.x + Math.cos(a) * 20, m.y + Math.sin(a) * 20, m.speed); }   // 跑太遠才往回走
      else { m.skipE = t; m.skipT = G.time + 4; m.tgt = null; }   // 站在邊上還打不到：先換別的目標（不在邊緣來回抖）
    }
    else if (m.atkCd <= 0) {
      m.atkCd = m.delay;
      if (!mercSkill(m, t)) {
        m.anim = 'atk'; m.animT = 0; m.atkAnim = Math.min(0.9, m.delay); m.flip = t.x < m.x;
        Audio_.play(j.sfxAtk, 0.3);
        if (j.wtype === 'sword') later(0.15, () => { if (t.hp > 0) hitEnemy(t, mercDmg(m, 1, false, true), 'phys', j.sfxHit); });
        else if (j.wtype === 'bow') G.proj.push({ kind: 'arrow', from: 'player', x: m.x, y: m.y - 30, tgt: t, spd: 700, dmg: () => mercDmg(m, 1, false, true), sfx: j.sfxHit });
        else G.proj.push({ kind: 'magic', from: 'player', x: m.x, y: m.y - 40, tgt: t, spd: 520, dmg: () => mercDmg(m, 0.85, true, true), sfx: j.sfxHit });
      }
    }
  } else if (m.guard ? G.phase === 'day' && mercGather(m, G.core, dt, go, GUARD_R) : SETTINGS.autoGather && anchor === p && mercGather(m, p, dt, go, 180)) {
    moving = m.anim === 'walk';
  } else {
    m.gNode = null;
    // 跟在主角身後（排成隊形）；守衛站在主城旁
    if (m.guard) {   // 守衛：在主城旁 5～6 格內隨機漫遊
      if (!m.roam || m.roam.t <= 0 || Math.hypot(m.roam.x - G.core.x, m.roam.y - G.core.y) > GUARD_ROAM + 10) { const a = rnd(0, Math.PI * 2), r = rnd(60, GUARD_ROAM); m.roam = { x: G.core.x + Math.cos(a) * r, y: G.core.y + Math.sin(a) * r * 0.8, t: rnd(3, 7), idle: Math.random() < 0.45 }; if (!passable(m.roam.x, m.roam.y)) m.roam.t = 0; }
      m.roam.t -= dt;
      const far = Math.hypot(m.roam.x - m.x, m.roam.y - m.y);
      if (far > 12 && (!m.roam.idle || dist(m, G.core) > GUARD_ROAM + 20)) go(m.roam.x, m.roam.y, m.speed * (dist(m, G.core) > GUARD_ROAM + 60 ? 1.4 : 0.55));
    } else {
      const ang = m.idx === 0 ? 2.4 : 0.75;
      const fx = anchor.x + Math.cos(ang) * 60, fy = anchor.y + Math.sin(ang) * 30 + 20;
      if (Math.hypot(fx - m.x, fy - m.y) > 30) go(fx, fy, m.speed * (Math.hypot(fx - m.x, fy - m.y) > 300 ? 1.6 : 1));
    }
  }
  if (m.anim === 'atk' && m.animT > (m.atkAnim || 0.6)) m.anim = 'idle';
  if (m.anim !== 'atk') m.anim = moving ? 'walk' : 'idle';
}
// 傭兵採集：只找主角身邊（180 內）的資源；走過去後依自己的採集速度採
function mercGather(m, p, dt, go, R = 180) {
  const canTake = n => { const k = nodeRes(n); return !k || !WEIGHT[k] || carryRoom(m, k) >= 1; };   // 身上放得下這種資源（石頭重 2、鐵礦石重 3）
  if (m.gNode && !canTake(m.gNode)) m.gNode = null;
  const fullNow = carryW(m) >= carryMax(m) - 1 || (carryW(m) > 0 && !m.gNode && !nearestNode(m.guard ? m : p, m.guard ? R * 2 : R, n => canTake(n) && !resFull(nodeRes(n)) && (!m.guard || dist(n, G.core) < R)));
  if (fullNow) {   // 身上滿了：主城範圍內（或玩家附近有倉庫）就去存，不然就不採集
    const inBase = dist(m.guard ? m : p, G.core) < CFG.BUILD_RADIUS;
    const dp = inBase ? nearestDepot(m) : nearestDepot(m, R, p);
    m.gNode = null; if (!dp) return false;
    go(dp.x, dp.y + 20, m.speed); m.anim = 'walk'; return true;
  }
  if (m.gNode && (m.gNode.dying || m.gNode.hp <= 0 || !G.nodes.includes(m.gNode) || dist(m.gNode, p) > R + 40 || nodeSealed(m.gNode) || resFull(nodeRes(m.gNode)))) m.gNode = null;
  if (!m.gNode) {
    const taken = new Set(G.mercs.filter(o => o !== m && o.gNode).map(o => o.gNode));
    m.gNode = nearestNode(m.guard ? m : p, m.guard ? R * 2 : R, n => !taken.has(n) && !(n === m.gBad && G.time < m.gBadT) && n !== G.player.treeTgt && !resFull(nodeRes(n)) && canTake(n) && (!m.guard || dist(n, G.core) < R));
    if (!m.gNode) return false;
  }
  const n = m.gNode, d = dist(m, n);
  if (d > 40) {
    if (!m.gPos || m.gPos.n !== n) { m.gPos = { n, x: m.x, y: m.y, t: G.time }; m.gSide = m.x < n.x ? -26 : 26; }   // v0.2.23.1：靠近的方向選定後不再左右切換
    else if (G.time - m.gPos.t > 2.5) {   // 2.5 秒幾乎沒前進（走不到或卡住來回抖）→ 這個資源點先放棄 20 秒
      if (Math.hypot(m.x - m.gPos.x, m.y - m.gPos.y) < 24) { m.gBad = n; m.gBadT = G.time + 20; m.gNode = null; m.gPos = null; return true; }
      m.gPos = { n, x: m.x, y: m.y, t: G.time };
    }
    go(n.x + (m.gSide || -26), n.y + 6, m.speed); m.anim = 'walk'; return true;
  }
  m.gPos = null;
  m.flip = n.x < m.x; m.gatherT = (m.gatherT || 0) + dt;
  if (m.gatherT >= (m.gatherDelay || 0.5) * 1.4) { m.gatherT = 0; m.anim = 'atk'; m.animT = 0; m.atkAnim = 0.5; gather(n, m); if (n.type === 'tree') { n.hurtT = 0.3; if (n.hp <= 0 && !n.dying) n.dying = 0.0001; } }
  return true;
}
function drawMerc(m) {
  if (m.dead > 0) { drawDoll(ctx, m.job, m.sex, m.look, m.equip, 'die', 9, m.x, m.y, { flip: m.flip, alpha: 0.5, loop: false }); return; }
  shadow(m.x, m.y);
  const anim = m.hurtT > 0 && m.anim !== 'atk' ? 'hurt' : m.anim;
  let t = m.animT, speed = 1;
  if (anim === 'idle') t = 0; if (anim === 'walk') t = G.time + m.idx;
  if (anim === 'atk') speed = clamp(0.9 / (m.atkAnim || 0.9), 1, 3);
  let a2 = anim; if (anim === 'idle' && (m.tgt || G.phase === 'night')) { a2 = 'ready'; t = G.time; }
  drawDoll(ctx, m.job, m.sex, m.look, m.equip, a2, t, m.x, m.y, { flip: m.flip, speed });
  bar(m.x, m.y + 8, 36, m.hp / m.maxhp, '#38c8e0');
  ctx.font = 'bold 11px "Microsoft JhengHei", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000';
  const label = `${m.name}`; ctx.strokeText(label, m.x, m.y + 26); ctx.fillStyle = '#9fe6ff'; ctx.fillText(label, m.x, m.y + 26);
}
function renderHeroes() {
  let h = `<div class="small dim">傭兵在出發前於大廳選擇。強度最多發揮「你的等級 +5」的實力，傭兵不會升級；倒下 ${MERC_REVIVE} 秒後在主城旁歸隊。</div>`;
  if (!G.mercs.length) h += '<div class="dim" style="margin-top:6px">這次遠征沒有帶傭兵。</div>';
  h += '<div class="heroes">';
  for (const m of G.mercs) {
    const w = m.equip && m.equip.weapon ? ITEMNAMES[m.equip.weapon.id] : '-';
    h += `<div class="hero-row sum"><canvas width="56" height="70" data-hdraw="${m.heroId}"></canvas>
      <div class="hr-info"><b>${m.name}</b>　${JOBS[m.job].name} Lv${m.lv}
        <div class="small dim">武器 ${w}・強度 ${Math.round(m.pow * 100)}%</div>
        <div class="small dim">${m.dead > 0 ? `倒下，${Math.ceil(m.dead)} 秒後歸隊` : `HP ${Math.ceil(m.hp)} / ${m.maxhp}`}</div></div></div>`;
  }
  h += '</div>';
  $('#heroes-body').innerHTML = h;
  const drawAll = () => { for (const cv of document.querySelectorAll('#heroes-body canvas[data-hdraw]')) { const m = G && G.mercs.find(x => x.heroId === cv.dataset.hdraw); if (!m) continue; const c = cv.getContext('2d'); c.clearRect(0, 0, 56, 70); drawDoll(c, m.job, m.sex, m.look, m.equip, 'ready', 0, 28, 64, { scale: 0.75 }); } };
  drawAll(); setTimeout(drawAll, 300);
}
function updateMercHUD() {
  const el = $('#merc-hud');
  if (!G.mercs.length) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.innerHTML = G.mercs.map(m => `<div class="mh"><b>${m.name}</b> <span class="dim">${JOBS[m.job].name} Lv${m.lv}</span>
    <div class="bar hp"><i style="width:${m.dead > 0 ? 0 : m.hp / m.maxhp * 100}%"></i><span>${m.dead > 0 ? `歸隊倒數 ${Math.ceil(m.dead)}` : `${Math.ceil(m.hp)} / ${m.maxhp}`}</span></div></div>`).join('');
}

// ========================= 繪圖 =========================
function resize() {
  VW = canvas.width = innerWidth; VH = canvas.height = innerHeight;
  lightCv.width = Math.ceil(VW / LIGHT_Q); lightCv.height = Math.ceil(VH / LIGHT_Q);   // v0.2.25.0：光影用 1/4 解析度畫再放大（柔和的漸層看不出差別，要填的像素少 16 倍）
  ctx.imageSmoothingEnabled = false;
  if (window.W3D) W3D.resize();
}
function sheet(k) { return SHEETS[k]; }
function drawSprite(k, anim, t, x, y, o = {}) {
  const img = IMG[k]; if (!img) return; RoSprite.draw(ctx, img, sheet(k), anim, t, x, y, o);
}
// ===== 3D 畫面（地形由 world3d.js 用 WebGL 畫在下層，角色等照舊用 2D 畫在上層並投影到對應位置） =====
let R3D = false, rdrag = null, built3dTer = null, last3dT = 0;
const PQ = { x: 0, y: 0, s: 1, w: 1 };
function ensure3D() {
  R3D = false;
  if (!G || !SETTINGS.view3d || !window.W3D || !W3D.init($('#game3d'))) { document.body.classList.remove('v3d'); return; }
  if (W3D.mode !== 'game') W3D.setMode('game');
  if (built3dTer !== TER) {
    W3D.setView(0, 0.88, 1);
    W3D.build({ seed: G.seed || 1, theme: G.theme || 0, TER, TT: TERR, GN, T, camp: { x: CX, y: CY, r: CFG.BUILD_RADIUS }, avoid: (x, y) => Math.hypot(x - CX, y - CY) < CFG.BUILD_RADIUS + 60 });
    built3dTer = TER;
  }
  R3D = true; document.body.classList.add('v3d');
}
function toScreen(x, y) { if (R3D) return W3D.project(x, y, 0, {}); return { x: x - cam.x + VW / 2, y: y - cam.y + VH / 2, s: 1 }; }
function screenToWorld(sx, sy) { if (R3D) { const r = W3D.unproject(sx, sy); if (r) return r; } return { x: sx - VW / 2 + cam.x, y: sy - VH / 2 + cam.y }; }
function setMouseWorld() { const w = screenToWorld(mouse.x, mouse.y); mouse.wx = w.x; mouse.wy = w.y; }
function anchorAt(x, y) { const q = W3D.project(x, y, 0, PQ); ctx.setTransform(q.s, 0, 0, q.s, q.x - q.s * x, q.y - q.s * y); return q; }
// 畫在地面上的圖形：2D 直接畫；3D 每個點投影到螢幕
function groundPoly(pts, fill, stroke, lw = 2, dash) {
  if (R3D) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); }
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) { const [x, y] = pts[i]; let sx = x, sy = y; if (R3D) { const q = W3D.project(x, y, 0, PQ); sx = q.x; sy = q.y; } i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; if (dash) ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]); }
  if (R3D) ctx.restore();
}
function groundCircle(x, y, r, fill, stroke, lw, dash) { const n = 72, pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); } groundPoly(pts, fill, stroke, lw, dash); }
function groundRect(x, y, w, h, fill, stroke, lw) { groundPoly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, stroke, lw); }
function pickNodeScreen(f) { let best = null, bd = 1e9; for (const n of G.nodes) { if (n.dying || !f(n)) continue; const q = W3D.project(n.x, n.y, 0, PQ), d = Math.hypot(mouse.x - q.x, mouse.y - (q.y - 25 * q.s)); if (d < 40 * q.s && d < bd) { bd = d; best = n; } } return best; }
// 3D：鏡頭轉了以後，角色朝左／右要換算成螢幕上的左右
function screenFlip(o, mon) {   // mon：魔物圖原本朝左（flip=true 才朝右），角色圖原本朝右，規則相反
  const c = Math.cos(W3D.yaw), s = Math.sin(W3D.yaw);
  const dx = o.x - (o._wx ?? o.x), dy = o.y - (o._wy ?? o.y); o._wx = o.x; o._wy = o.y;
  const r = dx * c - dy * s, mv = Math.hypot(dx, dy);
  if (mv > 0.05 && Math.abs(r) > mv * 0.3) o._sf = mon ? r > 0 : r < 0;
  else if (mv <= 0.05 && Math.abs(c) > 0.3) o._sf = c > 0 ? !!o.flip : !o.flip;
  return o._sf ?? !!o.flip;
}
function render() {
  const p = G.player;
  ensure3D();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  let ox = Math.round(VW / 2 - cam.x), oy = Math.round(VH / 2 - cam.y);
  if (R3D) {
    const now = performance.now(), dt = Math.min(0.1, (now - last3dT) / 1000 || 0); last3dT = now;
    W3D.frameStart(); W3D.update(dt, cam.x, cam.y); W3D.render(G.time);
    ctx.drawImage($('#game3d'), 0, 0, VW, VH);   // 3D 畫面當底圖：RO 特效（黑底加色）才能正確疊上去
  } else {
    ctx.fillStyle = '#18200f'; ctx.fillRect(0, 0, VW, VH);
    ctx.setTransform(1, 0, 0, 1, ox, oy);
    // 地面
    { const sx = clamp(Math.floor(cam.x - VW / 2), 0, CFG.WORLD), sy = clamp(Math.floor(cam.y - VH / 2), 0, CFG.WORLD), sw = Math.min(VW + 2, CFG.WORLD - sx), sh = Math.min(VH + 2, CFG.WORLD - sy);
      if (terrCv && sw > 0 && sh > 0) ctx.drawImage(terrCv, sx, sy, sw, sh, sx, sy, sw, sh); }
    drawWater();
    // 營地土地
    const grd = ctx.createRadialGradient(CX, CY, 40, CX, CY, CFG.BUILD_RADIUS);
    grd.addColorStop(0, 'rgba(120,95,55,.35)'); grd.addColorStop(0.7, 'rgba(120,95,55,.12)'); grd.addColorStop(1, 'rgba(120,95,55,0)');
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(CX, CY, CFG.BUILD_RADIUS, 0, Math.PI * 2); ctx.fill();
  }
  if (buildSel || demolish || bpMode) {
    groundCircle(CX, CY, CFG.BUILD_RADIUS, null, 'rgba(255,240,150,.5)', 2, [10, 8]);
    for (const b of G.buildings) if (b.type === 'storage' && b.done >= 1) groundCircle(b.x, b.y, OUTPOST_R, 'rgba(255,240,150,.06)', 'rgba(255,240,150,.5)', 2, [8, 6]);
    // 格線（只畫建造範圍附近）
    const R = CFG.BUILD_RADIUS + T, x0 = Math.max(0, tileOf(CX - R)), x1 = Math.min(GN, tileOf(CX + R) + 1), y0 = Math.max(0, tileOf(CY - R)), y1 = Math.min(GN, tileOf(CY + R) + 1);
    const P = (x, y) => R3D ? W3D.project(x, y, 0, PQ) : { x, y };
    if (R3D) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); }
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let gx = x0; gx <= x1; gx++) { let q = P(gx * T, y0 * T); ctx.moveTo(q.x, q.y); q = P(gx * T, y1 * T); ctx.lineTo(q.x, q.y); }
    for (let gy = y0; gy <= y1; gy++) { let q = P(x0 * T, gy * T); ctx.moveTo(q.x, q.y); q = P(x1 * T, gy * T); ctx.lineTo(q.x, q.y); }
    ctx.stroke();
    if (R3D) ctx.restore();
  }
  const put = (x, y) => { if (R3D) anchorAt(x, y); };
  drawSites();
  if (portalVisible()) for (const pt of G.portals) { put(pt.x, pt.y); drawPortal(pt); }
  // 火牆底部
  for (const z of G.zones) if (z.kind === 'firewall') { put(z.x, z.y); ctx.fillStyle = 'rgba(255,120,30,.25)'; ctx.beginPath(); ctx.ellipse(z.x, z.y, 18, 8, 0, 0, Math.PI * 2); ctx.fill(); }
  // 依前後順序繪製（2D：y；3D：離鏡頭的距離）
  const L = [];
  if (R3D) {
    const add = (o, k, dy = 0) => { const q = W3D.project(o.x, o.y + dy, 0, {}); if (q.x > -220 && q.x < VW + 220 && q.y > -120 && q.y < VH + 320) L.push([-q.w, k, o, q]); };
    for (const n of G.nodes) add(n, 0); for (const b of G.buildings) add(b, 1); for (const e of G.enemies) add(e, 2); for (const d of G.drops) add(d, 3, -1);
    add(p, 4); for (const m of G.mercs) add(m, 5); for (const w of G.workers || []) if (!w.inside) add(w, 6);
  } else {
    const vx0 = cam.x - VW / 2 - 150, vx1 = cam.x + VW / 2 + 150, vy0 = cam.y - VH / 2 - 100, vy1 = cam.y + VH / 2 + 250;
    const vis = o => o.x > vx0 && o.x < vx1 && o.y > vy0 && o.y < vy1;
    for (const n of G.nodes) if (vis(n)) L.push([n.y, 0, n]);
    for (const b of G.buildings) if (vis(b)) L.push([b.y, 1, b]);
    for (const e of G.enemies) if (vis(e)) L.push([e.y, 2, e]);
    for (const d of G.drops) if (vis(d)) L.push([d.y - 1, 3, d]);
    L.push([p.y, 4, p]);
    for (const m of G.mercs) if (vis(m)) L.push([m.y, 5, m]);
    for (const w of G.workers || []) if (!w.inside && vis(w)) L.push([w.y, 6, w]);
  }
  L.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [, k, o, q] of L) {
    let f0;
    if (R3D) { ctx.setTransform(q.s, 0, 0, q.s, q.x - q.s * o.x, q.y - q.s * o.y); if (k >= 2 && k !== 3) { f0 = o.flip; o.flip = screenFlip(o, k === 2 || k === 6); } }
    if (k === 0) drawNode(o); else if (k === 1) drawBuilding(o); else if (k === 2) drawEnemy(o); else if (k === 3) drawDrop(o); else if (k === 5) drawMerc(o); else if (k === 6) drawWorker(o); else drawPlayer(o);
    if (f0 !== undefined) o.flip = f0;
  }
  // 投射物
  for (const pr of G.proj) {
    if (R3D) { const a = pr.ang || 0, q2 = W3D.project(pr.x + Math.cos(a) * 10, pr.y + Math.sin(a) * 10, 0, {}), q = anchorAt(pr.x, pr.y); pr.ang = Math.atan2(q2.y - q.y, q2.x - q.x); drawProj(pr); pr.ang = a; }
    else drawProj(pr);
  }
  // 特效（加色）
  for (const z of G.zones) if (z.kind === 'firewall') { put(z.x, z.y); const m = FXMETA.firewall; RoFx.draw(ctx, IMG['fx/firewall'], m, z.t + z.fx, z.x, z.y + 4, { loop: true, scale: 0.7 }); }
  for (const q of G.puffs || []) { put(q.x, q.y); const k = q.t / 0.55, r = (7 + k * 16) * q.s; ctx.fillStyle = `rgba(214,196,160,${0.55 * (1 - k)})`; ctx.beginPath(); ctx.ellipse(q.x, q.y - k * 10, r, r * 0.55, 0, 0, Math.PI * 2); ctx.fill(); }
  for (const f of G.fx) {
    const m = FXMETA[f.k]; let x = f.x, y = f.y; if (f.follow) { x = p.x; y = p.y; }
    put(x, y); RoFx.draw(ctx, IMG['fx/' + f.k], m, f.t, x, y, { loop: !!f.loop, scale: f.sc });
  }
  // 建造預覽
  drawPlans();
  if (buildSel && !mouse.overUI) { put(tileOf(mouse.wx) * T + T / 2, tileOf(mouse.wy) * T + T / 2); drawGhost(); }
  if (bpMode && !mouse.overUI) drawBpGhost();
  drawWorkerAlerts();
  // 夜晚光照
  drawLight(ox, oy);
  // 漂浮文字（在光照之上）
  if (!R3D) ctx.setTransform(1, 0, 0, 1, ox, oy);
  for (const f of G.floats) { put(f.x, f.y + f.t * 40); drawFloat(f); }
  // 名稱提示（游標下）
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawEdgeArrows();
  drawWorkerAlertArrows();
  drawMinimap();
  canvas.classList.toggle('atk', !!hoverEnemy());
}
function shadow(x, y, s = 1) { const im = IMG.shadow; if (im && im.complete) ctx.drawImage(im, x - 17 * s, y - 8 * s, 35 * s, 17 * s); }
function drawNode(n) {
  const shake = n.shake > 0 ? Math.sin(G.time * 60) * 2 * n.shake : 0;
  if (n.spr) {
    const sc = (n.type === 'tree' ? (n.spr === 'mon/elder_wilow' ? 1.15 : 1.25) : n.type === 'crystal' ? 1.6 : 1.1) * NODE_SIZE[n.size || 'm'].sc;
    if (n.type === 'tree') {
      const anim = n.dying ? 'die' : n.hurtT > 0 ? 'hurt' : n.moving ? 'walk' : 'idle';
      if (!n.dying) shadow(n.x, n.y, 1.6 * NODE_SIZE[n.size || 'm'].sc);
      if (n === G.player.treeTgt && !n.dying) { ctx.strokeStyle = 'rgba(255,230,120,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(n.x, n.y, 22, 9, 0, 0, Math.PI * 2); ctx.stroke(); }
      drawSprite(n.spr, anim, n.dying ? n.dying : n.animT, n.x + shake, n.y, { scale: sc, flip: !!n.flip, loop: anim !== 'die', alpha: n.dying ? clamp(1 - n.dying, 0, 1) : 1 });
    } else {
      shadow(n.x, n.y, 0.8);
      const sealed = nodeSealed(n); if (sealed) { ctx.save(); ctx.filter = 'brightness(0.4) saturate(0.4)'; }
      drawSprite(n.spr, 'idle', n.type === 'herb' ? G.time + n.seed * 3 : 0, n.x + shake, n.y, { scale: sc, flip: n.seed > 0.5 });
      if (sealed) ctx.restore();
      if (sealed || n.unsealT) { ctx.save(); ctx.translate(n.x, n.y); ctx.scale(1.5, 1.5); drawRubble(n.seed, sealed ? 0 : n.unsealT); ctx.restore(); }
    }
  } else {
    // 岩石 / 礦脈：程序繪製
    const s = n.seed, x = n.x + shake, y = n.y;
    shadow(x, y + 2, 1.3);
    ctx.save(); ctx.translate(x, y); ctx.scale(1.45 * NODE_SIZE[n.size || 'm'].sc, 1.45 * NODE_SIZE[n.size || 'm'].sc);
    const sealed = nodeSealed(n), base = n.type === 'ore' ? ['#7a6f66', '#5f564f', '#9a8f84'] : n.type === 'vein' ? (sealed ? ['#3c414d', '#2b2f39', '#555b68'] : ['#6c7a9c', '#4a5578', '#c8d8ff']) : ['#8d939b', '#6b7178', '#b3b8be'];
    for (let i = 0; i < 3; i++) {
      const ox = (i - 1) * 9 + (s * 7 % 5) - 2, h = 14 + ((s * (i + 3) * 17) % 10), w = 13 + ((s * (i + 1) * 23) % 6);
      ctx.fillStyle = base[1]; ctx.beginPath(); ctx.moveTo(ox - w, 0); ctx.lineTo(ox - w * 0.7, -h * 0.8); ctx.lineTo(ox - w * 0.1, -h); ctx.lineTo(ox + w * 0.8, -h * 0.6); ctx.lineTo(ox + w, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = base[0]; ctx.beginPath(); ctx.moveTo(ox - w * 0.7, -h * 0.8); ctx.lineTo(ox - w * 0.1, -h); ctx.lineTo(ox + w * 0.8, -h * 0.6); ctx.lineTo(ox + w * 0.1, -h * 0.35); ctx.closePath(); ctx.fill();
      ctx.fillStyle = base[2]; ctx.fillRect(ox - w * 0.3, -h * 0.9, 3, 2);
      if (n.type === 'vein' && !sealed) { ctx.fillStyle = i % 2 ? '#9ff0ff' : '#ffe9a0'; ctx.fillRect(ox - 3, -h * 0.55, 4, 4); ctx.fillRect(ox + 3, -h * 0.3, 3, 3); ctx.fillStyle = '#fff'; ctx.fillRect(ox - 2, -h * 0.55, 1, 1); }
      if (n.type === 'ore') { ctx.fillStyle = '#e09a4a'; ctx.fillRect(ox - 3, -h * 0.5, 3, 3); ctx.fillRect(ox + 4, -h * 0.3, 2, 2); ctx.fillStyle = '#ffd27a'; ctx.fillRect(ox - 2, -h * 0.5, 1, 1); }
    }
    if (sealed) drawRubble(s, 0); else if (n.unsealT) drawRubble(s, n.unsealT);
    ctx.restore();
  }
  if (n.hp < n.maxhp && !n.dying) bar(n.x, n.y + 6, 30, n.hp / n.maxhp, '#e0c050');
  if (n.size === 'l' && !n.dying && n.type !== 'herb') { ctx.fillStyle = '#ffe070'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('大', n.x + 16, n.y + 2); }
}
// 掩埋礦脈的碎石堆；t > 0 時是崩落動畫（碎石往外飛、揚起塵土）
function drawRubble(seed, t) {
  const cols = ['#6a5d4e', '#7d6f5e', '#564b3f', '#8a7b68'];
  if (t > 0) { const a = Math.max(0, 0.55 - t * 0.45); for (let k = 0; k < 4; k++) { ctx.fillStyle = `rgba(190,170,140,${a})`; ctx.beginPath(); ctx.ellipse((k - 1.5) * 9, -4 - t * 10, 8 + t * 18, 4 + t * 8, 0, 0, Math.PI * 2); ctx.fill(); } }
  for (let i = 0; i < 9; i++) {
    const h = ((seed * 997 + i * 131) % 1 + 1) % 1, h2 = ((seed * 571 + i * 37) % 1 + 1) % 1;
    let x = -17 + i * 4.2 + h * 3, y = -3 - (i % 3) * 5 - h2 * 4; const w = 5 + h * 5, ht = 4 + h2 * 4;
    let al = 1;
    if (t > 0) { const vx = (x >= 0 ? 1 : -1) * (30 + h * 40), vy = -(40 + h2 * 50); x += vx * t; y += vy * t + 90 * t * t; al = Math.max(0, 1 - t / 1.2); }
    if (al <= 0) continue;
    ctx.globalAlpha = al; ctx.fillStyle = cols[i % 4];
    ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x - w * 0.3, y - ht); ctx.lineTo(x + w * 0.25, y - ht * 0.85); ctx.lineTo(x + w / 2, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x - w * 0.25, y - ht * 0.8, w * 0.35, 1.5);
  }
  ctx.globalAlpha = 1;
}
function drawOrePile(x, y) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#5f564f'; ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(-10, -14); ctx.lineTo(2, -18); ctx.lineTo(14, -9); ctx.lineTo(17, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7a6f66'; ctx.beginPath(); ctx.moveTo(-10, -14); ctx.lineTo(2, -18); ctx.lineTo(14, -9); ctx.lineTo(0, -6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e09a4a'; ctx.fillRect(-6, -10, 3, 3); ctx.fillRect(5, -6, 3, 3); ctx.fillRect(-1, -14, 2, 2);
  ctx.fillStyle = '#ffd27a'; ctx.fillRect(-5, -10, 1, 1);
  ctx.restore();
}
function drawWatchtower(b) {
  const x = b.x, y = b.y + 12; shadow(x, y - 2, 1.3);
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = '#5e3c1c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(-9, -58); ctx.moveTo(13, 0); ctx.lineTo(9, -58); ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = '#7a5530'; ctx.beginPath();
  for (let k = 0; k < 3; k++) { const y0 = -8 - k * 16; ctx.moveTo(-12 + k, y0); ctx.lineTo(11 - k, y0 - 14); ctx.moveTo(12 - k, y0); ctx.lineTo(-11 + k, y0 - 14); } ctx.stroke();
  ctx.fillStyle = '#8a5e32'; ctx.fillRect(-17, -62, 34, 7); ctx.fillStyle = '#b07a44'; ctx.fillRect(-17, -62, 34, 2);
  ctx.fillStyle = '#9c2a22'; ctx.beginPath(); ctx.moveTo(-15, -62); ctx.lineTo(0, -80); ctx.lineTo(15, -62); ctx.fill();
  ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -80); ctx.lineTo(0, -94); ctx.stroke();
  const wave = Math.sin(G.time * 4) * 2; ctx.fillStyle = b.lv >= 2 ? '#ffd040' : '#e04040'; ctx.beginPath(); ctx.moveTo(0, -94); ctx.lineTo(12, -90 + wave); ctx.lineTo(0, -86); ctx.fill();
  if (b.lv >= 2) { ctx.fillStyle = '#ffe070'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('★', 0, 12); }
  ctx.restore();
}
function drawFurnace(b) {
  const x = b.x, y = b.y + 10;
  shadow(x, y - 4, 1.4);
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#5a5550'; ctx.fillRect(-17, -30, 34, 30);
  ctx.fillStyle = '#7a746c'; for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) ctx.fillRect(-16 + c * 11 + (r % 2) * 5, -29 + r * 7, 9, 5);
  ctx.fillStyle = '#4a4540'; ctx.fillRect(-8, -48, 16, 18); ctx.fillStyle = '#6a645c'; ctx.fillRect(-10, -50, 20, 4);
  const lit = (b.burn || 0) > 0 && b.on !== false;
  ctx.fillStyle = lit ? '#ff9a30' : '#2a2018'; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-8, -10); ctx.arc(0, -10, 8, Math.PI, 0); ctx.lineTo(8, 0); ctx.fill();
  ctx.restore();
  if (lit) drawSprite('npc/4_firering', 'idle', b.animT || 0, x, y - 2, { scale: 0.32 });
  if (lit) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(160,140,130,.25)'; ctx.beginPath(); ctx.arc(x + Math.sin(G.time * 2) * 3, y - 60 - (G.time * 20 % 14), 6, 0, Math.PI * 2); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
}
function drawPalisade(x, y, lv, hurt) {
  ctx.save(); ctx.translate(x, y);
  const c = lv >= 3 ? ['#6a6a72', '#8c8c96', '#4c4c54'] : lv === 2 ? ['#7a5530', '#9c7040', '#5a3a1e'] : ['#8a5e32', '#b07a44', '#5e3c1c'];
  if (hurt) ctx.globalAlpha = 0.8;
  for (let i = -2; i <= 2; i++) {
    const lx = i * 8, h = 34 + (i % 2 ? 3 : 0);
    ctx.fillStyle = c[2]; ctx.fillRect(lx - 4, -h, 8, h + 4);
    ctx.fillStyle = c[0]; ctx.fillRect(lx - 3, -h, 6, h + 3);
    ctx.fillStyle = c[1]; ctx.fillRect(lx - 3, -h, 2, h + 3);
    ctx.fillStyle = c[2]; ctx.beginPath(); ctx.moveTo(lx - 4, -h); ctx.lineTo(lx, -h - 7); ctx.lineTo(lx + 4, -h); ctx.fill();
  }
  ctx.fillStyle = c[2]; ctx.fillRect(-20, -24, 40, 4); ctx.fillRect(-20, -10, 40, 4);
  if (lv >= 3) { ctx.fillStyle = '#c8c8d0'; ctx.fillRect(-20, -24, 40, 1); ctx.fillRect(-20, -10, 40, 1); }
  ctx.restore();
}
function drawBuilding(b) {
  const def = BUILD[b.type], t = b.animT || 0;
  ctx.save();
  if (b.done < 1) ctx.globalAlpha = 0.45 + b.done * 0.4;
  if (b.type === 'core') {
    // 主城：底座光環
    ctx.fillStyle = 'rgba(190,140,255,.22)'; ctx.beginPath(); ctx.ellipse(b.x, b.y, 46, 18, 0, 0, Math.PI * 2); ctx.fill();
    shadow(b.x, b.y, 1.6);
    const bob = Math.sin(G.time * 2) * 3;
    drawSprite('mon/s_empel_1', 'idle', 0, b.x, b.y - 4 + bob, { scale: 1.5 });
  } else if (b.type === 'palisade') { shadow(b.x, b.y + 2, 1.4); drawPalisade(b.x, b.y + 8, b.lv, b.hurtT > 0); }
  else if (b.type === 'archer' || b.type === 'magic') {
    shadow(b.x, b.y, 1.5);
    drawSprite(b.type === 'archer' ? 'npc/4_woodbox' : 'npc/4_steelbox', 'idle', 0, b.x, b.y + 12, { scale: 0.9 });
    const k = b.type === 'archer' ? 'job/archer_f' : 'job/mage_m';
    const shooting = (b.atkT || 9) < 0.5;
    drawSprite(k, shooting ? (b.type === 'archer' ? 'atk' : 'cast') : 'idle', shooting ? b.atkT : 0, b.x, b.y - 26, { scale: 0.8, flip: b.flip });
    if (b.lv > 1) { ctx.fillStyle = '#ffe070'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('★'.repeat(b.lv - 1), b.x, b.y + 22); }
  } else if (b.type === 'chapel') {
    ctx.fillStyle = 'rgba(255,255,200,.18)'; ctx.beginPath(); ctx.ellipse(b.x, b.y, 30, 12, 0, 0, Math.PI * 2); ctx.fill();
    shadow(b.x, b.y); drawSprite('job/acolyte_f', 'idle', 0, b.x, b.y + 6, { scale: 0.95 });
    if (b.done >= 1 && Math.floor(G.time * 2 + b.uid) % 6 === 0) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,255,160,.25)'; ctx.beginPath(); ctx.arc(b.x, b.y - 30, 22, 0, Math.PI * 2); ctx.fill(); }
  } else if (b.type === 'mine') {
    shadow(b.x, b.y, 1.4);
    drawOrePile(b.x + 8, b.y + 10);
    const swing = Math.sin((b.animT || 0) * 5);
    drawSprite('npc/4_m_eincptminer', 'idle', 0, b.x - 8, b.y + 8 + (swing > 0.6 ? -2 : 0), { scale: 0.62, flip: true });
  } else if (b.type === 'furnace') {
    drawFurnace(b);
  } else if (b.type === 'watch') {
    drawWatchtower(b);
  } else {
    shadow(b.x, b.y, 1.3);
    const anim = b.done >= 1 ? 'idle' : 'idle';
    drawSprite(def.sprite, anim, b.type === 'bonfire' || b.type === 'quarry' ? t : 0, b.x, b.y + (b.type === 'wall' ? 10 : 6), { scale: def.sc || 1 });
  }
  ctx.restore();
  if (b.done < 1) bar(b.x, b.y + 14, 34, b.done, '#7ac8ff');
  else if (b.hp < b.maxhp || b.type === 'core') bar(b.x, b.y + 14, b.type === 'core' ? 60 : 34, b.hp / b.maxhp, b.type === 'core' ? '#c890ff' : '#58d068');
  if (b.done >= 1 && b.uid) {   // 生產雇傭工／研究中的進度條（在耐久條下方）
    const P = [];
    if (b.wq && BUILD[b.type] && BUILD[b.type].work) P.push([(b.wt || 0) / WORK.time, `生產 ×${b.wq}`, '#f0a830']);
    { const r = G.wtr && G.wtr[b.type]; if (r) P.push([r.t / r.dur, `${WTECH[r.k].name} Lv${wtech(b, r.k) + 1}`, '#70c8ff']); }
    { const q = G.rs && G.rs.q && G.rs.q[0]; if (b.type === 'lab' && q) P.push([q.t / q.dur, RTREE[q.id].name + (G.rs.q.length > 1 ? ` (+${G.rs.q.length - 1})` : ''), '#f0a830']); }
    P.forEach(([f, lab, col], i) => { const y = b.y + 21 + i * 19; bar(b.x, y, 40, f, col); ctx.save(); ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.strokeText(lab, b.x, y + 13); ctx.fillStyle = '#ffe0a0'; ctx.fillText(lab, b.x, y + 13); ctx.restore(); });
  }
  if (selBld === b) { groundRect(b.gx * T + 1, b.gy * T + 1, T - 2, T - 2, null, '#ffe070', 2); if (BUILD[b.type] && BUILD[b.type].range) groundCircle(b.x, b.y, BUILD[b.type].range, null, '#ffe070', 2, [6, 6]); if (BUILD[b.type] && BUILD[b.type].work) groundCircle(b.x, b.y, workR(b), 'rgba(160,255,140,.06)', 'rgba(160,255,140,.7)', 2, [8, 6]); }
}
function drawEnemy(e) {
  const k = 'mon/' + e.id, sc = e.d.sc;
  if (e.hp > 0) shadow(e.x, e.y, 0.9 * sc * (e.d.boss ? 1.6 : 1));
  let anim = e.hp <= 0 ? 'die' : e.hurtT > 0 ? 'hurt' : e.anim;
  let alpha = e.hp <= 0 ? clamp(1 - e.dieT / 0.9, 0, 1) : (e.d.ghost ? 0.8 : 1);
  if (e.retreat) alpha *= clamp(1 - e.retreat.t / 2, 0, 1);
  if (e.loot && e.loot.n && e.hp > 0) { ctx.fillStyle = '#ffc040'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('💰', e.x, e.y - 58 * sc); }
  const zy = e.z || 0;
  if (e.d.champ && e.hp > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = 0.35 + Math.sin(G.time * 5 + e.uid) * 0.15; ctx.fillStyle = `rgba(255,190,60,${g})`; ctx.beginPath(); ctx.ellipse(e.x, e.y, 26 * sc, 10 * sc, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  drawSprite(k, anim, e.hp <= 0 ? e.dieT : e.animT, e.x, e.y - zy, { flip: e.flip !== !!e.d.rflip, scale: sc * (e.scMul || 1), alpha, loop: anim !== 'die' });
  if (e.hp > 0 && (e.hp < e.maxhp || e.d.boss || e.d.elite)) bar(e.x, e.y + 6, e.d.boss ? 70 : 34, e.hp / e.maxhp, e.d.boss ? '#ff5040' : '#ff7060');
  if (e.hp > 0 && e.stun > 0) { ctx.fillStyle = '#ffe070'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; for (let i = 0; i < 3; i++) { const a = G.time * 5 + i * 2.1; ctx.fillText('★', e.x + Math.cos(a) * 12, e.y - 55 * e.d.sc + Math.sin(a) * 4); } }
  if (e.hp > 0 && e.poisonT > 0) { ctx.globalAlpha = 0.5; ctx.fillStyle = '#80ff60'; ctx.beginPath(); ctx.arc(e.x + Math.sin(G.time * 4) * 8, e.y - 40 * e.d.sc - (G.time * 30 % 20), 3, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
  if (e.hp > 0 && (e.d.boss || e.d.elite)) { ctx.fillStyle = e.d.boss ? '#ff8070' : '#ffe070'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(e.d.name, e.x, e.y + 24); }
}
function drawPlayer(p) {
  if (p.dead > 0) { drawDoll(ctx, p.job, p.sex, p.look, G.equip, 'die', 9, p.x, p.y, { flip: p.flip, alpha: 0.7, loop: false }); return; }
  shadow(p.x, p.y);
  { // 主控角色腳下的標記圈（一眼找到自己）
    const pu = 0.55 + Math.sin(G.time * 4) * 0.2;
    ctx.save(); ctx.lineWidth = 2.5; ctx.strokeStyle = `rgba(80,230,255,${pu})`; ctx.fillStyle = 'rgba(80,230,255,.16)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 21, 8.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(180,250,255,${pu * 0.6})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(p.x, p.y, 26, 11, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  let anim = p.hurtT > 0 && p.anim !== 'atk' ? 'hurt' : p.anim;
  let t = p.animT, speed = 1;
  if (anim === 'idle') t = 0;
  if (anim === 'atk') speed = p.gathering ? 1.6 : clamp(0.9 / (p.atkAnim || 0.9), 1, 3);
  if (anim === 'walk') t = G.time;
  if (anim === 'cast') t = G.time;
  if (anim === 'idle' && (G.phase === 'night' || G.time - (p.lastAtk || -99) < 4)) { anim = 'ready'; t = G.time; }
  drawDoll(ctx, p.job, p.sex, p.look, G.equip, anim, t, p.x, p.y, { flip: p.flip, speed });
  // HP/SP 條（RO 風格在腳下）
  bar(p.x, p.y + 8, 40, p.hp / p.maxhp, p.hp / p.maxhp < 0.25 ? '#ff5040' : '#38e050');
  bar(p.x, p.y + 13, 40, p.sp / p.maxsp, '#4a8cff');
  if (p.cast) bar(p.x, p.y - 92, 40, p.cast.t / p.cast.dur, '#a0ffa0');
}
function drawDrop(d) {
  const bounce = d.t < 0.35 ? -Math.sin(d.t / 0.35 * Math.PI) * 14 : 0;
  shadow(d.x, d.y, 0.5);
  let src = null;
  if (d.kind === 'item') src = EQ[d.item.id] && ICONS[d.item.id];
  else if (d.kind === 'card') src = ICONS[CARD_ICON];
  else if (d.kind === 'mat') src = ICONS[MATS[d.k].icon];
  else if (d.k !== 'zeny') src = ICONS[RES[d.k].icon];
  if (src) { const im = iconImg(src); if (im.complete) ctx.drawImage(im, d.x - 12, d.y - 24 + bounce, 24, 24); }
  else { ctx.fillStyle = '#ffd040'; ctx.strokeStyle = '#8a6010'; ctx.beginPath(); ctx.arc(d.x, d.y - 8 + bounce, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  if (d.kind === 'card') { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,200,60,${0.4 + Math.sin(G.time * 8) * 0.25})`; ctx.beginPath(); ctx.arc(d.x, d.y - 12, 18, 0, Math.PI * 2); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
  if (d.kind === 'item') { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,240,150,${0.25 + Math.sin(G.time * 5) * 0.15})`; ctx.beginPath(); ctx.arc(d.x, d.y - 12, 14, 0, Math.PI * 2); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
}
const iconCache = {};
function iconImg(f) { if (!iconCache[f]) { const im = new Image(); im.src = 'assets/item/' + f + '.png'; iconCache[f] = im; } return iconCache[f]; }
function drawProj(pr) {
  ctx.save(); ctx.translate(pr.x, pr.y); ctx.rotate(pr.ang || 0);
  if (pr.kind === 'arrow') {
    ctx.strokeStyle = pr.from === 'enemy' ? '#c0a080' : '#fff4d0'; ctx.lineWidth = pr.big ? 3 : 2;
    ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(4, 0); ctx.stroke();
    ctx.fillStyle = '#ddd'; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(0, -3); ctx.lineTo(0, 3); ctx.fill();
  } else if (pr.kind === 'fire') {
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, pr.aoe ? 14 : 10); g.addColorStop(0, '#fff6c0'); g.addColorStop(0.4, '#ff9a30'); g.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, pr.aoe ? 14 : 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,30,.4)'; ctx.beginPath(); ctx.ellipse(-12, 0, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 9); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, pr.from === 'enemy' ? '#c060ff' : '#80b0ff'); g.addColorStop(1, 'rgba(80,120,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function drawFloat(f) {
  const a = clamp(1.4 - f.t * 1.3, 0, 1);
  ctx.globalAlpha = a; ctx.textAlign = 'center';
  ctx.font = f.small ? 'bold 12px "Microsoft JhengHei", sans-serif' : (f.big ? 'bold 22px Arial' : 'bold 16px Arial');
  ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  ctx.globalAlpha = 1;
}
function bar(x, y, w, f, col) {
  f = clamp(f, 0, 1);
  ctx.fillStyle = '#10151e'; ctx.fillRect(Math.round(x - w / 2) - 1, y - 1, w + 2, 5);
  ctx.fillStyle = col; ctx.fillRect(Math.round(x - w / 2), y, Math.round(w * f), 3);
}
function drawGhost() {
  const gx = tileOf(mouse.wx), gy = tileOf(mouse.wy), why = canPlace(buildSel, gx, gy);
  const x = gx * T + T / 2, y = gy * T + T / 2;
  groundRect(gx * T, gy * T, T, T, why ? 'rgba(255,60,60,.3)' : 'rgba(80,255,120,.3)');
  ctx.globalAlpha = 0.6;
  drawBuilding({ type: buildSel, x, y, gx, gy, lv: 1, done: 1, hp: 1, maxhp: 1, animT: G.time, uid: 0 });
  ctx.globalAlpha = 1;
  const def = BUILD[buildSel];
  if (def.range) groundCircle(x, y, def.range, null, 'rgba(255,255,255,.4)', 1, [6, 6]);
  if (def.light) groundCircle(x, y, def.light, null, 'rgba(255,200,100,.4)', 1, [6, 6]);
  if (def.heal) groundCircle(x, y, def.heal, null, 'rgba(160,255,160,.5)', 1, [6, 6]);
  if (def.work) { const r = workR({ type: buildSel }), nn = nodesInWork(buildSel, x, y, r); groundCircle(x, y, r, 'rgba(160,255,140,.06)', 'rgba(160,255,140,.7)', 2, [8, 6]); if (!why) { const t = `範圍內 ${nn} 個${NODE_TYPES[def.work].name}`; ctx.font = 'bold 12px "Microsoft JhengHei"'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.fillStyle = nn ? '#c8ffb0' : '#ff9090'; ctx.strokeText(t, x, y - 52); ctx.fillText(t, x, y - 52); } }
  if (why) { ctx.fillStyle = '#fff'; ctx.font = 'bold 12px "Microsoft JhengHei"'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(why, x, y - 52); ctx.fillText(why, x, y - 52); }
}
function darkness() {
  if (G.phase === 'day') return 0;
  if (G.phase === 'dusk') return 0.7 * (1 - G.timer / CFG.DUSK_LEN);
  return 0.7;
}
// v0.2.25.0：光圈先畫成一張圖重複使用（原本每座塔每一格都重新建立漸層，塔多的夜晚每格多花 10 毫秒以上）
let LIGHT_SPR = null; const LIGHT_Q = 4;
function lightSprite() {
  if (LIGHT_SPR) return LIGHT_SPR;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 128 * 0.2, 128, 128, 128); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256); return (LIGHT_SPR = c);
}
function drawLight(ox, oy) {
  const a = darkness(); if (a <= 0.01) return;
  const lc = lightCtx, spr = lightSprite();
  lc.setTransform(1 / LIGHT_Q, 0, 0, 1 / LIGHT_Q, 0, 0); lc.imageSmoothingEnabled = true;
  lc.globalCompositeOperation = 'source-over'; lc.clearRect(0, 0, VW, VH);
  lc.fillStyle = `rgba(8,12,40,${a})`; lc.fillRect(0, 0, VW, VH);
  lc.globalCompositeOperation = 'destination-out';
  const light = (x, y, r, s = 1) => {
    let sx = x + ox, sy = y + oy; if (R3D) { const q = W3D.project(x, y, 0, PQ); sx = q.x; sy = q.y; r *= q.s; } if (sx < -r || sy < -r || sx > VW + r || sy > VH + r) return;
    lc.globalAlpha = s; lc.drawImage(spr, sx - r, sy - r, r * 2, r * 2);
  };
  light(G.core.x, G.core.y - 20, 300);
  if (portalVisible()) for (const pt of G.portals) light(pt.x, pt.y - 10, 110, 0.7);
  const p = G.player; light(p.x, p.y - 30, 190, 0.9);
  for (const m of G.mercs) if (m.dead <= 0) light(m.x, m.y - 30, 130, 0.8);
  for (const b of G.buildings) {
    if (b.type === 'bonfire' && b.done >= 1) light(b.x, b.y, BUILD.bonfire.light * (0.95 + Math.sin(G.time * 9 + b.uid) * 0.04));
    else if (b.type === 'archer' || b.type === 'magic' || b.type === 'chapel') light(b.x, b.y - 20, 90, 0.6);
  }
  for (const z of G.zones) light(z.x, z.y - 20, 70, 0.8);
  for (const f of G.fx) light(f.follow ? p.x : f.x, (f.follow ? p.y : f.y) - 20, 120, 0.7);
  for (const pr of G.proj) if (pr.kind === 'fire') light(pr.x, pr.y, 50, 0.7);
  lc.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(lightCv, 0, 0, lightCv.width * LIGHT_Q, lightCv.height * LIGHT_Q); ctx.imageSmoothingEnabled = false;
  // 黃昏暖色
  if (G.phase === 'dusk') { ctx.fillStyle = `rgba(255,120,40,${0.12 * (1 - G.timer / CFG.DUSK_LEN)})`; ctx.fillRect(0, 0, VW, VH); }
}
function drawEdgeArrows() {
  const SW = shownWave();
  const pulse = 0.6 + Math.sin(G.time * 6) * 0.4;
  for (const pt of G.portals || []) {
    const { x: sx, y: sy } = toScreen(pt.x, pt.y);
    if (sx > 0 && sx < VW && sy > 0 && sy < VH) continue;
    const a = Math.atan2(sy - VH / 2, sx - VW / 2), ex = clamp(VW / 2 + Math.cos(a) * VW, 40, VW - 40), ey = clamp(VH / 2 + Math.sin(a) * VH, 40, VH - 40);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(a); ctx.globalAlpha = pulse; ctx.fillStyle = '#7aa8ff'; ctx.strokeStyle = '#102050'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-8, -12); ctx.lineTo(-3, 0); ctx.lineTo(-8, 12); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  if (!SW) return;
  for (const s of SW.main.concat(SW.minor)) {
    const W = CFG.WORLD, minor = !SW.main.includes(s), sc = minor ? 0.65 : 1;
    const tgt = RIMC[s] || [[CX, 0], [W, CY], [CX, W], [0, CY]][s];
    const { x: sx, y: sy } = toScreen(tgt[0], tgt[1]);
    if (sx > 0 && sx < VW && sy > 0 && sy < VH) continue;
    const a = Math.atan2(sy - VH / 2, sx - VW / 2);
    const ex = clamp(VW / 2 + Math.cos(a) * VW, 40, VW - 40), ey = clamp(VH / 2 + Math.sin(a) * VH, 40, VH - 40);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(a); ctx.scale(sc, sc); ctx.globalAlpha = pulse;
    ctx.fillStyle = minor ? '#ff9a40' : '#ff3030'; ctx.strokeStyle = '#300'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-10, -16); ctx.lineTo(-4, 0); ctx.lineTo(-10, 16); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}
function drawMinimap() {
  const c = mmctx, S = 180 / CFG.WORLD;
  if (terrMini) c.drawImage(terrMini, 0, 0); else { c.fillStyle = '#2c4a1e'; c.fillRect(0, 0, 180, 180); }
  c.fillStyle = 'rgba(160,120,70,.45)'; c.beginPath(); c.arc(CX * S, CY * S, CFG.BUILD_RADIUS * S, 0, Math.PI * 2); c.fill();
  if (false) for (const s of G.sites || []) { c.strokeStyle = SITE_TIER[s.tier].mm; c.lineWidth = s.tier ? 1.5 : 1; c.globalAlpha = s.tier ? 0.9 : 0.6; c.beginPath(); c.arc(s.x * S, s.y * S, s.r * S, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1; }
  for (const n of G.nodes) { c.fillStyle = n.hard ? '#ffd27a' : { tree: '#1b6b2a', rock: '#9aa0a8', ore: '#d08a40', herb: '#ff6a6a', crystal: '#c070ff', vein: '#9ff0ff' }[n.type]; c.fillRect(n.x * S - 1, n.y * S - 1, 2, 2); }
  for (const b of G.buildings) { c.fillStyle = b.type === 'core' ? '#e0b0ff' : '#ffe8a0'; const s = b.type === 'core' ? 5 : 3; c.fillRect(b.x * S - s / 2, b.y * S - s / 2, s, s); }
  for (const e of G.enemies) { if (e.hp <= 0) continue; c.fillStyle = e.d.boss ? '#ff2020' : e.night ? '#ff6050' : '#c8a0a0'; const s = e.d.boss ? 5 : 2; c.fillRect(e.x * S - s / 2, e.y * S - s / 2, s, s); }
  c.fillStyle = '#b8ff70'; for (const w of G.workers || []) if (!w.inside) c.fillRect(w.x * S - 1, w.y * S - 1, 2, 2);
  if (G.coreHitT !== undefined && G.time - G.coreHitT < 3) { const k = (G.time * 2) % 1; c.strokeStyle = `rgba(255,40,40,${1 - k})`; c.lineWidth = 2.5; c.beginPath(); c.arc(G.core.x * S, G.core.y * S, 5 + k * 12, 0, Math.PI * 2); c.stroke(); }
  for (const q of liveAlerts()) { const k = (G.time * 2) % 1; c.strokeStyle = `rgba(255,60,40,${1 - k})`; c.lineWidth = 2; c.beginPath(); c.arc(q.x * S, q.y * S, 3 + k * 9, 0, Math.PI * 2); c.stroke(); }
  c.fillStyle = '#6fe0ff'; for (const m of G.mercs) if (m.dead <= 0) { c.beginPath(); c.arc(m.x * S, m.y * S, 2.5, 0, Math.PI * 2); c.fill(); }
  const p = G.player; c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x * S, p.y * S, 3, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.5)';
  if (R3D) { c.beginPath(); [[0, 0], [VW, 0], [VW, VH], [0, VH]].forEach(([a, b2], i) => { const w = screenToWorld(a, b2); i ? c.lineTo(w.x * S, w.y * S) : c.moveTo(w.x * S, w.y * S); }); c.closePath(); c.stroke(); }
  else c.strokeRect((cam.x - VW / 2) * S, (cam.y - VH / 2) * S, VW * S, VH * S);
  const SW = shownWave();
  if (SW) {
    for (const s of SW.main.concat(SW.minor)) { c.fillStyle = SW.main.includes(s) ? `rgba(255,40,40,${0.5 + Math.sin(G.time * 6) * 0.3})` : `rgba(255,150,60,${0.4 + Math.sin(G.time * 6) * 0.25})`; const r = [[45, 0, 90, 6], [174, 45, 6, 90], [45, 174, 90, 6], [0, 45, 6, 90]][s]; c.fillRect(...r); }
    for (const pt of G.portals || []) { c.fillStyle = `rgba(255,80,255,${0.6 + Math.sin(G.time * 6) * 0.35})`; c.beginPath(); c.arc(pt.x * S, pt.y * S, 4.5, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1; c.stroke(); }
  }
}
function hoverEnemy() {
  if (R3D) { for (const e of G.enemies) { if (e.hp <= 0) continue; const q = W3D.project(e.x, e.y, 0, PQ), s = q.s; if (Math.abs(mouse.x - q.x) < (20 * e.d.sc + 6) * s && mouse.y < q.y + 6 * s && mouse.y > q.y - 60 * e.d.sc * s) return e; } return null; }
  for (const e of G.enemies) if (e.hp > 0 && Math.abs(e.x - mouse.wx) < 20 * e.d.sc + 6 && mouse.wy < e.y + 6 && mouse.wy > e.y - 60 * e.d.sc) return e; return null; }

// ========================= UI =========================
function log(msg, cls = '') {
  const el = document.createElement('div'); el.textContent = msg; if (cls) el.className = cls;
  const c = $('#chat'); c.appendChild(el); while (c.children.length > 9) c.removeChild(c.firstChild);
  setTimeout(() => { el.style.transition = 'opacity 1s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 1000); }, 14000);
}
let bannerTO = null;
function banner(t, sub) {
  const b = $('#banner'); b.innerHTML = `${t}${sub ? `<small>${sub}</small>` : ''}`; b.classList.remove('hidden');
  clearTimeout(bannerTO); bannerTO = setTimeout(() => b.classList.add('hidden'), 3200);
}
function costHTML(cost, mul = 1) {
  return '<span class="cost">' + Object.entries(cost).map(([k, v]) => {
    v = Math.ceil(v * mul); const ok = haveRes(k) >= v;
    if (k === 'zeny') return `<span class="${ok ? '' : 'no'}" data-ck="zeny" data-cv="${v}">${v}z</span>`;
    return `<span class="${ok ? '' : 'no'}" data-ck="${k}" data-cv="${v}" title="${RES[k].name}"><img src="${iconSrc(RES[k].icon)}">${v}</span>`;
  }).join('') + '</span>';
}

function updateHUD() {
  const p = G.player;
  { const q = G.rs.q && G.rs.q[0]; if (q && !$('#win-research').classList.contains('hidden')) { const el = $('#rs-qbar'); if (el) { el.querySelector('i').style.width = q.t / q.dur * 100 + '%'; el.querySelector('span').textContent = Math.ceil(q.dur - q.t) + ' 秒'; } else renderResearch(); } }
  const rsl = $('#clock-rs'); if (rsl) { const q = G.rs.q && G.rs.q[0]; rsl.textContent = q ? `研究中：${RTREE[q.id].name} ${Math.floor(q.t / q.dur * 100)}%${G.rs.q.length > 1 ? `（隊列 ${G.rs.q.length}）` : ''}` : ''; }
  $('#b-name').textContent = p.name; $('#b-job').textContent = JOBS[p.job].name;
  $('#b-lv').textContent = p.lv; $('#b-zeny').textContent = fmt(G.res.zeny);
  const hpF = p.hp / p.maxhp;
  $('#b-hpbar').style.width = hpF * 100 + '%'; $('#b-hp').textContent = `${Math.floor(p.hp)} / ${p.maxhp}`;
  $('#b-hpbar').parentElement.classList.toggle('low', hpF < 0.25);
  $('#b-spbar').style.width = p.sp / p.maxsp * 100 + '%'; $('#b-sp').textContent = `${Math.floor(p.sp)} / ${p.maxsp}`;
  const need = expNeed(p.lv);
  $('#b-xpbar').style.width = p.exp / need * 100 + '%'; $('#b-xp').textContent = p.lv >= CFG.MAX_LV ? 'MAX' : `EXP ${(p.exp / need * 100).toFixed(1)}%`;
  const pt = $('#b-points'); pt.classList.toggle('hidden', p.points <= 0); pt.querySelector('b').textContent = p.points;
  // 時鐘
  const ct = $('#clock-title'), cb = $('#clock-bar'), cx = $('#clock-text');
  if (G.phase === 'night') {
    const left = G.spawnQueue.length + G.enemies.filter(e => e.night && e.hp > 0).length;
    const nt = Math.max(0, Math.ceil(G.nightT || 0)), wk = (G.waveK || 0) + 1, bn = $('#btn-night');
    cb.parentElement.classList.add('night');
    if (G.lullT > 0) {
      ct.textContent = `第 ${nightNo()} 夜 · 第 ${wk} 波結束`; cb.style.width = (1 - G.lullT / CFG.WAVE_LULL) * 100 + '%'; cx.textContent = `第 ${wk + 1} 波 ${Math.ceil(G.lullT)} 秒後來襲`;
      bn.classList.remove('hidden'); bn.textContent = '下一波（N）';
    } else {
      ct.textContent = `第 ${nightNo()} 夜 · 第 ${wk}/${CFG.WAVES} 波 · ${G.waveDone ? '結束' : G.bossNight ? '首領波' : `剩 ${Math.floor(nt / 60)}:${String(nt % 60).padStart(2, '0')}`}`;
      cb.style.width = (1 - left / Math.max(1, G.nightTotal)) * 100 + '%'; cx.textContent = G.retreating ? '魔物撤退中…' : G.waveDone ? '今晚撐過了！' : `剩餘魔物 ${left}`;
      bn.classList.toggle('hidden', !G.waveDone); bn.textContent = '天亮（N）';
    }
  } else {
    const tl = Math.max(0, G.timer - (G.phase === 'day' ? CFG.DUSK_LEN : 0));
    ct.textContent = `第 ${nightNo()} 天 · ${G.phase === 'day' ? '白天' : '黃昏'}`; cb.parentElement.classList.remove('night');
    cb.style.width = (G.timer / CFG.DAY_LEN) * 100 + '%';
    cx.textContent = G.phase === 'day' ? `距離黃昏 ${Math.floor(tl / 60)}:${String(Math.floor(tl % 60)).padStart(2, '0')}` : `魔物將於 ${Math.ceil(G.timer)} 秒後來襲`;
    $('#btn-night').classList.toggle('hidden', G.phase !== 'day'); $('#btn-night').textContent = '提早入夜（N）';
  }
  const cd = $('#clock-dir');
  { const from = G.phase === 'night' ? (G.waveK || 0) + (G.lullT > 0 ? 1 : 0) : 0, L = [];
    if (G.waves) for (let k = from; k < G.waves.length; k++) { const W = G.waves[k], cur = G.phase === 'night' && k === G.waveK && !(G.lullT > 0);
      const fogged = cur && G.ev && G.ev.id === 'fog';
      L.push(`<div class="wv ${cur ? 'cur' : ''}">第 ${k + 1} 波：${fogged ? '<b style="color:#a090c0">濃霧中看不清</b>' : W.rev ? `<b style="color:#d03030">${sideText(W)}</b>` : '？'}${W.info ? `<div class="dim">${compText(W)}</div>` : W.boss && W.rev ? `<span class="dim">・首領</span>` : ''}</div>`); }
    if (G.ev && G.phase === 'night' && !(G.lullT > 0)) { const E = EVENTS[G.ev.id]; L.unshift(`<div class="wv-ev" style="color:${EV_CAT[E.cat][1]}">【${EV_CAT[E.cat][0]}】${E.name}<div class="dim">${E.desc}</div></div>`); }
    const canScout = G.phase !== 'night' && G.waves && G.waves.some(W => !W.info);
    const h = L.join('') + (canScout ? `<button class="btn small" id="btn-scout" ${G.res.zeny >= scoutCost() ? '' : 'disabled'}>偵察 ${scoutCost()}z（3 波方向與組成）</button>` : '');
    if (cd.dataset.h !== h) { cd.dataset.h = h; cd.innerHTML = h; } }
  { const ck = $('#clock'), ch = $('#core-hp'), top = ck.offsetTop + ck.offsetHeight + 6 + 'px'; if (ch.style.top !== top) ch.style.top = top;   // 營地水晶面板跟在時鐘下面
    const hit = G.coreHitT !== undefined && G.time - G.coreHitT < 10, show = hit || G.core.hp < G.core.maxhp * 0.5 || (selBld && selBld.type === 'core');   // 平常隱藏：被攻擊 10 秒內、或耐久不到一半才顯示
    ch.classList.toggle('hidden', !show); ch.classList.toggle('alarm', G.coreHitT !== undefined && G.time - G.coreHitT < 1.2); }
  // 主城
  $('#core-bar').style.width = G.core.hp / G.core.maxhp * 100 + '%'; $('#core-text').textContent = `${Math.ceil(G.core.hp)} / ${G.core.maxhp}`;
  // 資源
  const rb = $('#res-body');
  if (!rb.children.length) rb.innerHTML = RES_SHOW.map(k => `<div class="r" data-k="${k}"><img src="${iconSrc(RES[k].icon)}"><span>${RES[k].name}</span><b>0</b></div>`).join('');
  for (const el of rb.children) { const k = el.dataset.k, cp = capOf(k), v = G.res[k] || 0; el.querySelector('b').textContent = fmt(v) + (cp < Infinity ? ' / ' + fmt(cp) : ''); el.classList.toggle('full', cp < Infinity && v >= cp); el.style.display = (k === 'oride' && !G.res.oride) ? 'none' : ''; }
  { const cw = carryW(p), cm = carryMax(p), list = Object.keys(p.carry || {}).filter(k => p.carry[k] > 0); let el = $('#carry-line'); if (!el) { el = document.createElement('div'); el.id = 'carry-line'; rb.parentElement.appendChild(el); el.addEventListener('click', ev => { const sp = ev.target.closest('[data-drop]'); if (!sp || !G) return; const k = sp.dataset.drop; if (carryArm && carryArm.k === k && performance.now() - carryArm.t < 2500) { carryArm = null; discardCarry(k); } else carryArm = { k, t: performance.now() }; el.dataset.sig = ''; }); }
    if (carryArm && performance.now() - carryArm.t > 2500) { carryArm = null; el.dataset.sig = ''; }
    const sig = cw + '|' + cm + '|' + list.map(k => k + p.carry[k] + (resFull(k) ? 'F' : '')).join(',') + '|' + (carryArm ? carryArm.k : ''); if (el.dataset.sig !== sig) { el.dataset.sig = sig; el.innerHTML = `<div class="cw ${cw >= cm ? 'full' : ''}">負重 <b>${cw}</b> / ${cm}</div>` + (list.length ? `<div class="cl">${list.map(k => `<span data-drop="${k}" class="${carryArm && carryArm.k === k ? 'arm' : ''}" title="點兩下丟掉"><img src="${iconSrc(RES[k].icon)}">${p.carry[k]}${resFull(k) ? '<em>滿</em>' : ''}</span>`).join('')}</div><div class="small dim">${carryArm ? `再點一次丟掉${RES[carryArm.k].name}` : '回主城或倉庫附近自動存入・點兩下圖示丟掉'}</div>` : ''); } }
  updateMercHUD();
  // 技能列
  updateHotbar();
  // 詠唱條
  const cbar = $('#castbar');
  if (p.cast) { cbar.classList.remove('hidden'); cbar.querySelector('i').style.width = (p.cast.t / p.cast.dur * 100) + '%'; cbar.querySelector('span').textContent = SKILLS[p.cast.id].name; } else cbar.classList.add('hidden');
  // 提示
  let hint = '';
  if (p.dead > 0) hint = `復活倒數 ${Math.ceil(p.dead)} 秒`;
  else if (buildSel) hint = `放置【${BUILD[buildSel].name}】：左鍵放置（可拖曳）、右鍵 / Esc 取消`;
  else if (bpMode && bpMode.save) hint = '框選存藍圖：按住左鍵拖曳框住建築，放開就存檔；右鍵 / Esc 取消';
  else if (bpMode) hint = `放置藍圖【${bpMode.bp.name}】：左鍵放下（可連續放）、R 旋轉、右鍵 / Esc 取消`;
  else if (demolish) hint = '拆除模式：點建築拆除（返還一半資源）、點施工預定取消預定，右鍵取消';
  else { const n = nearestNode(p, 52); if (n && !p.gathering) hint = `按住空白鍵採集【${NODE_TYPES[n.type].name}】`; }
  $('#hint').textContent = hint;
  if (!$('#win-stats').classList.contains('hidden') && statsDirty) renderStats();
  if (!$('#win-build').classList.contains('hidden')) { if (buildDirty) renderBuild(); else refreshCosts('#build-body'); }
  if (!$('#win-bld').classList.contains('hidden')) refreshBld();
  if (!$('#win-equip').classList.contains('hidden') && invDirty) renderEquip();
  if (!$('#win-smith').classList.contains('hidden')) { if (smithDirty) renderSmith(); else refreshCosts('#smith-body'); }
  if (!$('#win-coll').classList.contains('hidden') && collDirty) renderColl();
}
let statsDirty = true, invDirty = true, buildDirty = true, smithDirty = true, collDirty = true;
// 只更新費用顏色與按鈕狀態（避免整個視窗重繪吃掉點擊）
function refreshCosts(root) {
  const r = $(root); if (!r) return;
  for (const el of r.querySelectorAll('[data-ck]')) el.classList.toggle('no', haveRes(el.dataset.ck) < +el.dataset.cv);
  for (const b of r.querySelectorAll('button[data-lock]')) { const row = b.closest('.rcp,.row,.bitem'); b.disabled = b.dataset.lock === '1' || !!(row && row.querySelector('.no')); }
}

function updateHotbar() {
  const p = G.player, sk = $('#skills');
  if (sk.dataset.job !== p.job) {
    sk.dataset.job = p.job;
    sk.innerHTML = JOBS[p.job].skills.map((id, i) => `<div class="slot" data-skill="${i}" data-tip="skill:${id}"><span class="key">${'QER'[i]}</span><img src="assets/skill/${SKILLS[id].icon}.png"><div class="cd"></div></div>`).join('');
    $('#potions').innerHTML = ['pot_r', 'pot_o', 'pot_b'].map((k, i) => `<div class="slot" data-pot="${k}" data-tip="pot:${k}"><span class="key">${i + 1}</span><img src="${iconSrc(RES[k].icon)}"><span class="num"></span></div>`).join('');
  }
  JOBS[p.job].skills.forEach((id, i) => {
    const el = sk.children[i], cd = p.cds[id] || 0;
    el.querySelector('.cd').style.height = (cd / SKILLS[id].cd * 100) + '%';
    el.classList.toggle('nosp', p.sp < SKILLS[id].sp);
  });
  for (const el of $('#potions').children) el.querySelector('.num').textContent = G.res[el.dataset.pot] || 0;
}

function usePotion(k) {
  const p = G.player; if (p.dead > 0 || !G.res[k]) return;
  if ((p.potCd || 0) > G.time) return; p.potCd = G.time + 0.4;
  if (k === 'pot_b') { if (p.sp >= p.maxsp) return; const v = Math.round((40 + p.maxsp * 0.25) * (1 + rs('potion'))); p.sp = Math.min(p.maxsp, p.sp + v); G.floats.push({ x: p.x, y: p.y - 80, t: 0, text: '+' + v + ' SP', color: '#80b0ff' }); }
  else { if (p.hp >= p.maxhp) return; const v = Math.round((k === 'pot_r' ? 60 + p.maxhp * 0.12 : 150 + p.maxhp * 0.25) * (1 + rs('potion'))); p.hp = Math.min(p.maxhp, p.hp + v); G.floats.push({ x: p.x, y: p.y - 80, t: 0, text: '+' + v, color: '#80ff90' }); }
  G.res[k]--; Audio_.play('potion', 0.5);
}

// ---------- 視窗 ----------
const WINS = ['stats', 'equip', 'build', 'smith', 'bld', 'help', 'settings', 'coll', 'heroes', 'look', 'newmem', 'research', 'changelog'];
function toggleWin(n) { const w = $('#win-' + n); if (w.classList.contains('hidden')) openWin(n); else closeWin(n); }
function openWin(n) {
  if (n === 'settings') { $('#set-run').classList.toggle('hidden', !G); $('#set-acc').classList.toggle('hidden', !!G); $('#set-accname').textContent = ACCOUNT.name; }
  if (n === 'changelog') renderChangelog();
  if (!G && !['coll', 'look', 'help', 'settings', 'changelog'].includes(n)) return;
  if (n === 'smith' && !hasBuilding('smithy')) { log('需要先建造鍛造台（B → 鍛造台）。可在鍛造台以外製作藥水。', 'warn'); }
  if (n === 'build') { $('#win-stats').classList.add('hidden'); }
  if (n === 'stats') { $('#win-build').classList.add('hidden'); }
  $('#win-' + n).classList.remove('hidden');
  statsDirty = invDirty = buildDirty = smithDirty = true;
  if (!G) { if (n === 'coll') renderColl(); if (n === 'look') renderLook(); return; }
  if (n === 'stats') renderStats(); if (n === 'equip') renderEquip(); if (n === 'build') renderBuild(); if (n === 'smith') renderSmith();
  if (n === 'coll') renderColl(); if (n === 'heroes') renderHeroes(); if (n === 'look') renderLook(); if (n === 'research') renderResearch();
}
function closeWin(n) { $('#win-' + n).classList.add('hidden'); if (n === 'look' && !G) { lookMemberCache = null; if ($('#lobby') && !$('#lobby').classList.contains('hidden')) renderLobby(); } if (n === 'coll') $('#cardview').classList.add('hidden'); if (n === 'bld') selBld = null; if (n === 'build') { setBuildSel(null); demolish = false; } hideTip(); }

function renderStats() {
  statsDirty = false;
  const p = G.player, S = p.S, b = p.bonus;
  const desc = { str: '物攻・採集量', agi: '攻速・迴避・移速', vit: '生命・防禦・回復', int: '魔攻・SP', dex: '命中・弓・詠唱・建造', luk: '爆擊・掉寶' };
  let h = '';
  for (const k of ['str', 'agi', 'vit', 'int', 'dex', 'luk']) {
    const c = statCost(p.st[k]);
    h += `<div class="stat-row"><b>${k.toUpperCase()}</b><span>${p.st[k]}</span><span class="bonus">${b[k] ? '+' + b[k] : ''}</span>
      <button class="btn small" data-stat="${k}" ${p.points >= c && p.st[k] < 99 ? '' : 'disabled'}>+</button><span class="desc">需 ${c} 點・${desc[k]}</span></div>`;
  }
  h += `<div class="row"><span class="lbl">剩餘點數</span><b>${p.points}</b><span class="small dim">（按住 Shift 一次加 5）</span></div>`;
  const aps = (1 / p.delay).toFixed(2);
  h += `<div class="derived">
    <div><span>ATK</span><b>${p.atk}</b></div><div><span>MATK</span><b>${p.matk}</b></div>
    <div><span>DEF</span><b>${p.def}</b></div><div><span>迴避</span><b>${p.flee.toFixed(1)}%</b></div>
    <div><span>爆擊</span><b>${p.crit.toFixed(1)}%</b></div><div><span>攻速</span><b>${aps} 次/秒</b></div>
    <div><span>Max HP</span><b>${p.maxhp}</b></div><div><span>Max SP</span><b>${p.maxsp}</b></div>
    <div><span>移動速度</span><b>${Math.round(p.speed)}</b></div><div><span>詠唱</span><b>${Math.round(p.castMul * 100)}%</b></div>
    <div><span>採集</span><b>${p.gatherAmt} 個 / ${p.gatherDelay.toFixed(2)}s</b></div><div><span>建造時間</span><b>${Math.round(p.buildMul * 100)}%</b></div><div><span>拾取距離</span><b>${Math.round(p.pickR || 110)}</b></div>
  </div>`;
  const ex = [];
  if (b.dmg) ex.push(`傷害 +${b.dmg}%`); if (b.boss) ex.push(`對首領 +${b.boss}%`); if (b.orc) ex.push(`對獸人 +${b.orc}%`); if (b.ranged) ex.push(`遠距離 +${b.ranged}%`);
  if (b.reduce) ex.push(`減傷 ${Math.min(60, b.reduce)}%`); if (b.stun) ex.push(`暈眩 ${b.stun}%`); if (b.poison) ex.push(`中毒 ${b.poison}%`); if (b.splash) ex.push('範圍普攻');
  if (b.meteor) ex.push(`隕石 ${b.meteor}%`); if (b.ironFind) ex.push(`撿鐵 ${b.ironFind}%`); if (b.cardRate) ex.push(`卡片掉率 +${b.cardRate}%`); if (b.regen) ex.push(`HP 回復 ${b.regen > 0 ? '+' : ''}${b.regen}%`);
  if (ex.length) h += `<div class="small" style="margin-top:5px;color:#2a7a2a">卡片效果：${ex.join('・')}</div>`;
  const sets = activeSets(G.equip); if (sets.length) h += `<div class="small setline">套裝：${sets.map(x => '【' + x.name + '】').join('')}</div>`;
  h += `<div class="small dim" style="margin-top:3px">圖鑑：裝備 ${collCount('eq')}/${collTotal('eq')}・卡片 ${collCount('card')}/${collTotal('card')}（J 開啟）</div>`;
  $('#stats-body').innerHTML = h;
}
function addStat(k, times = 1) {
  const p = G.player;
  for (let i = 0; i < times; i++) { const c = statCost(p.st[k]); if (p.points < c || p.st[k] >= 99) break; p.points -= c; p.st[k]++; }
  const hpF = p.hp / p.maxhp, spF = p.sp / p.maxsp; recalc(); p.hp = p.maxhp * hpF; p.sp = p.maxsp * spF; renderStats();
}

function itemName(it) { const n = itemSlots(it); return (it.rf ? `+${it.rf} ` : '') + (it.crafted ? '基本的' : '') + ITEMNAMES[it.id] + (n ? ` [${n}]` : ''); }
function slotPips(it) { const n = itemSlots(it); if (!n) return ''; const c = it.cards || []; let h = '<span class="pips">'; for (let i = 0; i < n; i++) h += `<i class="${c[i] ? 'on' : ''}"></i>`; return h + '</span>'; }
function canEquip(it) { const e = EQ[it.id], j = G.player.job; if (e.job && e.job !== j) return false; if (e.slot === 'shield' && j === 'archer') return false; return true; }
function itemScore(it) { if (!it) return -1; const e = EQ[it.id]; let s = (e.atk || 0) * (1 + it.rf * 0.08) + (e.matk || 0) * (1 + it.rf * 0.08) + (e.def || 0) * 1.5 + it.rf * 3 + (e.hp || 0) / 20 + (e.sp || 0) / 10 + (e.spd || 0); if (e.bonus) for (const k in e.bonus) s += e.bonus[k] * 4; s += (it.cards ? it.cards.length : 0) * 12; if (it.fx) for (const k in it.fx) s += it.fx[k] * (['atk', 'matk', 'hp', 'sp'].includes(k) ? 0.3 : 3); return s; }
function slotFor(it) { const e = EQ[it.id]; if (e.slot !== 'acc') return e.slot; if (!G.equip.acc1) return 'acc1'; if (!G.equip.acc2) return 'acc2'; return itemScore(G.equip.acc1) <= itemScore(G.equip.acc2) ? 'acc1' : 'acc2'; }
function isUpgrade(it) { const s = slotFor(it); return itemScore(it) > itemScore(G.equip[s]); }
function equipItem(uid) {
  const i = G.inv.findIndex(x => x.uid === uid); if (i < 0) return; const it = G.inv[i];
  if (!canEquip(it)) { log('你的職業無法裝備這個。', 'warn'); return; }
  const s = slotFor(it); const old = G.equip[s];
  G.inv.splice(i, 1); if (old) G.inv.push(old); G.equip[s] = it;
  const p = G.player, hpF = p.hp / p.maxhp, spF = p.sp / p.maxsp; recalc(); p.hp = p.maxhp * hpF; p.sp = p.maxsp * spF;
  Audio_.play('equip', 0.6); invDirty = true; renderEquip();
}
function unequip(s) {
  const it = G.equip[s]; if (!it) return;
  if (s === 'weapon') { log('武器不能卸下（可直接換上別把）。'); return; }
  if (G.inv.length >= 60) { log('背包已滿。', 'warn'); return; }
  delete G.equip[s]; G.inv.push(it);
  const p = G.player, hpF = p.hp / p.maxhp, spF = p.sp / p.maxsp; recalc(); p.hp = p.maxhp * hpF; p.sp = p.maxsp * spF;
  invDirty = true; renderEquip();
}
function salvage(uid) {
  const i = G.inv.findIndex(x => x.uid === uid); if (i < 0) return; const it = G.inv[i], e = EQ[it.id];
  const iron = Math.max(1, Math.floor(e.tier * 1.5 + it.rf)), jelly = e.tier * 2;
  G.inv.splice(i, 1); G.res.iron += iron; G.res.jelly += jelly; G.res.zeny += e.tier * 20;
  if (it.cards && it.cards.length) { for (const c of it.cards) G.cards[c] = (G.cards[c] || 0) + 1; log(`取回 ${it.cards.length} 張卡片。`, 'card'); }
  log(`分解 ${itemName(it)}：鐵 ${iron}、傑勒比結晶 ${jelly}、${e.tier * 20} Zeny`, 'item');
  invDirty = true; renderEquip(); hideTip();
}
function renderEquip() {
  invDirty = false;
  const slotHTML = s => {
    const it = G.equip[s];
    return `<div class="eq-slot ro" ${it ? `data-tip="item:${it.uid}"` : ''}>${it ? `<img src="${iconSrc(it.id)}"><span class="r${rarOf(it)}">${itemName(it)}</span>${slotPips(it)}` : `<span class="ph">${SLOT_NAME[s]}</span>`}</div>`;
  };
  let h = `<div class="eq-wrap"><div class="eq-col">${EQ_LEFT.map(slotHTML).join('')}</div>
    <div class="eq-mid"><canvas id="eq-doll" width="110" height="130"></canvas><div class="small dim">Lv ${G.player.lv} ${JOBS[G.player.job].name}</div></div>
    <div class="eq-col">${EQ_RIGHT.map(slotHTML).join('')}</div></div>`;
  h += `<div class="small dim" style="margin-top:4px">遠征中不能更換裝備。裝備配置、插卡請在大廳進行。</div>`;
  h += `<div class="row small" style="margin-top:6px"><b class="lbl">戰利品</b><span class="dim">裝備 ${G.inv.length} 件（遠征結束後送進倉庫，輸了也保留）</span></div>`;
  const sorted = [...G.inv].sort((a, b) => EQ[b.id].tier - EQ[a.id].tier || a.id - b.id);
  h += sorted.length ? `<div class="inv">${sorted.map(it => `<div class="it rb${rarOf(it)}" data-tip="item:${it.uid}"><img src="${iconSrc(it.id)}">${it.rf ? `<span class="rf">+${it.rf}</span>` : ''}${slotPips(it)}</div>`).join('')}</div>` : '<div class="small dim">還沒有撿到裝備。</div>';
  h += `<div class="row small mats" style="margin-top:4px"><b class="lbl">精煉材料</b>${['ori', 'elu', 'bless'].map(k => `<span><img src="${iconSrc(MATS[k].icon)}">${MATS[k].name} <b>${G.mats[k] || 0}</b></span>`).join('')}</div>`;
  const cids = Object.keys(G.cards).filter(k => G.cards[k] > 0);
  h += `<div class="row small" style="margin-top:6px"><b class="lbl">卡片</b></div>`;
  h += cids.length ? `<div class="inv cards">${cids.map(c => `<div class="it" data-tip="card:${c}" data-cardview="${c}"><img class="cart" src="assets/card/${c}.jpg"><span class="cnt">${G.cards[c]}</span></div>`).join('')}</div>` : '<div class="small dim">還沒有卡片。打倒魔物有機會掉落。</div>';
  $('#equip-body').innerHTML = h;
  const c = $('#eq-doll').getContext('2d'); c.imageSmoothingEnabled = false;
  const p = G.player; preloadDoll(p.job, p.sex, p.look, G.equip);
  const dr = () => { c.clearRect(0, 0, 110, 130); drawDoll(c, p.job, p.sex, p.look, G.equip, 'ready', 0, 55, 118, { scale: 1.1 }); }; dr(); setTimeout(dr, 300);
}
function renderBuild() {
  buildDirty = false;
  let h = bpBuildHTML() + `<div class="blist">`;
  for (const k of BUILD_ORDER) {
    const d = BUILD[k], lock = d.req && !hasBuilding(d.req), uniqDone = d.unique && G.buildings.some(b => b.type === k);
    const cap = bldCap(k), cnt = cap < Infinity ? bldCount(k) : 0, full = cnt >= cap;
    const capTxt = cap < Infinity ? ` <span class="small" style="color:${full ? '#c33' : '#8a7a5a'}">${cnt}/${cap}${capGroup(k) === 'wall' ? '（柵欄＋石牆）' : ''}</span>` : '';
    h += `<div class="bitem ${buildSel === k ? 'sel' : ''} ${lock || uniqDone || full ? 'lock' : ''}" data-build="${k}" title="${full ? '已達上限：升級營地水晶或研究「城防規劃」「產業規劃」可以提高上限' : ''}">
      <canvas width="40" height="40" data-bicon="${k}"></canvas>
      <div style="flex:1"><div class="nm">${d.name}${uniqDone ? '（已建造）' : ''}${capTxt}</div><div class="ds">${d.desc}</div>${costHTML(d.cost)}${lock ? ` <span class="small" style="color:#c33">需要${BUILD[d.req].name}</span>` : ''}</div></div>`;
  }
  h += `</div><div class="small dim" style="margin-top:4px">數量上限：強化營地水晶、研究「城防規劃」（防禦塔、牆、祈禱所）與「產業規劃」（工廠、倉庫、熔爐）可以提高。</div><div class="row" style="margin-top:6px"><button class="btn small ${demolish ? 'on' : ''}" id="btn-demolish">拆除模式</button><span class="small dim">建造時間受 DEX 影響</span></div>`;
  const body = $('#build-body');
  if (body.dataset.h !== h) {
    body.innerHTML = h; body.dataset.h = h;
    for (const cv of body.querySelectorAll('canvas[data-bicon]')) drawBuildIcon(cv, cv.dataset.bicon);
  }
}
function drawBuildIcon(cv, type) {
  const save = ctx; const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
  ctx = c; const sc = 0.55;
  c.save(); c.translate(20, 34); c.scale(sc, sc);
  const b = { type, x: 0, y: 0, gx: 0, gy: 0, lv: 1, done: 1, hp: 1, maxhp: 1, animT: 0, uid: 0 };
  const sel = selBld; selBld = null;
  try { drawBuilding(b); } catch (e) { }
  selBld = sel; c.restore(); ctx = save;
}
function setBuildSel(k) { buildSel = k; if (k) { demolish = false; bpMode = null; } buildDirty = true; renderBuild(); }

// 建築資訊
let selBld = null;
function selectBuilding(b) {
  selBld = b; b._uiSt = null; const w = $('#win-bld'); w.classList.remove('hidden');
  w.style.left = clamp(mouse.x + 20, 10, VW - 270) + 'px'; w.style.top = clamp(mouse.y - 60, 10, VH - 220) + 'px';
  renderBld();
}
function renderBld() {
  const b = selBld; if (!b || !G.buildings.includes(b)) { closeWin('bld'); return; }
  if (b.type === 'core') {
    $('#bld-title').textContent = '營地水晶（主城）';
    $('#bld-body').innerHTML = `<div>耐久 <b id="bld-hp">${Math.ceil(b.hp)} / ${b.maxhp}</b></div><div class="small dim">營地的核心，被打破就遊戲結束。每天黎明回復 15%。</div>
      <div class="row"><button class="btn" data-bact="repair" data-lock="${b.hp >= b.maxhp ? 1 : 0}" ${b.hp >= b.maxhp ? 'disabled' : ''}>修理</button> ${costHTML(repairCost(b))}</div>
      <div class="row"><button class="btn" data-bact="coreup" data-lock="0">強化（Lv${b.lv || 1} → ${(b.lv || 1) + 1}）</button> ${costHTML(coreUpCost())}</div>
      <div class="small dim">每次強化：耐久上限 +500；建築上限 弓箭哨塔 +2、魔法塔 +1、祈禱所 +1、營火 +1、柵欄＋石牆 +6。</div>`;
    return;
  }
  const d = BUILD[b.type];
  $('#bld-title').textContent = `${d.name}${b.lv > 1 ? ' Lv' + b.lv : ''}`;
  let h = `<div>耐久 <b id="bld-hp">${Math.ceil(b.hp)} / ${b.maxhp}</b>${b.done < 1 ? `（建造中）` : ''}</div><div class="small dim">${d.desc}</div>`;
  if (d.dmg) h += `<div class="small">傷害 <b>${d.dmg[b.lv - 1]}</b>${b.lv < d.dmg.length ? ` → ${d.dmg[b.lv]}` : ''}・射程 ${d.range}・每 ${d.rate} 秒</div>`;
  if (d.work) h += workerPanel(b);
  if (b.type === 'storage') h += `<div class="small">上限增加：${Object.keys(STORE_ADD).map(k => `${RES[k].name} +${STORE_ADD[k] * b.lv}`).join('、')}</div>`;
  if (d.smelt) h += `<div class="row"><button class="btn small" data-bact="oride" data-lock="0" ${(G.mats.ori || 0) < 1 ? 'disabled' : ''}>熔煉神之金屬原石 → 神之金屬</button><span class="small dim">用掉 1 個戰利品原石（持有 ${G.mats.ori || 0}），不能再帶回傭兵團精煉</span></div>`;
  if (b.type === 'smithy') h += `<div class="small">可製作 ${b.lv + 1} 階以下的裝備</div>`;
  if (d.smelt) h += `<div class="small">每 ${(d.smelt / (1 + (b.lv - 1) * 0.7)).toFixed(1)} 秒熔出 ${b.lv >= 3 ? 2 : 1} 個鐵</div><div class="row"><button class="btn small" data-bact="toggle">${b.on === false ? '▶ 開始熔煉' : '■ 暫停熔煉'}</button><span class="small dim">${b.on === false ? '已暫停' : '運作中'}</span></div>`;
  if (b.type === 'market') h += `<div class="small">交易在鍛造視窗（F）的「交易」分頁。每天黎明送來鐵。</div>`;
  if (b.type === 'lab') { const q = G.rs.q[0]; h += `<div class="row"><button class="btn" data-open="research">開啟研究（U）</button>${q ? `<span class="small">研究中：${RTREE[q.id].name}${G.rs.q.length > 1 ? `（隊列 ${G.rs.q.length}）` : ''}</span>` : '<span class="small dim">目前沒有研究</span>'}</div>${q ? `<div class="bar time" id="rs-bar"><i style="width:${q.t / q.dur * 100}%"></i><span>${Math.ceil(q.dur - q.t)} 秒</span></div>` : ''}`; }
  const up = d.up && d.up[b.lv - 1];
  if (up) h += `<div class="row"><button class="btn" data-bact="up" data-lock="${b.done < 1 ? 1 : 0}" ${b.done < 1 || !canAfford(up) ? 'disabled' : ''}>升級到 Lv${b.lv + 1}</button> ${costHTML(up)}</div>`;
  else if (d.up) h += `<div class="small dim">已達最高等級</div>`;
  if (up && b.done >= 1) { const same = sameUpgradable(b); if (same.length > 1) h += `<div class="row"><button class="btn" data-bact="upall" data-lock="0" ${!canAfford(up) ? 'disabled' : ''}>升級全部同類（${same.length} 棟）</button> ${costHTML(mulCost(up, same.length))}</div><div class="small dim">所有 Lv${b.lv} 的${d.name}一起升級；材料不夠時，能升幾棟就升幾棟（離基地近的先升）。</div>`; }
  h += `<div class="row"><button class="btn" data-bact="repair" data-lock="${b.hp >= b.maxhp || b.done < 1 ? 1 : 0}" ${b.hp >= b.maxhp || b.done < 1 ? 'disabled' : ''}>修理</button> ${costHTML(repairCost(b))}</div>`;
  h += `<div class="row"><button class="btn" data-bact="demolish">拆除</button><span class="small dim">返還一半資源</span></div>`;
  $('#bld-body').innerHTML = h;
}
function refreshBld() {
  const b = selBld; if (!b || !G.buildings.includes(b)) { closeWin('bld'); return; }
  const st = (b.done >= 1 ? 'd' : 'b') + '|' + (b.wq || 0) + '|' + (b.type === 'lab' && G.rs.q[0] ? G.rs.q[0].id + G.rs.q.length : '') + '|' + (BUILD[b.type] && BUILD[b.type].work ? workersOf(b).length + ':' + (G.wtr && G.wtr[b.type] ? G.wtr[b.type].k : '') + ':' + (b.wm || 1) + (b.wmKeep ? 'k' : '') + ':' + wtech(b, 'reach') : '');
  if (st !== b._uiSt || b._uiFull !== (b.hp >= b.maxhp)) { b._uiSt = st; b._uiFull = b.hp >= b.maxhp; renderBld(); return; }
  const setBar = (id, f, sec) => { const el = $(id); if (!el) return; el.querySelector('i').style.width = clamp(f, 0, 1) * 100 + '%'; el.querySelector('span').textContent = Math.ceil(sec) + ' 秒'; };
  if (b.wq) setBar('#wq-bar', (b.wt || 0) / WORK.time, WORK.time - (b.wt || 0));
  { const r = G.wtr && G.wtr[b.type]; if (r) setBar('#wt-bar', r.t / r.dur, r.dur - r.t); }
  if (b.type === 'lab' && G.rs.q[0]) setBar('#rs-bar', G.rs.q[0].t / G.rs.q[0].dur, G.rs.q[0].dur - G.rs.q[0].t);
  { const ws = $('#w-sum'); if (ws) { const v = workerSummary(b); if (ws.innerHTML !== v) ws.innerHTML = v; } }
  const el = $('#bld-hp'); if (el) el.textContent = `${Math.ceil(b.hp)} / ${b.maxhp}`;
  refreshCosts('#bld-body');
}
function repairCost(b) {
  const miss = 1 - b.hp / b.maxhp; if (b.type === 'core') return { stone: Math.ceil(miss * 60), wood: Math.ceil(miss * 40) };
  const c = {}; for (const k in BUILD[b.type].cost) c[k] = Math.ceil(BUILD[b.type].cost[k] * miss * 0.5 * b.lv * (1 - rs('repair'))); return c;
}
function coreUpCost() { const n = (G.core.lv || 1); return { stone: 30 * n, iron: 6 * n, jelly: 10 * n }; }
function bldAction(a) {
  const b = selBld; if (!b) return;
  if (a === 'repair') { const c = repairCost(b); if (!canAfford(c)) return log('資源不足。', 'warn'); pay(c); b.hp = b.maxhp; Audio_.play('build', 0.5); }
  if (a === 'coreup') { const c = coreUpCost(); if (!canAfford(c)) return log('資源不足。', 'warn'); pay(c); b.lv = (b.lv || 1) + 1; b.maxhp += 500; b.hp += 500; buildDirty = true; Audio_.play('refine_ok', 0.6); log('營地水晶強化完成！耐久上限 +500，防禦建築上限提高。', 'sys'); }
  if (a === 'up') {
    const d = BUILD[b.type], c = d.up[b.lv - 1]; if (!c) return; if (!canAfford(c)) return log('資源不足。', 'warn');
    upgradeOne(b); Audio_.play('refine_ok', 0.6); log(`${d.name} 升級到 Lv${b.lv}！`, 'sys');
  }
  if (a === 'upall') {
    const d = BUILD[b.type], lv = b.lv, same = sameUpgradable(b); let n = 0;
    for (const o of same) { const c = d.up[o.lv - 1]; if (!c || !canAfford(c)) break; upgradeOne(o); n++; }
    if (!n) return log('資源不足。', 'warn');
    Audio_.play('refine_ok', 0.6); log(`${n} 棟${d.name}升級到 Lv${lv + 1}！${n < same.length ? `（材料不夠，還有 ${same.length - n} 棟沒升）` : ''}`, 'sys');
  }
  if (a === 'hire') { if (workersOf(b).length + (b.wq || 0) >= workerCap(b) || (b.wq || 0) >= RS_QMAX) return; if (!canAfford(WORK.cost)) return log('Zeny 不足。', 'warn'); pay(WORK.cost); b.wq = (b.wq || 0) + 1; Audio_.play('build', 0.4); }
  if (a.startsWith('wt_')) startWtech(b, a.slice(3));
  if (a === 'wtcancel') cancelWtech(b.type);
  if (/^wm[123]$/.test(a)) { const k = +a[2]; if (k > wtech(b, 'reach') + 1) return; b.wm = k; for (const w of workersOf(b)) w.node = null; log(`${BUILD[b.type].name}：採集模式改為【${WMODE[k].name}】（範圍 ${Math.round(workR(b) / T)} 格）${k > 1 && !b.wmKeep ? '，到明天黎明恢復標準' : ''}。`, 'sys'); }
  if (a === 'wmkeep') b.wmKeep = !b.wmKeep;
  if (a === 'oride') { if ((G.mats.ori || 0) < 1) return; G.mats.ori--; if (G.siteMats && G.siteMats.ori > 0) G.siteMats.ori--; addRes('oride', 1, b.x, b.y - 55); invDirty = true; Audio_.play('refine_ok', 0.6); log('熔煉出 1 個神之金屬（這次遠征中使用）。', 'item'); }
  if (a === 'demolish') demolishB(b);
  if (a === 'toggle') b.on = b.on === false;
  renderBld();
}
function sameUpgradable(b) { return G.buildings.filter(o => o.type === b.type && o.lv === b.lv && o.done >= 1).sort((p, q) => dist(p, G.core) - dist(q, G.core)); }
function mulCost(c, n) { const o = {}; for (const k in c) o[k] = c[k] * n; return o; }
function upgradeOne(o) { const c = BUILD[o.type].up[o.lv - 1]; pay(c); o.lv++; const nm = bldMaxHp(o.type, o.lv); o.hp += nm - o.maxhp; o.maxhp = nm; }
function demolishB(b) {
  if (b.type === 'core') return;
  const d = BUILD[b.type]; const frac = b.done < 1 ? 1 : (0.5 + rs('recycle')) * (b.hp / b.maxhp);
  for (const k in d.cost) G.res[k] += Math.floor(d.cost[k] * frac);
  destroyBuilding(b, false); log(`拆除了 ${d.name}。`);
}

// ---------- 鍛造 ----------
let smithTab = 'potion';  // 裝備鑄造、精煉、插卡已移到大廳（局外）
function craftCost(e) {
  const t = e.tier;
  const c = { iron: t * 3 + (e.slot === 'weapon' ? 2 : 0), wood: 4 * t, jelly: 3 * t, zeny: 60 * t * t };
  if (e.slot === 'acc') { c.jelly += 4 * t; c.iron -= t; }
  if (t >= 5) c.oride = e.slot === 'weapon' ? 2 : 1;
  return c;
}
function refineCost(it) { const e = EQ[it.id]; return { iron: (it.rf + 1) * (e.slot === 'weapon' ? 2 : 1) + e.tier, zeny: 100 * (it.rf + 1) * e.tier }; }
const REFINE_RATE = [100, 100, 100, 100, 85, 65, 50, 35, 25, 15];
function renderSmith() {
  smithDirty = false;
  const sl = smithLv();
  let h = `<div class="tabs">${[['potion', '藥水'], ['shop', '交易']].map(([k, n]) => `<button class="btn ${smithTab === k ? 'on' : ''}" data-stab="${k}">${n}</button>`).join('')}</div>`;
  const noSmith = !sl && smithTab !== 'potion' && smithTab !== 'shop';
  if (noSmith) h += `<div class="small" style="color:#c33;margin-bottom:4px">需要先建造鍛造台（目前只能做藥水）。</div>`;
  h += '<div class="recipes">';
  if (smithTab === 'smelt') {
    h += '<div class="small dim">熔鐵改由熔爐自動進行；神之金屬在熔爐用戰利品原石熔煉。</div>';
  } else if (smithTab === 'refine') {
    const all = [...EQUIP_SLOTS.filter(s => G.equip[s]).map(s => G.equip[s]), ...G.inv.filter(canEquip)];
    if (!all.length) h += '<div class="dim">沒有可精煉的裝備。</div>';
    for (const it of all) {
      const eqd = EQUIP_SLOTS.some(s => G.equip[s] === it);
      if (it.rf >= 10) { h += `<div class="rcp"><img class="ic" src="${iconSrc(it.id)}"><span class="nm t${EQ[it.id].tier}">${itemName(it)}</span><span class="st">已達 +10</span></div>`; continue; }
      h += recipeRow('rf:' + it.uid, iconSrc(it.id), itemName(it) + (eqd ? ' (E)' : ''), `成功率 ${REFINE_RATE[it.rf]}%${it.rf >= 4 ? '・失敗 -1' : ''}`, refineCost(it), !sl, `data-tip="item:${it.uid}"`, EQ[it.id].tier);
    }
  } else if (smithTab === 'card') {
    h += renderCardTab(sl);
  } else if (smithTab === 'shop') {
    const mk = G.buildings.find(b => b.type === 'market' && b.done >= 1);
    if (!mk) h += `<div class="small" style="color:#c33">需要先建造「商隊馬車」才能交易。</div>`;
    const disc = mk && mk.lv >= 2 ? (mk.lv >= 3 ? 0.65 : 0.8) : 1, z = v => ({ zeny: Math.round(v * disc) });
    h += `<div class="small dim" style="margin:2px 0 4px">購買${disc < 1 ? `（商隊 Lv${mk.lv} 折扣 ${Math.round((1 - disc) * 100)}%）` : ''}</div>`;
    h += recipeRow('buy:iron:1', iconSrc(998), '買 鐵 ×1', '', z(70), !mk);
    h += recipeRow('buy:iron:10', iconSrc(998), '買 鐵 ×10', '', z(650), !mk);
    h += recipeRow('buy:ore:10', iconSrc(1002), '買 鐵礦石 ×10', '', z(300), !mk);
    h += recipeRow('buy:herb:5', iconSrc(507), '買 紅色藥草 ×5', '', z(100), !mk);
    h += recipeRow('buy:jelly:10', iconSrc(909), '買 傑勒比結晶 ×10', '', z(350), !mk);
    h += `<div class="small dim" style="margin:6px 0 4px">賣出多餘資源</div>`;
    h += recipeRow('sell:wood:20', iconSrc(1019), '賣 木材 ×20', '得 80 Zeny', { wood: 20 }, !mk);
    h += recipeRow('sell:stone:20', iconSrc(7049), '賣 石頭 ×20', '得 100 Zeny', { stone: 20 }, !mk);
    h += recipeRow('sell:jelly:20', iconSrc(909), '賣 傑勒比結晶 ×20', '得 300 Zeny', { jelly: 20 }, !mk);
  } else if (smithTab === 'potion') {
    h += recipeRow('pot_r', iconSrc(501), '紅色藥水 ×2', '回復少量 HP', { herb: 2 }, false);
    h += recipeRow('pot_o', iconSrc(502), '赤色藥水 ×1', '回復大量 HP', { herb: 3, jelly: 2, zeny: 50 }, false);
    h += recipeRow('pot_b', iconSrc(505), '藍色藥水 ×1', '回復 SP', { herb: 2, jelly: 4, zeny: 150 }, false);
  } else {
    const job = G.player.job;
    const list = Object.values(EQ).filter(e => smithTab === 'weapon' ? (e.slot === 'weapon' && e.job === job) : smithTab === 'acc' ? e.slot === 'acc' : (e.slot !== 'weapon' && e.slot !== 'acc' && !(e.slot === 'shield' && job === 'archer')));
    list.sort((a, b) => a.tier - b.tier || ['head', 'armor', 'shield', 'garment', 'shoes', 'weapon', 'acc'].indexOf(a.slot) - ['head', 'armor', 'shield', 'garment', 'shoes', 'weapon', 'acc'].indexOf(b.slot));
    for (const e of list) {
      const lock = e.tier > sl + 1;
      h += recipeRow('craft:' + e.id, iconSrc(e.id), ITEMNAMES[e.id], `${e.tier} 階${lock ? `・需鍛造台 Lv${e.tier - 1}` : ''}・${statLine(e)}`, craftCost(e), lock || !sl, `data-tip="eq:${e.id}"`, e.tier);
    }
  }
  h += '</div>';
  const body = $('#smith-body'); const sc = body.querySelector('.recipes') ? body.querySelector('.recipes').scrollTop : 0;
  body.innerHTML = h; const r = body.querySelector('.recipes'); if (r) r.scrollTop = sc;
}
let cardSel = null;
function allItems() { return [...['weapon', 'armor', 'shield', 'head', 'garment', 'shoes', 'acc1', 'acc2'].filter(s => G.equip[s]).map(s => G.equip[s]), ...G.inv]; }
function insertCost(it) { return { zeny: 100 * EQ[it.id].tier }; }
function removeCost(it) { return { zeny: 600 * EQ[it.id].tier }; }
function renderCardTab(sl) {
  let h = '';
  const items = allItems().filter(it => itemSlots(it) > 0);
  if (!items.length) return '<div class="dim">沒有可以插卡的裝備（有 [n] 標記的裝備才有插槽）。</div>';
  let sel = items.find(it => it.uid === cardSel); if (!sel) { sel = items[0]; cardSel = sel.uid; }
  h += '<div class="small dim">1. 選擇裝備</div><div class="cardsel">';
  for (const it of items) {
    const eqd = EQUIP_SLOTS.some(s => G.equip[s] === it);
    h += `<div class="cs ${it === sel ? 'sel' : ''}" data-craft="sel:${it.uid}" data-tip="item:${it.uid}"><img src="${iconSrc(it.id)}"><span class="r${rarOf(it)}">${itemName(it)}${eqd ? ' (E)' : ''}</span>${slotPips(it)}</div>`;
  }
  h += '</div>';
  const e = EQ[sel.id], ns = itemSlots(sel), cur = sel.cards || (sel.cards = []);
  h += `<div class="small dim" style="margin-top:6px">2. ${itemName(sel)} 的插槽（${cur.length}/${ns}）</div>`;
  cur.forEach((c, i) => { h += `<div class="rcp"><img class="ic" src="${iconSrc(CARD_ICON)}"><span class="nm" style="color:#b07a00">${cardName(c)}</span><span class="st" style="width:180px">${CARDS[c].desc}</span>${costHTML(removeCost(sel))}<button class="btn small" data-craft="rem:${sel.uid}:${i}" data-lock="${sl ? 0 : 1}" ${sl && canAfford(removeCost(sel)) ? '' : 'disabled'}>拆下</button></div>`; });
  if (cur.length >= ns) h += '<div class="small dim">插槽已滿。</div>';
  else {
    const slotType = e.slot;
    const avail = Object.keys(G.cards).filter(c => G.cards[c] > 0 && CARDS[c] && CARDS[c].slot === slotType);
    h += `<div class="small dim" style="margin-top:6px">3. 可插入的${CARD_SLOT_NAME[slotType]}卡片</div>`;
    if (!avail.length) h += `<div class="small dim">沒有可以插在${CARD_SLOT_NAME[slotType]}上的卡片。</div>`;
    for (const c of avail) h += recipeRow(`ins:${sel.uid}:${c}`, iconSrc(CARD_ICON), `${cardName(c)} ×${G.cards[c]}`, CARDS[c].desc, insertCost(sel), !sl, `data-tip="card:${c}"`).replace('>製作<', '>插入<');
  }
  return h;
}
function statLine(e) {
  const a = []; if (e.atk) a.push('ATK ' + e.atk); if (e.matk) a.push('MATK ' + e.matk); if (e.def) a.push('DEF ' + e.def);
  if (e.bonus) for (const k in e.bonus) a.push(k.toUpperCase() + '+' + e.bonus[k]);
  if (e.hp) a.push('HP+' + e.hp); if (e.sp) a.push('SP+' + e.sp); if (e.spd) a.push('移速+' + e.spd);
  return a.join(' ');
}
function recipeRow(key, icon, name, st, cost, disabled, extra = '', tier = 0) {
  return `<div class="rcp" ${extra}><img class="ic" src="${icon}"><span class="nm ${tier ? 't' + tier : ''}">${name}</span><span class="st">${st}</span>${costHTML(cost)}<button class="btn small" data-craft="${key}" data-lock="${disabled ? 1 : 0}" ${disabled || !canAfford(cost) ? 'disabled' : ''}>製作</button></div>`;
}
function doCraft(key) {
  const R = G.res;
  const tryPay = c => { if (!canAfford(c)) { log('材料不足。', 'warn'); return false; } pay(c); return true; };
  if (key === 'smelt1' && tryPay({ ore: 2, wood: 1 })) { R.iron += 1; Audio_.play('build', 0.5); }
  else if (key === 'smelt5' && tryPay({ ore: 10, wood: 5 })) { R.iron += 5; Audio_.play('build', 0.5); }
  else if (key === 'oride' && tryPay({ iron: 25, jelly: 30, zeny: 3000 })) { R.oride += 1; Audio_.play('refine_ok', 0.6); }
  else if (key === 'pot_r' && tryPay({ herb: 2 })) { R.pot_r += 2; Audio_.play('potion', 0.4); }
  else if (key === 'pot_o' && tryPay({ herb: 3, jelly: 2, zeny: 50 })) { R.pot_o += 1; Audio_.play('potion', 0.4); }
  else if (key === 'pot_b' && tryPay({ herb: 2, jelly: 4, zeny: 150 })) { R.pot_b += 1; Audio_.play('potion', 0.4); }
  else if (key.startsWith('sel:')) { cardSel = +key.slice(4); }
  else if (key.startsWith('ins:')) {
    const [, uid, c] = key.split(':'); const it = allItems().find(x => x.uid === +uid); if (!it || !(G.cards[c] > 0)) return;
    it.cards = it.cards || []; if (it.cards.length >= itemSlots(it)) return;
    if (!tryPay(insertCost(it))) return;
    G.cards[c]--; it.cards.push(+c); Audio_.play('refine_ok', 0.7); log(`把 ${cardName(c)} 插入 ${itemName(it)}。`, 'card');
    const p = G.player, hpF = p.hp / p.maxhp; recalc(); p.hp = p.maxhp * hpF; invDirty = true;
  } else if (key.startsWith('rem:')) {
    const [, uid, idx] = key.split(':'); const it = allItems().find(x => x.uid === +uid); if (!it || !it.cards[+idx]) return;
    if (!tryPay(removeCost(it))) return;
    const c = it.cards.splice(+idx, 1)[0]; G.cards[c] = (G.cards[c] || 0) + 1; Audio_.play('equip', 0.6); log(`從 ${itemName(it)} 拆下 ${cardName(c)}。`, 'card');
    const p = G.player, hpF = p.hp / p.maxhp; recalc(); p.hp = p.maxhp * hpF; invDirty = true;
  } else if (key.startsWith('buy:')) {
    const [, k, n] = key.split(':'); const mk = G.buildings.find(b => b.type === 'market' && b.done >= 1); if (!mk) return;
    const disc = (mk.lv >= 2 ? (mk.lv >= 3 ? 0.65 : 0.8) : 1) * (1 - rs('trade')), price = { iron1: 70, iron10: 650, ore10: 300, herb5: 100, jelly10: 350 }[k + n];
    if (tryPay({ zeny: Math.round(price * disc) })) { G.res[k] += +n; Audio_.play('deposit', 0.5); }
  } else if (key.startsWith('sell:')) {
    const [, k, n] = key.split(':'); if (!hasBuilding('market')) return;
    if (tryPay({ [k]: +n })) { G.res.zeny += { wood: 80, stone: 100, jelly: 300 }[k]; Audio_.play('deposit', 0.5); }
  }
  else if (key.startsWith('craft:')) {
    const e = EQ[+key.slice(6)]; if (G.inv.length >= 60) return log('背包已滿。', 'warn');
    if (tryPay(craftCost(e))) {
      const luk = G.player.S.luk, r = Math.random();
      const rf = r < 0.05 + luk / 500 ? 2 : r < 0.25 + luk / 200 ? 1 : 0;
      const it = makeItem(e.id, rf); G.inv.push(it); Audio_.play('refine_ok', 0.6); log(`製作成功：${itemName(it)}`, 'item'); invDirty = true; collect('eq', e.id);
    }
  } else if (key.startsWith('rf:')) {
    const uid = +key.slice(3);
    const it = [...Object.values(G.equip), ...G.inv].find(x => x && x.uid === uid); if (!it) return;
    if (!tryPay(refineCost(it))) return;
    if (Math.random() * 100 < REFINE_RATE[it.rf]) { it.rf++; Audio_.play('refine_ok', 0.7); log(`精煉成功！${itemName(it)}`, 'sys'); }
    else { Audio_.play('refine_ng', 0.7); if (it.rf >= 4) it.rf--; log(`精煉失敗……${itemName(it)}`, 'warn'); }
    const p = G.player, hpF = p.hp / p.maxhp; recalc(); p.hp = p.maxhp * hpF; invDirty = true;
  }
  renderSmith();
}

// ---------- 提示框 ----------
function findItemAny(uid) {
  if (G) return [...Object.values(G.equip), ...G.inv].find(x => x && x.uid === uid);
  if (!GUILD) return null;
  let it = GUILD.stash.find(x => x.uid === uid); if (it) return it;
  for (const h of members()) for (const x of Object.values(h.equip || {})) if (x && x.uid === uid) return x;
  return null;
}
const FXNAME = { str: 'STR', agi: 'AGI', vit: 'VIT', int: 'INT', dex: 'DEX', luk: 'LUK', atk: 'ATK', matk: 'MATK', def: 'DEF', hp: 'MaxHP', sp: 'MaxSP', spd: '移動速度',
  hpPct: 'MaxHP %', spPct: 'MaxSP %', crit: '爆擊 %', flee: '迴避', aspd: '攻速 %', cast: '詠唱 %', dmg: '傷害 %', boss: '對首領 %', orc: '對獸人 %', ranged: '遠距離 %',
  reduce: '減傷 %', regen: 'HP 回復 %', spregen: 'SP 回復 %', stun: '暈眩機率 %', poison: '中毒機率 %', splash: '範圍普攻', ironFind: '撿鐵 %', meteor: '隕石機率 %', revive: '復活全滿', cardRate: '卡片掉率 %', pickup: '拾取距離' };
const FXORDER = Object.keys(FXNAME);
// 一件裝備的全部數值（含精煉、附加能力、插卡）
function itemStats(it) {
  const r = {}; if (!it) return r; const e = EQ[it.id]; const add = (k, v) => { if (v) r[k] = (r[k] || 0) + v; };
  if (e.atk) add('atk', Math.round(e.atk * (1 + it.rf * 0.08))); if (e.matk) add('matk', Math.round(e.matk * (1 + it.rf * 0.08)));
  if (e.slot !== 'weapon') add('def', (e.def || 0) + it.rf * (e.slot === 'armor' || e.slot === 'shield' ? 3 : 2));
  if (e.bonus) for (const k in e.bonus) add(k, e.bonus[k]);
  add('hp', e.hp); add('sp', e.sp); add('spd', e.spd);
  if (it.fx) for (const k in it.fx) add(k, it.fx[k]);
  for (const c of it.cards || []) if (CARDS[c]) for (const k in CARDS[c].fx) add(k, CARDS[c].fx[k]);
  return r;
}
function statLines(r) { return FXORDER.filter(k => r[k]).map(k => `<div>${FXNAME[k]} <b>${r[k] > 0 && k !== 'atk' && k !== 'matk' && k !== 'def' ? '+' : ''}${r[k]}</b></div>`).join(''); }
function tipOwner() { if (G) return { lv: G.player.lv, job: G.player.job, name: G.player.name, equip: G.equip }; const h = GUILD && selMember(); return h ? { lv: h.lv, job: h.job, name: h.name, equip: h.equip, h } : null; }
function itemTipHTML(it, own) {
  const e = EQ[it.id], req = tierLv(it);
  const rr = rarOf(it);
  let h = `<div class="tt-name r${rr}">${it.lock ? '🔒 ' : ''}${itemName(it)}</div><div><span class="r${rr}">${RARITY[rr].n}</span>・${SLOT_NAME[e.slot]}・T${e.tier}${e.job ? '・限' + JOBS[e.job].name : ''}</div>`;
  if (e.boss) h += `<div class="r3 small">首領專屬：${MOBS[e.boss] ? MOBS[e.boss].name : e.boss}</div>`;
  h += `<div class="${own && own.lv < req ? 'r' : 'small dim'}">需要等級 ${req}${it.map ? `（取得地點：${it.map}）` : ''}</div>`;
  const base = { ...it, cards: [], fx: null }; h += statLines(itemStats(base));
  if (e.note) h += `<div class="g">${e.note}</div>`;
  if (it.fx && Object.keys(it.fx).length) h += `<div class="affix">${FXORDER.filter(k => it.fx[k]).map(k => `<div>◇ ${FXNAME[k]} +${it.fx[k]}</div>`).join('')}</div>`;
  const ns = itemSlots(it);
  if (ns) { h += `<div class="small" style="margin-top:3px">插槽 ${(it.cards || []).length}/${ns}</div>`; for (const c of (it.cards || [])) h += `<div class="cardline">◆ ${cardName(c)}：${CARDS[c].desc}</div>`; }
  return h;
}
function showTip(el, ev) {
  const tip = el.dataset.tip; if (!tip) return; const [kind, id] = tip.split(':');
  if (!G && kind !== 'card' && kind !== 'eq' && kind !== 'item') return;
  let h = '', wide = false;
  const own = tipOwner();
  if (kind === 'skill') { if (!G) return; const s = SKILLS[id]; h = `<div class="tt-name">${s.name}</div><div>SP ${s.sp}・冷卻 ${s.cd}s${s.cast ? `・詠唱 ${(s.cast * G.player.castMul).toFixed(2)}s` : ''}</div><div>${s.desc}</div>`; }
  else if (kind === 'card') { const c = CARDS[id]; h = `<div class="tt-name" style="color:#b07a00">${cardName(id)}</div><div>插入：${CARD_SLOT_NAME[c.slot]}</div><div class="g">${c.desc}</div>${setHTML(id, own && own.equip)}<div class="small dim">掉落：${c.mob === 'wilow' || c.mob === 'elder_wilow' ? '砍倒' : ''}${MOBS[c.mob] ? MOBS[c.mob].name : (c.mob === 'wilow' ? '樹精' : '長老樹精')}${G ? (G.cards[id] ? `・戰利品 ${G.cards[id]} 張` : '') : (GUILD && GUILD.cards[id] ? `・持有 ${GUILD.cards[id]} 張` : '')}</div>`; }
  else if (kind === 'pot') h = `<div class="tt-name">${RES[id].name}</div><div>${id === 'pot_b' ? '回復 SP' : '回復 HP'}。可在鍛造視窗用藥草製作。</div>`;
  else if (kind === 'eq') { const it = { id: +id, rf: 0, cards: [] }; if (!EQ[it.id]) return; h = itemTipHTML(it, null); if (COLL.eq[it.id] === undefined) h += `<div class="small dim">尚未收集</div>`; }
  else if (kind === 'item') {
    const it = findItemAny(+id); if (!it || !EQ[it.id]) return;
    const inStash = !G && GUILD.stash.includes(it), loot = G && G.inv.includes(it);
    h = itemTipHTML(it, own);
    if (inStash) { if (own && !canEquipFor(own.h, it)) h += `<div class="r">${own.name}（${JOBS[own.job].name}）無法裝備</div>`; const v = disValue(it); h += `<div class="small dim">分解：資金 ${v.funds}・研究點數 ${v.rp}${it.lock ? '（已鎖定）' : ''}</div>`; }
    if (loot) h += `<div class="small dim">戰利品：遠征結束後送進倉庫</div>`;
    // 比較：目前身上同部位的裝備 + 差異
    if ((inStash || loot) && own && (!own.h || canEquipFor(own.h, it))) {
      const slot = own.h ? slotForMember(own.h, it) : (EQ[it.id].slot === 'acc' ? (own.equip.acc1 ? 'acc1' : 'acc2') : EQ[it.id].slot), cur = own.equip[slot];
      const a = itemStats(it), b = itemStats(cur), keys = FXORDER.filter(k => a[k] || b[k]);
      const diff = keys.map(k => { const d = (a[k] || 0) - (b[k] || 0); return d ? `<div class="${d > 0 ? 'g' : 'r'}">${FXNAME[k]} ${d > 0 ? '+' : ''}${d}</div>` : ''; }).join('') || '<div class="dim">沒有差異</div>';
      h = `<div class="tt-cmp"><div class="tt-col">${h}</div><div class="tt-col cur"><div class="small dim">目前裝備（${own.name}）</div>${cur ? itemTipHTML(cur, own) + (cur.cards && cur.cards.length ? '' : '') : `<div class="dim">${SLOT_NAME[slot]}：未裝備</div>`}</div><div class="tt-col diff"><div class="small dim">換上後的變化<br><span class="dim">（含插卡）</span></div>${diff}</div></div>`;
      wide = true;
    }
  }
  const t = $('#tooltip'); t.innerHTML = h; t.classList.toggle('wide', wide); t.classList.remove('hidden');
  const w = t.offsetWidth;
  t.style.left = clamp(ev.clientX + 14 + w > innerWidth ? ev.clientX - w - 10 : ev.clientX + 14, 0, innerWidth - w) + 'px'; t.style.top = clamp(ev.clientY + 14, 0, innerHeight - t.offsetHeight - 4) + 'px';
}
function hideTip() { $('#tooltip').classList.add('hidden'); }

// ========================= 圖鑑視窗 =========================
let collTab = 'eq';
// ---------- 圖鑑：魔物（v0.2.19.0）：打倒 1 隻登錄、10 隻看數值與詞條、30 隻看掉落與出現地點 ----------
const MON_STEP = [1, 10, 30];
let monSel = null;
function monOrder() {
  const L = [], add = id => { if (MOBS[id] && !L.includes(id)) L.push(id); };
  for (const g of DUNGEONS) { const M = MAP_MOBS[g.id]; if (!M) continue; M.day.forEach(t => t.forEach(add)); for (let n = 1; n < M.nights.length; n++) M.nights[n].mobs.forEach(add); M.rares.forEach(add); for (let n = 1; n < M.nights.length; n++) if (M.nights[n].boss) add(M.nights[n].boss); }
  add('elder_wilow'); for (const id in MOBS) add(id);   // 其他地區（事件）放最後
  return L;
}
function monAppear(id) {
  const A = [];
  for (const g of DUNGEONS) {
    const M = MAP_MOBS[g.id]; if (!M) continue; const P = [];
    const days = M.day.map((t, i) => t.includes(id) ? i : -1).filter(i => i >= 0);
    if (days.length) P.push(`白天第 ${days[0] + 1} 天${days[days.length - 1] === M.day.length - 1 ? '起' : days.length > 1 ? `～第 ${days[days.length - 1] + 1} 天` : ''}`);
    if (M.rares.includes(id)) P.push('白天稀有');
    const w = [], bw = []; for (let n = 1; n < M.nights.length; n++) { if (M.nights[n].mobs.includes(id)) w.push(n); if (M.nights[n].boss === id) bw.push(n); }
    if (w.length) P.push(`夜襲第 ${w.length > 4 ? `${w[0]}～${w[w.length - 1]}` : w.join('、')} 波`);
    if (bw.length) P.push(`第 ${bw.join('、')} 波首領`);
    if (P.length) A.push(`${g.name}：${P.join('・')}`);
  }
  if (id === 'elder_wilow') A.push('危險點的守衛（所有地圖）');
  if (!A.length && !MOBS[id].boss && !MOBS[id].still) A.push('其他地區：只會由事件「魔物入侵」帶來');
  return A.length ? A : ['（目前不會出現）'];
}
function monDrops(id) {
  const d = MOBS[id], L = ['Zeny', '傑勒比結晶', '紅色藥水', '裝備（隨機）'];
  if (MOBCARD[id]) L.push(cardName(MOBCARD[id]));
  if (id === 'elder_wilow') L.push('硬木'); if (id === 'pupa') L.push('傑勒比結晶（必掉）');
  if (d.boss) L.push('神之金屬、赤色藥水、鐵', '首領專屬裝備', '鋁原石、神之金屬原石', '鐵匠的祝福（稀有）');
  if (d.elite) L.push('鋁原石、神之金屬原石（35%）');
  return L;
}
function monTabHTML() {
  const L = monOrder(), K = COLL.mon || {};
  if (!monSel || !MOBS[monSel]) monSel = L.find(id => K[id]) || L[0];
  let h = `<div class="mon-wrap"><div class="mon-grid">`;
  for (const id of L) { const k = K[id] || 0; h += `<div class="mc ${k ? '' : 'no'} ${monSel === id ? 'sel' : ''}" data-mon="${id}"><canvas width="60" height="56" data-mcv="${id}"></canvas><span>${k ? MOBS[id].name : '？？？'}</span>${k ? `<em>${k}</em>` : ''}</div>`; }
  h += `</div><div class="mon-detail">${monDetailHTML(monSel)}</div></div>`;
  return h;
}
function monDetailHTML(id) {
  const d = MOBS[id], k = (COLL.mon || {})[id] || 0;
  if (!k) return `<canvas width="150" height="130" data-mcv="${id}" class="big"></canvas><div class="dim">還沒有打倒過這種魔物。</div>`;
  let h = `<canvas width="150" height="130" data-mcv="${id}" class="big"></canvas><div class="mn">${d.name}</div><div class="small">類別：<b>${d.boss ? '首領' : AI_NAME[d.ai || 'main']}</b>・已打倒 <b>${k}</b> 隻</div>`;
  if (k >= MON_STEP[1]) {
    h += `<div class="mstats"><span>生命 <b>${d.hp}</b></span><span>攻擊 <b>${d.atk}</b></span><span>防禦 <b>${d.def}</b></span><span>移動 <b>${d.spd}</b></span><span>經驗 <b>${d.exp}</b></span>${d.r ? `<span>射程 <b>${d.r}</b></span>` : ''}</div><div class="small dim">（普通難度、第 1 晚的基本數值）</div>`;
    h += `<div class="coll-h">詞條</div>` + (d.traits.length ? d.traits.map(t => `<div class="mtr"><b>${TRAITS[t].name}</b><span>${TRAITS[t].desc}</span></div>`).join('') : '<div class="small dim">沒有特殊詞條</div>');
  } else h += `<div class="small dim mlock">打倒 ${MON_STEP[1]} 隻後顯示數值與詞條（${k}/${MON_STEP[1]}）</div>`;
  if (k >= MON_STEP[2]) {
    h += `<div class="coll-h">掉落</div><div class="small">${monDrops(id).join('、')}</div>`;
    h += `<div class="coll-h">出現地點</div>${monAppear(id).map(t => `<div class="small">・${t}</div>`).join('')}`;
  } else if (k >= MON_STEP[1]) h += `<div class="small dim mlock">打倒 ${MON_STEP[2]} 隻後顯示掉落與出現地點（${k}/${MON_STEP[2]}）</div>`;
  return h;
}
function drawMonCanvases() {
  for (const cv of document.querySelectorAll('#coll-body canvas[data-mcv]')) {
    const id = cv.dataset.mcv, k = (COLL.mon || {})[id] || 0, key = 'mon/' + id, img = IMG[key], sh = SHEETS[key]; if (!img || !sh) continue;
    const c = cv.getContext('2d'), fr = sh.idle; c.clearRect(0, 0, cv.width, cv.height);
    const sc = Math.min(2, (cv.height - 6) / fr[2], (cv.width - 6) / fr[1]);
    if (!k) c.filter = 'brightness(0) opacity(.35)';
    RoSprite.draw(c, img, sh, 'idle', 0, cv.width / 2, cv.height - 4 - (fr[2] - fr[4]) * sc, { scale: sc, flip: !!MOBS[id].rflip });
    c.filter = 'none';
  }
}
function renderColl() {
  collDirty = false;
  if (GUILD) checkAch();
  let h = `<div class="tabs">${[['eq', `裝備 ${collCount('eq')}/${collTotal('eq')}`], ['card', `卡片 ${collCount('card')}/${collTotal('card')}`], ['ach', `成就 ${Object.keys((GUILD && GUILD.ach) || {}).length}/${ACH.length}`], ['sets', '卡片套裝'], ['mon', `魔物 ${Object.keys(COLL.mon || {}).filter(k => MOBS[k]).length}/${monOrder().length}`]].map(([k, n]) => `<button class="btn ${collTab === k ? 'on' : ''}" data-ctab="${k}">${n}</button>`).join('')}</div>`;
  if (collTab === 'eq') {
    const order = ALLSLOT_ORDER;
    for (const sl of order) {
      const list = Object.values(EQ).filter(e => e.slot === sl).sort((a, b) => a.tier - b.tier || (a.job || '').localeCompare(b.job || ''));
      h += `<div class="coll-h">${SLOT_NAME[sl]}（${list.filter(e => COLL.eq[e.id]).length}/${list.length}）</div><div class="coll-grid">`;
      for (const e of list) { const got = COLL.eq[e.id] !== undefined; h += `<div class="ce ${got ? '' : 'no'}" data-tip="eq:${e.id}"><img src="${iconSrc(e.id)}"><span class="t${e.tier}">${got ? ITEMNAMES[e.id] : '？？？'}</span></div>`; }
      h += '</div>';
    }
  } else if (collTab === 'card') {
    h += '<div class="coll-cards">';
    for (const c of Object.values(CARDS)) { const got = COLL.card[c.id] !== undefined; h += `<div class="cc ${got ? '' : 'no'}" data-tip="card:${c.id}" ${got ? `data-cardview="${c.id}"` : ''}><img src="assets/card/${c.id}.jpg" loading="lazy"><span>${got ? cardName(c.id).replace('卡片', '') : '？？？'}</span></div>`; }
    h += '</div><div class="small dim">點已收集的卡片可以看大圖。</div>';
  } else if (collTab === 'mon') {
    h += monTabHTML();
  } else if (collTab === 'sets') {
    h += '<div class="small dim">同一位角色身上同時插著整套卡片時，額外獲得套裝效果。</div>';
    for (const st of CARD_SETS) h += `<div class="set-row"><b>【${st.name}】</b><span class="g">${st.desc}</span><div class="set-cards">${st.cards.map(c => `<div class="cc ${COLL.card[c] !== undefined ? '' : 'no'}" data-tip="card:${c}"><img src="assets/card/${c}.jpg" loading="lazy"><span>${COLL.card[c] !== undefined ? cardName(c).replace('卡片', '') : '？？？'}</span></div>`).join('')}</div></div>`;
  } else {
    const A = GUILD ? GUILD.ach || {} : {};
    h += `<div class="row"><b>成就點數 ${(GUILD && GUILD.ap) || 0}</b><span class="small dim">（成就點數的用途之後開放）</span></div>`;
    for (const a of ACH) {
      const need = achNeed(a), cur = Math.min(need, a.get()), done = !!A[a.id];
      h += `<div class="ms ach ${done ? 'ok' : ''}"><span>${done ? '🏆' : '・'} <b>${a.name}</b>　<span class="dim">${a.desc}</span></span><span>${done ? '完成' : `${cur} / ${need}`}　<b>+${a.pts}</b></span></div>`;
    }
  }
  $('#coll-body').innerHTML = h;
  if (collTab === 'mon') drawMonCanvases();
}
function showCardView(id) {
  const c = CARDS[id]; if (!c) return;
  $('#cardview').innerHTML = `<div class="cv-box"><img src="assets/card/${id}.jpg"><div class="cv-name">${cardName(id)}</div><div>插入：${CARD_SLOT_NAME[c.slot]}</div><div class="g">${c.desc}</div><div class="small dim">點任意處關閉</div></div>`;
  $('#cardview').classList.remove('hidden');
}

// ========================= 遠征存檔（只有一個進行中的遠征） =========================
const RUN_KEY = 'ro_colony_run';
function serialize() {
  const p = G.player;
  return {
    v: 4, world: CFG.WORLD, runId: G.runId, savedAt: Date.now(), day: G.day, timer: Math.max(CFG.DUSK_LEN + 1, G.phase === 'day' ? G.timer : CFG.DAY_LEN), time: G.time,
    res: G.res, cards: G.cards, inv: G.inv, mats: G.mats, equip: G.equip, uidSeq, kills: G.kills, bossKills: G.bossKills || 0, won: G.won, mercs: G.mercs.map(m => m.heroId), guards: G.mercs.filter(m => m.guard).map(m => m.heroId),
    player: { name: p.name, job: p.job, sex: p.sex, lv: p.lv, exp: p.exp, points: p.points, st: p.st, x: p.x, y: p.y, heroId: p.heroId, look: p.look },
    seed: G.seed, dg: G.dg, sides: G.sides, revealed: G.revealed, portals: G.portals || [], waves: G.waves, midDone: !!G.midDone, rs: G.rs, sites: (G.sites || []).map(s => ({ ...s, alive: G.enemies.filter(e => e.site === s.id && e.hp > 0).length })), siteMats: G.siteMats || {},
    core: { hp: G.core.hp, maxhp: G.core.maxhp, lv: G.core.lv }, plans: G.plans || [], carry: G.player.carry || {}, firstW: G.firstW || {}, wtc: G.wtc || {}, wtr: G.wtr || {},
    workers: (G.workers || []).map(w => ({ home: G.buildings.find(b => b.uid === w.home) ? [G.buildings.find(b => b.uid === w.home).gx, G.buildings.find(b => b.uid === w.home).gy] : null, hp: w.hp, carry: w.carry })),
    buildings: G.buildings.filter(b => b.type !== 'core').map(b => ({ type: b.type, gx: b.gx, gy: b.gy, lv: b.lv, hp: Math.max(1, b.hp), maxhp: b.maxhp, done: b.done, on: b.on, tc: b.tc, wq: b.wq, wm: b.wm, wmKeep: b.wmKeep })),
    nodes: G.nodes.filter(n => !n.dying).map(n => ({ type: n.type, size: n.size, gx: n.gx, gy: n.gy, x: Math.round(n.x), y: Math.round(n.y), hx: Math.round(n.hx || n.x), hy: Math.round(n.hy || n.y), hp: n.hp, maxhp: n.maxhp, spr: n.spr, seed: n.seed, site: n.site, hard: n.hard })),
  };
}
function readRun() { try { const s = JSON.parse(Store.get(RUN_KEY) || 'null'); return s && s.v >= 3 ? s : null; } catch (e) { return null; } }
function saveGame(mode = 'manual') {
  if (!G || G.over) return false;
  if (mode === 'manual' && G.phase !== 'day') { log('只能在白天存檔（黎明會自動存檔）。', 'warn'); return false; }
  registerHero('quiet');
  let ok = true; try { Store.set(RUN_KEY, JSON.stringify(serialize())); } catch (e) { ok = false; }
  if (!ok) { if (mode !== 'quiet') log('存檔失敗（瀏覽器不允許本機儲存）。', 'warn'); return false; }
  if (mode === 'manual') log('遠征進度已存檔。', 'sys'); else if (mode === 'dawn') log('黎明自動存檔。', 'sys');
  return true;
}
function continueGame(s) {
  newGame(s.player.name, s.player.job, s.player.sex, { seed: s.seed || 0, look: s.player.look, dg: s.dg });
  G.runId = s.runId;
  if (s.sides) { G.sides = s.sides; G.revealed = !!s.revealed; G.portals = s.portals || []; }
  if (s.waves) { G.waves = s.waves; G.midDone = !!s.midDone; }
  G.rs = migrateResearch(s); rsDirty();
  if (s.mats) G.mats = s.mats;
  if (s.sites) { G.sites = s.sites; genTerrain(G.seed); wallZones(); } G.siteMats = s.siteMats || {};
  G.day = s.day; G.res = Object.assign(G.res, s.res); G.cards = s.cards || {}; G.inv = s.inv || []; G.equip = s.equip; uidSeq = Math.max(uidSeq, s.uidSeq || 1000) + 10; G.won = s.won; G.kills = s.kills || 0; G.bossKills = s.bossKills || 0;
  for (const it of [...G.inv, ...Object.values(G.equip)]) if (it && !it.cards) it.cards = [];
  if (s.timer) G.timer = s.timer;
  const { x, y, ...pl } = s.player; Object.assign(G.player, pl); if (!G.player.look) G.player.look = defaultLook(G.player.sex); if (x) { G.player.x = x; G.player.y = y; }
  G.core.hp = s.core.hp; G.core.maxhp = s.core.maxhp; G.core.lv = s.core.lv;
  for (const b of s.buildings) { const o = Object.assign({ uid: uidSeq++, x: b.gx * T + T / 2, y: b.gy * T + T / 2 }, b); G.buildings.push(o); G.grid[b.gy * GN + b.gx] = o.uid; }
  if (s.nodes) G.nodes = s.nodes.map(n => Object.assign({ r: 14, shake: 0, animT: rnd(0, 3), wt: rnd(0, 4) }, n));
  G.nodes = G.nodes.filter(n => !G.grid[n.gy * GN + n.gx] && !solidTer(terAt(n.gx, n.gy)));
  G.plans = s.plans || []; G.player.carry = s.carry || {}; G.firstW = s.firstW || {}; if (!s.firstW) for (const b of G.buildings) if (BUILD[b.type] && BUILD[b.type].work && b.done >= 1) G.firstW[b.type] = true;
  G.wtc = {}; G.wtr = {};   // v0.2.18.0：工廠科技已併入研究（migrateResearch 會換算）
  if (!s.wtc) for (const bs of s.buildings || []) if (bs.tc) { const tc = G.wtc[bs.type] = G.wtc[bs.type] || {}; for (const k in bs.tc) tc[k] = Math.max(tc[k] || 0, bs.tc[k]); }   // 舊存檔：各棟的科技取最高的變成共用
  G.workers = []; for (const ws of s.workers || []) { const b = ws.home && G.buildings.find(o => o.gx === ws.home[0] && o.gy === ws.home[1]); if (b) { const w = spawnWorker(b); w.hp = ws.hp; w.carry = ws.carry || {}; } }
  G.enemies = []; spawnDayMobs(); refreshSites('load'); spawnPacks();
  recalc(); G.player.hp = G.player.maxhp; G.player.sp = G.player.maxsp;
  for (const id of s.mercs || []) summonMerc(id, true, (s.guards || []).includes(id));
  $('#chat').innerHTML = ''; if (!G.waves) rollWaves(); log(`繼續遠征：第 ${nightNo()} 天。`, 'sys');
}

// ========================= 結束畫面與結算 =========================
function gameOver() {
  G.over = true; Audio_.music('');
  const r = settleRun(serialize(), !!G.won);
  showOverlay('主城被摧毀了', `你撐過了 <b>${wavesDone()}</b> 波夜襲（第 ${nightNo()} 夜），擊倒 <b>${G.kills}</b> 隻魔物，等級 <b>${G.player.lv}</b>。${settleHTML(r)}
    <button class="btn big" id="ov-lobby">回到大廳</button>`);
}
function victory() {
  registerHero('quiet');
  paused = true;
  showOverlay('勝利！', `你撐過了 ${CFG.WIN_NIGHT / CFG.WAVES} 個夜晚（${CFG.WIN_NIGHT} 波夜襲），擊敗${(MOBS[(mapMobs().nights[CFG.WIN_NIGHT] || {}).boss] || { name: '首領' }).name}，主城屹立不搖！<br>擊倒魔物 <b>${G.kills}</b> 隻。<br>
    <span class="small dim">繼續無盡模式的話，之後結算一樣算「勝利」（Zeny 帶出 30%）。</span><br><br>
    <button class="btn big" id="ov-endless">繼續無盡模式</button> <button class="btn big" id="ov-settle">結算並回到大廳</button>`);
}
function abandonRun() {
  if (!G) return;
  if (!confirm('結束這次遠征並結算？\n戰利品會全部送回倉庫，剩下的 Zeny 依結果換成傭兵團資金。')) return;
  G.over = true;
  const r = settleRun(serialize(), !!G.won);
  showOverlay(G.won ? '遠征結束（勝利）' : '遠征結束', `撐過 <b>${wavesDone()}</b> 波夜襲，擊倒 <b>${G.kills}</b> 隻魔物。${settleHTML(r)}<button class="btn big" id="ov-lobby">回到大廳</button>`);
}
function showOverlay(t, body) { $('#ov-title').textContent = t; $('#ov-body').innerHTML = body; $('#overlay').classList.remove('hidden'); }

// ========================= 輸入 =========================

// ========================= 按鍵設定與功能盤（v0.2.16.0） =========================
// KEY_ACTIONS：[動作, 名稱, 預設按鍵]；玩家自訂存在 SETTINGS.keys（只存改過的）。移動固定用 WASD／方向鍵。
const KEY_ACTIONS = [
  ['wheel', '功能盤', 'Tab'],
  ['skill0', '技能 1', 'KeyQ'], ['skill1', '技能 2', 'KeyE'], ['skill2', '技能 3（放藍圖時：旋轉）', 'KeyR'],
  ['pot_r', '紅色藥水', 'Digit1'], ['pot_o', '赤色藥水', 'Digit2'], ['pot_b', '藍色藥水', 'Digit3'],
  ['gather', '採集（按住）', 'Space'],
  ['build', '建造', 'KeyB'], ['research', '研究', 'KeyU'], ['stats', '能力', 'KeyC'], ['equip', '裝備', 'KeyI'], ['look', '外觀', 'KeyL'],
  ['heroes', '傭兵', 'KeyM'], ['smith', '鍛造', 'KeyF'], ['coll', '圖鑑', 'KeyJ'], ['save', '存檔', 'KeyO'], ['help', '說明', 'KeyH'],
  ['night', '提早入夜／天亮', 'KeyN'], ['pause', '暫停', 'KeyP'], ['view3d', '切換 2D／3D', 'KeyV'], ['north', '鏡頭回正', 'Home'],
];
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape'];
let KEYB = {};
function rebuildKeys() { KEYB = {}; for (const [a, , d] of KEY_ACTIONS) KEYB[a] = (SETTINGS.keys && SETTINGS.keys[a]) || d; updateKeyLabels(); }
function keyName(c) {
  if (!c) return '（無）';
  if (c.startsWith('Key')) return c.slice(3); if (c.startsWith('Digit')) return c.slice(5); if (c.startsWith('Numpad')) return '數字鍵盤 ' + c.slice(6);
  return { Space: '空白鍵', Tab: 'Tab', Backquote: '`', Home: 'Home', End: 'End', ShiftLeft: '左 Shift', ShiftRight: '右 Shift', ControlLeft: '左 Ctrl', ControlRight: '右 Ctrl', AltLeft: '左 Alt', AltRight: '右 Alt', CapsLock: 'CapsLock', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Enter: 'Enter', Backspace: 'Backspace', Insert: 'Insert', Delete: 'Delete', PageUp: 'PageUp', PageDown: 'PageDown' }[c] || c;
}
function keyConflicts() {   // { 動作: [重複的名稱…] }
  const out = {}, by = {};
  for (const [a, n] of KEY_ACTIONS) { const c = KEYB[a]; if (!c) continue; (by[c] = by[c] || []).push([a, n]); }
  for (const c in by) if (by[c].length > 1) for (const [a] of by[c]) out[a] = by[c].filter(x => x[0] !== a).map(x => x[1]);
  for (const [a] of KEY_ACTIONS) if (MOVE_KEYS.includes(KEYB[a])) (out[a] = out[a] || []).push(KEYB[a] === 'Escape' ? 'Esc（關閉視窗）' : '移動');
  return out;
}
function actionOf(code) { for (const [a] of KEY_ACTIONS) if (KEYB[a] === code) return a; return null; }
function updateKeyLabels() {
  const b = $('#btn-wheel'); if (b) b.textContent = `功能 ${keyName(KEYB.wheel)}`;
}
let keyCapture = null;   // 正在設定的動作
function renderKeySettings() {
  const box = $('#set-keys'); if (!box) return;
  const cf = keyConflicts();
  box.innerHTML = KEY_ACTIONS.map(([a, n]) => `<div class="krow ${cf[a] ? 'bad' : ''}"><span class="kn">${n}</span><button class="btn small kbtn ${keyCapture === a ? 'on' : ''}" data-key="${a}">${keyCapture === a ? '請按下新按鍵…' : keyName(KEYB[a])}</button>${cf[a] ? `<span class="kw">與「${cf[a].join('」「')}」重複</span>` : ''}</div>`).join('')
    + `<div class="small dim">移動固定為 WASD／方向鍵，Esc 固定為關閉視窗。設定按鍵時按 Esc 取消、按 Backspace 清除。</div><div class="row"><button class="btn small" data-key="_reset">全部恢復預設</button></div>`;
}
function keyCaptureDown(e) {   // 設定按鍵中：攔下這次按鍵
  if (!keyCapture) return false;
  e.preventDefault(); e.stopPropagation();
  const a = keyCapture; keyCapture = null;
  if (e.code !== 'Escape') { SETTINGS.keys = SETTINGS.keys || {}; SETTINGS.keys[a] = e.code === 'Backspace' ? '' : e.code; const d = KEY_ACTIONS.find(x => x[0] === a)[2]; if (SETTINGS.keys[a] === d) delete SETTINGS.keys[a]; rebuildKeys(); saveSettings(); }
  renderKeySettings(); return true;
}
function keyAction(a, e) {   // 執行按鍵動作（keydown，非重複）
  if (a === 'skill2' && bpMode && bpMode.bp) { bpMode.rot = (bpMode.rot + 1) % 4; return; }
  switch (a) {
    case 'wheel': wheelKeyDown(); break;
    case 'skill0': useSkill(0); break; case 'skill1': useSkill(1); break; case 'skill2': useSkill(2); break;
    case 'pot_r': case 'pot_o': case 'pot_b': usePotion(a); break;
    case 'save': saveGame('manual'); break;
    case 'night': skipToNight(); break;
    case 'north': if (R3D) W3D.resetView(); break;
    case 'view3d': SETTINGS.view3d = !SETTINGS.view3d; saveSettings(); $('#set-3d').checked = SETTINGS.view3d; log(SETTINGS.view3d ? '切換成 3D 畫面（右鍵拖曳旋轉、滾輪縮放、中鍵重設）。' : '切換成 2D 畫面。'); break;
    case 'pause': paused = !paused; banner(paused ? '暫停' : '', ''); if (!paused) $('#banner').classList.add('hidden'); break;
    case 'gather': break;
    default: if (WINS.includes(a)) toggleWin(a);
  }
}

// ---------- 功能盤 ----------
// 預設：按一下打開、點選（大項滑過去或點一下展開細項）。設定勾「快選輪盤」：按住功能鍵、往方向甩、放開就選。
// 位置：預設在角色身邊，設定可改成游標位置。普通難度打開時暫停。
const WHEEL = [
  { id: 'build', name: '建造', ic: '🔨', col: 'amber' },
  { id: 'research', name: '研究', ic: '⚗️', col: 'amber' },
  { id: 'char', name: '角色', ic: '👤', col: 'purple', sub: [{ id: 'stats', name: '能力', ic: '📊' }, { id: 'equip', name: '裝備', ic: '🛡️' }, { id: 'look', name: '外觀', ic: '👕' }] },
  { id: 'heroes', name: '傭兵', ic: '👥', col: 'purple' },
  { id: 'smith', name: '鍛造', ic: '⚒️', col: 'purple' },
  { id: 'coll', name: '圖鑑', ic: '📖', col: 'gray' },
  { id: 'save', name: '存檔', ic: '💾', col: 'gray' },
  { id: 'sys', name: '系統', ic: '⚙️', col: 'gray', sub: [{ id: 'help', name: '說明', ic: '❓' }, { id: 'settings', name: '設定', ic: '🔧' }, { id: 'changelog', name: '更新紀錄', ic: '📰' }] },
];
const WHEEL_R = 96, WHEEL_R2 = 178, WHEEL_SUB_GAP = 0.42;   // 內圈半徑、細項半徑、細項之間的角度
let wheel = null;   // { x, y, open: 群組 id, hi: 高亮的項目, quick, t0 }
function wheelAng(i) { return -Math.PI / 2 + i * Math.PI * 2 / WHEEL.length; }
function wheelPause() { return !!(wheel && G && !G.over && (G.dg ? (G.dg.diff || 0) : 0) === 0); }
function wheelKeyDown() {
  if (wheel) { if (!wheel.quick) closeWheel(); return; }
  openWheel(!!SETTINGS.quickWheel);
}
function wheelKeyUp() {
  if (!wheel || !wheel.quick) return;
  if (wheel.hi) { const h = wheel.hi; closeWheel(); wheelDo(h); return; }
  if (performance.now() - wheel.t0 < 250) wheel.quick = false;   // 快速點一下：留著讓你用點的
  else closeWheel();
}
function openWheel(quick) {
  if (!G || G.over) return;
  let x, y;
  if (SETTINGS.wheelAtCursor) { x = mouse.x; y = mouse.y; }
  else { const q = toScreen(G.player.x, G.player.y); x = q.x; y = q.y - 40 * (q.s || 1); }
  const m = WHEEL_R2 + 40; x = clamp(x, m, VW - m); y = clamp(y, m, VH - m);
  wheel = { x, y, open: null, hi: null, quick, t0: performance.now() };
  buildWheelDOM();
}
function closeWheel() { wheel = null; const el = $('#wheel'); if (el) el.classList.add('hidden'); }
function wheelDo(id) {
  const it = WHEEL.find(w => w.id === id); if (it && it.sub) return;   // 大項本身不是動作
  if (id === 'save') saveGame('manual'); else if (WINS.includes(id)) openWin(id);
}
function wheelItemPos(id) {
  const i = WHEEL.findIndex(w => w.id === id); if (i >= 0) { const a = wheelAng(i); return { a, r: WHEEL_R }; }
  for (let g = 0; g < WHEEL.length; g++) { const S = WHEEL[g].sub; if (!S) continue; const k = S.findIndex(s => s.id === id); if (k >= 0) return { a: wheelAng(g) + (k - (S.length - 1) / 2) * WHEEL_SUB_GAP, r: WHEEL_R2, g: WHEEL[g].id }; }
  return null;
}
function buildWheelDOM() {
  let el = $('#wheel');
  if (!el) {
    el = document.createElement('div'); el.id = 'wheel'; document.body.appendChild(el);
    el.addEventListener('mouseover', ev => { const b = ev.target.closest('[data-w]'); if (!b || !wheel || wheel.quick) return; const id = b.dataset.w, it = WHEEL.find(w => w.id === id); if (it && it.sub) wheel.open = id; else if (it) wheel.open = null; wheel.hi = id; refreshWheel(); });
    el.addEventListener('mouseout', ev => { const b = ev.target.closest('[data-w]'); if (b && wheel && !wheel.quick && wheel.hi === b.dataset.w) { wheel.hi = null; refreshWheel(); } });
    el.addEventListener('mousedown', ev => {
      ev.stopPropagation(); if (ev.button === 2) { closeWheel(); return; }
      const b = ev.target.closest('[data-w]'); if (!b) { closeWheel(); return; }
      const id = b.dataset.w, it = WHEEL.find(w => w.id === id);
      if (it && it.sub) { wheel.open = wheel.open === id ? null : id; refreshWheel(); return; }
      closeWheel(); wheelDo(id);
    });
    el.addEventListener('contextmenu', ev => ev.preventDefault());
    el.addEventListener('mousemove', ev => { mouse.x = ev.clientX; mouse.y = ev.clientY; });
  }
  const btn = (it, a, r, sub) => `<div class="wb wc-${it.col || 'gray'} ${sub ? 'ws' : ''}" data-w="${it.id}" style="left:${Math.cos(a) * r}px;top:${Math.sin(a) * r}px"><b>${it.ic}</b><span>${it.name}</span>${it.sub ? `<i>${it.sub.map(() => '<u></u>').join('')}</i>` : ''}${!it.sub && KEYB[it.id] ? `<em>${keyName(KEYB[it.id])}</em>` : ''}</div>`;
  let h = `<div class="wcenter"><b id="wheel-lbl">功能</b><span id="wheel-sub">${wheel.quick ? '往方向甩、放開選取' : '點選功能・右鍵關閉'}</span>${wheelPause() ? '<span class="wp">暫停中</span>' : ''}</div>`;
  WHEEL.forEach((it, i) => {
    h += btn(it, wheelAng(i), WHEEL_R);
    if (it.sub) it.sub.forEach((s, k) => { h += btn({ ...s, col: it.col }, wheelAng(i) + (k - (it.sub.length - 1) / 2) * WHEEL_SUB_GAP, WHEEL_R2, true).replace('class="wb', `data-g="${it.id}" class="wb`); });
  });
  el.innerHTML = `<div class="wroot" style="left:${wheel.x}px;top:${wheel.y}px">${h}</div>`;
  el.classList.remove('hidden'); refreshWheel();
}
function refreshWheel() {
  if (!wheel) return;
  for (const b of document.querySelectorAll('#wheel [data-w]')) {
    const g = b.dataset.g; b.classList.toggle('hid', !!g && wheel.open !== g);
    b.classList.toggle('hi', wheel.hi === b.dataset.w || (!g && wheel.open === b.dataset.w));
  }
  const all = [...WHEEL, ...WHEEL.flatMap(w => w.sub || [])], it = all.find(w => w.id === wheel.hi);
  const lb = $('#wheel-lbl'); if (lb) lb.textContent = it ? it.name : '功能';
}
function wheelMouse() {   // 快選輪盤：依滑鼠方向選取
  if (!wheel || !wheel.quick) return;
  const dx = mouse.x - wheel.x, dy = mouse.y - wheel.y, d = Math.hypot(dx, dy);
  let hi = null, open = wheel.open;
  if (d > 34) {
    const a = Math.atan2(dy, dx), n = WHEEL.length;
    let i = Math.round(((a + Math.PI / 2) / (Math.PI * 2)) * n); i = ((i % n) + n) % n;
    const g = WHEEL[i];
    if (g.sub) {
      open = g.id; hi = g.id;
      if (d > (WHEEL_R + WHEEL_R2) / 2) { let best = null, bd = 9; g.sub.forEach((s, k) => { const sa = wheelAng(i) + (k - (g.sub.length - 1) / 2) * WHEEL_SUB_GAP; let df = Math.abs(Math.atan2(Math.sin(a - sa), Math.cos(a - sa))); if (df < bd) { bd = df; best = s.id; } }); hi = best; }
    } else { hi = g.id; open = null; }
  }
  if (hi !== wheel.hi || open !== wheel.open) { wheel.hi = hi; wheel.open = open; refreshWheel(); }
}
rebuildKeys();
// 研究節點的說明（滑鼠移上去）
document.addEventListener('mouseover', e => { const n = e.target.closest && e.target.closest('.rs-node[data-rtip]'); const box = document.getElementById('rs-tipbox'); if (n && box && G) box.innerHTML = rsTipText(n.dataset.rtip); });
function setupInput() {
  addEventListener('keydown', e => {
    if (keyCaptureDown(e)) return;
    if (e.target.tagName === 'INPUT') return;
    keys[e.code] = true;
    if (e.code === 'Escape' && !G) { ['look', 'coll', 'help', 'settings', 'newmem', 'changelog'].forEach(n => $('#win-' + n).classList.add('hidden')); return; }
    if (!G || !$('#title').classList.contains('hidden')) return;
    const a = actionOf(e.code);
    if (e.code === 'Space' || e.code === 'Tab' || a === 'wheel' || a === 'gather') e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Escape') {
      if (wheel) closeWheel();
      else if (!$('#cardview').classList.contains('hidden')) $('#cardview').classList.add('hidden'); else if (buildSel || demolish || bpMode) { setBuildSel(null); demolish = false; bpMode = null; buildDirty = true; } else WINS.forEach(closeWin);
      return;
    }
    if (a) keyAction(a, e);
  });
  addEventListener('keyup', e => { keys[e.code] = false; if (G && actionOf(e.code) === 'wheel') wheelKeyUp(); });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  canvas.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.overUI = false; if (rdrag) { if (R3D) W3D.rotate(e.clientX - rdrag.x, e.clientY - rdrag.y); rdrag.x = e.clientX; rdrag.y = e.clientY; } if (G) { setMouseWorld(); if (mouse.down && buildSel) tryPlace(); } });
  canvas.addEventListener('wheel', e => { if (R3D) { W3D.zoomBy(e.deltaY); e.preventDefault(); } }, { passive: false });
  canvas.addEventListener('mouseleave', () => { mouse.overUI = true; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('mousedown', e => {
    if (!G) return;
    mouse.x = e.clientX; mouse.y = e.clientY; setMouseWorld();
    if (e.button === 1) { if (R3D) W3D.resetView(); e.preventDefault(); return; }
    if (e.button === 2) { rdrag = { x: e.clientX, y: e.clientY }; demolish = false; bpMode = null; setBuildSel(null); return; }
    mouse.down = true; lastPlaced = null;
    if (buildSel) { tryPlace(true); return; }
    if (bpMode) { const gx = tileOf(mouse.wx), gy = tileOf(mouse.wy); if (bpMode.save) bpMode.a = [gx, gy]; else bpPlaceAt(gx, gy); return; }
    const gx = tileOf(mouse.wx), gy = tileOf(mouse.wy), uid = G.grid[gy * GN + gx];
    const b = uid && G.buildings.find(b => b.uid === uid);
    if (demolish) { if (b && b.type !== 'core') demolishB(b); else { const q = planAt(gx, gy); if (q) { G.plans.splice(G.plans.indexOf(q), 1); buildDirty = true; } } return; }
    if (b) { selectBuilding(b); return; } else closeWin('bld');
    const tr = R3D ? pickNodeScreen(x => x.type === 'tree') : nearestNode({ x: mouse.wx, y: mouse.wy + 25 }, 40, x => x.type === 'tree');
    G.player.treeTgt = tr && tr !== G.player.treeTgt ? tr : null;
    if (tr) log(G.player.treeTgt ? `鎖定 ${nodeName(tr)}：靠近後會自動砍伐（再點一次取消）` : '取消鎖定樹精。');
  });
  addEventListener('mouseup', () => { mouse.down = false; rdrag = null; if (G && bpMode && bpMode.save && bpMode.a) { const a = bpMode.a; bpMode = null; bpSaveRect(a, [tileOf(mouse.wx), tileOf(mouse.wy)]); buildDirty = true; } });

  document.addEventListener('click', e => {
    if (e.target.id === 'lb-doll') { lbDir = (lbDir + 1) % 4; return; }
    if (e.target.closest('#btn-north')) { if (R3D) W3D.resetView(); return; }
    if (e.target.id === 'btn-update-now') { if ($('#update-bar').classList.contains('minor')) { $('#update-bar').classList.add('hidden'); return; } clearInterval(updateTimer); applyUpdate(); return; }
    const lbt = e.target.closest('[data-lb]'); if (lbt && !G) { lobbyAction(lbt.dataset.lb, e); if (typeof hubOn !== 'undefined' && hubOn) renderHubUI(); return; }
    const rsb = e.target.closest('[data-rs]'); if (rsb && G) { const v = rsb.dataset.rs; if (!v) return; if (v.startsWith('cancel:')) cancelResearch(+v.slice(7)); else if (v.startsWith('tab:')) { rsTab = v.slice(4); renderResearch(); } else if (v.startsWith('start:')) startResearch(v.slice(6)); return; }
    const lb = e.target.closest('[data-look]'); if (lb) { lookAction(lb.dataset.look); return; }
    const cv = e.target.closest('[data-cardview]'); if (cv) { showCardView(cv.dataset.cardview); return; }
    if (e.target.closest('#cardview')) { $('#cardview').classList.add('hidden'); return; }
    const mcx = e.target.closest('[data-mon]'); if (mcx) { monSel = mcx.dataset.mon; renderColl(); return; }
    const ct = e.target.closest('[data-ctab]'); if (ct) { collTab = ct.dataset.ctab; renderColl(); return; }
    const t = e.target.closest('[data-open],[data-stat],[data-build],[data-bact],[data-bp],[data-craft],[data-stab],[data-inv],[data-eqslot],[data-skill],[data-pot],.x,#btn-demolish,#btn-salvage-all,#btn-night,#btn-scout,#btn-save,#btn-qsave,#btn-quit,#btn-abandon,#ov-lobby,#ov-settle,#ov-endless');
    if (t && t.classList.contains('x')) { closeWin(t.closest('.win').id.slice(4)); return; }
    if (t && t.dataset.open && !G && ['coll', 'look', 'help', 'settings', 'changelog'].includes(t.dataset.open)) { toggleWin(t.dataset.open); return; }
    if (t && t.id === 'ov-lobby') { $('#overlay').classList.add('hidden'); if (G) toLobby(); else renderLobby(); return; }
    if (!t || !G) return;
    if (t.dataset.open) toggleWin(t.dataset.open);
    else if (t.dataset.stat) addStat(t.dataset.stat, e.shiftKey ? 5 : 1);
    else if (t.dataset.build) { const k = t.dataset.build; if (t.classList.contains('lock')) return; setBuildSel(buildSel === k ? null : k); }
    else if (t.dataset.bact) bldAction(t.dataset.bact);
    else if (t.dataset.craft) doCraft(t.dataset.craft);
    else if (t.dataset.stab) { smithTab = t.dataset.stab; renderSmith(); }
    else if (t.dataset.skill) useSkill(+t.dataset.skill);
    else if (t.dataset.pot) usePotion(t.dataset.pot);
    else if (t.id === 'btn-demolish') { demolish = !demolish; buildSel = null; bpMode = null; buildDirty = true; renderBuild(); }
    else if (t.dataset.bp && G) bpAction(t.dataset.bp);
    else if (t.id === 'btn-night') skipToNight();
    else if (t.id === 'btn-scout') scout();
    else if (t.id === 'btn-save' || t.id === 'btn-qsave') saveGame('manual');
    else if (t.id === 'btn-quit') { saveGame('quiet'); toLobby(); }
    else if (t.id === 'btn-abandon') abandonRun();
    else if (t.id === 'ov-settle') { G.over = true; const r = settleRun(serialize(), true); showOverlay('遠征結束（勝利）', settleHTML(r) + '<button class="btn big" id="ov-lobby">回到大廳</button>'); }
    else if (t.id === 'ov-endless') { $('#overlay').classList.add('hidden'); paused = false; }
  });
  document.addEventListener('mouseover', e => { const t = e.target.closest('[data-tip]'); if (t) showTip(t, e); else if (!e.target.closest('#tooltip')) hideTip(); });
  document.addEventListener('mousemove', e => { const t = e.target.closest('[data-tip]'); if (t) showTip(t, e); });
  // 視窗拖曳
  let drag = null;
  document.addEventListener('mousedown', e => { const tt = e.target.closest('.win.float .win-title'); if (!tt || e.target.classList.contains('x')) return; const w = tt.parentElement; const r = w.getBoundingClientRect(); w.style.marginLeft = '0'; w.style.left = r.left + 'px'; w.style.top = r.top + 'px'; w.style.right = 'auto'; drag = { w, dx: e.clientX - r.left, dy: e.clientY - r.top }; });
  document.addEventListener('mousemove', e => { if (drag) { drag.w.style.left = e.clientX - drag.dx + 'px'; drag.w.style.top = e.clientY - drag.dy + 'px'; } });
  document.addEventListener('mouseup', () => { drag = null; });
  document.addEventListener('change', e => {
    const id = e.target.id; if (!['look-top', 'look-mid', 'look-low', 'look-wl'].includes(id)) return;
    const L = lookTarget().look; L[id.slice(5)] = +e.target.value; preloadDoll(lookTarget().job, lookTarget().sex, L, lookTarget().equip); onLookChanged();
  });
  // 設定
  $('#set-sfx').oninput = e => { Audio_.vol = e.target.value / 100; saveSettings(); };
  $('#set-bgm').oninput = e => { Audio_.setBgmVol(e.target.value / 100); saveSettings(); };
  $('#set-autog').onchange = e => { SETTINGS.autoGather = e.target.checked; saveSettings(); };
  $('#set-3d').onchange = e => { SETTINGS.view3d = e.target.checked; saveSettings(); };
  $('#set-anight').onchange = e => { SETTINGS.autoNight = e.target.checked; saveSettings(); };
  $('#set-aday').onchange = e => { SETTINGS.autoDay = e.target.checked; saveSettings(); };
  $('#set-qwheel').onchange = e => { SETTINGS.quickWheel = e.target.checked; saveSettings(); };
  $('#set-wcur').onchange = e => { SETTINGS.wheelAtCursor = e.target.checked; saveSettings(); };
  $('#set-keys-tg').onclick = () => { const b = $('#set-keys'); b.classList.toggle('hidden'); keyCapture = null; renderKeySettings(); };
  $('#set-keys').addEventListener('click', e => { const b = e.target.closest('[data-key]'); if (!b) return; const a = b.dataset.key;
    if (a === '_reset') { SETTINGS.keys = {}; keyCapture = null; rebuildKeys(); saveSettings(); } else keyCapture = keyCapture === a ? null : a; renderKeySettings(); });
  $('#btn-wheel').onclick = () => { if (wheel) closeWheel(); else openWheel(false); };
  $('#set-bgmpath').onchange = e => { Audio_.bgmPath = e.target.value; const f = Audio_.bgmName; Audio_.bgmName = ''; Audio_.music(f); saveSettings(); };
}
let lastPlaced = null;
function tryPlace(first) {
  const gx = tileOf(mouse.wx), gy = tileOf(mouse.wy), key = gx + ',' + gy;
  if (lastPlaced === key) return; lastPlaced = key;
  const why = placeBuilding(buildSel, gx, gy);
  if (why && first) log('無法建造：' + why, 'warn');
}
function saveSettings() { try { localStorage.setItem('ro_colony_settings', JSON.stringify({ sfx: Audio_.vol, bgm: Audio_.bgmVol, path: Audio_.bgmPath, autoGather: SETTINGS.autoGather, view3d: SETTINGS.view3d, autoNight: SETTINGS.autoNight, autoDay: SETTINGS.autoDay, quickWheel: !!SETTINGS.quickWheel, wheelAtCursor: !!SETTINGS.wheelAtCursor, keys: SETTINGS.keys || {}, sv: 2 })); } catch (e) { } }
function loadSettings() {
  try { const s = JSON.parse(localStorage.getItem('ro_colony_settings') || 'null'); if (s) { Audio_.vol = s.sfx; Audio_.bgmVol = s.bgm; Audio_.bgmPath = s.path || Audio_.bgmPath; if (s.autoGather !== undefined) SETTINGS.autoGather = !!s.autoGather; if (s.view3d !== undefined) SETTINGS.view3d = !!s.view3d; if (s.sv >= 2) { SETTINGS.autoNight = !!s.autoNight; SETTINGS.autoDay = !!s.autoDay; } SETTINGS.quickWheel = !!s.quickWheel; SETTINGS.wheelAtCursor = !!s.wheelAtCursor; SETTINGS.keys = s.keys || {}; } } catch (e) { }
  rebuildKeys(); $('#set-qwheel').checked = !!SETTINGS.quickWheel; $('#set-wcur').checked = !!SETTINGS.wheelAtCursor; renderKeySettings();
  $('#set-autog').checked = SETTINGS.autoGather; $('#set-3d').checked = SETTINGS.view3d; $('#set-anight').checked = SETTINGS.autoNight; $('#set-aday').checked = SETTINGS.autoDay;
  $('#set-sfx').value = Audio_.vol * 100; $('#set-bgm').value = Audio_.bgmVol * 100; $('#set-bgmpath').value = Audio_.bgmPath;
}

// ========================= 過場（v0.2.24.0） =========================
// Fade.run(fn, opt)：畫面先淡出成黑色 → 執行 fn（換畫面、產生地圖）→ 淡入。過場中擋住滑鼠點擊。
//   opt.text 大標題、opt.sub 小字、opt.tip 顯示一條小提示、opt.ride 畫馬車跑過、opt.min 黑畫面至少停留的毫秒數
//   正在過場時又呼叫 → 直接執行 fn（不疊兩層）
const Fade = (() => {
  let el = null, busy = false, raf = 0, rideT0 = 0, gen = 0;   // gen：最新一次過場的編號（舊的淡入結束時不要把新的過場收掉）
  const wait = ms => new Promise(r => setTimeout(r, ms)), frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  function ensure() {
    if (el) return el;
    el = document.createElement('div'); el.id = 'fade'; el.className = 'off';
    el.innerHTML = '<div class="fd-box"><canvas class="fd-cv" width="360" height="160"></canvas><div class="fd-t"></div><div class="fd-s"></div><div class="fd-tip"></div></div>';
    document.body.appendChild(el); return el;
  }
  function anim(ts) {   // 馬車從左邊跑到右邊（用駐地選好的坐騎和馬車）
    const cv = el.querySelector('.fd-cv'); if (!cv || el.classList.contains('off')) return;
    const g = cv.getContext('2d'), t = ts / 1000; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    if (window.drawRide) {
      const p = ((ts - rideT0) / 2600) % 1, x = -40 + p * (cv.width + 170), bob = Math.abs(Math.sin(t * 9)) * 2.5;
      g.save(); g.translate(cv.width, 0); g.scale(-1, 1);   // 素材朝左 → 翻成往右跑
      for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(210,180,120,${0.22 - k * 0.035})`; g.beginPath(); g.ellipse(cv.width - x + 70 + k * 16, 140 - k, 9 - k, 4, 0, 0, Math.PI * 2); g.fill(); }   // 揚塵
      drawRide(g, t, cv.width - x, 118 - bob, 0.85);   // v0.2.24.3：畫布加高，坐騎的腳和陰影不再被切掉 g.restore();
    }
    raf = requestAnimationFrame(anim);
  }
  function show(opt) {
    ensure();
    el.querySelector('.fd-t').textContent = opt.text || '';
    el.querySelector('.fd-s').textContent = opt.sub || '';
    const tips = window.LoginScene && LoginScene.TIPS;
    el.querySelector('.fd-tip').innerHTML = opt.tip && tips && tips.length ? '小提示：' + tips[Math.floor(Math.random() * tips.length)] : '';
    el.querySelector('.fd-cv').style.display = opt.ride ? '' : 'none';
    el.querySelector('.fd-box').style.display = opt.text || opt.ride ? '' : 'none';
    el.classList.remove('off'); el.style.setProperty('--fd-out', (opt.out || 280) + 'ms');
    void el.offsetWidth; el.classList.add('on');
    if (opt.ride) { rideT0 = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(anim); }
  }
  async function run(fn, opt = {}) {
    if (busy) { fn(); return; }
    busy = true; const t0 = performance.now(), my = ++gen;
    try {
      show(opt); await wait(opt.out || 280); await frames();   // 等黑畫面真的畫出來，再做比較重的事（產生地圖）
      try { await fn(); } catch (e) { console.error(e); }
      const left = (opt.min || 0) - (performance.now() - t0); if (left > 0) await wait(left);
      await frames();
      el.style.setProperty('--fd-in', (opt.in || 450) + 'ms'); el.classList.remove('on');
      await wait(opt.in || 450);
    } finally { if (my === gen) { el.classList.add('off'); cancelAnimationFrame(raf); } busy = false; }
  }
  // 開啟遊戲時：從黑畫面淡入
  async function reveal(ms = 600) { ensure(); const my = ++gen; el.classList.remove('off'); el.classList.add('on'); el.querySelector('.fd-box').style.display = 'none'; await frames(); if (my !== gen) return; el.style.setProperty('--fd-in', ms + 'ms'); el.classList.remove('on'); await wait(ms); if (my === gen) el.classList.add('off'); }
  return { run, reveal, get busy() { return busy; } };
})();

// ========================= 開始／回到大廳 =========================
let chosenJob = 'swordman';
function startPlaying(init, label) {   // v0.2.24.0：加上過場（淡出 → 產生地圖 → 淡入）
  return Fade.run(() => startPlayingNow(init), { text: label || '出發！', sub: '馬車正在趕路…', tip: true, ride: true, min: 1400, in: 600 });
}
function startPlayingNow(init) {
  if (typeof hubLeave === 'function') { saveParty(); hubLeave(); }
  $('#lobby').className = 'win hidden';
  closeWheel(); $('#title').classList.add('hidden'); $('#hud').classList.remove('hidden'); $('#overlay').classList.add('hidden');
  $('#chat').innerHTML = ''; $('#skills').dataset.job = ''; $('#res-body').innerHTML = '';
  WINS.forEach(n => $('#win-' + n).classList.add('hidden'));
  paused = false; init(); cam.x = G.player.x; cam.y = G.player.y; saveGame('quiet');
  Audio_.music('12.mp3');
  setTimeout(() => { if (G.day === 1 && G.player.lv === 1) openWin('help'); }, 300);
}
function toLobby() {
  if (minorPending) { location.reload(); return; }
  paused = true; Audio_.music('');
  return Fade.run(toLobbyNow, { text: '返回駐地', sub: GUILD ? GUILD.name : '', ride: true, min: 900 });
}
function toLobbyNow() {
  G = null; Audio_.music(''); WINS.forEach(n => $('#win-' + n).classList.add('hidden'));
  closeWheel(); $('#overlay').classList.add('hidden'); $('#hud').classList.add('hidden'); showLobby();
}
// ========================= 傭兵團（局外資料） =========================
const GUILD_KEY = 'ro_colony_guild';
const SETTLE = { winCarry: 0.3, loseCarry: 0.15, perNight: 60, perKill: 3, winBonus: 1000, rpNight: 2, rpWin: 20 };
let GUILD = null, pendingAch = [];
function loadGuild() {
  try { GUILD = JSON.parse(Store.get(GUILD_KEY) || 'null'); } catch (e) { GUILD = null; }
  if (GUILD) { GUILD.stash = GUILD.stash || []; GUILD.cards = GUILD.cards || {}; fixUidSeq(); }
  return GUILD;
}
function saveGuild() { if (!GUILD) return; GUILD.uidSeq = Math.max(GUILD.uidSeq || 1, uidSeq); try { Store.set(GUILD_KEY, JSON.stringify(GUILD)); } catch (e) { } }
function fixUidSeq() {
  let m = GUILD.uidSeq || 1;
  for (const it of GUILD.stash) m = Math.max(m, it.uid || 0);
  for (const h of loadHeroes()) for (const it of Object.values(h.equip || {})) if (it) m = Math.max(m, it.uid || 0);
  uidSeq = Math.max(uidSeq, m + 1);
}
// 建立傭兵團（第一次進遊戲）。舊版的角色名冊會轉成傭兵團成員，背包和卡片移到倉庫；舊的局內存檔作廢。
function createGuild(name) {
  GUILD = { v: 1, name, funds: 0, rp: 0, stash: [], cards: {}, uidSeq: 1, created: Date.now() };
  const list = loadHeroes(); let moved = 0;
  for (const h of list) {
    for (const s in h.equip || {}) if (h.equip[s]) Object.assign(h.equip[s], { uid: uidSeq++, cards: h.equip[s].cards || [], got: Date.now() });
    for (const it of h.inv || []) { GUILD.stash.push(Object.assign(it, { uid: uidSeq++, cards: it.cards || [], got: Date.now() })); moved++; }
    for (const c in h.cards || {}) GUILD.cards[c] = (GUILD.cards[c] || 0) + h.cards[c];
    delete h.inv; delete h.cards;
  }
  saveHeroes(list);
  for (const k of ['auto', '1', '2', '3']) localStorage.removeItem('ro_colony_slot_' + k);
  localStorage.removeItem(CFG.SAVE_KEY);
  if (list.length) GUILD.funds = 500;
  saveGuild();
  return { members: list.length, moved };
}
function memberLocked(id) { const r = readRun(); return !!(r && r.player.heroId === id); }
// 裝備的等級需求跟著「掉落地圖的難度」走（之後每個副本／難度各有需求等級），舊裝備沒有記錄就是 Lv1
const MAP_INFO = { name: '普隆德拉平原', req: 1 };
function tierLv(it) { return (it && it.req) || 1; }
function canEquipFor(h, it) { const e = EQ[it.id]; if (!e) return false; if (e.job && e.job !== h.job) return false; if (e.slot === 'shield' && h.job === 'archer') return false; return true; }
function slotForMember(h, it) {
  const e = EQ[it.id]; if (e.slot !== 'acc') return e.slot;
  if (!h.equip.acc1) return 'acc1'; if (!h.equip.acc2) return 'acc2';
  return itemScore(h.equip.acc1) <= itemScore(h.equip.acc2) ? 'acc1' : 'acc2';
}
function disValue(it) { const e = EQ[it.id], r = rarOf(it); return { funds: Math.round((25 * e.tier + 15 * (it.rf || 0)) * [1, 1.6, 2.6, 5][r]), rp: e.tier + r * 2 }; }
function settleRun(s, won) {
  const nights = Math.max(0, (s.day || 1) - 1), zeny = Math.floor((s.res && s.res.zeny) || 0);
  const carry = Math.floor(zeny * (won ? SETTLE.winCarry : SETTLE.loseCarry));
  const dmul = DIFFS[(s.dg && s.dg.diff) || 0].funds * (1 + DUNGEONS.findIndex(d => d.id === (s.dg && s.dg.id)) * 0.25);
  const base = Math.round((nights * SETTLE.perNight + (s.kills || 0) * SETTLE.perKill + (won ? SETTLE.winBonus : 0)) * Math.max(1, dmul));
  const rp = nights * SETTLE.rpNight + (won ? SETTLE.rpWin : 0);
  const items = s.inv || []; let nc = 0;
  for (const it of items) GUILD.stash.push(Object.assign(it, { uid: uidSeq++, cards: it.cards || [], got: it.got || Date.now() }));
  for (const c in s.cards || {}) { GUILD.cards[c] = (GUILD.cards[c] || 0) + s.cards[c]; nc += s.cards[c]; }
  const mats = { ...(s.mats || {}) };
  if (!won) for (const k in s.siteMats || {}) mats[k] = Math.max(0, (mats[k] || 0) - Math.floor(s.siteMats[k] / 2));   // 禁區採到的原石：失敗只保留一半
  const hw = Math.floor(((s.res && s.res.hard) || 0) * (won ? 0.5 : 0.25)); if (hw > 0) mats.hard = (mats.hard || 0) + hw;   // 剩下的硬木帶一部分回去（之後傭兵團科技樹用）
  s.mats = mats;
  GUILD.mats = GUILD.mats || {}; for (const k in mats) GUILD.mats[k] = (GUILD.mats[k] || 0) + mats[k];
  GUILD.funds += base + carry; GUILD.rp += rp;
  addStat_('runs', 1); addStat_('kills', s.kills || 0); addStat_('bosses', s.bossKills || 0); if (won) addStat_('wins', 1); maxStat_('bestNights', nights);
  const list = loadHeroes(), h = list.find(x => x.id === s.player.heroId);
  let unlocked = []; if (h && won && s.dg) unlocked = dgUnlockAfterWin(h, s.dg);
  if (h && won && s.dg) { h.cleared = h.cleared || {}; h.cleared[s.dg.id] = Math.max(h.cleared[s.dg.id] ?? -1, s.dg.diff); }
  if (h) Object.assign(h, { lv: s.player.lv, exp: s.player.exp, points: s.player.points, st: { ...s.player.st }, look: { ...s.player.look }, best: Math.max(h.best || 0, nights), won: h.won || won, savedAt: Date.now() });
  saveHeroes(list); saveGuild(); Store.del(RUN_KEY);
  pendingAch = checkAch();
  if (won && s.dg) { if (s.dg.diff >= 1) addStat_('winHard', 1); if (s.dg.diff >= 2) addStat_('winHell', 1); saveGuild(); }
  return { nights, zeny, carry, base, rp, items: items.length, cards: nc, won, mats: s.mats || {}, unlocked, dg: s.dg };
}
function settleHTML(r) {
  return `<div class="settle"><div class="coll-h">遠征結算</div>
    <div>戰利品裝備 <b>${r.items}</b> 件・卡片 <b>${r.cards}</b> 張${['ori', 'elu', 'bless', 'hard'].filter(k => r.mats[k]).map(k => `・${MATS[k].name} <b>${r.mats[k]}</b>`).join('')}（已送進倉庫）</div>
    <div>基本報酬 <b>${r.base}</b>（${r.nights} 夜 + 擊殺${r.won ? ' + 勝利' : ''}）</div>
    <div>剩餘 Zeny ${r.zeny} × ${Math.round((r.won ? SETTLE.winCarry : SETTLE.loseCarry) * 100)}% = <b>${r.carry}</b></div>
    <div>傭兵團資金 <b class="g">+${r.base + r.carry}</b>・研究點數 <b class="g">+${r.rp}</b></div>${r.unlocked && r.unlocked.length ? `<div class="r3">🔓 解鎖新副本：${r.unlocked.join('、')}</div>` : ''}</div>`;
}

// ========================= 大廳 =========================
let pickGuards = [], lobbySel = null, lobbyTab = 'equip', lookMember = null, pickMercs = [], lobbyCardSel = null, pickDg = { id: 'prt', diff: 0, size: 'm', flat: false };
const stashF = { slot: 'all', usable: false, sock: false, sort: 'got', rar: -1 };
function members() { return loadHeroes(); }
function selMember() { const l = members(); let h = l.find(x => x.id === lobbySel); if (!h && l.length) { h = l[0]; lobbySel = h.id; } return h || null; }
function updateMember(id, fn) { const l = members(), h = l.find(x => x.id === id); if (!h) return; fn(h); saveHeroes(l); }
function showLobby() {
  if (!Store.acc) { showLogin(); return; }
  { const s = readRun(); if (s && ((s.world || 2800) !== CFG.WORLD || (s.v || 0) < 4)) { settleRun(s, false); setTimeout(() => toast((s.v || 0) < 4 ? '夜晚改成一晚 3 波，舊的遠征已自動結算' : '地圖尺寸改變了，舊的遠征已自動結算', 3500), 600); } }
  R3D = false; document.body.classList.remove('v3d');
  $('#title').classList.remove('hidden');
  $('#login-wrap').classList.add('hidden');
  if (!GUILD) { $('#lobby').classList.add('hidden'); $('#guild-dlg').classList.remove('hidden'); setTimeout(() => $('#g-name').focus(), 50); return; }
  $('#guild-dlg').classList.add('hidden'); Audio_.music(HUB_BGM);
  if (typeof hubEnter === 'function') hubEnter(); else { $('#lobby').classList.remove('hidden'); renderLobby(); }
  if (!lobbyLoopOn) { lobbyLoopOn = true; requestAnimationFrame(lobbyLoop); }
}
let lobbyLoopOn = false, lbDir = 0;
let lobbyErr = '';
function lobbyLoop(ts) {
  if (G || $('#title').classList.contains('hidden')) { lobbyLoopOn = false; return; }
  requestAnimationFrame(lobbyLoop);   // v0.2.24.1：先排下一格，這一格出錯也不會讓駐地／出征前夜的畫面整個停住
  try { lobbyFrame(ts); } catch (e) { const s = String(e && e.stack || e); if (s !== lobbyErr) { lobbyErr = s; console.error('[駐地畫面錯誤]', e); } }
}
function lobbyFrame(ts) {
  if (typeof hubFrame === 'function') hubFrame(ts);
  const cv = $('#lb-doll'), h = selMember();
  if (cv && h) { const c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height); c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(80, 152, 28, 9, 0, 0, Math.PI * 2); c.fill(); drawDoll(c, h.job, h.sex, h.look, h.equip, 'ready', ts / 1000, 80, 152, { scale: 1.6, ...LOOK_DIRS[lbDir] }); }
  const nc = $('#nm-jobs');
  if (nc && !$('#win-newmem').classList.contains('hidden')) {
    const sex = titleSex(); if (!titleLook) titleLook = defaultLook(sex);
    for (const cv2 of nc.querySelectorAll('canvas')) { const c = cv2.getContext('2d'); c.clearRect(0, 0, 90, 110); const j = cv2.dataset.jc, eq = { weapon: { id: JOBS[j].start } }; preloadDoll(j, sex, titleLook, eq); drawDoll(c, j, sex, titleLook, eq, j === chosenJob ? 'ready' : 'walk', ts / 1000, 45, 102, {}); }
  }
}
function memberThumbs() {
  const list = members();
  const draw = () => { for (const cv of document.querySelectorAll('#lobby canvas[data-hdraw]')) { const x = list.find(h => h.id === cv.dataset.hdraw); if (!x) continue; const c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height); drawDoll(c, x.job, x.sex, x.look, x.equip, 'idle', 0, cv.width / 2, cv.height - 5, { scale: 0.7 }); } };
  for (const x of list) preloadDoll(x.job, x.sex, x.look, x.equip);
  draw(); setTimeout(draw, 300); setTimeout(draw, 1000);
}
function renderLobby() {
  const run = readRun(), list = members(), h = selMember();
  $('#lb-guild').textContent = GUILD.name;
  $('#lb-ver').textContent = `v${BOOT_VERSION} 更新紀錄`;
  const newAch = [...pendingAch, ...checkAch()]; pendingAch = []; if (newAch.length) setTimeout(() => announceAch(newAch), 400);
  GUILD.mats = GUILD.mats || {};
  $('#lb-funds').textContent = fmt(GUILD.funds); $('#lb-rp').textContent = fmt(GUILD.rp); $('#lb-ap').textContent = fmt(GUILD.ap || 0);
  $('#lb-coll').textContent = `圖鑑 裝備 ${collCount('eq')}/${collTotal('eq')}・卡片 ${collCount('card')}/${collTotal('card')}・成就 ${Object.keys(GUILD.ach || {}).length}/${ACH.length}`;
  // 成員列表
  let m = '';
  for (const x of list) {
    const lock = run && run.player.heroId === x.id;
    m += `<div class="lb-mem ${x.id === lobbySel ? 'sel' : ''}" data-lb="sel:${x.id}"><canvas width="44" height="56" data-hdraw="${x.id}"></canvas>
      <div><b>${x.name}</b><div class="small dim">${JOBS[x.job].name} Lv${x.lv}${x.won ? ' ★' : ''}</div>${lock ? '<div class="small tag">遠征中</div>' : ''}</div></div>`;
  }
  m += `<button class="btn" data-lb="new">＋ 招募新成員</button>`;
  $('#lb-members').innerHTML = m;
  // 角色面板
  let c = '';
  if (!h) c = '<div class="dim" style="padding:20px">傭兵團還沒有成員，先招募一位吧。</div>';
  else {
    const lock = memberLocked(h.id);
    const slot = s => { const it = h.equip[s]; return `<div class="eq-slot" data-lb="uneq:${s}" ${it ? `data-tip="item:${it.uid}"` : ''}>${it ? `<img src="${iconSrc(it.id)}"><span class="r${rarOf(it)}">${itemName(it)}</span>${slotPips(it)}` : `<span class="ph">${SLOT_NAME[s]}</span>`}</div>`; };
    c += `<div class="lb-name"><b>${h.name}</b>　${JOBS[h.job].name} Lv${h.lv}　<span class="small dim">最佳 ${h.best || 0} 夜${h.won ? '・★通關' : ''}</span></div>`;
    c += `<div class="eq-wrap"><div class="eq-col">${EQ_LEFT.map(slot).join('')}</div>
      <div class="eq-mid"><canvas id="lb-doll" width="160" height="160" title="點一下轉動角色" style="cursor:pointer"></canvas></div>
      <div class="eq-col">${EQ_RIGHT.map(slot).join('')}</div></div>`;
    c += `<div class="small" style="margin-top:4px">STR ${h.st.str}　AGI ${h.st.agi}　VIT ${h.st.vit}　INT ${h.st.int}　DEX ${h.st.dex}　LUK ${h.st.luk}${h.points ? `　<span class="tag">未分配 ${h.points} 點（遠征中按 C 分配）</span>` : ''}</div>`;
    const sets = activeSets(h.equip); if (sets.length) c += `<div class="small setline">套裝效果：${sets.map(x => `【${x.name}】${x.desc}`).join('　')}</div>`;
    c += lock ? `<div class="small warnc">遠征中的成員不能更換裝備，結束遠征後才能調整。</div>` : `<div class="small dim">點倉庫裡的裝備換上・點身上的裝備卸下（武器只能直接替換）</div>`;
    c += `<div class="row"><button class="btn small" data-lb="look">外觀造型</button><button class="btn small" data-lb="del" ${lock ? 'disabled' : ''}>解雇成員</button></div>`;
  }
  $('#lb-char').innerHTML = c;
  renderStash(h);
  renderExpedition(run, list, h);
  preloadDoll && h && preloadDoll(h.job, h.sex, h.look, h.equip);
  memberThumbs();
}
function stashList(h) {
  let L = GUILD.stash.filter(it => EQ[it.id]);
  if (stashF.slot !== 'all') L = L.filter(it => EQ[it.id].slot === stashF.slot);
  if (stashF.usable && h) L = L.filter(it => canEquipFor(h, it));
  if (stashF.sock) L = L.filter(it => itemSlots(it) > 0);
  if (stashF.rar >= 0) L = L.filter(it => rarOf(it) >= stashF.rar);
  const by = { rar: (a, b) => rarOf(b) - rarOf(a) || EQ[b.id].tier - EQ[a.id].tier, got: (a, b) => (b.got || 0) - (a.got || 0), tier: (a, b) => EQ[b.id].tier - EQ[a.id].tier || (b.rf || 0) - (a.rf || 0), rf: (a, b) => (b.rf || 0) - (a.rf || 0) || EQ[b.id].tier - EQ[a.id].tier, slot: (a, b) => EQUIP_SLOTS.indexOf(EQ[a.id].slot) - EQUIP_SLOTS.indexOf(EQ[b.id].slot) || EQ[b.id].tier - EQ[a.id].tier };
  return L.sort(by[stashF.sort] || by.got);
}
function renderStash(h) {
  let s = `<div class="tabs"><button class="btn ${lobbyTab === 'equip' ? 'on' : ''}" data-lb="tab:equip">倉庫（${GUILD.stash.length}）</button><button class="btn ${lobbyTab === 'card' ? 'on' : ''}" data-lb="tab:card">插卡（卡片 ${Object.values(GUILD.cards).reduce((a, b) => a + b, 0)}）</button><button class="btn ${lobbyTab === 'refine' ? 'on' : ''}" data-lb="tab:refine">精煉</button><button class="btn ${lobbyTab === 'craft' ? 'on' : ''}" data-lb="tab:craft">鑄造</button></div>`;
  if (lobbyTab === 'equip') {
    const opts = [['all', '全部部位'], ['weapon', '武器'], ['head', '頭上'], ['mid', '頭中'], ['low', '頭下'], ['armor', '鎧甲'], ['shield', '盾牌'], ['garment', '披肩'], ['shoes', '鞋子'], ['acc', '飾品']];
    s += `<div class="row small"><select id="sf-slot">${opts.map(([v, n]) => `<option value="${v}" ${stashF.slot === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <select id="sf-rar"><option value="-1">全部稀有度</option>${RARITY.map((r, i) => `<option value="${i}" ${stashF.rar === i ? 'selected' : ''}>${r.n}以上</option>`).join('')}</select>
      <label><input type="checkbox" id="sf-usable" ${stashF.usable ? 'checked' : ''}>此成員可用</label><label><input type="checkbox" id="sf-sock" ${stashF.sock ? 'checked' : ''}>可插卡</label>
      <span class="sp"></span>排序 <select id="sf-sort">${[['got', '最新取得'], ['rar', '稀有度'], ['tier', 'T 等級'], ['rf', '精煉值'], ['slot', '部位']].map(([v, n]) => `<option value="${v}" ${stashF.sort === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>`;
    const L = stashList(h);
    s += `<div class="inv lb-inv">${L.map(it => `<div class="it rb${rarOf(it)} ${h && canEquipFor(h, it) ? (h.lv < tierLv(it) ? 'lvl' : '') : 'cant'} ${it.lock ? 'locked' : ''}" data-lb="eq:${it.uid}" data-stash="${it.uid}" data-tip="item:${it.uid}"><img src="${iconSrc(it.id)}">${it.rf ? `<span class="rf">+${it.rf}</span>` : ''}${slotPips(it)}</div>`).join('') || '<div class="dim small" style="grid-column:1/-1">沒有符合條件的裝備。遠征中撿到的裝備會在結算後送到這裡。</div>'}</div>`;
    s += `<div class="row small dim">左鍵：給目前成員裝備・Shift＋左鍵：鎖定／解鎖・右鍵：分解（換資金與研究點數，卡片退回）</div>`;
    if (L.length) s += `<div class="row"><button class="btn small" data-lb="disall">分解目前列出、沒插卡也沒鎖定的裝備（${L.filter(it => !(it.cards && it.cards.length) && !it.lock).length} 件）</button></div>`;
  } else if (lobbyTab === 'card') s += renderLobbyCards(h);
  else if (lobbyTab === 'refine') s += renderRefine(h);
  else s += renderCraft(h);
  $('#lb-stash').innerHTML = s;
}
function lobbyItems(h) { return [...(h ? EQUIP_SLOTS.filter(s => h.equip[s]).map(s => h.equip[s]) : []), ...GUILD.stash]; }
function insertCostG(it) { return 50 * EQ[it.id].tier; }
function removeCostG(it) { return 150 * EQ[it.id].tier; }
const cardF = { slot: 'all', sort: 'cnt', set: false };
function ownedCardsHTML(h) {
  const opts = [['all', '全部'], ['weapon', '武器'], ['armor', '鎧甲'], ['shield', '盾牌'], ['head', '頭盔'], ['garment', '披肩'], ['shoes', '鞋子'], ['acc', '飾品']];
  let ids = Object.keys(GUILD.cards).filter(c => GUILD.cards[c] > 0 && CARDS[c]);
  if (cardF.slot !== 'all') ids = ids.filter(c => CARDS[c].slot === cardF.slot);
  if (cardF.set) ids = ids.filter(c => setsOfCard(c).length);
  ids.sort(cardF.sort === 'cnt' ? (a, b) => GUILD.cards[b] - GUILD.cards[a] : cardF.sort === 'slot' ? (a, b) => Object.keys(CARD_SLOT_NAME).indexOf(CARDS[a].slot) - Object.keys(CARD_SLOT_NAME).indexOf(CARDS[b].slot) : (a, b) => cardName(a).localeCompare(cardName(b)));
  const total = Object.values(GUILD.cards).reduce((a, b) => a + b, 0);
  let s = `<div class="coll-h">持有的卡片（${total} 張）</div><div class="row small"><select id="cf-slot">${opts.map(([v, n]) => `<option value="${v}" ${cardF.slot === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label><input type="checkbox" id="cf-set" ${cardF.set ? 'checked' : ''}>只看套裝卡片</label><span class="sp"></span>排序 <select id="cf-sort">${[['cnt', '數量'], ['slot', '部位'], ['name', '名稱']].map(([v, n]) => `<option value="${v}" ${cardF.sort === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>`;
  s += ids.length ? `<div class="own-cards">${ids.map(c => `<div class="oc ${setsOfCard(c).length ? 'set' : ''}" data-tip="card:${c}" data-cardview="${c}"><img src="assets/card/${c}.jpg" loading="lazy"><span class="cnt">${GUILD.cards[c]}</span><span class="sl">${CARD_SLOT_NAME[CARDS[c].slot]}</span></div>`).join('')}</div>` : '<div class="small dim">沒有符合條件的卡片。遠征中打倒魔物有機會掉落。</div>';
  return s;
}
function renderLobbyCards(h) {
  const lock = h && memberLocked(h.id);
  const items = lobbyItems(lock ? null : h).filter(it => EQ[it.id] && itemSlots(it) > 0);
  let s = ownedCardsHTML(h) + '<div class="coll-h">插卡</div>';
  if (!items.length) return s + '<div class="dim small">沒有可以插卡的裝備（有 [n] 標記的裝備才有插槽）。</div>';
  let sel = items.find(it => it.uid === lobbyCardSel); if (!sel) { sel = items[0]; lobbyCardSel = sel.uid; }
  s += '<div class="small dim">1. 選擇裝備（E = 目前成員身上）</div><div class="cardsel">';
  for (const it of items) { const eqd = h && EQUIP_SLOTS.some(k => h.equip[k] === it); s += `<div class="cs ${it === sel ? 'sel' : ''}" data-lb="csel:${it.uid}" data-tip="item:${it.uid}"><img src="${iconSrc(it.id)}"><span class="r${rarOf(it)}">${itemName(it)}${eqd ? ' (E)' : ''}</span>${slotPips(it)}</div>`; }
  s += '</div>';
  const e = EQ[sel.id], ns = itemSlots(sel), cur = sel.cards || (sel.cards = []);
  s += `<div class="small dim" style="margin-top:6px">2. ${itemName(sel)} 的插槽（${cur.length}/${ns}）</div>`;
  cur.forEach((c, i) => { const cost = removeCostG(sel); s += `<div class="rcp"><img class="ic" src="${iconSrc(CARD_ICON)}"><span class="nm" style="color:#b07a00">${cardName(c)}</span><span class="st" style="width:170px">${CARDS[c].desc}</span><span class="cost">${cost} 資金</span><button class="btn small" data-lb="crem:${sel.uid}:${i}" ${GUILD.funds >= cost ? '' : 'disabled'}>拆下</button></div>`; });
  if (cur.length < ns) {
    const avail = Object.keys(GUILD.cards).filter(c => GUILD.cards[c] > 0 && CARDS[c] && CARDS[c].slot === e.slot), cost = insertCostG(sel);
    s += `<div class="small dim" style="margin-top:6px">3. 可插入的${CARD_SLOT_NAME[e.slot]}卡片</div>`;
    if (!avail.length) s += `<div class="small dim">沒有可以插在${CARD_SLOT_NAME[e.slot]}上的卡片。</div>`;
    for (const c of avail) s += `<div class="rcp" data-tip="card:${c}"><img class="ic" src="${iconSrc(CARD_ICON)}"><span class="nm" style="color:#b07a00">${cardName(c)} ×${GUILD.cards[c]}</span><span class="st" style="width:170px">${CARDS[c].desc}</span><span class="cost">${cost} 資金</span><button class="btn small" data-lb="cins:${sel.uid}:${c}" ${GUILD.funds >= cost ? '' : 'disabled'}>插入</button></div>`;
  } else s += '<div class="small dim">插槽已滿。</div>';
  return s;
}
function renderExpedition(run, list, h) {
  let s = '';
  if (run) {
    s += `<div class="row"><b class="lbl">遠征進行中</b><span>${run.player.name}（${JOBS[run.player.job].name} Lv${run.player.lv}）・第 ${run.day} 天・戰利品 ${run.inv ? run.inv.length : 0} 件</span><span class="sp"></span>
      <button class="btn big" data-lb="cont">繼續遠征</button><button class="btn" data-lb="abandon">放棄並結算</button></div>`;
  } else if (h) {
    if (!(typeof hubOn !== 'undefined' && hubOn)) pickMercs = pickMercs.filter(id => id !== h.id && list.some(x => x.id === id));   // 駐地模式：隊伍由 hub 管理，看別人的裝備時不能把他踢出隊伍
    const others = list.filter(x => x.id !== h.id);
    s += `<div class="row"><b class="lbl">出征</b><span>${h.name}</span><span class="small dim">同行隊友（最多 ${MERC_MAX} 名，強度最多發揮「出征者等級 +5」）：</span>`;
    if (typeof hubOn !== 'undefined' && hubOn) { const nm = ids => ids.map(id => list.find(x => x.id === id)).filter(Boolean).map(x => `${x.name} <span class="dim">${JOBS[x.job].name} Lv${x.lv}</span>`).join('、') || '<span class="dim">（無）</span>';
      s = `<div class="row"><b class="lbl">出征隊伍</b><span>隊長 ${h.name}</span><span>・隊友 ${nm(pickMercs.filter(id => id !== h.id))}</span><span>・守衛 ${nm(pickGuards.filter(id => id !== h.id))}</span><span class="small dim">（在駐地點成員調整隊伍）</span>`; }
    else s += others.length ? others.map(x => { const on = pickMercs.includes(x.id); return `<label class="merc-pick ${on ? 'on' : ''}"><input type="checkbox" data-lb="merc:${x.id}" ${on ? 'checked' : ''} ${!on && pickMercs.length >= MERC_MAX ? 'disabled' : ''}>${x.name} <span class="dim">${JOBS[x.job].name} Lv${x.lv}</span></label>`; }).join('') : '<span class="small dim">（沒有其他成員）</span>';
    if (MAP_STYLE_UI && GUILD && GUILD.mapPref && !pickDg._p) Object.assign(pickDg, GUILD.mapPref, { _p: 1 });
    if (!MAP_STYLE_UI) { pickDg.size = 'm'; pickDg.flat = false; }
    if (!dgUnlocked(h, pickDg.id, pickDg.diff)) Object.assign(pickDg, { id: 'prt', diff: 0 });
    s += `</div><div class="dg-pick">${DUNGEONS.map(d => `<div class="dg-row"><b>${d.name}</b><span class="small dim">${d.desc}</span><span class="sp"></span>${DIFFS.map((df, i) => { const ok = dgUnlocked(h, d.id, i), on = pickDg.id === d.id && pickDg.diff === i, cl = h.cleared && (h.cleared[d.id] ?? -1) >= i;
      return `<button class="btn small dgb ${on ? 'on' : ''}" ${ok ? `data-lb="dg:${d.id}:${i}"` : 'disabled'} title="${ok ? `建議 Lv${d.rec[i]}・掉落 T${d.band[i][0]}～T${d.band[i][1]}（需要 Lv${d.req[i]}）` : '尚未解鎖：先通關前一個難度或前一個副本的同難度'}" style="${ok ? `color:${df.color}` : ''}">${ok ? '' : '🔒'}${df.name}${cl ? ' ★' : ''}</button>`; }).join('')}</div>`).join('')}</div>`;
    if (MAP_STYLE_UI) s += `<div class="row small dg-map"><b>地圖大小</b>${Object.keys(MAP_SIZES).map(k => `<button class="btn small ${(pickDg.size || 'm') === k ? 'on' : ''}" data-lb="msize:${k}">${MAP_SIZES[k].name}</button>`).join('')}<b style="margin-left:12px">地形</b><button class="btn small ${!pickDg.flat ? 'on' : ''}" data-lb="mflat:0">隨機（河流、湖泊、岩壁）</button><button class="btn small ${pickDg.flat ? 'on' : ''}" data-lb="mflat:1">平坦</button></div>`;
    { const d = dgDef(pickDg), i = pickDg.diff; s += `<div class="row small"><span>選擇：<b style="color:${DIFFS[i].color}">${dgName(pickDg)}</b>・建議 Lv${d.rec[i]}・掉落 T${d.band[i][0]}～T${d.band[i][1]}（需要 Lv${d.req[i]}）・魔物強度 ×${DIFFS[i].hp}${h.lv < d.rec[i] ? `　<span class="warnc">${h.name} 等級低於建議</span>` : ''}</span><span class="sp"></span><button class="btn big" data-lb="go">出發！</button></div>`; }
  }
  $('#lb-exp').innerHTML = s;
}
function lobbyAction(a, ev) {
  const [k, v, w] = a.split(':'), h = selMember();
  if (k === 'sel') { lobbySel = v; lobbyCardSel = null; }
  else if (k === 'tab') lobbyTab = v;
  else if (k === 'new') { openNewMember(); return; }
  else if (k === 'look') { lookMember = h && h.id; openWin('look'); return; }
  else if (k === 'del') {
    if (!h || memberLocked(h.id)) return;
    if (!confirm(`解雇 ${h.name}？身上的裝備會放回倉庫，角色等級與能力值會消失。`)) return;
    for (const s in h.equip) if (h.equip[s]) GUILD.stash.push(h.equip[s]);
    saveHeroes(members().filter(x => x.id !== h.id)); saveGuild(); lobbySel = null;
  }
  else if (k === 'eq' && ev && ev.shiftKey) { const it = GUILD.stash.find(x => x.uid === +v); if (it) { it.lock = !it.lock; saveGuild(); toast(it.lock ? `🔒 已鎖定 ${itemName(it)}` : `已解除鎖定 ${itemName(it)}`); } }
  else if (k === 'eq') {
    if (!h) return; if (memberLocked(h.id)) { toast('遠征中的成員不能更換裝備'); return; }
    const i = GUILD.stash.findIndex(x => x.uid === +v); if (i < 0) return; const it = GUILD.stash[i];
    if (!canEquipFor(h, it)) { toast(`${JOBS[h.job].name}無法裝備`); return; }
    if (h.lv < tierLv(it)) { toast(`需要等級 ${tierLv(it)}（${h.name} 目前 Lv${h.lv}）`); return; }
    updateMember(h.id, m => { const s = slotForMember(m, it), old = m.equip[s]; GUILD.stash.splice(GUILD.stash.findIndex(x => x.uid === it.uid), 1); if (old) GUILD.stash.push(old); m.equip[s] = it; });
    saveGuild(); Audio_.play('equip', 0.6); hideTip();
  }
  else if (k === 'uneq') {
    if (!h || !h.equip[v]) return; if (memberLocked(h.id)) return;
    if (v === 'weapon') { toast('武器不能卸下，請直接換上別把'); return; }
    updateMember(h.id, m => { GUILD.stash.push(m.equip[v]); delete m.equip[v]; }); saveGuild(); hideTip();
  }
  else if (k === 'dis') disassemble([+v]);
  else if (k === 'disall') { const L = stashList(h).filter(it => !(it.cards && it.cards.length) && !it.lock); if (L.length && confirm(`分解目前列出的 ${L.length} 件裝備？`)) disassemble(L.map(it => it.uid), true); }
  else if (k === 'csel') lobbyCardSel = +v;
  else if (k === 'rsel') lobbyRefSel = +v;
  else if (k === 'refine') { doRefine(+v); return; }
  else if (k === 'craft') { doCraftLobby(+v); return; }
  else if (k === 'cins' || k === 'crem') {
    const mem = members(), m = mem.find(x => x.id === (h && h.id)), pool = [...(m ? Object.values(m.equip) : []), ...GUILD.stash], it = pool.find(x => x && x.uid === +v); if (!it) return;
    if (k === 'cins') { const cost = insertCostG(it); if (GUILD.funds < cost || !(GUILD.cards[w] > 0) || it.cards.length >= itemSlots(it)) return; GUILD.funds -= cost; GUILD.cards[w]--; it.cards.push(+w); addStat_('ins', 1); Audio_.play('refine_ok', 0.7); }
    else { const cost = removeCostG(it); if (GUILD.funds < cost || !it.cards[+w]) return; GUILD.funds -= cost; const c = it.cards.splice(+w, 1)[0]; GUILD.cards[c] = (GUILD.cards[c] || 0) + 1; Audio_.play('equip', 0.6); }
    if (m) saveHeroes(mem); saveGuild();
  }
  else if (k === 'merc') { const i = pickMercs.indexOf(v); if (i >= 0) pickMercs.splice(i, 1); else if (pickMercs.length < MERC_MAX) pickMercs.push(v); }
  else if (k === 'go') { if (!h) return; if (!dgUnlocked(h, pickDg.id, pickDg.diff)) { toast('這個副本難度還沒解鎖'); return; } const ids = pickMercs.filter(id => id !== h.id && members().some(x => x.id === id)), gids = pickGuards.filter(id => id !== h.id && !ids.includes(id) && members().some(x => x.id === id)), dg = { ...pickDg }; if (typeof hubOn !== 'undefined' && hubOn && !(ev && ev.campGo)) { campOpen(h, ids, dg, gids); return; } startPlaying(() => { if (ev && ev.campClose) ev.campClose(); startRun(h, ids, dg, gids); }, '前往 ' + dgName(dg)); return; }
  else if (k === 'dg') { Object.assign(pickDg, { id: v, diff: +w }); if (!MAP_STYLE_UI) { pickDg.size = 'm'; pickDg.flat = false; } }
  else if (k === 'msize' || k === 'mflat') { if (k === 'msize') pickDg.size = v; else pickDg.flat = v === '1'; if (GUILD) { GUILD.mapPref = { size: pickDg.size, flat: pickDg.flat }; saveGuild(); } }
  else if (k === 'cont') { const r = readRun(); if (r) startPlaying(() => continueGame(r), '返回戰場'); return; }
  else if (k === 'abandon') {
    const r = readRun(); if (!r) return;
    if (!confirm('放棄這次遠征並結算？戰利品會送回倉庫，剩下的 Zeny 以「失敗」比例（15%）換成資金。')) return;
    const res = settleRun(r, !!r.won); showOverlay('遠征結束', settleHTML(res) + '<button class="btn big" id="ov-lobby">確定</button>');
  }
  renderLobby();
}
function disassemble(uids, quiet) {
  let f = 0, rp = 0, n = 0, back = 0, skip = 0;
  for (const uid of uids) {
    const i = GUILD.stash.findIndex(x => x.uid === uid); if (i < 0) continue; const it = GUILD.stash[i];
    if (it.lock) { skip++; continue; }
    if (!quiet && (EQ[it.id].tier >= 4 || it.rf >= 3) && !confirm(`分解 ${itemName(it)}？`)) return;
    const v = disValue(it); f += v.funds; rp += v.rp; n++;
    for (const c of it.cards || []) { GUILD.cards[c] = (GUILD.cards[c] || 0) + 1; back++; }
    GUILD.stash.splice(i, 1);
  }
  if (!n) { if (skip) toast('已鎖定的裝備不能分解（Shift + 左鍵解除鎖定）'); return; }
  GUILD.funds += f; GUILD.rp += rp; saveGuild(); Audio_.play('build', 0.5); hideTip();
  addStat_('dis', n); saveGuild();
  toast(`分解 ${n} 件：資金 +${f}・研究點數 +${rp}${back ? `・退回卡片 ${back} 張` : ''}${skip ? `（${skip} 件已鎖定，略過）` : ''}`);
  renderLobby();
}
function startRun(h, mercIds, dg, guardIds = []) {
  newGame(h.name, h.job, h.sex, { look: h.look, dg: dg || { id: 'prt', diff: 0 } });
  const p = G.player;
  Object.assign(p, { heroId: h.id, lv: h.lv, exp: h.exp || 0, points: h.points || 0, st: { ...h.st } });
  G.equip = clone(h.equip || {}); for (const s in G.equip) if (G.equip[s]) G.equip[s].cards = G.equip[s].cards || [];
  G.inv = []; G.cards = {}; G.runId = Date.now();
  recalc(); p.hp = p.maxhp; p.sp = p.maxsp;
  for (const id of mercIds) summonMerc(id, true);
  for (const id of guardIds) summonMerc(id, true, true);
  if (G.mercs.length) log(`隨行：${G.mercs.filter(m => !m.guard).map(m => m.name).join('、') || '（無）'}；留守主城：${G.mercs.filter(m => m.guard).map(m => m.name).join('、') || '（無）'}`, 'sys');
}
// ========================= 大廳：精煉與鑄造 =========================
// 精煉：武器用神之金屬原石、防具用鋁原石，加上傭兵團資金。超過安全值有機率失敗，失敗會損壞（插的卡片退回）；
//       用「鐵匠的祝福」的話失敗不會損壞，只會精煉值 -1。頭中、頭下、飾品不能精煉。
const REF = { safeW: [0, 7, 6, 5, 4, 4], safeA: 4, rateAfter: [60, 50, 40, 30, 20, 12, 8, 6, 5, 5], fundBase: 60 };
const MATS = { elu: { name: '鋁原石', icon: 757 }, ori: { name: '神之金屬原石', icon: 756 }, bless: { name: '鐵匠的祝福', icon: 6635 }, hard: { name: '硬木', icon: 7201 } };
for (const k in MATS) { ICONS[MATS[k].icon] = String(MATS[k].icon); ITEMNAMES[MATS[k].icon] = MATS[k].name; }
function canRefine(it) { const e = EQ[it.id]; return e && !['mid', 'low', 'acc'].includes(e.slot) && (it.rf || 0) < 10; }
function safeLv(it) { const e = EQ[it.id]; return e.slot === 'weapon' ? REF.safeW[e.tier] : REF.safeA; }
function refineRate(it) { const n = it.rf || 0, s = safeLv(it); return n < s ? 100 : REF.rateAfter[Math.min(n - s, REF.rateAfter.length - 1)]; }
function refineMat(it) { return EQ[it.id].slot === 'weapon' ? 'ori' : 'elu'; }
function refineFunds(it) { return Math.round(REF.fundBase * ((it.rf || 0) + 1) * (1 + EQ[it.id].tier * 0.5)); }
let lobbyRefSel = null, useBless = false;
function renderRefine(h) {
  const lock = h && memberLocked(h.id), M = GUILD.mats || {};
  const items = lobbyItems(lock ? null : h).filter(it => EQ[it.id] && canRefine(it));
  let s = `<div class="row small mats">${['ori', 'elu', 'bless'].map(k => `<span title="${MATS[k].name}"><img src="${iconSrc(MATS[k].icon)}">${MATS[k].name} <b>${M[k] || 0}</b></span>`).join('')}</div>
    <div class="small dim">武器用神之金屬原石、防具用鋁原石。超過安全值可能失敗，失敗會損壞裝備（插的卡片會退回）；使用鐵匠的祝福則失敗只會 -1。原石與祝福從菁英、首領身上取得。</div>`;
  if (!items.length) return s + '<div class="dim small" style="margin-top:6px">沒有可以精煉的裝備。</div>';
  let sel = items.find(it => it.uid === lobbyRefSel); if (!sel) { sel = items[0]; lobbyRefSel = sel.uid; }
  s += '<div class="cardsel" style="margin-top:4px">';
  for (const it of items) { const eqd = h && EQUIP_SLOTS.some(k => h.equip[k] === it); s += `<div class="cs ${it === sel ? 'sel' : ''}" data-lb="rsel:${it.uid}" data-tip="item:${it.uid}"><img src="${iconSrc(it.id)}"><span class="r${rarOf(it)}">${itemName(it)}${eqd ? ' (E)' : ''}</span></div>`; }
  s += '</div>';
  const rate = refineRate(sel), mat = refineMat(sel), f = refineFunds(sel), safe = safeLv(sel), risky = rate < 100;
  const ok = (M[mat] || 0) >= 1 && GUILD.funds >= f, bl = useBless && (M.bless || 0) > 0;
  s += `<div class="rf-box"><div><b class="r${rarOf(sel)}">${itemName(sel)}</b>　→　<b>+${(sel.rf || 0) + 1}</b></div>
    <div>成功率 <b style="color:${risky ? '#c03030' : '#2a8a2a'}">${rate}%</b>・安全精煉值 +${safe}${risky ? `・<span style="color:#c03030">失敗會${bl ? '精煉值 -1' : '損壞'}</span>` : ''}</div>
    <div>需要：<img src="${iconSrc(MATS[mat].icon)}"> ${MATS[mat].name} ×1（持有 ${M[mat] || 0}）・資金 ${f}</div>
    <div class="row"><label><input type="checkbox" id="rf-bless" ${useBless ? 'checked' : ''} ${(M.bless || 0) > 0 ? '' : 'disabled'}>使用鐵匠的祝福（持有 ${M.bless || 0}）</label><span class="sp"></span><button class="btn" data-lb="refine:${sel.uid}" ${ok ? '' : 'disabled'}>精煉</button></div></div>`;
  return s;
}
function doRefine(uid) {
  const mem = members(), h = mem.find(x => x.id === lobbySel), pool = [...(h && !memberLocked(h.id) ? Object.values(h.equip) : []), ...GUILD.stash], it = pool.find(x => x && x.uid === uid);
  if (!it || !canRefine(it)) return;
  const M = GUILD.mats = GUILD.mats || {}, mat = refineMat(it), f = refineFunds(it), rate = refineRate(it);
  if ((M[mat] || 0) < 1 || GUILD.funds < f) return;
  const bl = useBless && (M.bless || 0) > 0 && rate < 100;
  if (rate < 100 && !bl && !confirm(`${itemName(it)} 超過安全精煉值，成功率 ${rate}%。\n失敗的話裝備會損壞（插的卡片退回）。確定要精煉嗎？`)) return;
  M[mat]--; GUILD.funds -= f; if (bl) M.bless--;
  if (Math.random() * 100 < rate) { it.rf = (it.rf || 0) + 1; Audio_.play('refine_ok', 0.8); toast(`精煉成功！${itemName(it)}`); addStat_('refOk', 1); if (typeof hubReact === 'function') hubReact('refine', pick(['好！這手感不錯！', '哈哈，老夫寶刀未老！', '成功了，拿去吧！'])); }
  else if (bl) { it.rf = Math.max(0, (it.rf || 0) - 1); Audio_.play('refine_ng', 0.8); toast(`精煉失敗……鐵匠的祝福保住了裝備（精煉值 -1）`); if (typeof hubReact === 'function') hubReact('refine', '唔……幸好有祝福護著。'); }
  else {
    Audio_.play('refine_ng', 0.8); let back = 0;
    for (const c of it.cards || []) { GUILD.cards[c] = (GUILD.cards[c] || 0) + 1; back++; }
    const si = GUILD.stash.indexOf(it); if (si >= 0) GUILD.stash.splice(si, 1);
    if (h) for (const k in h.equip) if (h.equip[k] === it) { delete h.equip[k]; if (k === 'weapon') { const w = makeItem(JOBS[h.job].start, 0); w.crafted = true; h.equip.weapon = w; } }
    toast(`精煉失敗……${ITEMNAMES[it.id]} 損壞了${back ? `（退回卡片 ${back} 張）` : ''}`, 2600); if (typeof hubReact === 'function') hubReact('refine', pick(['唉……金屬不聽話啊。', '……老夫也無能為力。', '這、這不是老夫的錯！'])); lobbyRefSel = null; addStat_('refBreak', 1);
  }
  if (h) saveHeroes(mem); saveGuild(); renderLobby();
}
// 鑄造：只能做 T1 的「基本的」白裝（沒有詞條），花傭兵團資金
const CRAFT = { base: 150, weapon: 100 };
const craftF = { usable: true };
function craftFunds(e) { return CRAFT.base + (e.slot === 'weapon' ? CRAFT.weapon : 0); }
function renderCraft(h) {
  let list = Object.values(EQ).filter(e => e.tier === 1 && !e.boss);
  if (craftF.usable && h) list = list.filter(e => canEquipFor(h, { id: e.id }));
  list.sort((a, b) => ALLSLOT_ORDER.indexOf(a.slot) - ALLSLOT_ORDER.indexOf(b.slot));
  let s = `<div class="small dim">鑄造只能做 T1 的「基本的」白色裝備（沒有隨機詞條、等級需求 1），做出來的裝備會登錄圖鑑、解鎖外觀。</div>
    <div class="row small"><label><input type="checkbox" id="cr-usable" ${craftF.usable ? 'checked' : ''}>只顯示目前成員可用的</label></div><div class="recipes">`;
  for (const e of list) { const f = craftFunds(e); s += `<div class="rcp" data-tip="eq:${e.id}"><img class="ic" src="${iconSrc(e.id)}"><span class="nm">基本的${ITEMNAMES[e.id]}</span><span class="st">${SLOT_NAME[e.slot]}・${statLine(e)}</span><span class="cost">${f} 資金</span><button class="btn small" data-lb="craft:${e.id}" ${GUILD.funds >= f ? '' : 'disabled'}>鑄造</button></div>`; }
  return s + '</div>';
}
function doCraftLobby(id) {
  const e = EQ[id]; if (!e || e.tier !== 1) return; const f = craftFunds(e); if (GUILD.funds < f) return;
  GUILD.funds -= f; const it = makeItem(id, 0); it.crafted = true; it.rar = 0; it.req = 1; GUILD.stash.push(it); collect('eq', id); addStat_('craft', 1);
  saveGuild(); Audio_.play('refine_ok', 0.6); toast(`鑄造完成：${itemName(it)}（已放進倉庫）`); renderLobby();
}

// ---------- 招募新成員 ----------
function openNewMember() {
  titleLook = defaultLook(titleSex()); lookMember = null;
  const box = $('#nm-jobs');
  box.innerHTML = Object.entries(JOBS).map(([k, j]) => `<div class="jobcard ${k === chosenJob ? 'sel' : ''}" data-job="${k}"><canvas width="90" height="110" data-jc="${k}"></canvas><div class="jn">${j.name}</div><div class="jd">${j.desc}</div></div>`).join('');
  box.onclick = e => { const c = e.target.closest('.jobcard'); if (!c) return; chosenJob = c.dataset.job; box.querySelectorAll('.jobcard').forEach(x => x.classList.toggle('sel', x === c)); };
  $('#nm-name').value = '冒險者' + (members().length + 1);
  $('#win-newmem').classList.remove('hidden');
}
function createMember() {
  const name = $('#nm-name').value.trim() || '冒險者', sex = titleSex(), job = chosenJob;
  const h = { id: newHeroId(), name, job, sex, lv: 1, exp: 0, points: CFG.START_POINTS, st: { ...JOBS[job].base }, look: { ...(titleLook || defaultLook(sex)) },
    equip: { weapon: makeItem(JOBS[job].start, 0), armor: makeItem(2301, 0) }, best: 0, won: false, savedAt: Date.now() };
  collect('eq', JOBS[job].start); collect('eq', 2301);
  const l = members(); l.push(h); saveHeroes(l); saveGuild();
  lobbySel = h.id; $('#win-newmem').classList.add('hidden'); $('#win-look').classList.add('hidden'); renderLobby();
}
function setupLobby() {
  $('#g-ok').onclick = () => {
    const n = $('#g-name').value.trim(); if (!n) { $('#g-name').focus(); return; }
    const r = createGuild(n); showLobby();
    if (r.members) showOverlay('傭兵團成立', `歡迎來到「${n}」傭兵團！<br>原本角色名冊裡的 <b>${r.members}</b> 位角色已加入成為成員${r.moved ? `，背包裡的 <b>${r.moved}</b> 件裝備移到了倉庫` : ''}。<br>舊版的遊戲中存檔已作廢，另外補貼傭兵團資金 500。<br><br><button class="btn big" id="ov-lobby">確定</button>`);
    else openNewMember();
  };
  $('#g-name').onkeydown = e => { if (e.key === 'Enter') $('#g-ok').click(); };
  $('#nm-ok').onclick = createMember;
  $('#nm-look').onclick = () => { lookMember = null; openWin('look'); };
  for (const r of document.querySelectorAll('input[name=sex]')) r.onchange = () => { titleLook = defaultLook(titleSex()); if (!$('#win-look').classList.contains('hidden')) renderLook(); };
  $('#lobby').addEventListener('change', e => {
    const id = e.target.id;
    if (id === 'rf-bless') { useBless = e.target.checked; renderStash(selMember()); return; }
    if (id === 'cr-usable') { craftF.usable = e.target.checked; renderStash(selMember()); return; }
    if (id === 'cf-slot') cardF.slot = e.target.value; else if (id === 'cf-set') cardF.set = e.target.checked; else if (id === 'cf-sort') cardF.sort = e.target.value; else
    if (id === 'sf-rar') stashF.rar = +e.target.value; else if (id === 'sf-slot') stashF.slot = e.target.value; else if (id === 'sf-usable') stashF.usable = e.target.checked; else if (id === 'sf-sock') stashF.sock = e.target.checked; else if (id === 'sf-sort') stashF.sort = e.target.value; else return;
    renderStash(selMember());
  });
  $('#lobby').addEventListener('contextmenu', e => { const t = e.target.closest('[data-stash]'); if (!t) return; e.preventDefault(); lobbyAction('dis:' + t.dataset.stash); });
}

// ========================= 更新偵測 =========================
// 版本 X.Y.Z.W：X、Y、Z 有變 → 倒數後結束本局（視同失敗）並重新載入；只有 W（數值調整）變 → 只提示，回到大廳時才重新載入
const BOOT_VERSION = window.RO_COLONY_VERSION || '?', UPDATE_COUNTDOWN = 60, LOBBY_COUNTDOWN = 10;
let updateT = null, updateTimer = null, minorPending = false;
function verParts(v) { return String(v).split('.').map(n => parseInt(n, 10)); }
function isMinorUpdate(a, b) { const x = verParts(a), y = verParts(b); return x.length === 4 && y.length === 4 && x[0] === y[0] && x[1] === y[1] && x[2] === y[2] && x[3] !== y[3]; }
function pollVersion() {
  if (updateT !== null) return;
  const sc = document.createElement('script'); sc.src = 'version.js?t=' + Date.now();
  sc.onload = () => {
    sc.remove(); const nv = window.RO_COLONY_VERSION; if (!nv || nv === BOOT_VERSION) return;
    if (isMinorUpdate(BOOT_VERSION, nv)) { if (!G) startUpdateCountdown(); else if (!minorPending) { minorPending = true; showMinorNotice(nv); } }
    else startUpdateCountdown();
  };
  sc.onerror = () => sc.remove();
  document.head.appendChild(sc);
}
function showMinorNotice(nv) {
  $('#update-bar').classList.remove('hidden'); $('#update-bar').classList.add('minor');
  $('#update-msg').innerHTML = `ℹ 有數值調整更新（${BOOT_VERSION} → ${nv}），不影響目前的遠征，回到大廳時會自動套用。`;
  $('#btn-update-now').textContent = '知道了';
  log(`有數值調整更新（${nv}），回到大廳時套用。`, 'sys');
}
function startUpdateCountdown() {
  updateT = G && !G.over ? UPDATE_COUNTDOWN : LOBBY_COUNTDOWN;
  $('#update-bar').classList.remove('hidden', 'minor'); $('#btn-update-now').textContent = '立即更新';
  const tick = () => {
    const inRun = G && !G.over, vv = `${BOOT_VERSION} → ${window.RO_COLONY_VERSION}`;
    $('#update-msg').innerHTML = inRun
      ? `⚠ 遊戲已更新（${vv}）：<b>${updateT}</b> 秒後結束本局（<b>視同失敗</b>，戰利品照常帶回、Zeny 帶出 15%）並重新載入。請把握時間！`
      : `⚠ 遊戲已更新（${vv}）：<b>${updateT}</b> 秒後重新載入。`;
    if (updateT <= 0) { clearInterval(updateTimer); applyUpdate(); return; }
    updateT--;
  };
  tick(); updateTimer = setInterval(tick, 1000);
  if (G && !G.over) log(`遊戲已更新，${UPDATE_COUNTDOWN} 秒後本局結束（視同失敗）。`, 'warn');
}
function applyUpdate() {
  if (G && !G.over) { G.over = true; try { settleRun(serialize(), !!G.won); } catch (e) { } }
  location.reload();
}
// ---------- 更新紀錄 ----------
function renderChangelog() {
  const L = window.RO_CHANGELOG || [];
  $('#changelog-body').innerHTML = `<div class="small dim">目前版本 <b>v${BOOT_VERSION}</b>　版本號：釋出狀態．大版本．系統更新．數值調整</div>` +
    L.map(e => `<div class="cl-ver"><b>v${e.v}</b> <span class="small dim">${e.date || ''}</span><ul>${e.items.map(t => `<li>${t}</li>`).join('')}</ul></div>`).join('');
}
// ========================= 登入／註冊（v0.2.7.0，帳號與儲存在 account.js） =========================
let loginTab = 'login';
function showLogin() {
  R3D = false; document.body.classList.remove('v3d');
  if (typeof hubLeave === 'function' && typeof hubOn !== 'undefined' && hubOn) hubLeave();
  $('#title').classList.remove('hidden'); $('#lobby').classList.add('hidden'); $('#guild-dlg').classList.add('hidden');
  WINS.forEach(n => { const w = $('#win-' + n); if (w) w.classList.add('hidden'); });
  const B = ACCOUNT.backend, names = B.names(), lg = B.legacy ? B.legacy() : null;
  $('#lg-names').innerHTML = names.map(n => `<option value="${n}">`).join('');
  setLoginTab(names.length ? 'login' : 'reg');
  $('#lg-legacy').classList.toggle('hidden', !lg);
  if (lg) $('#lg-legacy').innerHTML = `偵測到這台電腦原本的傭兵團${lg.guild ? `「<b>${lg.guild}</b>」` : ''}。註冊第一個帳號時，原本的傭兵團、成員、倉庫和遠征進度會自動綁定到這個帳號。`;
  $('#lg-err').textContent = ''; $('#lg-pw').value = ''; $('#lg-pw2').value = '';
  $('#login-dc').innerHTML = window.disclaimerPanelHTML ? disclaimerPanelHTML() : '';
  $('#lg-dc').checked = window.disclaimerAccepted ? disclaimerAccepted() : true; refreshLoginBtns();
  $('#lh-ver').textContent = 'v' + (window.RO_COLONY_VERSION || '');
  { const last = rememberedAcc(), q = $('#lg-quick');   // 記住我的帳號：一鍵繼續
    q.classList.toggle('hidden', !last);
    if (last) { q.innerHTML = `<button class="btn big" id="lg-cont">以 <b>${last.name}</b> 繼續</button><div class="small dim">或在上方登入其他帳號</div>`; $('#lg-name').value = last.name; $('#lg-cont').onclick = async () => { if (!loginDcOk()) return; await enterAccount(last); toast(`歡迎回來，${last.name}！`); }; } }
  $('#login-wrap').classList.remove('hidden');
  if (window.LoginScene) LoginScene.start();   // v0.2.22.2：布告欄＋南門營地背景＋南門 BGM
  setTimeout(() => $(names.length && $('#lg-name').value ? '#lg-pw' : '#lg-name').focus(), 50);
}
function rememberedAcc() { const B = ACCOUNT.backend; if (!B.reg) return null; const r = B.reg(), a = r.last && r.list.find(x => x.id === r.last); return a ? { id: a.id, name: a.name } : null; }
function loginDcOk() { if ($('#lg-dc').checked) return true; $('#lg-err').textContent = '請先閱讀右側的版權與免責聲明，並勾選「我已閱讀並了解」。'; $('#lg-dc').parentElement.classList.add('flash'); setTimeout(() => $('#lg-dc').parentElement.classList.remove('flash'), 900); return false; }
function refreshLoginBtns() { const on = $('#lg-dc').checked; for (const b of [$('#lg-ok'), $('#lg-cont')]) if (b) b.classList.toggle('dim-btn', !on); }
function setLoginTab(k) {
  loginTab = k;
  document.querySelectorAll('[data-lgtab]').forEach(b => b.classList.toggle('on', b.dataset.lgtab === k));
  document.querySelectorAll('#login-dlg .lg-reg').forEach(e => e.classList.toggle('hidden', k !== 'reg'));
  $('#lg-ok').textContent = k === 'reg' ? '註冊並登入' : '登入'; $('#lg-err').textContent = '';
}
async function enterAccount(acc, remember) {
  if (window.LoginScene) await LoginScene.outro();
  if (typeof hubLeave === 'function' && hubOn) hubLeave();
  await ACCOUNT.use(acc, remember);
  GUILD = null; COLL = { eq: {}, card: {}, mon: {} };
  loadColl(); loadGuild();
  await Fade.run(() => { $('#login-wrap').classList.add('hidden'); if (window.LoginScene) LoginScene.stop(); showLobby(); }, { text: GUILD ? GUILD.name : '', sub: GUILD ? '傭兵團駐地' : '', out: 220, min: 500 });
}
async function submitLogin() {
  const name = $('#lg-name').value, pw = $('#lg-pw').value, B = ACCOUNT.backend, err = $('#lg-err');
  if (!loginDcOk()) return;
  try {
    let acc;
    if (loginTab === 'reg') { if (pw !== $('#lg-pw2').value) throw '兩次輸入的密碼不一樣'; acc = await B.register(name, pw); }
    else acc = await B.login(name, pw);
    await enterAccount(acc, $('#lg-rem').checked);
    toast(loginTab === 'reg' ? `註冊成功，歡迎 ${acc.name}！` : `歡迎回來，${acc.name}！`);
  } catch (e) { err.textContent = typeof e === 'string' ? e : '發生錯誤：' + (e && e.message || e); }
}
function logout() {
  if (G) return;
  closeWin('settings'); if (typeof hubLeave === 'function') { if (typeof camp !== 'undefined' && camp) campClose(true); hubLeave(); }   // v0.2.24.2：登出時關掉駐地（原本駐地還在登入畫面後面繼續畫）
  ACCOUNT.logout(); GUILD = null; COLL = { eq: {}, card: {}, mon: {} };
  Fade.run(() => { showLogin(); toast('已登出'); }, { out: 300 });
}
function setupLogin() {
  $('#lg-ok').onclick = submitLogin;
  for (const id of ['#lg-name', '#lg-pw', '#lg-pw2']) $(id).onkeydown = e => { if (e.key === 'Enter') submitLogin(); };
  document.querySelectorAll('[data-lgtab]').forEach(b => b.onclick = () => setLoginTab(b.dataset.lgtab));
  $('#btn-logout').onclick = logout;
  $('#lg-dc').onchange = e => { if (window.disclaimerAccept) disclaimerAccept(e.target.checked); refreshLoginBtns(); if (e.target.checked) $('#lg-err').textContent = ''; };
}
// ========================= 啟動 =========================
(async function main() {
  canvas = $('#game'); ctx = canvas.getContext('2d');
  mm = $('#minimap'); mmctx = mm.getContext('2d');
  lightCv = document.createElement('canvas'); lightCtx = lightCv.getContext('2d');
  addEventListener('resize', resize); resize();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e));   // v0.2.22.2：PWA（可安裝、離線）
  await loadAll();
  $('#loading').classList.add('hidden'); Fade.reveal(700);   // v0.2.24.0：載入完從黑畫面淡入
  loadSettings(); setupInput(); setupLobby(); setupLogin();
  { const t = $('#title'), f = () => document.body.classList.toggle('wood-ui', !t.classList.contains('hidden')); new MutationObserver(f).observe(t, { attributes: true, attributeFilter: ['class'] }); f(); }   // 木質風格：目前只在登入畫面／駐地
  { let sid = null; try { sid = sessionStorage.getItem(ACC_SESSION); } catch (e) { }   // v0.2.22.0：每次開啟都先到登入畫面；只有同一個分頁重新整理（例如更新後）才直接回到帳號
    const B = ACCOUNT.backend, a = sid && B.reg && B.reg().list.find(x => x.id === sid);
    if (a && (!window.disclaimerAccepted || disclaimerAccepted())) await enterAccount({ id: a.id, name: a.name }); else showLogin(); }
  requestAnimationFrame(frame);
  window.__G = () => G; // 除錯用
  setInterval(pollVersion, 20000);
})();
