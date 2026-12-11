// 道德经的 AI 助手设置（共用组件见 ai.js）
(function () {
  var current = null; // 最近点过的章节
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-id]');
    if (el && /^\d+$/.test(el.dataset.id) && +el.dataset.id >= 1 && +el.dataset.id <= 81) current = +el.dataset.id;
  }, true);
  function daily() { return Math.floor(Date.now() / 86400000) % 81 + 1; }
  function chap(id) {
    var c = (window.DDJ_DATA.chapters || []).find(function (x) { return x.id === id; });
    return c ? '第' + c.id + '章：' + c.text + (c.interpretation ? '\n（网站里的解释：' + c.interpretation + '）' : '') : '';
  }
  function cn(s) { var m = { 一:1,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9 }; var n = 0, t = 0; for (var ch of s) { if (ch === '十') { t = (n || 1) * 10; n = 0; } else n = m[ch] || 0; } return t + n; }
  window.AI_APP = {
    app: 'daodejing', title: '道德经 AI 助手', placeholder: '比如：第8章“上善若水”怎么理解？',
    chips: [
      { label: '讲讲今天这一章', q: function () { return '用白话讲讲第' + (current || daily()) + '章，并给一个帮助记忆的画面'; } },
      { label: '给我一个记忆口诀', q: function () { return '给第' + (current || daily()) + '章编一个帮助背诵的口诀或画面'; } },
      { label: '考考我', q: function () { return '用第' + (current || daily()) + '章出 3 道填空题考我，答案放最后'; } },
      { label: '容易背混的地方', q: function () { return '第' + (current || daily()) + '章有哪些容易背错或和别的章混淆的地方？'; } }
    ],
    context: function (q) {
      var ids = [];
      String(q || '').replace(/第\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*章/g, function (_, n) { var k = /\d/.test(n) ? +n : cn(n); if (k >= 1 && k <= 81) ids.push(k); });
      if (!ids.length) ids.push(current || daily());
      return ids.slice(0, 4).map(chap).join('\n\n');
    }
  };
})();
