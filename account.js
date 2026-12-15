/* 仙境傭兵團 — 帳號與存檔儲存（v0.2.7.0）

   ■ 目前的做法（A）：LocalBackend
     帳號清單和每個帳號的資料都存在這台電腦的瀏覽器（localStorage）。
     每個帳號的資料用前綴分開：ro_acc_<帳號 id>__<原本的鍵名>。
     密碼加鹽後用 SHA-256 雜湊，只存雜湊值；但資料就在本機，只能用來區分帳號，不算真正的安全保護。

   ■ 以後改成網路伺服器（B）的方法
     遊戲本身只透過 Store.get / Store.set / Store.del 讀寫帳號資料（鍵名見 ACC_DATA_KEYS），
     Store 把資料放在記憶體快取裡，真正的載入與寫入交給 ACCOUNT.backend。
     要改成 B，只要另外寫一個 RemoteBackend，實作和 LocalBackend 一樣的方法：
       register(name, pw) → Promise<{ id, name }>      註冊（伺服器負責檢查重複名稱、存密碼）
       login(name, pw)    → Promise<{ id, name }>      登入（失敗時 throw 錯誤訊息字串）
       pull(acc)          → Promise<{ 鍵名: 字串 }>     登入後一次載入這個帳號的所有資料
       push(acc, key, v)  → 不用等待；把一個鍵的新內容（字串，null = 刪除）送到伺服器（可以合併、延遲送出）
       resume()           → Promise<acc|null>          重新整理頁面後恢復登入（例如用 token）
       remember(acc, on) / forget()                    記住我
       names()            → 這台電腦用過的帳號名稱（登入畫面的提示）
     然後把下面的 ACCOUNT.backend = LocalBackend 換成 RemoteBackend 就好，game.js 不用改。
     （file:// 開啟時瀏覽器多半不允許連外部伺服器，到時候遊戲也要改成用網址開啟。）
*/
const ACC_KEY = 'ro_colony_accounts';           // 帳號清單（這台電腦）
const ACC_SESSION = 'ro_colony_session';        // 同一個分頁重新整理後自動恢復登入（sessionStorage）
const ACC_DATA_KEYS = ['ro_colony_guild', 'ro_colony_heroes', 'ro_colony_run', 'ro_colony_collection'];   // 每個帳號自己的資料

async function accHash(salt, pw) {
  const s = salt + '|' + pw;
  if (window.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h1 = 0x811c9dc5, h2 = 0x1234567;   // 沒有 crypto.subtle 時的簡易雜湊
  for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619); h2 = Math.imul(h2 + s.charCodeAt(i), 2654435761); }
  return 'f' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
}
function accCheckName(name) {
  if (name.length < 2 || name.length > 16) throw '帳號名稱要 2～16 個字';
  if (/[\s<>"'&]/.test(name)) throw '帳號名稱不能有空白或 < > " \' & 符號';
}

const LocalBackend = {
  reg() { try { return JSON.parse(localStorage.getItem(ACC_KEY) || 'null') || { list: [], last: null }; } catch (e) { return { list: [], last: null }; } },
  save(r) { localStorage.setItem(ACC_KEY, JSON.stringify(r)); },
  key(acc, k) { return 'ro_acc_' + acc.id + '__' + k; },
  find(r, name) { return r.list.find(a => a.name.toLowerCase() === name.toLowerCase()); },
  // 還沒有任何帳號、但有舊版（沒有帳號時期）的資料
  legacy() { const r = this.reg(); if (r.list.length) return null; const g = localStorage.getItem('ro_colony_guild'); if (!g && !localStorage.getItem('ro_colony_heroes')) return null; try { return { guild: (JSON.parse(g) || {}).name || '' }; } catch (e) { return { guild: '' }; } },
  async register(name, pw) {
    name = (name || '').trim(); accCheckName(name);
    if ((pw || '').length < 4) throw '密碼至少要 4 個字';
    const r = this.reg(); if (this.find(r, name)) throw '這個帳號名稱已經有人註冊了';
    const first = !r.list.length;
    const salt = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const acc = { id: 'a' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name, salt, hash: await accHash(salt, pw), created: Date.now() };
    r.list.push(acc); this.save(r);
    if (first) for (const k of ACC_DATA_KEYS) {   // 第一個帳號接收舊版資料
      const v = localStorage.getItem(k); if (v === null) continue;
      localStorage.setItem(this.key(acc, k), v); localStorage.removeItem(k);
    }
    return { id: acc.id, name: acc.name, migrated: first };
  },
  async login(name, pw) {
    const r = this.reg(), a = this.find(r, (name || '').trim());
    if (!a || a.hash !== await accHash(a.salt, pw || '')) throw '帳號或密碼錯誤';
    return { id: a.id, name: a.name };
  },
  async pull(acc) { const o = {}; for (const k of ACC_DATA_KEYS) { const v = localStorage.getItem(this.key(acc, k)); if (v !== null) o[k] = v; } return o; },
  push(acc, k, v) { if (v === null) localStorage.removeItem(this.key(acc, k)); else localStorage.setItem(this.key(acc, k), v); },
  async resume() {
    const r = this.reg(); let id = null;
    try { id = sessionStorage.getItem(ACC_SESSION); } catch (e) { }
    if (!id) id = r.last;
    const a = id && r.list.find(x => x.id === id);
    return a ? { id: a.id, name: a.name } : null;
  },
  remember(acc, on) { const r = this.reg(); r.last = on ? acc.id : null; this.save(r); },
  session(acc) { try { if (acc) sessionStorage.setItem(ACC_SESSION, acc.id); else sessionStorage.removeItem(ACC_SESSION); } catch (e) { } },
  forget() { this.remember(null, false); this.session(null); },
  names() { return this.reg().list.map(a => a.name); },
};

const Store = {
  acc: null, cache: {},
  get(k) { return Object.prototype.hasOwnProperty.call(this.cache, k) ? this.cache[k] : null; },
  set(k, v) { if (!this.acc) return; this.cache[k] = v; ACCOUNT.backend.push(this.acc, k, v); },
  del(k) { if (!this.acc) return; delete this.cache[k]; ACCOUNT.backend.push(this.acc, k, null); },
};

const ACCOUNT = {
  backend: LocalBackend,
  get name() { return Store.acc ? Store.acc.name : ''; },
  async use(acc, remember) {
    Store.acc = acc; Store.cache = await this.backend.pull(acc);
    this.backend.session(acc);
    if (remember !== undefined) this.backend.remember(acc, remember);
  },
  logout() { Store.acc = null; Store.cache = {}; this.backend.forget(); },
};
