/**
 * 道德经记忆训练 - 主应用逻辑
 *
 * 依赖：
 *   - window.DDJ_DATA（由 data.js 提供）
 *   - index.html 中的 DOM 结构
 *
 * 功能模块：
 *   1. 状态管理（localStorage 持久化）
 *   2. 导航与视图切换
 *   3. 仪表盘（统计、今日计划、每日一章、快速操作）
 *   4. 章节浏览（搜索、筛选、收藏、编辑）
 *   5. 训练模式（六种子模式 + 筛选）
 *   6. 数据表格（锚点表、分级表、辨析表、易错记录）
 *   7. 学习进度（间隔复习、导入导出）
 *   8. 拼音显示切换
 *   9. 现代解释显示切换
 *  10. 收藏系统
 *  11. TTS 语音朗读
 *  12. 每日一章
 *  13. 训练筛选（收藏/范围/难度）
 */

;(function () {
  'use strict';

  // ============================================================
  //  常量与配置
  // ============================================================

  const STORAGE_KEY = 'ddj_app_state';

  /** 各等级的复习间隔天数表 */
  const REVIEW_SCHEDULES = {
    A: [1, 3, 7],
    B: [1, 2, 4, 7, 14],
    C: [1, 2, 3, 5, 7, 14, 30]
  };

  /** 各等级毕业所需连续成功次数 */
  const GRADUATION_THRESHOLDS = {
    A: 2,
    B: 3,
    C: 4
  };

  /** 易错类型选项 */
  const ERROR_TYPES = ['开头想不起', '中间断掉', '结尾模糊', '章节混淆', '字词错误'];

  /** 结构类型选项 */
  const STRUCTURE_TYPES = ['对比型', '比喻型', '论述型', '劝诫型', '排比型', '问答型', '综合型'];

  // ============================================================
  //  辅助函数
  // ============================================================

  function formatDate(date) {
    if (!date) return '';
    const d = new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function today() {
    return formatDate(new Date());
  }

  function getRandomItem(arr) {
    if (!arr || arr.length === 0) return null;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function getReviewSchedule(level) {
    return REVIEW_SCHEDULES[level] || REVIEW_SCHEDULES.B;
  }

  function getGraduationThreshold(level) {
    return GRADUATION_THRESHOLDS[level] || 3;
  }

  function daysBetween(dateStr1, dateStr2) {
    const d1 = new Date(dateStr1);
    const d2 = new Date(dateStr2);
    return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
  }

  function addDays(dateStr, days) {
    const d = new Date(dateStr);
    d.setDate(d.getDate() + days);
    return formatDate(d);
  }

  function formatTime(seconds) {
    const m = String(Math.floor(seconds / 60)).padStart(2, '0');
    const s = String(seconds % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ============================================================
  //  状态管理
  // ============================================================

  function createDefaultState() {
    return {
      chapters: {},
      confusionTable: {},
      progress: {},
      errorLog: [],
      scanHistory: [],
      todayReviews: { date: today(), count: 0 },
      favorites: {},
      showPinyin: false,
      showInterpretation: false,
      trainingFilter: 'all',
      trainingRangeStart: 1,
      trainingRangeEnd: 81
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const defaults = createDefaultState();
        return Object.assign(defaults, parsed);
      }
    } catch (e) {
      console.warn('读取状态失败，使用默认状态', e);
    }
    return createDefaultState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('保存状态失败', e);
    }
  }

  let state = loadState();

  // ============================================================
  //  数据访问
  // ============================================================

  function getChapter(id) {
    const base = window.DDJ_DATA.chapters.find(c => c.id === id);
    if (!base) return null;
    const override = state.chapters[id] || {};
    return Object.assign({}, base, override);
  }

  function getAllChapters() {
    return window.DDJ_DATA.chapters.map(c => {
      const override = state.chapters[c.id] || {};
      return Object.assign({}, c, override);
    });
  }

  function getConfusionTable() {
    return window.DDJ_DATA.confusionTable.map((entry, idx) => {
      const override = state.confusionTable[idx] || {};
      return Object.assign({}, entry, override);
    });
  }

  function isDueToday(chapterId) {
    const prog = state.progress[chapterId];
    if (!prog) return false;
    if (prog.graduated) return false;
    if (!prog.nextReview) return true;
    return prog.nextReview <= today();
  }

  function getDueChapterIds() {
    return getAllChapters()
      .filter(c => isDueToday(c.id))
      .map(c => c.id);
  }

  /** Get training-filtered chapters */
  function getFilteredChaptersForTraining() {
    let chapters = getAllChapters();
    const filter = state.trainingFilter;

    if (filter === 'fav') {
      chapters = chapters.filter(c => state.favorites[c.id]);
    } else if (filter === 'range') {
      const s = state.trainingRangeStart || 1;
      const e = state.trainingRangeEnd || 81;
      chapters = chapters.filter(c => c.id >= s && c.id <= e);
    } else if (filter === 'A' || filter === 'B' || filter === 'C') {
      chapters = chapters.filter(c => c.level === filter);
    }

    return chapters.length > 0 ? chapters : getAllChapters();
  }

  // ============================================================
  //  Pinyin & Interpretation helpers
  // ============================================================

  /**
   * 将拼音注音到每个汉字上方（ruby annotation）
   * 返回带 <ruby> 标签的 HTML，拼音显示在对应汉字正上方
   */
  function renderRubyText(text, pinyin) {
    if (!text) return '';
    if (!pinyin) return escapeHtml(text);
    // 提取拼音音节（只匹配拉丁字母+声调符号）
    const syllables = pinyin.match(/[a-zA-ZāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüÜ]+/g) || [];
    let si = 0;
    let html = '';
    for (const char of text) {
      const code = char.codePointAt(0);
      const isCJK = (code >= 0x4E00 && code <= 0x9FFF) || (code >= 0x3400 && code <= 0x4DBF);
      if (isCJK && si < syllables.length) {
        html += `<ruby>${char}<rp>(</rp><rt>${syllables[si]}</rt><rp>)</rp></ruby>`;
        si++;
      } else {
        html += char;
      }
    }
    return html;
  }

  /**
   * 根据 showPinyin 状态返回文本 HTML
   * 开启拼音时返回 ruby 注音文本，关闭时返回纯文本
   */
  function getTextHtml(ch) {
    if (state.showPinyin && ch.pinyin) {
      return `<div class="ruby-text">${renderRubyText(ch.text, ch.pinyin)}</div>`;
    }
    return escapeHtml(ch.text);
  }

  /** 获取第一句话的 HTML（用于每日一章预览） */
  function getFirstLineHtml(ch) {
    const firstLine = ch.text.split('。')[0] + '。';
    if (state.showPinyin && ch.pinyin) {
      const firstPinyin = ch.pinyin.split(/\.\s*/)[0] + '.';
      return `<div class="ruby-text ruby-text-sm">${renderRubyText(firstLine, firstPinyin)}</div>`;
    }
    return escapeHtml(firstLine);
  }

  function getPinyinHtml(ch) {
    // 保留此函数但不再使用，改用 getTextHtml
    if (!state.showPinyin || !ch.pinyin) return '';
    return '';
  }

  function getInterpretationHtml(ch, expandable) {
    if (!state.showInterpretation || !ch.interpretation) return '';
    if (expandable) {
      return `<div class="interpretation-box">
        <div class="interp-label">现代解释</div>
        ${escapeHtml(ch.interpretation)}
      </div>`;
    }
    return `<div class="interpretation-box">
      <div class="interp-label">现代解释</div>
      ${escapeHtml(ch.interpretation)}
    </div>`;
  }

  // ============================================================
  //  TTS 语音朗读
  // ============================================================

  let ttsPlaying = false;
  let ttsLooping = false;
  let ttsCurrentText = '';
  let ttsRate = 1.0;
  let ttsSpeakId = 0; // 用于忽略旧回调
  const TTS_RATES = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];

  function getCapTTS() {
    try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech; } catch(e) { return null; }
  }

  // 只停音频，不动UI
  function stopAudioOnly() {
    const c = getCapTTS();
    if (c) { try { c.stop(); } catch(e) {} }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }

  function speakText(text) {
    stopAudioOnly();
    ttsPlaying = true;
    ttsCurrentText = text;
    const myId = ++ttsSpeakId; // 标记本次调用

    const capTTS = getCapTTS();
    if (capTTS) {
      capTTS.speak({ text: text, lang: 'zh-CN', rate: ttsRate, category: 'ambient' })
        .then(function() { if (myId === ttsSpeakId) finishSpeaking(); })
        .catch(function() { if (myId === ttsSpeakId) finishSpeaking(); });
    } else if (window.speechSynthesis) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      utterance.rate = ttsRate;
      utterance.onend = function() { if (myId === ttsSpeakId) finishSpeaking(); };
      utterance.onerror = function() { if (myId === ttsSpeakId) finishSpeaking(); };
      window.speechSynthesis.speak(utterance);
    }
  }

  function finishSpeaking() {
    if (ttsLooping && ttsCurrentText) {
      setTimeout(function() { if (ttsPlaying && ttsLooping) speakText(ttsCurrentText); }, 1500);
      return;
    }
    ttsPlaying = false;
    ttsCurrentText = '';
    hideTtsControls();
  }

  function stopSpeaking() {
    ttsPlaying = false;
    ttsLooping = false;
    ttsCurrentText = '';
    const capTTS = getCapTTS();
    if (capTTS) { try { capTTS.stop(); } catch(e) {} }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    hideTtsControls();
  }

  function hideTtsControls() {
    document.querySelectorAll('.tts-btn.playing').forEach(b => { b.classList.remove('playing'); b.innerHTML = '&#x1F50A;'; });
    document.querySelectorAll('.tts-toolbar').forEach(b => b.style.display = 'none');
  }

  /** 全局浮动 TTS 控制面板 */
  function showTtsPanel() {
    let panel = document.getElementById('tts-float-panel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'tts-float-panel';
      panel.innerHTML = `
        <button id="tts-panel-stop" class="tts-panel-btn tts-panel-stop">⏹ 停止</button>
        <button id="tts-panel-loop" class="tts-panel-btn tts-panel-loop">🔁 循环</button>
        <span class="tts-panel-sep">|</span>
        <button class="tts-panel-speed" data-rate="1">1x</button>
        <button class="tts-panel-speed" data-rate="1.5">1.5x</button>
        <button class="tts-panel-speed" data-rate="2">2x</button>
        <button class="tts-panel-speed" data-rate="2.5">2.5x</button>
        <button class="tts-panel-speed" data-rate="3">3x</button>
        <button class="tts-panel-speed" data-rate="3.5">3.5x</button>
        <button class="tts-panel-speed" data-rate="4">4x</button>
        <button class="tts-panel-speed" data-rate="4.5">4.5x</button>
        <button class="tts-panel-speed" data-rate="5">5x</button>
      `;
      document.body.appendChild(panel);

      panel.addEventListener('click', function(e) {
        e.stopPropagation();
        if (e.target.id === 'tts-panel-stop') { stopSpeaking(); return; }
        if (e.target.id === 'tts-panel-loop') {
          ttsLooping = !ttsLooping;
          e.target.classList.toggle('active', ttsLooping);
          return;
        }
        if (e.target.classList.contains('tts-panel-speed')) {
          ttsRate = parseFloat(e.target.dataset.rate);
          panel.querySelectorAll('.tts-panel-speed').forEach(b => b.classList.toggle('active', parseFloat(b.dataset.rate) === ttsRate));
          if (ttsPlaying && ttsCurrentText) speakText(ttsCurrentText);
          return;
        }
      });
    }
    // 更新状态
    panel.querySelector('#tts-panel-loop').classList.toggle('active', ttsLooping);
    panel.querySelectorAll('.tts-panel-speed').forEach(b => b.classList.toggle('active', parseFloat(b.dataset.rate) === ttsRate));
    panel.style.display = 'flex';
  }

  function hideTtsPanel() {
    const panel = document.getElementById('tts-float-panel');
    if (panel) panel.style.display = 'none';
  }

  function hideTtsControls() {
    document.querySelectorAll('.tts-btn.playing').forEach(b => { b.classList.remove('playing'); b.innerHTML = '&#x1F50A;'; });
    hideTtsPanel();
  }

  function handleTtsClick(e) {
    const btn = e.target.closest('.tts-btn');
    if (!btn) return;
    e.stopPropagation();
    const text = btn.dataset.text;
    if (!text) return;

    if (btn.classList.contains('playing')) { stopSpeaking(); return; }

    // 先清除之前的播放状态（但不隐藏面板）
    stopAudioOnly();
    document.querySelectorAll('.tts-btn.playing').forEach(b => { b.classList.remove('playing'); b.innerHTML = '&#x1F50A;'; });
    ttsPlaying = false;

    btn.classList.add('playing');
    btn.innerHTML = '⏹';
    showTtsPanel();
    speakText(text);
  }

  if (window.speechSynthesis) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = function() { window.speechSynthesis.getVoices(); };
  }

  // ============================================================
  //  Toast 提示
  // ============================================================

  let toastTimer = null;

  function showToast(message, type) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.className = '';
    if (type === 'success') el.classList.add('toast-success');
    if (type === 'error') el.classList.add('toast-error');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 2500);
  }

  // ============================================================
  //  Modal 对话框
  // ============================================================

  let modalConfirmHandler = null;

  function showModal(title, bodyHTML, onConfirm) {
    const modal = document.getElementById('modal');
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHTML;
    modalConfirmHandler = onConfirm || null;
    const confirmBtn = document.getElementById('modal-confirm');
    confirmBtn.style.display = onConfirm ? '' : 'none';
    modal.classList.add('open');
  }

  function closeModal() {
    document.getElementById('modal').classList.remove('open');
    modalConfirmHandler = null;
  }

  function initModal() {
    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-cancel').addEventListener('click', closeModal);
    document.getElementById('modal-overlay').addEventListener('click', closeModal);
    document.getElementById('modal-confirm').addEventListener('click', () => {
      if (modalConfirmHandler) modalConfirmHandler();
    });
  }

  // ============================================================
  //  导航与视图切换
  // ============================================================

  let currentView = 'dashboard';

  function switchView(viewName) {
    currentView = viewName;
    document.querySelectorAll('#nav-tabs .nav-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.view === viewName);
    });
    document.querySelectorAll('.view').forEach(v => {
      v.classList.toggle('active', v.id === `view-${viewName}`);
    });
    switch (viewName) {
      case 'dashboard': renderDashboard(); break;
      case 'chapters': renderChapters(); break;
      case 'training': break;
      case 'tables': break;
      case 'progress': renderProgress(); break;
    }
  }

  function initNavigation() {
    document.querySelectorAll('#nav-tabs .nav-tab').forEach(tab => {
      tab.addEventListener('click', () => switchView(tab.dataset.view));
    });
  }

  function initTrainingTabs() {
    document.querySelectorAll('#training-tabs .sub-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('#training-tabs .sub-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.subtab;
        document.querySelectorAll('#view-training .sub-view').forEach(v => {
          v.classList.toggle('active', v.id === `training-${target}`);
        });
      });
    });
  }

  function initTableTabs() {
    document.querySelectorAll('#table-tabs .sub-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('#table-tabs .sub-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.subtab;
        document.querySelectorAll('#view-tables .sub-view').forEach(v => {
          v.classList.toggle('active', v.id === `table-${target}`);
        });
        renderTableSubview(target);
      });
    });
  }

  // ============================================================
  //  Toggle Buttons (Pinyin, Interpretation)
  // ============================================================

  function initToggles() {
    const pinyinBtn = document.getElementById('toggle-pinyin');
    const interpBtn = document.getElementById('toggle-interp');

    if (state.showPinyin) pinyinBtn.classList.add('active');
    if (state.showInterpretation) interpBtn.classList.add('active');

    pinyinBtn.addEventListener('click', () => {
      state.showPinyin = !state.showPinyin;
      pinyinBtn.classList.toggle('active', state.showPinyin);
      saveState();
      refreshCurrentView();
    });

    interpBtn.addEventListener('click', () => {
      state.showInterpretation = !state.showInterpretation;
      interpBtn.classList.toggle('active', state.showInterpretation);
      saveState();
      refreshCurrentView();
    });
  }

  function refreshCurrentView() {
    switch (currentView) {
      case 'dashboard': renderDashboard(); break;
      case 'chapters': renderChapters(); break;
    }
  }

  // ============================================================
  //  Training Filter
  // ============================================================

  function initTrainingFilter() {
    const filterGroup = document.getElementById('training-filter-group');
    const rangeInputs = document.getElementById('training-range-inputs');
    const rangeStart = document.getElementById('training-range-start');
    const rangeEnd = document.getElementById('training-range-end');

    // Restore state
    state.trainingFilter = state.trainingFilter || 'all';
    updateTrainingFilterUI();

    filterGroup.addEventListener('click', e => {
      const btn = e.target.closest('.filter-btn');
      if (!btn) return;
      state.trainingFilter = btn.dataset.tfilter;
      saveState();
      updateTrainingFilterUI();
    });

    rangeStart.addEventListener('change', () => {
      state.trainingRangeStart = Math.max(1, Math.min(81, Number(rangeStart.value) || 1));
      rangeStart.value = state.trainingRangeStart;
      saveState();
    });

    rangeEnd.addEventListener('change', () => {
      state.trainingRangeEnd = Math.max(1, Math.min(81, Number(rangeEnd.value) || 81));
      rangeEnd.value = state.trainingRangeEnd;
      saveState();
    });

    function updateTrainingFilterUI() {
      filterGroup.querySelectorAll('.filter-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.tfilter === state.trainingFilter);
      });
      if (state.trainingFilter === 'range') {
        rangeInputs.classList.remove('hidden');
        rangeInputs.style.display = '';
        rangeStart.value = state.trainingRangeStart || 1;
        rangeEnd.value = state.trainingRangeEnd || 81;
      } else {
        rangeInputs.classList.add('hidden');
        rangeInputs.style.display = 'none';
      }
    }
  }

  // ============================================================
  //  仪表盘
  // ============================================================

  function renderDashboard() {
    const chapters = getAllChapters();
    const reviewedIds = Object.keys(state.progress).filter(id => state.progress[id].totalReviews > 0);

    if (state.todayReviews.date !== today()) {
      state.todayReviews = { date: today(), count: 0 };
      saveState();
    }

    document.getElementById('stat-total').textContent = reviewedIds.length;
    document.getElementById('stat-level-a').textContent = chapters.filter(c => c.level === 'A').length;
    document.getElementById('stat-level-b').textContent = chapters.filter(c => c.level === 'B').length;
    document.getElementById('stat-level-c').textContent = chapters.filter(c => c.level === 'C').length;
    document.getElementById('stat-today-review').textContent = state.todayReviews.count;

    const dueIds = getDueChapterIds();
    document.getElementById('stat-due-today').textContent = dueIds.length;

    // Favorites count
    const favCount = Object.keys(state.favorites).filter(k => state.favorites[k]).length;
    document.getElementById('stat-favorites').textContent = favCount;

    // Daily chapter
    renderDailyChapter();

    // Today's plan
    const planEl = document.getElementById('dashboard-plan');
    if (dueIds.length === 0) {
      planEl.innerHTML = '<li>今日暂无待复习章节，可自由练习！</li>';
    } else {
      const items = dueIds.slice(0, 15).map(id => {
        const ch = getChapter(id);
        const prog = state.progress[id];
        const level = ch.level;
        const streak = prog ? prog.consecutiveSuccess : 0;
        return `<li>第${id}章 <span class="badge badge-${level.toLowerCase()}">${level}</span> — ${escapeHtml(ch.coreIdea)} （连续成功：${streak}）</li>`;
      });
      if (dueIds.length > 15) {
        items.push(`<li>…还有 ${dueIds.length - 15} 章待复习</li>`);
      }
      planEl.innerHTML = items.join('');
    }
  }

  // ============================================================
  //  每日一章
  // ============================================================

  function renderDailyChapter() {
    const container = document.getElementById('daily-chapter-container');
    const chapterIndex = Math.floor(Date.now() / 86400000) % 81;
    const ch = getChapter(chapterIndex + 1);
    if (!ch) { container.innerHTML = ''; return; }

    const firstLine = ch.text.split('。')[0] + '。';
    const isFav = state.favorites[ch.id];

    container.innerHTML = `
      <div class="daily-chapter-card" id="daily-chapter-card">
        <div class="daily-chapter-header">
          <span class="daily-chapter-title">每日一章 — 第${ch.id}章</span>
          <span class="daily-chapter-date">${today()}</span>
        </div>
        <div class="daily-chapter-preview">${getFirstLineHtml(ch)}</div>
        ${state.showInterpretation && ch.interpretation ? `<div class="daily-chapter-interp">${escapeHtml(ch.interpretation)}</div>` : ''}
        <div class="daily-chapter-actions">
          <button class="tts-btn" data-text="${escapeHtml(ch.text)}" title="朗读">&#x1F50A;</button>
          <button class="btn btn-sm btn-outline" id="daily-chapter-expand">展开全文</button>
          <button class="favorite-btn ${isFav ? 'active' : ''}" data-id="${ch.id}" title="收藏">${isFav ? '&#x2764;' : '&#x2661;'}</button>
        </div>
        <div class="chapter-fulltext" id="daily-chapter-fulltext">${getTextHtml(ch)}${getInterpretationHtml(ch)}</div>
      </div>
    `;

    // Events
    const card = document.getElementById('daily-chapter-card');
    card.addEventListener('click', handleTtsClick);

    const expandBtn = document.getElementById('daily-chapter-expand');
    if (expandBtn) {
      expandBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const ft = document.getElementById('daily-chapter-fulltext');
        const isOpen = ft.classList.toggle('open');
        expandBtn.textContent = isOpen ? '收起全文' : '展开全文';
      });
    }

    // Favorite on daily card
    card.addEventListener('click', (e) => {
      const favBtn = e.target.closest('.favorite-btn');
      if (favBtn) {
        e.stopPropagation();
        const id = Number(favBtn.dataset.id);
        state.favorites[id] = !state.favorites[id];
        if (!state.favorites[id]) delete state.favorites[id];
        saveState();
        renderDailyChapter();
      }
    });
  }

  /** 快速操作按钮 */
  function initQuickActions() {
    document.getElementById('quick-actions').addEventListener('click', e => {
      const btn = e.target.closest('.quick-action-btn');
      if (!btn) return;
      const action = btn.dataset.action;
      const mapping = {
        'random-recall': 'random-recall',
        'anchor-trigger': 'anchor-trigger',
        'keyword-trigger': 'keyword-trigger',
        'breakpoint': 'breakpoint',
        'palace-scan': 'palace-scan',
        'confusion': 'confusion'
      };
      const subtab = mapping[action];
      if (!subtab) return;
      switchView('training');
      document.querySelectorAll('#training-tabs .sub-tab').forEach(t => {
        t.classList.toggle('active', t.dataset.subtab === subtab);
      });
      document.querySelectorAll('#view-training .sub-view').forEach(v => {
        v.classList.toggle('active', v.id === `training-${subtab}`);
      });
    });
  }

  // ============================================================
  //  章节浏览
  // ============================================================

  let chapterFilterLevel = 'all';
  let chapterSearchQuery = '';

  function renderChapters() {
    const grid = document.getElementById('chapters-grid');
    let chapters = getAllChapters();

    // Filter by level or favorites
    if (chapterFilterLevel === 'fav') {
      chapters = chapters.filter(c => state.favorites[c.id]);
    } else if (chapterFilterLevel !== 'all') {
      chapters = chapters.filter(c => c.level === chapterFilterLevel);
    }

    // Search
    if (chapterSearchQuery) {
      const q = chapterSearchQuery.toLowerCase();
      chapters = chapters.filter(c => {
        return (
          String(c.id).includes(q) ||
          c.text.toLowerCase().includes(q) ||
          (c.anchor && c.anchor.toLowerCase().includes(q)) ||
          (c.coreIdea && c.coreIdea.toLowerCase().includes(q)) ||
          (c.keywords && c.keywords.some(k => k.toLowerCase().includes(q)))
        );
      });
    }

    if (chapters.length === 0) {
      grid.innerHTML = '<p class="text-muted text-center mt-24">没有匹配的章节</p>';
      return;
    }

    grid.innerHTML = chapters.map(c => {
      const levelClass = c.level.toLowerCase();
      const prog = state.progress[c.id];
      const statusHtml = prog
        ? (prog.graduated
          ? '<span style="color:var(--success);">已毕业</span>'
          : `连续成功：${prog.consecutiveSuccess}`)
        : '<span style="color:var(--text-light);">未开始</span>';
      const keywords = (c.keywords || []).map(k => `<span style="background:var(--secondary);padding:1px 6px;border-radius:4px;font-size:0.78rem;">${escapeHtml(k)}</span>`).join(' ');
      const isFav = state.favorites[c.id];

      return `
        <div class="chapter-card" data-id="${c.id}">
          <div class="chapter-header">
            <div class="chapter-header-left">
              <span class="chapter-number">第${c.id}章</span>
              <span class="badge badge-${levelClass}">${c.level}级</span>
            </div>
            <div style="display:flex;align-items:center;gap:4px;">
              <button class="tts-btn" data-text="${escapeHtml(c.text)}" title="朗读">&#x1F50A;</button>
              <button class="favorite-btn ${isFav ? 'active' : ''}" data-id="${c.id}" title="收藏">${isFav ? '&#x2764;' : '&#x2661;'}</button>
            </div>
          </div>
          <div class="chapter-meta">
            <strong>锚点：</strong>${escapeHtml(c.anchor)}<br>
            <strong>结构：</strong>${escapeHtml(c.structure)} &nbsp; <strong>核心：</strong>${escapeHtml(c.coreIdea)}<br>
            <strong>进度：</strong>${statusHtml}
          </div>
          <div class="chapter-meta">${keywords}</div>
          <div class="chapter-fulltext" id="chapter-text-${c.id}">
            ${getTextHtml(c)}
            ${getInterpretationHtml(c, true)}
          </div>
          <div class="chapter-actions">
            <button class="btn btn-sm btn-outline chapter-toggle-btn" data-id="${c.id}">展开原文</button>
            <button class="btn btn-sm btn-primary chapter-edit-btn" data-id="${c.id}">编辑</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function initChapters() {
    document.getElementById('chapter-search').addEventListener('input', e => {
      chapterSearchQuery = e.target.value.trim();
      renderChapters();
    });

    document.getElementById('chapter-filters').addEventListener('click', e => {
      const btn = e.target.closest('.filter-btn');
      if (!btn) return;
      chapterFilterLevel = btn.dataset.level;
      document.querySelectorAll('#chapter-filters .filter-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.level === chapterFilterLevel);
      });
      renderChapters();
    });

    document.getElementById('chapters-grid').addEventListener('click', e => {
      // TTS
      handleTtsClick(e);

      // Favorite
      const favBtn = e.target.closest('.favorite-btn');
      if (favBtn) {
        const id = Number(favBtn.dataset.id);
        state.favorites[id] = !state.favorites[id];
        if (!state.favorites[id]) delete state.favorites[id];
        saveState();
        renderChapters();
        return;
      }

      // Toggle text
      const toggleBtn = e.target.closest('.chapter-toggle-btn');
      if (toggleBtn) {
        const id = toggleBtn.dataset.id;
        const textEl = document.getElementById(`chapter-text-${id}`);
        const isOpen = textEl.classList.toggle('open');
        toggleBtn.textContent = isOpen ? '收起原文' : '展开原文';
        return;
      }

      // Edit
      const editBtn = e.target.closest('.chapter-edit-btn');
      if (editBtn) {
        openChapterEditModal(Number(editBtn.dataset.id));
      }
    });
  }

  function openChapterEditModal(id) {
    const ch = getChapter(id);
    if (!ch) return;

    const levelOptions = ['A', 'B', 'C'].map(l =>
      `<option value="${l}" ${ch.level === l ? 'selected' : ''}>${l}级</option>`
    ).join('');

    const structOptions = STRUCTURE_TYPES.map(s =>
      `<option value="${s}" ${ch.structure === s ? 'selected' : ''}>${s}</option>`
    ).join('');

    const bodyHTML = `
      <div class="form-group">
        <label>等级</label>
        <select id="edit-level">${levelOptions}</select>
      </div>
      <div class="form-group">
        <label>锚点位置</label>
        <input type="text" id="edit-anchor" value="${escapeHtml(ch.anchor)}">
      </div>
      <div class="form-group">
        <label>超级图像</label>
        <textarea id="edit-image">${escapeHtml(ch.image)}</textarea>
      </div>
      <div class="form-group">
        <label>关键词（逗号分隔）</label>
        <input type="text" id="edit-keywords" value="${escapeHtml((ch.keywords || []).join('，'))}">
      </div>
      <div class="form-group">
        <label>结构类型</label>
        <select id="edit-structure">${structOptions}</select>
      </div>
      <div class="form-group">
        <label>核心主题</label>
        <input type="text" id="edit-coreidea" value="${escapeHtml(ch.coreIdea)}">
      </div>
    `;

    showModal(`编辑第${id}章`, bodyHTML, () => {
      if (!state.chapters[id]) state.chapters[id] = {};
      state.chapters[id].level = document.getElementById('edit-level').value;
      state.chapters[id].anchor = document.getElementById('edit-anchor').value.trim();
      state.chapters[id].image = document.getElementById('edit-image').value.trim();
      const kwStr = document.getElementById('edit-keywords').value.trim();
      state.chapters[id].keywords = kwStr ? kwStr.split(/[,，]/).map(k => k.trim()).filter(Boolean) : [];
      state.chapters[id].structure = document.getElementById('edit-structure').value;
      state.chapters[id].coreIdea = document.getElementById('edit-coreidea').value.trim();
      saveState();
      closeModal();
      renderChapters();
      showToast('章节信息已保存', 'success');
    });
  }

  // ============================================================
  //  训练模式 - 通用进度更新
  // ============================================================

  let currentTrainingChapterId = null;

  function recordPass(chapterId) {
    if (!chapterId) return;
    const ch = getChapter(chapterId);
    if (!state.progress[chapterId]) {
      state.progress[chapterId] = {
        lastReview: null, nextReview: null,
        consecutiveSuccess: 0, graduated: false,
        totalReviews: 0, totalSuccess: 0
      };
    }
    const p = state.progress[chapterId];
    p.totalReviews++;
    p.totalSuccess++;
    p.consecutiveSuccess++;
    p.lastReview = today();

    const threshold = getGraduationThreshold(ch.level);
    if (p.consecutiveSuccess >= threshold) {
      p.graduated = true;
      p.nextReview = null;
      showToast(`第${chapterId}章已毕业！`, 'success');
    } else {
      const schedule = getReviewSchedule(ch.level);
      const idx = Math.min(p.consecutiveSuccess - 1, schedule.length - 1);
      const interval = schedule[idx];
      p.nextReview = addDays(today(), interval);
    }

    if (state.todayReviews.date !== today()) {
      state.todayReviews = { date: today(), count: 0 };
    }
    state.todayReviews.count++;

    saveState();
  }

  function recordFail(chapterId) {
    if (!chapterId) return;
    if (!state.progress[chapterId]) {
      state.progress[chapterId] = {
        lastReview: null, nextReview: null,
        consecutiveSuccess: 0, graduated: false,
        totalReviews: 0, totalSuccess: 0
      };
    }
    const p = state.progress[chapterId];
    p.totalReviews++;
    p.consecutiveSuccess = 0;
    p.graduated = false;
    p.lastReview = today();
    p.nextReview = addDays(today(), 1);

    if (state.todayReviews.date !== today()) {
      state.todayReviews = { date: today(), count: 0 };
    }
    state.todayReviews.count++;

    saveState();
    openErrorLogModal(chapterId);
  }

  function openErrorLogModal(prefillChapterId) {
    const typeOptions = ERROR_TYPES.map(t => `<option value="${t}">${t}</option>`).join('');
    const bodyHTML = `
      <div class="form-group">
        <label>日期</label>
        <input type="date" id="err-date" value="${today()}">
      </div>
      <div class="form-group">
        <label>章节号</label>
        <input type="number" id="err-chapter" min="1" max="81" value="${prefillChapterId || ''}">
      </div>
      <div class="form-group">
        <label>卡住位置</label>
        <input type="text" id="err-position" placeholder="如：开头、中间、结尾">
      </div>
      <div class="form-group">
        <label>类型</label>
        <select id="err-type">${typeOptions}</select>
      </div>
      <div class="form-group">
        <label>修复动作</label>
        <input type="text" id="err-fix" placeholder="如：增加过渡动作、强化图像">
      </div>
    `;

    showModal('添加易错记录', bodyHTML, () => {
      const entry = {
        date: document.getElementById('err-date').value || today(),
        chapterId: Number(document.getElementById('err-chapter').value) || 0,
        position: document.getElementById('err-position').value.trim(),
        type: document.getElementById('err-type').value,
        fix: document.getElementById('err-fix').value.trim(),
        resolved: false
      };
      if (!entry.chapterId) {
        showToast('请填写章节号', 'error');
        return;
      }
      state.errorLog.push(entry);
      saveState();
      closeModal();
      showToast('易错记录已添加', 'success');
    });
  }

  // ============================================================
  //  Build reveal HTML with pinyin, interpretation, TTS
  // ============================================================

  function buildRevealHtml(ch, extraPrefix) {
    let html = '';
    if (extraPrefix) html += extraPrefix;
    html += `<strong>第${ch.id}章</strong> <span class="badge badge-${ch.level.toLowerCase()}">${ch.level}</span>`;
    html += `<br><br>`;
    html += getTextHtml(ch);
    if (state.showInterpretation && ch.interpretation) {
      html += `<div class="interpretation-box" style="margin-top:12px;"><div class="interp-label">现代解释</div>${escapeHtml(ch.interpretation)}</div>`;
    }
    html += `<div style="margin-top:10px;"><button class="tts-btn" data-text="${escapeHtml(ch.text)}" title="朗读答案">&#x1F50A;</button></div>`;
    return html;
  }

  // ============================================================
  //  训练模式 - 随机提取
  // ============================================================

  function initRandomRecall() {
    const promptEl = document.getElementById('random-recall-prompt');
    const revealEl = document.getElementById('random-recall-reveal');
    const startBtn = document.getElementById('random-recall-start');
    const showBtn = document.getElementById('random-recall-show');
    const passBtn = document.getElementById('random-recall-pass');
    const failBtn = document.getElementById('random-recall-fail');

    function resetUI() {
      revealEl.classList.remove('open');
      showBtn.classList.add('hidden');
      passBtn.classList.add('hidden');
      failBtn.classList.add('hidden');
      startBtn.classList.remove('hidden');
    }

    startBtn.addEventListener('click', () => {
      const chapters = getFilteredChaptersForTraining();
      const ch = getRandomItem(chapters);
      currentTrainingChapterId = ch.id;
      promptEl.textContent = `第 ${ch.id} 章`;
      revealEl.innerHTML = '';
      revealEl.classList.remove('open');
      startBtn.classList.add('hidden');
      showBtn.classList.remove('hidden');
    });

    showBtn.addEventListener('click', () => {
      const ch = getChapter(currentTrainingChapterId);
      revealEl.innerHTML = buildRevealHtml(ch);
      revealEl.classList.add('open');
      revealEl.addEventListener('click', handleTtsClick);
      showBtn.classList.add('hidden');
      passBtn.classList.remove('hidden');
      failBtn.classList.remove('hidden');
    });

    passBtn.addEventListener('click', () => {
      recordPass(currentTrainingChapterId);
      showToast('记录成功！', 'success');
      resetUI();
      promptEl.textContent = '点击"开始"抽取章节';
    });

    failBtn.addEventListener('click', () => {
      recordFail(currentTrainingChapterId);
      resetUI();
      promptEl.textContent = '点击"开始"抽取章节';
    });
  }

  // ============================================================
  //  训练模式 - 锚点触发
  // ============================================================

  function initAnchorTrigger() {
    const promptEl = document.getElementById('anchor-trigger-prompt');
    const revealEl = document.getElementById('anchor-trigger-reveal');
    const startBtn = document.getElementById('anchor-trigger-start');
    const showBtn = document.getElementById('anchor-trigger-show');
    const passBtn = document.getElementById('anchor-trigger-pass');
    const failBtn = document.getElementById('anchor-trigger-fail');

    function resetUI() {
      revealEl.classList.remove('open');
      showBtn.classList.add('hidden');
      passBtn.classList.add('hidden');
      failBtn.classList.add('hidden');
      startBtn.classList.remove('hidden');
    }

    startBtn.addEventListener('click', () => {
      const chapters = getFilteredChaptersForTraining();
      const ch = getRandomItem(chapters);
      currentTrainingChapterId = ch.id;
      promptEl.textContent = ch.anchor;
      revealEl.innerHTML = '';
      revealEl.classList.remove('open');
      startBtn.classList.add('hidden');
      showBtn.classList.remove('hidden');
    });

    showBtn.addEventListener('click', () => {
      const ch = getChapter(currentTrainingChapterId);
      revealEl.innerHTML = buildRevealHtml(ch, `<strong>图像：</strong>${escapeHtml(ch.image)}<br>`);
      revealEl.classList.add('open');
      revealEl.addEventListener('click', handleTtsClick);
      showBtn.classList.add('hidden');
      passBtn.classList.remove('hidden');
      failBtn.classList.remove('hidden');
    });

    passBtn.addEventListener('click', () => {
      recordPass(currentTrainingChapterId);
      showToast('记录成功！', 'success');
      resetUI();
      promptEl.textContent = '点击"开始"抽取锚点';
    });

    failBtn.addEventListener('click', () => {
      recordFail(currentTrainingChapterId);
      resetUI();
      promptEl.textContent = '点击"开始"抽取锚点';
    });
  }

  // ============================================================
  //  训练模式 - 关键词触发
  // ============================================================

  function initKeywordTrigger() {
    const promptEl = document.getElementById('keyword-trigger-prompt');
    const revealEl = document.getElementById('keyword-trigger-reveal');
    const startBtn = document.getElementById('keyword-trigger-start');
    const showBtn = document.getElementById('keyword-trigger-show');
    const passBtn = document.getElementById('keyword-trigger-pass');
    const failBtn = document.getElementById('keyword-trigger-fail');

    let selectedKeyword = '';

    function resetUI() {
      revealEl.classList.remove('open');
      showBtn.classList.add('hidden');
      passBtn.classList.add('hidden');
      failBtn.classList.add('hidden');
      startBtn.classList.remove('hidden');
    }

    startBtn.addEventListener('click', () => {
      const chapters = getFilteredChaptersForTraining();
      const ch = getRandomItem(chapters);
      currentTrainingChapterId = ch.id;
      const kw = getRandomItem(ch.keywords || []);
      selectedKeyword = kw || '（无关键词）';
      promptEl.textContent = selectedKeyword;
      revealEl.innerHTML = '';
      revealEl.classList.remove('open');
      startBtn.classList.add('hidden');
      showBtn.classList.remove('hidden');
    });

    showBtn.addEventListener('click', () => {
      const ch = getChapter(currentTrainingChapterId);
      const allCh = getAllChapters();
      const related = allCh.filter(c => c.id !== ch.id && c.keywords && c.keywords.includes(selectedKeyword));
      let html = buildRevealHtml(ch);
      if (related.length > 0) {
        html += `<br><strong>同含"${escapeHtml(selectedKeyword)}"的其他章节：</strong><br>`;
        html += related.map(r => `第${r.id}章 — ${escapeHtml(r.coreIdea)}`).join('<br>');
      }
      revealEl.innerHTML = html;
      revealEl.classList.add('open');
      revealEl.addEventListener('click', handleTtsClick);
      showBtn.classList.add('hidden');
      passBtn.classList.remove('hidden');
      failBtn.classList.remove('hidden');
    });

    passBtn.addEventListener('click', () => {
      recordPass(currentTrainingChapterId);
      showToast('记录成功！', 'success');
      resetUI();
      promptEl.textContent = '点击"开始"抽取关键词';
    });

    failBtn.addEventListener('click', () => {
      recordFail(currentTrainingChapterId);
      resetUI();
      promptEl.textContent = '点击"开始"抽取关键词';
    });
  }

  // ============================================================
  //  训练模式 - 断点接龙
  // ============================================================

  function initBreakpoint() {
    const promptEl = document.getElementById('breakpoint-prompt');
    const revealEl = document.getElementById('breakpoint-reveal');
    const startBtn = document.getElementById('breakpoint-start');
    const showBtn = document.getElementById('breakpoint-show');
    const passBtn = document.getElementById('breakpoint-pass');
    const failBtn = document.getElementById('breakpoint-fail');

    let remainingText = '';

    function resetUI() {
      revealEl.classList.remove('open');
      showBtn.classList.add('hidden');
      passBtn.classList.add('hidden');
      failBtn.classList.add('hidden');
      startBtn.classList.remove('hidden');
    }

    startBtn.addEventListener('click', () => {
      const chapters = getFilteredChaptersForTraining();
      const ch = getRandomItem(chapters);
      currentTrainingChapterId = ch.id;

      const sentences = ch.text.split('。').filter(s => s.trim());
      if (sentences.length <= 1) {
        promptEl.innerHTML = `<strong>第${ch.id}章</strong><br><br>${escapeHtml(ch.text)}`;
        remainingText = '';
      } else {
        const breakIdx = Math.floor(Math.random() * (sentences.length - 1)) + 1;
        const firstPart = sentences.slice(0, breakIdx).join('。') + '。';
        remainingText = sentences.slice(breakIdx).join('。') + '。';
        promptEl.innerHTML = `<strong>第${ch.id}章 — 请接续：</strong><br><br>${escapeHtml(firstPart)}<br><br><span style="color:var(--accent);font-size:1.2rem;">……？</span>`;
      }

      revealEl.innerHTML = '';
      revealEl.classList.remove('open');
      startBtn.classList.add('hidden');
      showBtn.classList.remove('hidden');
    });

    showBtn.addEventListener('click', () => {
      const ch = getChapter(currentTrainingChapterId);
      let html = `<strong>后续原文：</strong><br><br>${escapeHtml(remainingText)}`;
      html += `<div style="margin-top:10px;"><button class="tts-btn" data-text="${escapeHtml(ch.text)}" title="朗读全文">&#x1F50A;</button></div>`;
      if (state.showInterpretation && ch.interpretation) {
        html += `<div class="interpretation-box" style="margin-top:12px;"><div class="interp-label">现代解释</div>${escapeHtml(ch.interpretation)}</div>`;
      }
      revealEl.innerHTML = html;
      revealEl.classList.add('open');
      revealEl.addEventListener('click', handleTtsClick);
      showBtn.classList.add('hidden');
      passBtn.classList.remove('hidden');
      failBtn.classList.remove('hidden');
    });

    passBtn.addEventListener('click', () => {
      recordPass(currentTrainingChapterId);
      showToast('记录成功！', 'success');
      resetUI();
      promptEl.textContent = '点击"开始"抽取断点';
    });

    failBtn.addEventListener('click', () => {
      recordFail(currentTrainingChapterId);
      resetUI();
      promptEl.textContent = '点击"开始"抽取断点';
    });
  }

  // ============================================================
  //  训练模式 - 宫殿扫描
  // ============================================================

  function initPalaceScan() {
    const timerEl = document.getElementById('palace-timer');
    const progressBar = document.getElementById('palace-progress-bar');
    const promptEl = document.getElementById('palace-prompt');
    const counterEl = document.getElementById('palace-counter');
    const revealEl = document.getElementById('palace-reveal');
    const startBtn = document.getElementById('palace-start');
    const nextBtn = document.getElementById('palace-next');
    const showDetailBtn = document.getElementById('palace-show-detail');
    const resultEl = document.getElementById('palace-result');

    let scanIndex = 0;
    let timerInterval = null;
    let elapsedSeconds = 0;
    let allChaptersSorted = [];

    function resetUI() {
      clearInterval(timerInterval);
      timerEl.textContent = '00:00';
      progressBar.style.width = '0%';
      promptEl.textContent = '点击"开始"进行宫殿扫描';
      counterEl.textContent = '';
      revealEl.classList.remove('open');
      revealEl.innerHTML = '';
      nextBtn.classList.add('hidden');
      showDetailBtn.classList.add('hidden');
      resultEl.classList.add('hidden');
      startBtn.classList.remove('hidden');
    }

    startBtn.addEventListener('click', () => {
      allChaptersSorted = getFilteredChaptersForTraining().sort((a, b) => a.id - b.id);
      scanIndex = 0;
      elapsedSeconds = 0;
      resultEl.classList.add('hidden');
      revealEl.classList.remove('open');
      revealEl.innerHTML = '';

      startBtn.classList.add('hidden');
      nextBtn.classList.remove('hidden');
      showDetailBtn.classList.remove('hidden');

      showCurrentAnchor();

      timerInterval = setInterval(() => {
        elapsedSeconds++;
        timerEl.textContent = formatTime(elapsedSeconds);
      }, 1000);
    });

    function showCurrentAnchor() {
      if (scanIndex >= allChaptersSorted.length) {
        finishScan();
        return;
      }
      const ch = allChaptersSorted[scanIndex];
      promptEl.innerHTML = `<span style="font-size:0.9rem;color:var(--text-light);">第${ch.id}章</span><br>${escapeHtml(ch.anchor)}`;
      counterEl.textContent = `${scanIndex + 1} / ${allChaptersSorted.length}`;
      progressBar.style.width = `${((scanIndex + 1) / allChaptersSorted.length) * 100}%`;
      revealEl.classList.remove('open');
      revealEl.innerHTML = '';
    }

    nextBtn.addEventListener('click', () => {
      scanIndex++;
      showCurrentAnchor();
    });

    showDetailBtn.addEventListener('click', () => {
      if (scanIndex >= allChaptersSorted.length) return;
      const ch = allChaptersSorted[scanIndex];
      let html = `<strong>第${ch.id}章</strong><br><strong>图像：</strong>${escapeHtml(ch.image)}<br><br>`;
      html += getTextHtml(ch);
      if (state.showInterpretation && ch.interpretation) {
        html += `<div class="interpretation-box" style="margin-top:12px;"><div class="interp-label">现代解释</div>${escapeHtml(ch.interpretation)}</div>`;
      }
      html += `<div style="margin-top:10px;"><button class="tts-btn" data-text="${escapeHtml(ch.text)}" title="朗读">&#x1F50A;</button></div>`;
      revealEl.innerHTML = html;
      revealEl.classList.add('open');
      revealEl.addEventListener('click', handleTtsClick);
    });

    function finishScan() {
      clearInterval(timerInterval);
      nextBtn.classList.add('hidden');
      showDetailBtn.classList.add('hidden');
      startBtn.classList.remove('hidden');
      promptEl.textContent = '扫描完成！';
      counterEl.textContent = '';
      progressBar.style.width = '100%';

      state.scanHistory.push({
        date: today(),
        totalTime: elapsedSeconds,
        completed: allChaptersSorted.length
      });
      saveState();

      resultEl.classList.remove('hidden');
      resultEl.innerHTML = `
        <p><strong>本次扫描结果</strong></p>
        <p>用时：<strong>${formatTime(elapsedSeconds)}</strong></p>
        <p>完成：<strong>${allChaptersSorted.length}</strong> 章</p>
        <p>平均每章：<strong>${(elapsedSeconds / allChaptersSorted.length).toFixed(1)}</strong> 秒</p>
      `;

      showToast(`宫殿扫描完成，用时 ${formatTime(elapsedSeconds)}`, 'success');
    }
  }

  // ============================================================
  //  训练模式 - 辨析训练
  // ============================================================

  function initConfusion() {
    const promptEl = document.getElementById('confusion-prompt');
    const revealEl = document.getElementById('confusion-reveal');
    const startBtn = document.getElementById('confusion-start');
    const showBtn = document.getElementById('confusion-show');
    const passBtn = document.getElementById('confusion-pass');
    const failBtn = document.getElementById('confusion-fail');

    let currentConfusionEntry = null;

    function resetUI() {
      revealEl.classList.remove('open');
      showBtn.classList.add('hidden');
      passBtn.classList.add('hidden');
      failBtn.classList.add('hidden');
      startBtn.classList.remove('hidden');
    }

    startBtn.addEventListener('click', () => {
      const table = getConfusionTable();
      if (table.length === 0) {
        showToast('辨析表为空', 'error');
        return;
      }
      currentConfusionEntry = getRandomItem(table);
      currentTrainingChapterId = null;
      promptEl.textContent = currentConfusionEntry.keyword;
      revealEl.innerHTML = '';
      revealEl.classList.remove('open');
      startBtn.classList.add('hidden');
      showBtn.classList.remove('hidden');
    });

    showBtn.addEventListener('click', () => {
      const entry = currentConfusionEntry;
      let html = `<strong>"${escapeHtml(entry.keyword)}"出现的章节：</strong><br><br>`;
      (entry.chapters || []).forEach(chId => {
        const ch = getChapter(chId);
        const distinction = entry.distinctions && entry.distinctions[chId]
          ? entry.distinctions[chId]
          : '（无辨析说明）';
        html += `<div style="margin-bottom:10px;padding:8px;background:var(--bg);border-radius:6px;">`;
        html += `<strong>第${chId}章</strong> — ${escapeHtml(ch ? ch.coreIdea : '')}<br>`;
        html += `<span style="color:var(--accent);">辨析：</span>${escapeHtml(distinction)}`;
        html += `</div>`;
      });
      revealEl.innerHTML = html;
      revealEl.classList.add('open');
      showBtn.classList.add('hidden');
      passBtn.classList.remove('hidden');
      failBtn.classList.remove('hidden');
    });

    passBtn.addEventListener('click', () => {
      showToast('辨析练习完成！', 'success');
      resetUI();
      promptEl.textContent = '点击"开始"抽取辨析词';
    });

    failBtn.addEventListener('click', () => {
      showToast('继续加油！', 'error');
      resetUI();
      promptEl.textContent = '点击"开始"抽取辨析词';
    });
  }

  // ============================================================
  //  表格视图
  // ============================================================

  function renderTableSubview(name) {
    switch (name) {
      case 'anchor-table': renderAnchorTable(); break;
      case 'level-table': renderLevelTable(); break;
      case 'confusion-table': renderConfusionTableView(); break;
      case 'error-log': renderErrorLog(); break;
    }
  }

  // ---------- 锚点对应表 ----------

  function renderAnchorTable() {
    const tbody = document.getElementById('anchor-table-body');
    const chapters = getAllChapters();
    tbody.innerHTML = chapters.map(c => `
      <tr data-id="${c.id}">
        <td>${c.id}</td>
        <td><input type="text" class="anchor-edit" value="${escapeHtml(c.anchor)}" data-id="${c.id}"></td>
        <td><input type="text" class="image-edit" value="${escapeHtml(c.image)}" data-id="${c.id}"></td>
        <td>${escapeHtml(c.coreIdea)}</td>
      </tr>
    `).join('');
  }

  function initAnchorTableSave() {
    document.getElementById('anchor-table-save').addEventListener('click', () => {
      document.querySelectorAll('#anchor-table-body tr').forEach(tr => {
        const id = Number(tr.dataset.id);
        const anchor = tr.querySelector('.anchor-edit').value.trim();
        const image = tr.querySelector('.image-edit').value.trim();
        if (!state.chapters[id]) state.chapters[id] = {};
        state.chapters[id].anchor = anchor;
        state.chapters[id].image = image;
      });
      saveState();
      showToast('锚点表已保存', 'success');
    });
  }

  // ---------- 分级表 ----------

  let levelTableFilter = 'all';

  function renderLevelTable() {
    const tbody = document.getElementById('level-table-body');
    let chapters = getAllChapters();
    if (levelTableFilter !== 'all') {
      chapters = chapters.filter(c => c.level === levelTableFilter);
    }
    tbody.innerHTML = chapters.map(c => {
      const options = ['A', 'B', 'C'].map(l =>
        `<option value="${l}" ${c.level === l ? 'selected' : ''}>${l}</option>`
      ).join('');
      return `
        <tr>
          <td>${c.id}</td>
          <td><select class="level-select" data-id="${c.id}">${options}</select></td>
          <td>${escapeHtml(c.coreIdea)}</td>
          <td>${escapeHtml(c.structure)}</td>
        </tr>
      `;
    }).join('');
  }

  function initLevelTable() {
    document.getElementById('level-table-filters').addEventListener('click', e => {
      const btn = e.target.closest('.filter-btn');
      if (!btn) return;
      levelTableFilter = btn.dataset.level;
      document.querySelectorAll('#level-table-filters .filter-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.level === levelTableFilter);
      });
      renderLevelTable();
    });

    document.getElementById('level-table-body').addEventListener('change', e => {
      if (e.target.classList.contains('level-select')) {
        const id = Number(e.target.dataset.id);
        if (!state.chapters[id]) state.chapters[id] = {};
        state.chapters[id].level = e.target.value;
        saveState();
        showToast(`第${id}章等级已更新为 ${e.target.value}`, 'success');
      }
    });
  }

  // ---------- 辨析表 ----------

  function renderConfusionTableView() {
    const tbody = document.getElementById('confusion-table-body');
    const table = getConfusionTable();
    if (table.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">暂无辨析数据</td></tr>';
      return;
    }
    tbody.innerHTML = table.map((entry, idx) => {
      const chaptersStr = (entry.chapters || []).join('、');
      const distinctionsHtml = (entry.chapters || []).map(chId => {
        const d = entry.distinctions && entry.distinctions[chId] ? entry.distinctions[chId] : '—';
        return `第${chId}章：${escapeHtml(d)}`;
      }).join('<br>');
      return `
        <tr>
          <td><strong>${escapeHtml(entry.keyword)}</strong></td>
          <td>${chaptersStr}</td>
          <td style="font-size:0.82rem;line-height:1.7;">${distinctionsHtml}</td>
          <td><button class="btn btn-sm btn-outline confusion-edit-btn" data-idx="${idx}">编辑</button></td>
        </tr>
      `;
    }).join('');
  }

  function initConfusionTable() {
    document.getElementById('confusion-table-body').addEventListener('click', e => {
      const btn = e.target.closest('.confusion-edit-btn');
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      openConfusionEditModal(idx);
    });

    document.getElementById('confusion-table-add').addEventListener('click', () => {
      openConfusionAddModal();
    });
  }

  function openConfusionEditModal(idx) {
    const entry = getConfusionTable()[idx];
    if (!entry) return;

    const distinctionFields = (entry.chapters || []).map(chId => {
      const val = entry.distinctions && entry.distinctions[chId] ? entry.distinctions[chId] : '';
      return `
        <div class="form-group">
          <label>第${chId}章辨析</label>
          <input type="text" class="confusion-dist-input" data-ch="${chId}" value="${escapeHtml(val)}">
        </div>
      `;
    }).join('');

    const bodyHTML = `
      <div class="form-group">
        <label>关键词</label>
        <input type="text" id="conf-keyword" value="${escapeHtml(entry.keyword)}">
      </div>
      <div class="form-group">
        <label>相关章节（逗号分隔）</label>
        <input type="text" id="conf-chapters" value="${(entry.chapters || []).join(', ')}">
      </div>
      <hr class="divider">
      <h3>各章辨析</h3>
      ${distinctionFields}
    `;

    showModal(`编辑辨析 — "${entry.keyword}"`, bodyHTML, () => {
      if (!state.confusionTable[idx]) state.confusionTable[idx] = {};
      state.confusionTable[idx].keyword = document.getElementById('conf-keyword').value.trim();
      state.confusionTable[idx].chapters = document.getElementById('conf-chapters').value
        .split(/[,，]/).map(s => Number(s.trim())).filter(n => n > 0);

      const distinctions = {};
      document.querySelectorAll('.confusion-dist-input').forEach(input => {
        const chId = Number(input.dataset.ch);
        if (chId) distinctions[chId] = input.value.trim();
      });
      state.confusionTable[idx].distinctions = distinctions;

      saveState();
      closeModal();
      renderConfusionTableView();
      showToast('辨析条目已更新', 'success');
    });
  }

  function openConfusionAddModal() {
    const bodyHTML = `
      <div class="form-group">
        <label>关键词</label>
        <input type="text" id="conf-new-keyword" placeholder="如：无为">
      </div>
      <div class="form-group">
        <label>相关章节（逗号分隔）</label>
        <input type="text" id="conf-new-chapters" placeholder="如：2, 3, 37">
      </div>
    `;

    showModal('添加辨析条目', bodyHTML, () => {
      const keyword = document.getElementById('conf-new-keyword').value.trim();
      const chaptersStr = document.getElementById('conf-new-chapters').value;
      const chapters = chaptersStr.split(/[,，]/).map(s => Number(s.trim())).filter(n => n > 0);

      if (!keyword) {
        showToast('请填写关键词', 'error');
        return;
      }

      window.DDJ_DATA.confusionTable.push({
        keyword: keyword,
        chapters: chapters,
        distinctions: {}
      });

      saveState();
      closeModal();
      renderConfusionTableView();
      showToast('辨析条目已添加', 'success');
    });
  }

  // ---------- 易错记录表 ----------

  function renderErrorLog() {
    const tbody = document.getElementById('error-log-body');
    if (state.errorLog.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">暂无易错记录</td></tr>';
      return;
    }

    const sorted = state.errorLog.map((e, i) => ({ ...e, _idx: i })).sort((a, b) => {
      return b.date.localeCompare(a.date);
    });

    tbody.innerHTML = sorted.map(entry => `
      <tr>
        <td>${escapeHtml(entry.date)}</td>
        <td>第${entry.chapterId}章</td>
        <td>${escapeHtml(entry.position)}</td>
        <td>${escapeHtml(entry.type)}</td>
        <td>${escapeHtml(entry.fix)}</td>
        <td><input type="checkbox" class="error-resolve-chk" data-idx="${entry._idx}" ${entry.resolved ? 'checked' : ''}></td>
        <td><button class="btn btn-sm btn-accent error-delete-btn" data-idx="${entry._idx}">删除</button></td>
      </tr>
    `).join('');
  }

  function initErrorLog() {
    document.getElementById('error-log-add').addEventListener('click', () => {
      openErrorLogModal(null);
    });

    document.getElementById('error-log-body').addEventListener('click', e => {
      const delBtn = e.target.closest('.error-delete-btn');
      if (delBtn) {
        const idx = Number(delBtn.dataset.idx);
        state.errorLog.splice(idx, 1);
        saveState();
        renderErrorLog();
        showToast('记录已删除');
        return;
      }
    });

    document.getElementById('error-log-body').addEventListener('change', e => {
      if (e.target.classList.contains('error-resolve-chk')) {
        const idx = Number(e.target.dataset.idx);
        state.errorLog[idx].resolved = e.target.checked;
        saveState();
      }
    });
  }

  // ============================================================
  //  进度视图
  // ============================================================

  let progressFilter = 'all';

  function renderProgress() {
    const chapters = getAllChapters();

    let graduatedCount = 0;
    let inReviewCount = 0;
    let dueCount = 0;
    let totalStreak = 0;
    let streakCount = 0;

    chapters.forEach(c => {
      const p = state.progress[c.id];
      if (p) {
        if (p.graduated) {
          graduatedCount++;
        } else {
          inReviewCount++;
          if (isDueToday(c.id)) dueCount++;
        }
        totalStreak += p.consecutiveSuccess;
        streakCount++;
      }
    });

    document.getElementById('progress-graduated').textContent = graduatedCount;
    document.getElementById('progress-in-review').textContent = inReviewCount;
    document.getElementById('progress-due').textContent = dueCount;
    document.getElementById('progress-avg-streak').textContent = streakCount > 0
      ? (totalStreak / streakCount).toFixed(1)
      : '0';

    renderProgressTable(chapters);
    renderScanChart();
  }

  function renderProgressTable(chapters) {
    const tbody = document.getElementById('progress-table-body');
    let filtered = chapters;

    if (progressFilter === 'due') {
      filtered = chapters.filter(c => isDueToday(c.id));
    } else if (progressFilter === 'graduated') {
      filtered = chapters.filter(c => state.progress[c.id] && state.progress[c.id].graduated);
    }

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">无数据</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(c => {
      const p = state.progress[c.id];
      const level = c.level;
      const lastReview = p ? (p.lastReview || '—') : '—';
      const nextReview = p ? (p.graduated ? '已毕业' : (p.nextReview || '—')) : '—';
      const streak = p ? p.consecutiveSuccess : 0;
      let status = '未开始';
      let statusStyle = 'color:var(--text-light);';
      if (p) {
        if (p.graduated) {
          status = '已毕业';
          statusStyle = 'color:var(--success);font-weight:600;';
        } else if (isDueToday(c.id)) {
          status = '待复习';
          statusStyle = 'color:var(--accent);font-weight:600;';
        } else {
          status = '复习中';
          statusStyle = 'color:var(--warning);';
        }
      }
      return `
        <tr>
          <td>${c.id}</td>
          <td><span class="badge badge-${level.toLowerCase()}">${level}</span></td>
          <td>${lastReview}</td>
          <td>${nextReview}</td>
          <td>${streak}</td>
          <td style="${statusStyle}">${status}</td>
        </tr>
      `;
    }).join('');
  }

  function initProgressFilters() {
    document.getElementById('progress-filters').addEventListener('click', e => {
      const btn = e.target.closest('.filter-btn');
      if (!btn) return;
      progressFilter = btn.dataset.filter;
      document.querySelectorAll('#progress-filters .filter-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.filter === progressFilter);
      });
      renderProgress();
    });
  }

  // ---------- 扫描时间图表 ----------

  function renderScanChart() {
    const canvas = document.getElementById('scan-time-canvas');
    const emptyMsg = document.getElementById('scan-time-empty');
    const ctx = canvas.getContext('2d');

    const history = state.scanHistory || [];
    if (history.length === 0) {
      emptyMsg.style.display = '';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    emptyMsg.style.display = 'none';

    const recent = history.slice(-20);
    const maxTime = Math.max(...recent.map(h => h.totalTime), 60);

    const w = canvas.width;
    const h = canvas.height;
    const padding = { top: 20, right: 20, bottom: 40, left: 50 };
    const chartW = w - padding.left - padding.right;
    const chartH = h - padding.top - padding.bottom;

    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = '#D4A574';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top);
    ctx.lineTo(padding.left, h - padding.bottom);
    ctx.lineTo(w - padding.right, h - padding.bottom);
    ctx.stroke();

    ctx.fillStyle = '#5C4033';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const val = Math.round(maxTime * i / 4);
      const y = h - padding.bottom - (chartH * i / 4);
      ctx.fillText(formatTime(val), padding.left - 6, y + 4);
      ctx.strokeStyle = 'rgba(212,165,116,0.3)';
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(w - padding.right, y);
      ctx.stroke();
    }

    const barWidth = chartW / recent.length;
    ctx.strokeStyle = '#C41E3A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    recent.forEach((entry, i) => {
      const x = padding.left + barWidth * (i + 0.5);
      const y = h - padding.bottom - (entry.totalTime / maxTime) * chartH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    recent.forEach((entry, i) => {
      const x = padding.left + barWidth * (i + 0.5);
      const y = h - padding.bottom - (entry.totalTime / maxTime) * chartH;
      ctx.fillStyle = '#C41E3A';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();

      if (recent.length <= 10 || i % 2 === 0) {
        ctx.fillStyle = '#5C4033';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        const dateLabel = entry.date ? entry.date.slice(5) : '';
        ctx.fillText(dateLabel, x, h - padding.bottom + 16);
      }
    });
  }

  // ============================================================
  //  导入/导出
  // ============================================================

  function initImportExport() {
    const progressSection = document.getElementById('view-progress');
    const ioDiv = document.createElement('div');
    ioDiv.className = 'btn-group mt-24';
    ioDiv.innerHTML = `
      <button class="btn btn-primary" id="export-state-btn">导出数据</button>
      <button class="btn btn-outline" id="import-state-btn">导入数据</button>
      <input type="file" id="import-file-input" accept=".json" style="display:none;">
    `;
    progressSection.appendChild(ioDiv);

    document.getElementById('export-state-btn').addEventListener('click', () => {
      const dataStr = JSON.stringify(state, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daodejing_backup_${today()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('数据已导出', 'success');
    });

    const importBtn = document.getElementById('import-state-btn');
    const fileInput = document.getElementById('import-file-input');

    importBtn.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = evt => {
        try {
          const imported = JSON.parse(evt.target.result);
          if (imported.progress) {
            Object.assign(state.progress, imported.progress);
          }
          if (imported.chapters) {
            Object.assign(state.chapters, imported.chapters);
          }
          if (imported.confusionTable) {
            Object.assign(state.confusionTable, imported.confusionTable);
          }
          if (imported.errorLog && Array.isArray(imported.errorLog)) {
            state.errorLog = state.errorLog.concat(imported.errorLog);
          }
          if (imported.scanHistory && Array.isArray(imported.scanHistory)) {
            state.scanHistory = state.scanHistory.concat(imported.scanHistory);
          }
          if (imported.favorites) {
            Object.assign(state.favorites, imported.favorites);
          }
          saveState();
          renderProgress();
          showToast('数据已导入', 'success');
        } catch (err) {
          showToast('导入失败：文件格式错误', 'error');
          console.error('导入失败', err);
        }
      };
      reader.readAsText(file);
      fileInput.value = '';
    });
  }

  // ============================================================
  //  ANDROID BACK BUTTON / GESTURE
  // ============================================================

  function handleBack() {
    // 1. Close modal if open
    var modal = document.getElementById('modal');
    if (modal && modal.classList.contains('open')) {
      closeModal();
      return true;
    }
    // 2. Stop TTS if playing
    if (ttsPlaying) {
      stopSpeaking();
      return true;
    }
    // 3. Navigate back to dashboard if on another view
    if (currentView !== 'dashboard') {
      switchView('dashboard');
      return true;
    }
    // 4. On dashboard with nothing open — do nothing (don't exit)
    return false;
  }

  // Method 1: Capacitor native back button
  try {
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
      window.Capacitor.Plugins.App.addListener('backButton', function(data) {
        var handled = handleBack();
        // Do NOT exit app — just ignore if not handled
      });
    }
  } catch(e) {}

  // Method 2: Browser popstate fallback
  (function() {
    var _depth = 0;
    function pushState() { _depth++; history.pushState({d:_depth}, ''); }
    history.replaceState({d:0}, '');
    pushState();
    window.addEventListener('popstate', function() {
      handleBack();
      pushState();
    });
  })();

  // ============================================================
  //  初始化
  // ============================================================

  function init() {
    initModal();
    initNavigation();
    initTrainingTabs();
    initTableTabs();
    initToggles();
    initTrainingFilter();

    renderDashboard();
    initQuickActions();

    initChapters();

    initRandomRecall();
    initAnchorTrigger();
    initKeywordTrigger();
    initBreakpoint();
    initPalaceScan();
    initConfusion();

    initAnchorTableSave();
    initLevelTable();
    initConfusionTable();
    initErrorLog();
    renderAnchorTable();

    initProgressFilters();
    initImportExport();

    renderChapters();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
