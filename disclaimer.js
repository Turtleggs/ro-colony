// 版權與免責聲明（v0.2.21.0）
// v0.2.22.0：嵌在登入畫面右側（每次開啟都看得到），登入前要勾選「我已閱讀」（勾過會記住）；設定視窗也可以用 showDisclaimer(true) 另外打開。
// ★ 請把 contact 改成你的聯絡方式（電子郵件等），權利人才能通知你。
window.DISCLAIMER = {
  version: 1,          // 聲明內容有重大修改時 +1，玩家會再看到一次
  contact: 'r24694648@gmail.com',         // 例如 'yourname@example.com'
  zh: [
    '本作「仙境傭兵團」是個人製作的<b>非官方、非商業</b>粉絲作品，與 Gravity Co., Ltd. 及其各地代理商沒有任何關係，也<b>未經其授權或認可</b>。',
    '遊戲中使用的角色、魔物、道具、介面圖像、音效與音樂等素材，著作權均屬於 Gravity Co., Ltd. 及其授權方。<b>作者不擁有這些素材的任何權利</b>，也不主張任何權利。',
    '本作完全免費，不收取任何費用、不含廣告、不接受贊助或捐款。',
    '本作僅提供給少數親友測試與交流，<b>請勿轉載、重新散布、上傳到其他地方，或用於任何商業用途</b>。',
    '若權利人認為本作侵害其權益，請透過下方聯絡方式通知。<b>作者收到通知後將立即停止發布並移除相關內容</b>。',
    '本作「按現狀」提供，不保證沒有錯誤；遊戲資料只存在你自己的瀏覽器中，清除網站資料就會刪除。',
  ],
  en: [
    'This is an unofficial, non-commercial fan project made by an individual. It is not affiliated with, authorized, or endorsed by Gravity Co., Ltd. or any of its licensees.',
    'All characters, monsters, items, interface graphics, sound effects and music used in this project are the property of Gravity Co., Ltd. and its licensors. The author claims no ownership of, or rights to, these materials.',
    'This project is free of charge, contains no advertising, and accepts no donations or sponsorship.',
    'It is shared only with a small group of friends for testing. Please do not repost, redistribute, or use it for any commercial purpose.',
    'If you are a rights holder and believe this project infringes your rights, please contact the author using the details below. The project will be taken down promptly upon notice.',
    'Provided "as is", without warranty of any kind. Game data is stored only in your own browser.',
  ],
};
(function () {
  const KEY = 'ro_colony_disclaimer';
  function html() {
    const D = window.DISCLAIMER, c = D.contact ? `<b>${D.contact}</b>` : '<span style="color:#c33">（作者尚未填寫聯絡方式）</span>';
    return `<div class="win-title center">版權與免責聲明 / Disclaimer</div><div class="win-body">
      <ol class="dc-list">${D.zh.map(t => `<li>${t}</li>`).join('')}</ol>
      <div class="dc-contact">聯絡方式 / Contact：${c}</div>
      <details class="dc-en"><summary>English</summary><ol>${D.en.map(t => `<li>${t}</li>`).join('')}</ol></details>
      <div class="row dc-ok"><label><input type="checkbox" id="dc-chk"> 我已閱讀並了解以上內容 / I have read and understood this notice</label></div>
      <div class="row center"><button class="btn big" id="dc-go" disabled>進入遊戲</button></div></div>`;
  }
  function show(force) {
    let accepted = false; try { accepted = +localStorage.getItem(KEY) >= window.DISCLAIMER.version; } catch (e) { }
    if (accepted && !force) return;
    let el = document.getElementById('disclaimer-dlg');
    if (!el) { el = document.createElement('div'); el.id = 'disclaimer-dlg'; document.body.appendChild(el); }
    el.innerHTML = `<div class="win">${html()}</div>`; el.classList.remove('hidden');
    const chk = el.querySelector('#dc-chk'), go = el.querySelector('#dc-go');
    if (accepted) { chk.checked = true; go.disabled = false; go.textContent = '關閉'; }
    chk.onchange = () => { go.disabled = !chk.checked; };
    go.onclick = () => { if (!chk.checked) return; try { localStorage.setItem(KEY, String(window.DISCLAIMER.version)); } catch (e) { } el.classList.add('hidden'); };
  }
  window.showDisclaimer = show;
  // 登入畫面嵌入用
  window.disclaimerPanelHTML = function () {
    const D = window.DISCLAIMER, c = D.contact ? `<b>${D.contact}</b>` : '<span style="color:#c33">（作者尚未填寫聯絡方式）</span>';
    return `<div class="win-title center">版權與免責聲明 / Disclaimer</div><div class="win-body"><ol class="dc-list">${D.zh.map(t => `<li>${t}</li>`).join('')}</ol>
      <div class="dc-contact">聯絡方式 / Contact：${c}</div>
      <details class="dc-en"><summary>English</summary><ol>${D.en.map(t => `<li>${t}</li>`).join('')}</ol></details></div>`;
  };
  window.disclaimerAccepted = function () { try { return +localStorage.getItem(KEY) >= window.DISCLAIMER.version; } catch (e) { return false; } };
  window.disclaimerAccept = function (on) { try { if (on) localStorage.setItem(KEY, String(window.DISCLAIMER.version)); else localStorage.removeItem(KEY); } catch (e) { } };
})();
