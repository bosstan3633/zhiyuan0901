(function () {
  'use strict';

  var raw = window.ZY_V5_DATA;
  if (!raw) return;

  var DEFAULT_GROUP_KEY = 'zy_v5_default_group';

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function composeUseText(five) {
    if (!five) return '';
    var parts = [];
    if (five.when) parts.push(five.when);
    if (five.start) parts.push('上手：' + five.start);
    return parts.join('\n');
  }

  var folders = clone(raw.folders);
  var basis = clone(raw.basis);
  var aiPresets = clone(raw.aiPresets);
  var resources = clone(raw.resources).map(function (r) {
    r.whatText = r.five && r.five.what ? r.five.what : '';
    r.useText = composeUseText(r.five);
    r.whatSource = r.whatText ? 'ai' : '';
    r.useSource = r.useText ? 'ai' : '';
    r.recentOpens = typeof r.recentOpens === 'number' ? r.recentOpens : (r.uses || 0);
    return r;
  });

  var CURATION_OPTIONS = ['JS智能体一体机', '我的解决方案库', '我的原则'];
  var VIEW_META = [
    { id: 'all', icon: '◈', name: '全部资源' },
    { id: 'pending', icon: '✦', name: '待 AI 赋能' },
    { id: 'highUse', icon: '🔥', name: '高频调用' },
    { id: 'dormant', icon: '◐', name: '冷却待唤醒' }
  ];

  function loadDefaultGroup() {
    try {
      var saved = localStorage.getItem(DEFAULT_GROUP_KEY);
      if (saved) {
        var parsed = JSON.parse(saved);
        if (parsed && (parsed.type === 'view' || parsed.type === 'folder') && parsed.id) {
          if (parsed.type === 'folder' && !folders.some(function (f) { return f.id === parsed.id; })) {
            return { type: 'view', id: 'all' };
          }
          return parsed;
        }
      }
    } catch (e) {}
    return { type: 'view', id: 'all' };
  }

  function saveDefaultGroup(group) {
    try {
      localStorage.setItem(DEFAULT_GROUP_KEY, JSON.stringify(group));
    } catch (e) {}
  }

  var initialDefault = loadDefaultGroup();

  var state = {
    defaultGroup: initialDefault,
    view: initialDefault.type === 'view' ? initialDefault.id : 'all',
    folderId: initialDefault.type === 'folder' ? initialDefault.id : null,
    tag: null,
    quickRecent: false,
    quickUntagged: false,
    showAllTags: false,
    search: '',
    sort: 'recent',
    layout: 'card',
    tlCols: 4,
    batchMode: false,
    selectedIds: new Set(),
    activeDrawerId: null,
    recOffset: 0,
    dismissedRecs: new Set(),
    queue: {
      running: false,
      stopRequested: false,
      total: 0,
      done: 0,
      runningIds: new Set()
    }
  };

  var clickTimer = null;
  var toastTimer = null;

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2400);
  }

  function getById(id) {
    return resources.find(function (r) { return r.id === id; }) || null;
  }

  function getFolderName(fid) {
    var f = folders.find(function (x) { return x.id === fid; });
    return f ? f.name : fid;
  }

  function getViewName(vid) {
    var v = VIEW_META.find(function (x) { return x.id === vid; });
    return v ? v.name : '全部资源';
  }

  function getGroupName(group) {
    return group.type === 'folder' ? getFolderName(group.id) : getViewName(group.id);
  }

  function isDefaultGroup(type, id) {
    return state.defaultGroup.type === type && state.defaultGroup.id === id;
  }

  function setAsDefaultGroup(type, id) {
    state.defaultGroup = { type: type, id: id };
    saveDefaultGroup(state.defaultGroup);
    showToast('★ 已将「' + getGroupName(state.defaultGroup) + '」设为首页默认呈现组');
    renderAll();
  }

  function getAllTags(r) {
    var list = [];
    (r.manualTags || []).forEach(function (t) { list.push({ name: t, ai: false }); });
    (r.aiTags || []).forEach(function (t) {
      if (!list.some(function (x) { return x.name === t; })) {
        list.push({ name: t, ai: true });
      }
    });
    return list;
  }

  function isRecent7Days(dateStr) {
    return dateStr >= '2026-12-05';
  }

  function formatDateHeading(dateStr) {
    if (dateStr === '2026-12-11') return '今天 · 12月11日';
    if (dateStr === '2026-12-10') return '昨天 · 12月10日';
    var parts = String(dateStr || '').split('-');
    if (parts.length === 3) {
      return Number(parts[1]) + '月' + Number(parts[2]) + '日';
    }
    return dateStr || '未知日期';
  }

  function getFilteredResources() {
    var q = state.search.trim().toLowerCase();
    var list = resources.filter(function (r) {
      if (state.folderId) {
        if (r.folders.indexOf(state.folderId) === -1) return false;
      } else {
        if (state.view === 'pending' && r.enriched) return false;
        if (state.view === 'highUse' && r.uses < 3) return false;
        if (state.view === 'dormant' && r.daysDormant < 20) return false;
      }
      if (state.quickRecent && !isRecent7Days(r.createdAt)) return false;
      if (state.quickUntagged && getAllTags(r).length > 0) return false;
      if (state.tag) {
        var tags = getAllTags(r).map(function (x) { return x.name; });
        if (tags.indexOf(state.tag) === -1) return false;
      }
      if (q) {
        var hay = [
          r.title,
          r.url,
          r.domain,
          r.whatText,
          r.useText,
          getAllTags(r).map(function (x) { return x.name; }).join(' ')
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (state.sort === 'used') return b.uses - a.uses;
      if (state.sort === 'pendingFirst') {
        if (a.enriched !== b.enriched) return a.enriched ? 1 : -1;
        return b.createdAt.localeCompare(a.createdAt);
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
    return list;
  }

  function getCardSummaryText(r) {
    if (r.useText) {
      return { text: r.useText.replace(/\n/g, ' '), muted: false };
    }
    if (r.whatText) {
      return { text: r.whatText.replace(/\n/g, ' '), muted: false };
    }
    return { text: '未填写用途 · 悬停右上角「✦ 赋能」免审核直写，或单击直接手写', muted: true };
  }

  function openOriginal(id) {
    var r = getById(id);
    if (!r) return;
    r.uses += 1;
    r.recentOpens += 1;
    r.lastUsed = '刚刚';
    r.daysDormant = 0;
    showToast('↗ 已直达原文：' + r.domain + '（近期打开 ' + r.recentOpens + ' 次）');
    renderAll();
  }

  function renderBasisPreview() {
    var el = $('basisPreviewLine');
    if (!el) return;
    el.textContent = basis.nowFocus || basis.longTerm || '点击填写判断依据';
  }

  function renderSidebar() {
    var total = resources.length;
    var pendingCount = resources.filter(function (r) { return !r.enriched; }).length;
    var highUseCount = resources.filter(function (r) { return r.uses >= 3; }).length;
    var dormantCount = resources.filter(function (r) { return r.daysDormant >= 20; }).length;

    $('totalStatLabel').textContent = total + ' 张';

    var countMap = { all: total, pending: pendingCount, highUse: highUseCount, dormant: dormantCount };

    $('viewList').innerHTML = VIEW_META.map(function (v) {
      var count = countMap[v.id];
      var active = !state.folderId && state.view === v.id;
      var isDef = isDefaultGroup('view', v.id);
      var showQuickAi = v.id === 'pending' && count > 0;
      return (
        '<div class="filter-row' + (active ? ' active' : '') + '">' +
          '<button class="filter-item" data-view="' + v.id + '">' +
            '<span class="filter-left">' +
              '<span>' + v.icon + '</span>' +
              '<span class="filter-name">' + v.name + '</span>' +
              (isDef ? '<span class="default-badge">默认</span>' : '') +
            '</span>' +
            '<span class="count-wrap hide-on-hover">' +
              '<span class="count-num' + (v.id === 'pending' && count > 0 ? ' pending' : '') + '">' + count + '</span>' +
            '</span>' +
          '</button>' +
          '<div class="row-actions">' +
            '<button class="row-pin-btn' + (isDef ? ' is-default' : '') + '" data-set-default="view:' + v.id + '" title="设为首页默认呈现组">' + (isDef ? '★ 默认' : '设默认') + '</button>' +
            (showQuickAi ? '<button class="row-ai-btn" data-view-ai="pending">✦ 赋能</button>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('');

    $('folderList').innerHTML = folders.map(function (f) {
      var inFolder = resources.filter(function (r) { return r.folders.indexOf(f.id) !== -1; });
      var fPending = inFolder.filter(function (r) { return !r.enriched; }).length;
      var active = state.folderId === f.id;
      var isDef = isDefaultGroup('folder', f.id);
      var aiLabel = fPending > 0 ? '✦ ' + fPending : '↻';
      return (
        '<div class="filter-row' + (active ? ' active' : '') + '">' +
          '<button class="filter-item" data-folder="' + f.id + '">' +
            '<span class="filter-left">' +
              '<span>' + escapeHtml(f.icon) + '</span>' +
              '<span class="filter-name">' + escapeHtml(f.name) + '</span>' +
              (isDef ? '<span class="default-badge">默认</span>' : '') +
            '</span>' +
            '<span class="count-wrap hide-on-hover">' +
              (fPending > 0 ? '<span class="pending-dot" title="含 ' + fPending + ' 张待赋能"></span>' : '') +
              '<span class="count-num">' + inFolder.length + '</span>' +
            '</span>' +
          '</button>' +
          '<div class="row-actions">' +
            '<button class="row-pin-btn' + (isDef ? ' is-default' : '') + '" data-set-default="folder:' + f.id + '" title="设为首页默认呈现组">' + (isDef ? '★ 默认' : '设默认') + '</button>' +
            '<button class="row-ai-btn" data-folder-ai="' + f.id + '" title="整夹免确认 AI 赋能">' + aiLabel + '</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    var tagMap = {};
    resources.forEach(function (r) {
      getAllTags(r).forEach(function (t) {
        tagMap[t.name] = (tagMap[t.name] || 0) + 1;
      });
    });
    var sortedTags = Object.keys(tagMap).sort(function (a, b) {
      return tagMap[b] - tagMap[a];
    });
    var visibleTags = state.showAllTags ? sortedTags : sortedTags.slice(0, 8);

    $('tagCloud').innerHTML = visibleTags.map(function (t) {
      var active = state.tag === t;
      return '<button class="tag-pill' + (active ? ' active' : '') + '" data-tag="' + escapeHtml(t) + '">#' + escapeHtml(t) + '</button>';
    }).join('');

    $('clearTagBtn').style.display = state.tag ? 'inline-block' : 'none';
    $('toggleAllTagsBtn').textContent = state.showAllTags ? '收起' : '全部 ' + sortedTags.length;

    var sideEnrichBtn = $('sideEnrichAllBtn');
    sideEnrichBtn.textContent = pendingCount > 0 ? '✦ 赋能待处理 (' + pendingCount + ')' : '✦ 全部已赋能';
    sideEnrichBtn.disabled = pendingCount === 0 || state.queue.running;

    var sideBatchBtn = $('sideBatchToggleBtn');
    sideBatchBtn.classList.toggle('active', state.batchMode);
    sideBatchBtn.textContent = state.batchMode ? '✕ 退出多选' : '☑ 批量多选';

    renderBasisPreview();
  }

  function renderTop10() {
    var top10 = resources.slice().sort(function (a, b) {
      if (b.recentOpens !== a.recentOpens) return b.recentOpens - a.recentOpens;
      return b.uses - a.uses;
    }).slice(0, 10);

    $('top10Grid').innerHTML = top10.map(function (r, idx) {
      var favChar = (r.domain || 'R').charAt(0).toUpperCase();
      return (
        '<div class="top10-item" data-top10-open="' + r.id + '" title="单击直达原文：' + escapeHtml(r.title) + '">' +
          '<span class="top10-rank' + (idx < 3 ? ' top3' : '') + '">' + (idx + 1) + '</span>' +
          '<span class="res-favicon">' + escapeHtml(favChar) + '</span>' +
          '<span class="top10-title">' + escapeHtml(r.title) + '</span>' +
          '<span class="top10-count">' + r.recentOpens + '次</span>' +
          '<button class="top10-detail-btn" data-top10-detail="' + r.id + '" title="打开资源卡详情">详情</button>' +
        '</div>'
      );
    }).join('');
  }

  function renderRecommendations() {
    var pool = resources.filter(function (r) {
      return r.enriched && !state.dismissedRecs.has(r.id);
    });
    if (pool.length === 0) {
      $('recGrid').innerHTML = '<div style="grid-column:1/-1;font-size:12px;color:var(--ink-3);padding:6px 2px;">今日推荐已处理完毕，可点右上角「↻ 换一批」重新激活。</div>';
      return;
    }

    var picks = [];
    for (var i = 0; i < Math.min(3, pool.length); i++) {
      picks.push(pool[(state.recOffset + i) % pool.length]);
    }

    $('recGrid').innerHTML = picks.map(function (r) {
      var ageText = r.daysDormant >= 20 ? '沉睡 ' + r.daysDormant + ' 天' : '打开 ' + r.recentOpens + ' 次';
      var tip = r.useText ? r.useText.split('\n')[0] : (r.whatText || '点击查看详细用法');
      return (
        '<div class="rec-card" data-rec-card="' + r.id + '" title="单击看详情 · 双击直达原文">' +
          '<div class="rec-top">' +
            '<div class="rec-name">' + escapeHtml(r.title) + '</div>' +
            '<span class="rec-age">' + ageText + '</span>' +
          '</div>' +
          '<div class="rec-tip">' + escapeHtml(tip) + '</div>' +
          '<div class="rec-hover-ops">' +
            '<button class="mini-btn" data-rec-snooze="' + r.id + '">稍后</button>' +
            '<button class="mini-btn" data-rec-dismiss="' + r.id + '">忽略</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderStatusPill(r) {
    if (state.queue.runningIds.has(r.id)) {
      return '<span class="status-pill running">✦ AI 写入中</span>';
    }
    if (r.enriched) {
      return '<span class="status-pill ready">✦ 已赋能</span>';
    }
    return '<span class="status-pill pending">待赋能</span>';
  }

  function renderHoverAiButton(r) {
    var isRunning = state.queue.runningIds.has(r.id);
    var label = isRunning ? '写入中...' : (r.enriched ? '✦ 刷新' : '✦ 赋能');
    return '<button class="card-hover-ai" data-ai-one="' + r.id + '" title="免确认直接 AI 写入">' + label + '</button>';
  }

  function buildListCardHtml(r) {
    var selected = state.selectedIds.has(r.id);
    var summary = getCardSummaryText(r);
    var tags = getAllTags(r).slice(0, 4);
    var favChar = (r.domain || 'R').charAt(0).toUpperCase();
    var cls = 'res-item' +
      (selected ? ' selected' : '') +
      (!r.enriched ? ' is-pending' : '') +
      (r._justEnriched ? ' just-enriched' : '');

    return (
      '<article class="' + cls + '" data-card-id="' + r.id + '">' +
        renderHoverAiButton(r) +
        (state.batchMode ? '<input type="checkbox" class="res-check" data-check-id="' + r.id + '"' + (selected ? ' checked' : '') + ' />' : '') +
        '<div class="res-body">' +
          '<div class="res-top-line">' +
            '<span class="res-favicon">' + escapeHtml(favChar) + '</span>' +
            (r.pinned ? '<span style="color:var(--accent);font-size:12px;" title="已置顶">★</span>' : '') +
            '<span class="res-title">' + escapeHtml(r.title) + '</span>' +
            renderStatusPill(r) +
          '</div>' +
          '<div class="res-summary' + (summary.muted ? ' muted' : '') + '">' + escapeHtml(summary.text) + '</div>' +
          '<div class="res-bottom">' +
            '<div class="res-tags">' +
              (tags.length
                ? tags.map(function (t) {
                    return '<span class="tag-chip' + (t.ai ? ' ai' : '') + '">' + (t.ai ? '✦ ' : '') + '#' + escapeHtml(t.name) + '</span>';
                  }).join('')
                : '<span class="tag-chip" style="color:var(--ink-3);">未打标</span>') +
            '</div>' +
            '<div class="res-stats">' +
              '<span>' + escapeHtml(r.domain) + '</span>' +
              '<span>打开 ' + r.uses + ' 次</span>' +
              (r.curations.length ? '<span>策展 ' + r.curations.length + '</span>' : '') +
              '<span>' + escapeHtml(r.createdAt) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function buildGridCardHtml(r) {
    var selected = state.selectedIds.has(r.id);
    var summary = getCardSummaryText(r);
    var tags = getAllTags(r).slice(0, 3);
    var favChar = (r.domain || 'R').charAt(0).toUpperCase();
    var cls = 'res-item grid-card' +
      (selected ? ' selected' : '') +
      (!r.enriched ? ' is-pending' : '') +
      (r._justEnriched ? ' just-enriched' : '');

    return (
      '<article class="' + cls + '" data-card-id="' + r.id + '">' +
        renderHoverAiButton(r) +
        '<div class="grid-card-meta">' +
          (state.batchMode ? '<input type="checkbox" class="res-check" data-check-id="' + r.id + '"' + (selected ? ' checked' : '') + ' />' : '') +
          '<span class="res-favicon">' + escapeHtml(favChar) + '</span>' +
          (r.pinned ? '<span style="color:var(--accent);font-size:12px;" title="已置顶">★</span>' : '') +
          renderStatusPill(r) +
        '</div>' +
        '<div class="grid-card-title">' + escapeHtml(r.title) + '</div>' +
        '<div class="grid-card-desc' + (summary.muted ? ' muted' : '') + '">' + escapeHtml(summary.text) + '</div>' +
        '<div class="res-tags">' +
          (tags.length
            ? tags.map(function (t) {
                return '<span class="tag-chip' + (t.ai ? ' ai' : '') + '">' + (t.ai ? '✦ ' : '') + '#' + escapeHtml(t.name) + '</span>';
              }).join('')
            : '<span class="tag-chip" style="color:var(--ink-3);">未打标</span>') +
        '</div>' +
        '<div class="grid-card-foot">' +
          '<span>' + escapeHtml(r.domain) + '</span>' +
          '<span>打开 ' + r.uses + ' 次' + (r.curations.length ? ' · 策展 ' + r.curations.length : '') + '</span>' +
        '</div>' +
      '</article>'
    );
  }

  function buildTimelineCardHtml(r) {
    var selected = state.selectedIds.has(r.id);
    var summary = getCardSummaryText(r);
    var favChar = (r.domain || 'R').charAt(0).toUpperCase();
    var cls = 'res-item tl-card' +
      (selected ? ' selected' : '') +
      (!r.enriched ? ' is-pending' : '') +
      (r._justEnriched ? ' just-enriched' : '');

    return (
      '<article class="' + cls + '" data-card-id="' + r.id + '">' +
        renderHoverAiButton(r) +
        '<div class="tl-card-head">' +
          (state.batchMode ? '<input type="checkbox" class="res-check" data-check-id="' + r.id + '"' + (selected ? ' checked' : '') + ' />' : '') +
          '<span class="res-favicon">' + escapeHtml(favChar) + '</span>' +
          (r.pinned ? '<span style="color:var(--accent);font-size:11px;">★</span>' : '') +
          renderStatusPill(r) +
        '</div>' +
        '<div class="tl-card-title">' + escapeHtml(r.title) + '</div>' +
        '<div class="tl-card-desc" style="' + (summary.muted ? 'color:var(--ink-3);font-style:italic;' : '') + '">' + escapeHtml(summary.text) + '</div>' +
        '<div class="tl-card-foot">' +
          '<span class="tl-domain">' + escapeHtml(r.domain) + '</span>' +
          '<span style="flex-shrink:0;">打开 ' + r.uses + ' 次</span>' +
        '</div>' +
      '</article>'
    );
  }

  function renderMainList() {
    var list = getFilteredResources();
    var enrichedTotal = resources.filter(function (r) { return r.enriched; }).length;

    var curType = state.folderId ? 'folder' : 'view';
    var curId = state.folderId || state.view;
    var titleText = curType === 'folder' ? getFolderName(curId) : getViewName(curId);
    if (state.tag) titleText += ' · #' + state.tag;

    $('currentViewTitle').textContent = titleText;
    $('currentViewMeta').textContent = list.length + ' 张 · 全库已赋能 ' + enrichedTotal + '/' + resources.length;

    var defBtn = $('setCurrentDefaultBtn');
    var alreadyDef = isDefaultGroup(curType, curId);
    defBtn.classList.toggle('active', alreadyDef);
    defBtn.textContent = alreadyDef ? '★ 当前首页默认组' : '设为首页默认';

    $('quickRecentBtn').classList.toggle('active', state.quickRecent);
    $('quickUntaggedBtn').classList.toggle('active', state.quickUntagged);

    $('tlDensityGroup').style.display = state.layout === 'timeline' ? 'inline-flex' : 'none';
    document.querySelectorAll('[data-layout]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-layout') === state.layout);
    });
    document.querySelectorAll('[data-tl-cols]').forEach(function (btn) {
      btn.classList.toggle('active', Number(btn.getAttribute('data-tl-cols')) === state.tlCols);
    });

    $('batchBar').classList.toggle('show', state.batchMode);
    $('batchCountText').textContent = '已选 ' + state.selectedIds.size + ' 张资源卡';
    $('selectAllCheck').checked = list.length > 0 && list.every(function (r) { return state.selectedIds.has(r.id); });

    var container = $('resContainer');
    if (list.length === 0) {
      container.innerHTML = '<div style="padding:36px 16px;text-align:center;color:var(--ink-3);font-size:13px;">当前筛选条件下暂无资源卡，可清除筛选或点击右上角「＋ 采集资源」。</div>';
      return;
    }

    if (state.layout === 'timeline') {
      var groups = {};
      var order = [];
      list.forEach(function (r) {
        var d = r.createdAt || '未知日期';
        if (!groups[d]) {
          groups[d] = [];
          order.push(d);
        }
        groups[d].push(r);
      });
      order.sort(function (a, b) { return b.localeCompare(a); });

      container.innerHTML = '<div class="timeline-wrap">' + order.map(function (dateStr) {
        var items = groups[dateStr];
        return (
          '<div class="tl-group">' +
            '<div class="tl-rail">' +
              '<span class="tl-dot"></span>' +
              '<div class="tl-date">' + escapeHtml(formatDateHeading(dateStr)) + '</div>' +
              '<div class="tl-count">' + items.length + ' 张资源</div>' +
            '</div>' +
            '<div class="tl-cards cols-' + state.tlCols + '">' +
              items.map(buildTimelineCardHtml).join('') +
            '</div>' +
          '</div>'
        );
      }).join('') + '</div>';
      return;
    }

    if (state.layout === 'card') {
      container.innerHTML = '<div class="res-grid-cards">' + list.map(buildGridCardHtml).join('') + '</div>';
      return;
    }

    container.innerHTML = '<div class="res-list">' + list.map(buildListCardHtml).join('') + '</div>';
  }

  function updateSourceBadge(el, source) {
    el.className = 'core-source';
    if (source === 'ai') {
      el.classList.add('ai');
      el.textContent = '✦ AI 写入 · 可直接改';
    } else if (source === 'human') {
      el.classList.add('human');
      el.textContent = '✎ 人工编辑';
    } else {
      el.textContent = '空白 · 可直接写或点 AI';
    }
  }

  function renderDrawer() {
    var r = state.activeDrawerId ? getById(state.activeDrawerId) : null;
    var open = Boolean(r);
    $('drawerBackdrop').classList.toggle('open', open);
    $('detailDrawer').classList.toggle('open', open);
    if (!r) return;

    var statusPill = $('drawerStatusPill');
    if (state.queue.runningIds.has(r.id)) {
      statusPill.className = 'status-pill running';
      statusPill.textContent = '✦ AI 写入中...';
    } else if (r.enriched) {
      statusPill.className = 'status-pill ready';
      statusPill.textContent = '✦ AI 已赋能';
    } else {
      statusPill.className = 'status-pill pending';
      statusPill.textContent = '待 AI 赋能';
    }

    $('drawerRunAiBtn').textContent = r.enriched ? '↻ 重跑 AI 写入' : '✦ AI 写入';
    $('drawerUndoAiBtn').style.display = r.prevSnapshot ? 'inline-block' : 'none';
    $('pinCardBtn').textContent = r.pinned ? '★ 已置顶' : '☆ 置顶';

    if ($('drawerTitleInput').value !== r.title) {
      $('drawerTitleInput').value = r.title;
    }
    $('drawerUrlText').textContent = r.url;

    var stateText = r.daysDormant >= 20 ? '冷却待唤醒' : (r.uses >= 3 ? '高频常用' : '正常在库');
    var dateShort = (r.createdAt || '').slice(5) || r.createdAt;
    $('drawerKpiStrip').innerHTML =
      '<div class="kpi-cell"><span class="kpi-label">累计打开</span><span class="kpi-val">' + r.uses + ' 次</span></div>' +
      '<div class="kpi-cell"><span class="kpi-label">最近打开</span><span class="kpi-val">' + escapeHtml(r.lastUsed) + '</span></div>' +
      '<div class="kpi-cell"><span class="kpi-label">当前状态</span><span class="kpi-val">' + stateText + '</span></div>' +
      '<div class="kpi-cell"><span class="kpi-label">入库日期</span><span class="kpi-val">' + escapeHtml(dateShort) + '</span></div>';

    if ($('drawerWhatInput') !== document.activeElement) {
      $('drawerWhatInput').value = r.whatText || '';
    }
    if ($('drawerUseInput') !== document.activeElement) {
      $('drawerUseInput').value = r.useText || '';
    }
    updateSourceBadge($('whatSourceBadge'), r.whatSource);
    updateSourceBadge($('useSourceBadge'), r.useSource);

    var folderChips = r.folders.length
      ? r.folders.map(function (fid) {
          var f = folders.find(function (x) { return x.id === fid; });
          return '<span class="where-chip">' + (f ? escapeHtml(f.icon + ' ' + f.name) : escapeHtml(fid)) + '</span>';
        }).join('')
      : '<span style="font-size:12px;color:var(--ink-3);">暂未加入常用夹</span>';

    var curationChips = r.curations.length
      ? r.curations.map(function (c) {
          return '<span class="where-chip curation">✦ ' + escapeHtml(c) + '</span>';
        }).join('')
      : '<span style="font-size:12px;color:var(--ink-3);">暂未关联策展台</span>';

    $('drawerWhereWrap').innerHTML =
      '<div class="where-row"><span style="font-size:12px;color:var(--ink-3);">常用夹镜像</span><div class="where-chips">' + folderChips + '</div></div>' +
      '<div class="where-row"><span style="font-size:12px;color:var(--ink-3);">已用于策展台</span><div class="where-chips">' + curationChips + '</div></div>';

    var tags = getAllTags(r);
    $('drawerTagEditor').innerHTML =
      tags.map(function (t) {
        return (
          '<span class="editable-tag' + (t.ai ? ' ai' : '') + '">' +
            (t.ai ? '✦ ' : '') + '#' + escapeHtml(t.name) +
            '<button class="tag-del" data-del-tag="' + escapeHtml(t.name) + '" title="移除标签">×</button>' +
          '</span>'
        );
      }).join('') +
      '<input type="text" class="tag-add-input" id="drawerTagInput" placeholder="＋ 新增人工标签" />';

    var tagInput = $('drawerTagInput');
    if (tagInput) {
      tagInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          var val = tagInput.value.trim().replace(/^#/, '');
          if (!val) return;
          if (r.manualTags.indexOf(val) === -1) {
            r.manualTags.push(val);
            showToast('已添加人工标签 #' + val);
            renderAll();
          }
          tagInput.value = '';
        }
      });
    }
  }

  function renderQueueBanner() {
    var banner = $('aiQueueBanner');
    if (!state.queue.running) {
      banner.classList.remove('show');
      return;
    }
    banner.classList.add('show');
    var pct = state.queue.total ? Math.round((state.queue.done / state.queue.total) * 100) : 0;
    $('aiQueueFill').style.width = pct + '%';
  }

  function renderAll() {
    renderSidebar();
    renderTop10();
    renderRecommendations();
    renderMainList();
    renderDrawer();
    renderQueueBanner();
  }

  function applyAiToResource(r) {
    r.prevSnapshot = {
      enriched: r.enriched,
      whatText: r.whatText,
      useText: r.useText,
      whatSource: r.whatSource,
      useSource: r.useSource,
      aiTags: clone(r.aiTags || []),
      provenance: clone(r.provenance)
    };

    var preset = aiPresets[r.id];
    if (preset) {
      r.whatText = preset.five.what;
      r.useText = composeUseText(preset.five);
      r.aiTags = clone(preset.aiTags);
      r.provenance = clone(preset.provenance);
    } else {
      r.whatText = '围绕「' + r.title + '」提炼的核心方法与工程参考，可作为知识沉淀与方案复用底座。';
      r.useText = '结合你当前重点（' + basis.nowFocus.slice(0, 26) + '...），在拆解架构、编写方案或验证原型时直接对照使用。\n上手：1. 浏览核心章节；2. 提取可复用模板并关联对应策展台。';
      if (!r.aiTags || r.aiTags.length === 0) {
        r.aiTags = ['AI自动归类', '效率方案'];
      }
      r.provenance = { source: '公开网页正文', date: '2026-12-11', scope: '全文可读', partial: false };
    }
    r.whatSource = 'ai';
    r.useSource = 'ai';
    r.enriched = true;
    r._justEnriched = true;
    setTimeout(function () {
      r._justEnriched = false;
      renderMainList();
    }, 1600);
  }

  function runAiQueue(ids, label) {
    var targets = ids.filter(function (id) { return Boolean(getById(id)); });
    if (targets.length === 0) {
      showToast('没有需要 AI 赋能的资源卡');
      return;
    }
    if (state.queue.running) {
      showToast('已有 AI 赋能队列正在运行，请稍候');
      return;
    }

    state.queue.running = true;
    state.queue.stopRequested = false;
    state.queue.total = targets.length;
    state.queue.done = 0;
    state.queue.runningIds = new Set();
    renderAll();

    var idx = 0;
    function step() {
      if (state.queue.stopRequested || idx >= targets.length) {
        var finished = state.queue.done;
        state.queue.running = false;
        state.queue.runningIds.clear();
        renderAll();
        showToast(state.queue.stopRequested
          ? '已停止队列（已直写 ' + finished + ' 张）'
          : '✦ AI 赋能完成：已免审核直写 ' + finished + ' 张资源卡');
        return;
      }

      var id = targets[idx];
      var r = getById(id);
      state.queue.runningIds.add(id);
      $('aiQueueText').textContent = (label || 'AI 赋能') + '（' + (idx + 1) + '/' + targets.length + '）：正在写入「' + r.title.slice(0, 24) + '」...';
      renderAll();

      setTimeout(function () {
        applyAiToResource(r);
        state.queue.runningIds.delete(id);
        state.queue.done += 1;
        idx += 1;
        renderAll();
        setTimeout(step, 140);
      }, 420);
    }
    step();
  }

  function syncCaptureFolderSelect() {
    var sel = $('capFolder');
    if (!sel) return;
    sel.innerHTML = folders.map(function (f) {
      return '<option value="' + escapeHtml(f.id) + '">' + escapeHtml(f.name) + '</option>';
    }).join('');
  }

  /* 主题切换 */
  document.querySelectorAll('[data-set-theme]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var theme = btn.getAttribute('data-set-theme');
      document.documentElement.setAttribute('data-theme', theme);
      document.querySelectorAll('[data-set-theme]').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
    });
  });

  document.querySelectorAll('[data-toast]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      showToast(btn.getAttribute('data-toast'));
    });
  });

  $('toggleSidebarBtn').addEventListener('click', function () {
    $('sidebar').classList.toggle('collapsed');
  });

  (function initResizer() {
    var resizer = $('resizer');
    var sidebar = $('sidebar');
    var dragging = false;
    resizer.addEventListener('mousedown', function (e) {
      e.preventDefault();
      dragging = true;
      resizer.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
    });
    window.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      var w = Math.max(220, Math.min(340, e.clientX));
      sidebar.style.width = w + 'px';
    });
    window.addEventListener('mouseup', function () {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove('dragging');
      document.body.style.cursor = '';
    });
  })();

  /* 左侧事件委托：切换组 + 自定义默认组 + 快捷赋能 */
  $('viewList').addEventListener('click', function (e) {
    var defBtn = e.target.closest('[data-set-default]');
    if (defBtn) {
      e.stopPropagation();
      var parts = defBtn.getAttribute('data-set-default').split(':');
      setAsDefaultGroup(parts[0], parts[1]);
      return;
    }
    var aiBtn = e.target.closest('[data-view-ai]');
    if (aiBtn) {
      e.stopPropagation();
      var pendingIds = resources.filter(function (r) { return !r.enriched; }).map(function (r) { return r.id; });
      runAiQueue(pendingIds, '待处理全量直写');
      return;
    }
    var viewBtn = e.target.closest('[data-view]');
    if (viewBtn) {
      state.view = viewBtn.getAttribute('data-view');
      state.folderId = null;
      renderAll();
    }
  });

  $('folderList').addEventListener('click', function (e) {
    var defBtn = e.target.closest('[data-set-default]');
    if (defBtn) {
      e.stopPropagation();
      var parts = defBtn.getAttribute('data-set-default').split(':');
      setAsDefaultGroup(parts[0], parts[1]);
      return;
    }
    var aiBtn = e.target.closest('[data-folder-ai]');
    if (aiBtn) {
      e.stopPropagation();
      var fid = aiBtn.getAttribute('data-folder-ai');
      var inFolder = resources.filter(function (r) { return r.folders.indexOf(fid) !== -1; });
      var pending = inFolder.filter(function (r) { return !r.enriched; });
      var targetIds = (pending.length ? pending : inFolder).map(function (r) { return r.id; });
      runAiQueue(targetIds, '整夹赋能「' + getFolderName(fid) + '」');
      return;
    }
    var folderBtn = e.target.closest('[data-folder]');
    if (folderBtn) {
      var id = folderBtn.getAttribute('data-folder');
      state.folderId = state.folderId === id ? null : id;
      renderAll();
    }
  });

  $('setCurrentDefaultBtn').addEventListener('click', function () {
    var curType = state.folderId ? 'folder' : 'view';
    var curId = state.folderId || state.view;
    setAsDefaultGroup(curType, curId);
  });

  $('addFolderBtn').addEventListener('click', function () {
    var name = window.prompt('输入新常用夹名称：', '');
    if (!name || !name.trim()) return;
    var trimmed = name.trim();
    var newId = 'f-' + Date.now();
    folders.push({ id: newId, name: trimmed, icon: '◇' });
    syncCaptureFolderSelect();
    state.folderId = newId;
    renderAll();
    showToast('已新建常用夹「' + trimmed + '」');
  });

  $('tagCloud').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-tag]');
    if (!btn) return;
    var t = btn.getAttribute('data-tag');
    state.tag = state.tag === t ? null : t;
    renderAll();
  });

  $('clearTagBtn').addEventListener('click', function () {
    state.tag = null;
    renderAll();
  });

  $('toggleAllTagsBtn').addEventListener('click', function () {
    state.showAllTags = !state.showAllTags;
    renderSidebar();
  });

  $('sideEnrichAllBtn').addEventListener('click', function () {
    var pendingIds = resources.filter(function (r) { return !r.enriched; }).map(function (r) { return r.id; });
    runAiQueue(pendingIds, '一键赋能待处理');
  });

  $('sideBatchToggleBtn').addEventListener('click', function () {
    state.batchMode = !state.batchMode;
    if (!state.batchMode) state.selectedIds.clear();
    renderAll();
  });

  $('stopQueueBtn').addEventListener('click', function () {
    state.queue.stopRequested = true;
  });

  /* Top 10 极速启动台交互：单击直达原文，点「详情」进抽屉 */
  $('toggleTop10Btn').addEventListener('click', function () {
    var band = $('top10Band');
    band.classList.toggle('collapsed');
    $('toggleTop10Btn').textContent = band.classList.contains('collapsed') ? '展开' : '收起';
  });

  $('top10Grid').addEventListener('click', function (e) {
    var detailBtn = e.target.closest('[data-top10-detail]');
    if (detailBtn) {
      e.stopPropagation();
      state.activeDrawerId = detailBtn.getAttribute('data-top10-detail');
      renderDrawer();
      return;
    }
    var item = e.target.closest('[data-top10-open]');
    if (item) {
      openOriginal(item.getAttribute('data-top10-open'));
    }
  });

  /* 推荐带交互 */
  $('refreshRecBtn').addEventListener('click', function () {
    state.recOffset += 1;
    renderRecommendations();
  });
  $('toggleRecBtn').addEventListener('click', function () {
    var band = $('recommendBand');
    band.classList.toggle('collapsed');
    $('toggleRecBtn').textContent = band.classList.contains('collapsed') ? '展开' : '收起';
  });

  $('recGrid').addEventListener('click', function (e) {
    var snoozeBtn = e.target.closest('[data-rec-snooze]');
    if (snoozeBtn) {
      e.stopPropagation();
      state.dismissedRecs.add(snoozeBtn.getAttribute('data-rec-snooze'));
      showToast('已设 3 天后再次提醒');
      renderRecommendations();
      return;
    }
    var dismissBtn = e.target.closest('[data-rec-dismiss]');
    if (dismissBtn) {
      e.stopPropagation();
      state.dismissedRecs.add(dismissBtn.getAttribute('data-rec-dismiss'));
      showToast('已从本轮激活中忽略');
      renderRecommendations();
      return;
    }
    var card = e.target.closest('[data-rec-card]');
    if (card) {
      var id = card.getAttribute('data-rec-card');
      clearTimeout(clickTimer);
      clickTimer = setTimeout(function () {
        state.activeDrawerId = id;
        renderDrawer();
      }, 210);
    }
  });

  $('recGrid').addEventListener('dblclick', function (e) {
    if (e.target.closest('button')) return;
    var card = e.target.closest('[data-rec-card]');
    if (!card) return;
    clearTimeout(clickTimer);
    openOriginal(card.getAttribute('data-rec-card'));
  });

  /* 工具栏 */
  $('searchInput').addEventListener('input', function (e) {
    state.search = e.target.value;
    renderMainList();
  });

  $('quickRecentBtn').addEventListener('click', function () {
    state.quickRecent = !state.quickRecent;
    renderMainList();
  });

  $('quickUntaggedBtn').addEventListener('click', function () {
    state.quickUntagged = !state.quickUntagged;
    renderMainList();
  });

  $('sortSelect').addEventListener('change', function (e) {
    state.sort = e.target.value;
    renderMainList();
  });

  document.querySelectorAll('[data-layout]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.layout = btn.getAttribute('data-layout');
      renderMainList();
    });
  });

  document.querySelectorAll('[data-tl-cols]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.tlCols = Number(btn.getAttribute('data-tl-cols'));
      renderMainList();
    });
  });

  /* 批量操作栏 */
  $('selectAllCheck').addEventListener('change', function (e) {
    var list = getFilteredResources();
    if (e.target.checked) {
      list.forEach(function (r) { state.selectedIds.add(r.id); });
    } else {
      list.forEach(function (r) { state.selectedIds.delete(r.id); });
    }
    renderMainList();
  });

  $('batchEnrichBtn').addEventListener('click', function () {
    var ids = Array.from(state.selectedIds);
    runAiQueue(ids, '批量多选 AI 直写');
  });

  $('batchFolderBtn').addEventListener('click', function () {
    var ids = Array.from(state.selectedIds);
    if (!ids.length) {
      showToast('请先勾选至少一张资源卡');
      return;
    }
    var targetFolder = folders[0];
    ids.forEach(function (id) {
      var r = getById(id);
      if (r && r.folders.indexOf(targetFolder.id) === -1) {
        r.folders.push(targetFolder.id);
      }
    });
    showToast('已将 ' + ids.length + ' 张卡镜像至「' + targetFolder.name + '」');
    renderAll();
  });

  $('cancelBatchBtn').addEventListener('click', function () {
    state.batchMode = false;
    state.selectedIds.clear();
    renderAll();
  });

  /* 主资源容器交互：单击详情 / 双击原文 / 右上角 ✦ 单卡直写 */
  $('resContainer').addEventListener('click', function (e) {
    var aiBtn = e.target.closest('[data-ai-one]');
    if (aiBtn) {
      e.stopPropagation();
      runAiQueue([aiBtn.getAttribute('data-ai-one')], '单卡 AI 直写');
      return;
    }

    var check = e.target.closest('[data-check-id]');
    if (check) {
      e.stopPropagation();
      var cid = check.getAttribute('data-check-id');
      if (state.selectedIds.has(cid)) state.selectedIds.delete(cid);
      else state.selectedIds.add(cid);
      renderMainList();
      return;
    }

    var card = e.target.closest('[data-card-id]');
    if (!card) return;
    var id = card.getAttribute('data-card-id');

    if (state.batchMode) {
      if (state.selectedIds.has(id)) state.selectedIds.delete(id);
      else state.selectedIds.add(id);
      renderMainList();
      return;
    }

    clearTimeout(clickTimer);
    clickTimer = setTimeout(function () {
      state.activeDrawerId = id;
      renderDrawer();
    }, 210);
  });

  $('resContainer').addEventListener('dblclick', function (e) {
    if (e.target.closest('button, input')) return;
    var card = e.target.closest('[data-card-id]');
    if (!card) return;
    clearTimeout(clickTimer);
    openOriginal(card.getAttribute('data-card-id'));
  });

  /* 详情抽屉交互 */
  function closeDrawer() {
    state.activeDrawerId = null;
    renderDrawer();
  }

  $('drawerBackdrop').addEventListener('click', closeDrawer);
  $('closeDrawerBtn').addEventListener('click', closeDrawer);

  $('drawerRunAiBtn').addEventListener('click', function () {
    if (!state.activeDrawerId) return;
    runAiQueue([state.activeDrawerId], '详情页单卡直写');
  });

  $('drawerUndoAiBtn').addEventListener('click', function () {
    var r = getById(state.activeDrawerId);
    if (!r || !r.prevSnapshot) return;
    r.enriched = r.prevSnapshot.enriched;
    r.whatText = r.prevSnapshot.whatText;
    r.useText = r.prevSnapshot.useText;
    r.whatSource = r.prevSnapshot.whatSource;
    r.useSource = r.prevSnapshot.useSource;
    r.aiTags = r.prevSnapshot.aiTags;
    r.provenance = r.prevSnapshot.provenance;
    r.prevSnapshot = null;
    showToast('已撤销上次 AI 写入');
    renderAll();
  });

  $('pinCardBtn').addEventListener('click', function () {
    var r = getById(state.activeDrawerId);
    if (!r) return;
    r.pinned = !r.pinned;
    showToast(r.pinned ? '已置顶该资源卡' : '已取消置顶');
    renderAll();
  });

  function stepDrawer(delta) {
    var list = getFilteredResources();
    var idx = list.findIndex(function (r) { return r.id === state.activeDrawerId; });
    if (idx === -1) return;
    var next = list[idx + delta];
    if (next) {
      state.activeDrawerId = next.id;
      renderDrawer();
    }
  }

  $('prevCardBtn').addEventListener('click', function () { stepDrawer(-1); });
  $('nextCardBtn').addEventListener('click', function () { stepDrawer(1); });

  $('drawerTitleInput').addEventListener('input', function (e) {
    var r = getById(state.activeDrawerId);
    if (!r) return;
    r.title = e.target.value;
    renderTop10();
    renderMainList();
  });

  $('drawerOpenUrlBtn').addEventListener('click', function () {
    if (state.activeDrawerId) openOriginal(state.activeDrawerId);
  });

  $('drawerCopyUrlBtn').addEventListener('click', function () {
    var r = getById(state.activeDrawerId);
    if (!r) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(r.url).catch(function () {});
    }
    showToast('已复制链接：' + r.url);
  });

  $('drawerWhatInput').addEventListener('input', function (e) {
    var r = getById(state.activeDrawerId);
    if (!r) return;
    r.whatText = e.target.value;
    r.whatSource = r.whatText.trim() ? 'human' : '';
    updateSourceBadge($('whatSourceBadge'), r.whatSource);
    renderMainList();
  });

  $('drawerUseInput').addEventListener('input', function (e) {
    var r = getById(state.activeDrawerId);
    if (!r) return;
    r.useText = e.target.value;
    r.useSource = r.useText.trim() ? 'human' : '';
    updateSourceBadge($('useSourceBadge'), r.useSource);
    renderMainList();
  });

  $('drawerToggleFolderBtn').addEventListener('click', function () {
    var r = getById(state.activeDrawerId);
    if (!r) return;
    var missing = folders.find(function (f) { return r.folders.indexOf(f.id) === -1; });
    if (missing) {
      r.folders.push(missing.id);
      showToast('已镜像至常用夹「' + missing.name + '」');
    } else {
      showToast('已加入全部常用夹');
    }
    renderAll();
  });

  $('drawerMirrorBtn').addEventListener('click', function () {
    var r = getById(state.activeDrawerId);
    if (!r) return;
    var missing = CURATION_OPTIONS.find(function (c) { return r.curations.indexOf(c) === -1; });
    if (missing) {
      r.curations.push(missing);
      showToast('已关联到策展台「' + missing + '」');
    } else {
      showToast('已关联全部策展台');
    }
    renderAll();
  });

  $('drawerTagEditor').addEventListener('click', function (e) {
    var delBtn = e.target.closest('[data-del-tag]');
    if (!delBtn) return;
    var r = getById(state.activeDrawerId);
    if (!r) return;
    var name = delBtn.getAttribute('data-del-tag');
    r.manualTags = (r.manualTags || []).filter(function (t) { return t !== name; });
    r.aiTags = (r.aiTags || []).filter(function (t) { return t !== name; });
    renderAll();
  });

  /* 采集弹窗 */
  function toggleCaptureModal(open) {
    $('captureModal').classList.toggle('open', open);
  }
  $('openCaptureBtn').addEventListener('click', function () { toggleCaptureModal(true); });
  $('closeCaptureBtn').addEventListener('click', function () { toggleCaptureModal(false); });
  $('cancelCaptureBtn').addEventListener('click', function () { toggleCaptureModal(false); });

  $('confirmCaptureBtn').addEventListener('click', function () {
    var url = $('capUrl').value.trim() || 'example.org/resource';
    var title = $('capTitle').value.trim() || '未命名资源卡';
    var folderId = $('capFolder').value;
    var autoAi = $('capAutoAi').checked;
    var domain = url.replace(/^https?:\/\//, '').split('/')[0] || 'web';

    var newId = 'r-' + Date.now();
    var newCard = {
      id: newId,
      title: title,
      url: url,
      domain: domain,
      pinned: false,
      enriched: false,
      folders: folderId ? [folderId] : [],
      curations: [],
      manualTags: [],
      aiTags: [],
      uses: 0,
      recentOpens: 0,
      lastUsed: '从未调出',
      createdAt: '2026-12-11',
      daysDormant: 0,
      provenance: null,
      five: null,
      whatText: '',
      useText: '',
      whatSource: '',
      useSource: '',
      prevSnapshot: null
    };
    resources.unshift(newCard);
    toggleCaptureModal(false);
    renderAll();
    if (autoAi) {
      runAiQueue([newId], '新采集自动直写');
    } else {
      showToast('已保存资源卡「' + title.slice(0, 18) + '」');
    }
  });

  /* 判断依据弹窗 */
  function openBasisModal() {
    $('basisLongInput').value = basis.longTerm;
    $('basisNowInput').value = basis.nowFocus;
    $('basisModal').classList.add('open');
  }
  function closeBasisModal() {
    $('basisModal').classList.remove('open');
  }
  $('editBasisBtn').addEventListener('click', openBasisModal);
  $('openBasisNavBtn').addEventListener('click', openBasisModal);
  $('closeBasisBtn').addEventListener('click', closeBasisModal);
  $('cancelBasisBtn').addEventListener('click', closeBasisModal);
  $('saveBasisBtn').addEventListener('click', function () {
    basis.longTerm = $('basisLongInput').value.trim();
    basis.nowFocus = $('basisNowInput').value.trim();
    closeBasisModal();
    renderBasisPreview();
    showToast('已更新资源判断依据，后续 AI 写入将按此基准执行');
  });

  /* 全局快捷键 */
  window.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
      e.preventDefault();
      $('sidebar').classList.toggle('collapsed');
      return;
    }
    if (e.key === 'Escape') {
      if ($('captureModal').classList.contains('open')) toggleCaptureModal(false);
      else if ($('basisModal').classList.contains('open')) closeBasisModal();
      else if (state.activeDrawerId) closeDrawer();
    }
  });

  syncCaptureFolderSelect();
  renderAll();
})();
