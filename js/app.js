/* 格纸工坊 - 应用主控：状态、历史、界面绑定 */
(function () {
  'use strict';
  var GZ = window.GZ;
  var $ = function (id) { return document.getElementById(id); };
  var TKEY = 'gezhi-workshop/templates/v1';

  var state = {
    doc: null,
    layout: null,
    undo: [],
    redo: [],
    zoom: 75,
    uiMode: 'text',
    selectTool: false,
    selection: null,
    currentPage: 0,
    lastType: 0,
    /* 最近一次「保存项目 / 导入项目」时的文档快照，用于离开页面提示 */
    savedSnapshot: null
  };

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, 2400);
  }
  function setStatus(s) { $('saveStatus').textContent = s; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function setPath(obj, path, val) {
    var parts = path.split('.'), o = obj;
    for (var i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    o[parts[parts.length - 1]] = val;
  }

  function recompute() { state.layout = GZ.Layout.build(state.doc); }

  function save() {
    GZ.Store.save(state.doc);
    setStatus('已自动保存');
  }

  /* 浏览器本地自动保存不等于「已提交」：只有导出 JSON 项目才算明确提交。
   * 用快照比较判断是否有未提交修改，避免漏标多处 mutation。 */
  function markSaved() { state.savedSnapshot = JSON.stringify(state.doc); }
  function isDirty() {
    return !!state.doc && JSON.stringify(state.doc) !== state.savedSnapshot;
  }
  function saveProject() {
    GZ.Store.exportJSON(state.doc);
    markSaved();
    toast('JSON 项目已保存');
  }

  function commit(mutator, opts) {
    var history = true, coalesce = false;
    if (opts === false) history = false;
    else if (opts && typeof opts === 'object') {
      history = opts.history !== false;
      coalesce = !!opts.coalesce;
    }
    if (history) {
      var now = Date.now();
      var skip = coalesce && state.lastType && (now - state.lastType < 700) && state.undo.length;
      if (!skip) {
        state.undo.push(GZ.clone(state.doc));
        if (state.undo.length > 80) state.undo.shift();
      }
      state.redo.length = 0;
      state.lastType = coalesce ? now : 0;
    }
    mutator(state.doc);
    recompute();
    syncAutoPageUI();
    renderPages();
    renderStats();
    save();
  }

  function replaceDoc(next, history) {
    if (history !== false) {
      state.undo.push(GZ.clone(state.doc));
      state.redo.length = 0;
    }
    state.doc = next;
    state.selection = null;
    state.currentPage = 0;
    recompute();
    syncControls();
    renderPages();
    renderStats();
    save();
  }

  function undo() {
    if (!state.undo.length) { toast('没有可撤销的操作'); return; }
    state.redo.push(GZ.clone(state.doc));
    state.doc = state.undo.pop();
    state.lastType = 0;
    recompute(); syncControls(); renderPages(); renderStats(); save();
    toast('已撤销');
  }
  function redo() {
    if (!state.redo.length) { toast('没有可重做的操作'); return; }
    state.undo.push(GZ.clone(state.doc));
    state.doc = state.redo.pop();
    state.lastType = 0;
    recompute(); syncControls(); renderPages(); renderStats(); save();
    toast('已重做');
  }

  /* ---------------- 框选操作条 / 右键菜单 ---------------- */
  function hideCellContextMenu() {
    var menu = $('cellContextMenu');
    if (menu) menu.hidden = true;
  }
  function syncSelectionBar() {
    var bar = $('selectionBar');
    if (!bar) return;
    bar.hidden = !state.selectTool;
    if (!state.selectTool) return;
    var s = state.selection;
    if (s && s.stage) {
      var r1 = Math.min(s.r1, s.r2), r2 = Math.max(s.r1, s.r2);
      var c1 = Math.min(s.c1, s.c2), c2 = Math.max(s.c1, s.c2);
      $('selectionInfo').textContent = '已选 ' + (r2 - r1 + 1) + ' 行 × ' + (c2 - c1 + 1) +
        ' 列（第 ' + (s.page + 1) + ' 页），点「合并选区」或右键执行';
    } else {
      $('selectionInfo').textContent = '按住 Ctrl 点击起点和终点；也可右键直接合并 / 拆分';
    }
    $('mergeBtn').disabled = !s || !s.stage;
    $('splitBtn').disabled = !s || !s.stage;
  }
  function showCellContextMenu(e, rect) {
    var menu = $('cellContextMenu');
    if (!menu) return;
    e.preventDefault();
    var wrap = rect.closest('.page-wrap');
    if (!wrap) return;
    var pi = parseInt(wrap.dataset.page, 10);
    var r = parseInt(rect.getAttribute('data-r'), 10);
    var c = parseInt(rect.getAttribute('data-c'), 10);
    var s = state.selection;
    if (!s || s.page !== pi || s.stage === 2) {
      state.selection = { page: pi, r1: r, c1: c, r2: r, c2: c, stage: 1 };
    } else {
      state.selection.r2 = r; state.selection.c2 = c; state.selection.stage = 2;
    }
    applyHighlight();
    syncSelectionBar();
    $('ctxMergeBtn').disabled = state.selection.stage !== 2;
    menu.hidden = false;
    menu.style.left = Math.max(8, Math.min(e.clientX, window.innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(e.clientY, window.innerHeight - menu.offsetHeight - 8)) + 'px';
  }

  /* ---------------- 渲染 ---------------- */
  function renderPages() {
    var box = $('pages');
    box.innerHTML = '';
    var scale = (96 / 25.4) * (state.zoom / 100);
    state.layout.pages.forEach(function (pg, i) {
      var wrap = document.createElement('div');
      wrap.className = 'page-wrap';
      wrap.dataset.page = String(i);
      var label = document.createElement('div');
      label.className = 'page-label';
      label.textContent = '第 ' + (i + 1) + ' 页 · ' + Math.round(pg.width) + ' × ' + Math.round(pg.height) + ' mm';
      var paper = document.createElement('div');
      paper.className = 'paper';
      paper.innerHTML = GZ.Render.toSVG(state.layout, i, scale);
      wrap.appendChild(label);
      wrap.appendChild(paper);
      box.appendChild(wrap);
    });
    var center = document.querySelector('.center');
    center.classList.toggle('preview-mode', state.uiMode === 'preview' && !state.selectTool);
    center.classList.toggle('select-mode', state.selectTool);
    applyHighlight();
    syncSelectionBar();
  }

  function renderStats() {
    var s = state.layout.stats;
    $('charCount').textContent = s.chars + ' 字';
    $('pageCount').textContent = String(s.pages);
    $('usedCount').textContent = s.used + ' / ' + s.total;
    $('usageBar').style.width = (s.total ? (s.used / s.total * 100) : 0).toFixed(1) + '%';
    var warn = $('warnBox');
    warn.innerHTML = '';
    if (s.overflow) {
      warn.hidden = false;
      var lines = [];
      if (s.overflowX) lines.push('横向超出纸张可打印区域 ' + s.overflowW.toFixed(1) + ' mm');
      if (s.overflowY) lines.push('纵向超出纸张可打印区域 ' + s.overflowH.toFixed(1) + ' mm');
      var msg = document.createElement('div');
      msg.textContent = lines.join('；') + '。导出已阻断，不会静默裁切内容。';
      warn.appendChild(msg);
      var actions = document.createElement('div');
      actions.className = 'warn-actions';
      GZ.Layout.suggestFit(state.doc, state.layout).forEach(function (opt) {
        var btn = document.createElement('button');
        btn.className = 'button button--danger-soft button--sm warn-btn';
        btn.type = 'button';
        btn.textContent = opt.label;
        btn.setAttribute('data-tooltip', opt.detail);
        btn.addEventListener('click', function () {
          replaceDoc(opt.apply(state.doc));
          toast('已应用：' + opt.label);
        });
        actions.appendChild(btn);
      });
      warn.appendChild(actions);
    } else if (s.pages > 1 && state.doc.layout.mode === 'auto') {
      warn.hidden = false;
      warn.hidden = false;
      warn.textContent = '正文已自动分页，共 ' + s.pages + ' 页。';
    } else {
      warn.hidden = true;
    }
  }

  function customTemplates() {
    return GZ.Store.readTemplates(TKEY);
  }
  function refreshTemplateOptions() {
    var sel = $('templateSelect');
    var previous = sel.value;
    sel.innerHTML = '';
    GZ.TEMPLATES.forEach(function (t) {
      var o = document.createElement('option');
      o.value = 'builtin:' + t.key; o.textContent = t.name;
      sel.appendChild(o);
    });
    customTemplates().forEach(function (t) {
      var o = document.createElement('option');
      o.value = 'custom:' + t.name; o.textContent = t.name + '（自定义）';
      sel.appendChild(o);
    });
    if (previous) sel.value = previous;
    /* 模板下拉默认停在「空白矩形格」：新建 / 首次打开都是干净的空网格 */
    else sel.value = 'builtin:blank';
  }

  /* 自动纸张：宽高只读展示，随网格 / 页边距实时更新 */
  function syncAutoPageUI() {
    var auto = state.doc.page.size === 'auto';
    $('pageW').value = state.layout.geo.pageW;
    $('pageH').value = state.layout.geo.pageH;
    $('pageW').disabled = auto;
    $('pageH').disabled = auto;
    var tip = auto ? '自动模式：由网格尺寸与页边距推算，不可手动修改' : '';
    $('pageW').title = tip;
    $('pageH').title = tip;
  }

  function syncControls() {
    var d = state.doc;
    $('docName').value = d.name;
    $('contentInput').value = d.content;
    $('pageSize').value = d.page.size;
    $('orientation').value = d.page.orientation;
    syncAutoPageUI();
    $('marginT').value = d.page.marginTop;
    $('marginB').value = d.page.marginBottom;
    $('marginL').value = d.page.marginLeft;
    $('marginR').value = d.page.marginRight;
    $('pageBg').value = d.page.bg;
    $('rows').value = d.grid.rows;
    $('cols').value = d.grid.cols;
    $('cellW').value = d.grid.cellW;
    $('cellH').value = d.grid.cellH;
    $('rowGap').value = d.grid.rowGap || 0;
    $('framePadding').value = d.grid.framePadding || 0;
    $('gapVertical').checked = d.grid.gapVertical !== false;
    $('gridMode').value = d.grid.mode;
    $('lineColor').value = d.grid.lineColor;
    $('lineWidth').value = d.grid.lineWidth;
    $('lineStyle').value = d.grid.lineStyle;
    var knownFont = GZ.FONTS.some(function (f) { return f.value === d.text.fontFamily; });
    $('fontFamily').value = knownFont ? d.text.fontFamily : '';
    $('customFont').value = knownFont ? '' : (d.text.fontFamily || '');
    $('fontSize').value = d.text.fontSize;
    $('textColor').value = d.text.color;
    $('bold').checked = !!d.text.bold;
    $('align').value = d.text.align;
    $('valign').value = d.text.valign;
    $('autoFit').checked = !!d.text.autoFit;
    $('spaceMode').value = d.text.spaceMode;
    $('paraSpacing').value = d.layout.paragraphSpacing;
    $('blankLines').checked = !!d.layout.preserveBlankLines;
    $('centerGrid').checked = !!d.layout.centerGrid;
    $('pdfDpi').value = d.export.pdfDpi;
    $('pdfMode').value = d.export.pdfMode || 'bitmap';
    $('pngDpi').value = d.export.dpi;
    $('pngScope').value = d.export.pngScope;
    var radio = document.querySelector('input[name=layoutMode][value=' + d.layout.mode + ']');
    if (radio) radio.checked = true;
  }

  /* ---------------- 控件绑定 ---------------- */
  function bind(id, path) {
    var el = $(id);
    var isDiscrete = el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio';
    el.addEventListener(isDiscrete ? 'change' : 'input', function () {
      var v = el.type === 'checkbox' ? el.checked
        : el.type === 'number' ? parseFloat(el.value) : el.value;
      if (typeof v === 'number' && isNaN(v)) return;
      if (path === 'grid.rowGap' || path === 'grid.framePadding') v = Math.max(0, Math.min(20, v));
      else if (path === 'grid.rows' || path === 'grid.cols') {
        v = GZ.limitInput(path === 'grid.rows' ? 'rows' : 'cols', v);
      }
      commit(function (d) { setPath(d, path, v); }, { coalesce: !isDiscrete });
    });
  }

  function initControls() {
    GZ.FONTS.forEach(function (f) {
      var o = document.createElement('option');
      o.value = f.value; o.textContent = f.label;
      $('fontFamily').appendChild(o);
    });
    refreshTemplateOptions();

    ['pageW', 'pageH', 'marginT', 'marginB', 'marginL', 'marginR'].forEach(function (id) {
      var map = { pageW: 'page.width', pageH: 'page.height', marginT: 'page.marginTop',
        marginB: 'page.marginBottom', marginL: 'page.marginLeft', marginR: 'page.marginRight' };
      bind(id, map[id]);
    });
    ['pageBg', 'rows', 'cols', 'rowGap', 'framePadding', 'gapVertical', 'lineColor', 'lineWidth', 'lineStyle',
      'fontFamily', 'fontSize', 'textColor', 'bold', 'align', 'valign', 'autoFit',
      'spaceMode', 'paraSpacing', 'blankLines', 'centerGrid', 'pdfDpi', 'pdfMode', 'pngDpi', 'pngScope']
      .forEach(function (id) {
        var map = {
          pageBg: 'page.bg', rows: 'grid.rows', cols: 'grid.cols', cellW: 'grid.cellW',
          cellH: 'grid.cellH', rowGap: 'grid.rowGap', framePadding: 'grid.framePadding',
          gapVertical: 'grid.gapVertical', lineColor: 'grid.lineColor', lineWidth: 'grid.lineWidth',
          lineStyle: 'grid.lineStyle', fontFamily: 'text.fontFamily', fontSize: 'text.fontSize',
          textColor: 'text.color', bold: 'text.bold', align: 'text.align', valign: 'text.valign',
          autoFit: 'text.autoFit', spaceMode: 'text.spaceMode', paraSpacing: 'layout.paragraphSpacing',
          blankLines: 'layout.preserveBlankLines', centerGrid: 'layout.centerGrid',
          pdfDpi: 'export.pdfDpi', pdfMode: 'export.pdfMode',
          pngDpi: 'export.dpi', pngScope: 'export.pngScope'
        };
        bind(id, map[id]);
      });

    $('fontFamily').addEventListener('change', function () {
      if (this.value) $('customFont').value = '';
      loadLocalFont(this.value, true);
    });
    $('customFont').addEventListener('input', function () {
      var v = this.value.trim();
      if (!v) {
        commit(function (d) { d.text.fontFamily = $('fontFamily').value || '方正楷体简体'; }, { coalesce: true });
        return;
      }
      commit(function (d) { d.text.fontFamily = v; }, { coalesce: true });
      $('fontFamily').value = '';
    });

    function bindCellSize(id, field, other) {
      var el = $(id);
      el.addEventListener('input', function () {
        var v = parseFloat(el.value);
        if (isNaN(v) || v <= 0) return;
        v = GZ.limitInput(field, v);
        commit(function (d) {
          d.grid[field] = v;
          if (d.grid.mode === 'square') d.grid[other] = v;
        }, { coalesce: true });
        if (state.doc.grid.mode === 'square') $(other === 'cellW' ? 'cellW' : 'cellH').value = v;
      });
    }
    bindCellSize('cellW', 'cellW', 'cellH');
    bindCellSize('cellH', 'cellH', 'cellW');

    $('docName').addEventListener('input', function () {
      var v = this.value;
      commit(function (d) { d.name = v; }, { coalesce: true });
    });

    $('contentInput').addEventListener('input', function () {
      var v = this.value;
      commit(function (d) { d.content = v; }, { coalesce: true });
    });

    $('pageSize').addEventListener('change', function () {
      var size = this.value;
      commit(function (d) {
        if (size !== 'custom' && GZ.PAPERS[size]) {
          var p = GZ.PAPERS[size];
          d.page.width = d.page.orientation === 'landscape' ? p[1] : p[0];
          d.page.height = d.page.orientation === 'landscape' ? p[0] : p[1];
        }
        d.page.size = size;
        if (size === 'auto') GZ.Layout.applyAutoPage(d);
      });
      syncControls();
    });

    $('orientation').addEventListener('change', function () {
      var v = this.value;
      commit(function (d) {
        if (d.page.orientation !== v) {
          /* 自动纸张尺寸由网格决定，方向切换只改元数据，避免二次覆盖 */
          if (d.page.size !== 'auto') {
            var w = d.page.width; d.page.width = d.page.height; d.page.height = w;
          }
        }
        d.page.orientation = v;
      });
      syncControls();
    });

    $('gridMode').addEventListener('change', function () {
      var v = this.value;
      commit(function (d) {
        d.grid.mode = v;
        if (v === 'square') d.grid.cellH = d.grid.cellW;
      });
      syncControls();
    });

    Array.prototype.forEach.call(document.querySelectorAll('input[name=layoutMode]'), function (r) {
      r.addEventListener('change', function () {
        var v = this.value;
        commit(function (d) { d.layout.mode = v; });
        if (v === 'free') toast('自由排版：正文不再自动入格，请点击预览单元格编辑');
      });
    });

    $('btnNew').addEventListener('click', function () {
      var v = $('templateSelect').value;
      var next;
      if (v.indexOf('builtin:') === 0) next = GZ.newDoc(v.slice(8));
      else {
        var t = customTemplates().filter(function (x) { return 'custom:' + x.name === v; })[0];
        next = t ? GZ.normalizeDoc(t.doc) : GZ.newDoc('note');
      }
      replaceDoc(next);
      toast('已从模板新建：' + next.name);
    });
    $('templateSelect').addEventListener('change', function () { $('btnNew').click(); });

    $('btnOpen').addEventListener('click', function () { $('fileInput').click(); });
    $('fileInput').addEventListener('change', function () {
      var file = this.files[0];
      if (!file) return;
      GZ.Store.importJSON(file, function (err, doc) {
        if (err) { toast('导入失败：' + err.message); return; }
        replaceDoc(doc);
        markSaved();
        toast('项目已导入：' + doc.name);
      });
      this.value = '';
    });
    $('btnSave').addEventListener('click', saveProject);
    $('btnUndo').addEventListener('click', undo);
    $('btnRedo').addEventListener('click', redo);

    $('btnPdf').addEventListener('click', function () {
      guardExport(async function () {
        setStatus('正在生成 PDF…');
        try {
          await GZ.Export.exportPDF(state.doc, state.layout, parseFloat($('pdfDpi').value) || 300, {
            mode: $('pdfMode').value
          });
          toast('PDF 已导出');
        } catch (e) { toast('PDF 导出失败：' + e.message); }
        setStatus('已自动保存');
      });
    });
    $('btnDocx').addEventListener('click', function () {
      guardExport(function () {
        try {
          GZ.Export.exportDOCX(state.doc, state.layout);
          toast('Word（原生表格）已导出');
        } catch (e) { toast('Word 导出失败：' + e.message); }
      });
    });
    $('btnPng').addEventListener('click', function () {
      guardExport(async function () {
        setStatus('正在生成 PNG…');
        try {
          await GZ.Export.exportPNG(state.doc, state.layout, {
            dpi: parseFloat($('pngDpi').value) || 300,
            scope: $('pngScope').value,
            currentPage: state.currentPage
          });
          toast('PNG 已导出');
        } catch (e) { toast('PNG 导出失败：' + e.message); }
        setStatus('已自动保存');
      });
    });

    $('modeText').addEventListener('click', function () { setUiMode('text'); });
    $('modePreview').addEventListener('click', function () { setUiMode('preview'); });
    $('selectTool').addEventListener('change', function () {
      state.selectTool = this.checked;
      if (!state.selectTool) { state.selection = null; }
      renderPages();
    });

    $('zoomRange').addEventListener('input', function () {
      state.zoom = parseInt(this.value, 10);
      $('zoomLabel').textContent = state.zoom + '%';
      renderPages();
    });
    $('zoomIn').addEventListener('click', function () { setZoom(state.zoom + 10); });
    $('zoomOut').addEventListener('click', function () { setZoom(state.zoom - 10); });
    $('fitBtn').addEventListener('click', function () {
      var avail = $('pages').clientWidth - 70;
      var natural = state.layout.pages[0].width * 96 / 25.4;
      setZoom(clamp(Math.round(avail / natural * 100), 20, 200));
    });

    $('setRowH').addEventListener('click', function () {
      var idx = parseInt($('rowIdx').value, 10), v = parseFloat($('rowHeight').value);
      if (!idx || isNaN(v) || v <= 0) { toast('请填写行号与高度'); return; }
      idx = GZ.limitInput('rows', idx);
      v = GZ.limitInput('rowHeight', v);
      commit(function (d) { d.rowHeights[idx - 1] = v; });
      toast('第 ' + idx + ' 行高度已设为 ' + v + ' mm');
    });
    $('resetRowH').addEventListener('click', function () {
      var idx = parseInt($('rowIdx').value, 10);
      if (idx) idx = GZ.limitInput('rows', idx);
      commit(function (d) { if (idx) delete d.rowHeights[idx - 1]; else d.rowHeights = {}; });
      toast('行高已恢复默认');
    });
    $('setColW').addEventListener('click', function () {
      var idx = parseInt($('colIdx').value, 10), v = parseFloat($('colWidth').value);
      if (!idx || isNaN(v) || v <= 0) { toast('请填写列号与宽度'); return; }
      idx = GZ.limitInput('cols', idx);
      v = GZ.limitInput('colWidth', v);
      commit(function (d) { d.colWidths[idx - 1] = v; });
      toast('第 ' + idx + ' 列宽度已设为 ' + v + ' mm');
    });
    $('resetColW').addEventListener('click', function () {
      var idx = parseInt($('colIdx').value, 10);
      if (idx) idx = GZ.limitInput('cols', idx);
      commit(function (d) { if (idx) delete d.colWidths[idx - 1]; else d.colWidths = {}; });
      toast('列宽已恢复默认');
    });

    $('mergeBtn').addEventListener('click', function () {
      var s = state.selection;
      if (!s || !s.stage) { toast('请先在预览模式框选两个格子'); return; }
      var r1 = Math.min(s.r1, s.r2), r2 = Math.max(s.r1, s.r2);
      var c1 = Math.min(s.c1, s.c2), c2 = Math.max(s.c1, s.c2);
      commit(function (d) {
        d.merges = d.merges.filter(function (m) {
          if (typeof m.page === 'number' && m.page !== s.page) return true;
          return !(m.r1 <= r2 && m.r2 >= r1 && m.c1 <= c2 && m.c2 >= c1);
        });
        d.merges.push({ page: s.page, r1: r1, c1: c1, r2: r2, c2: c2 });
      });
      toast('已合并 ' + (r2 - r1 + 1) + ' 行 × ' + (c2 - c1 + 1) + ' 列');
      state.selection = null;
      applyHighlight();
      syncSelectionBar();
    });
    $('splitBtn').addEventListener('click', function () {
      var s = state.selection;
      var target = s ? { page: s.page, r: s.r1, c: s.c1 } : { page: state.currentPage, r: 0, c: 0 };
      commit(function (d) {
        d.merges = d.merges.filter(function (m) {
          if (typeof m.page === 'number' && m.page !== target.page) return true;
          return !(target.r >= m.r1 && target.r <= m.r2 && target.c >= m.c1 && target.c <= m.c2);
        });
      });
      toast('已拆分所选单元格');
    });
    $('clearMerges').addEventListener('click', function () {
      commit(function (d) { d.merges = []; });
      toast('已清除全部合并');
    });

    $('placeBtn').addEventListener('click', function () {
      var text = $('placeText').value;
      if (!text) { toast('请输入要放置的文字'); return; }
      var pageInput = GZ.normPlacementPage($('placePage').value);
      $('placePage').value = pageInput;
      var page = pageInput - 1;
      var row = (parseInt($('placeRow').value, 10) || 1) - 1;
      var col = (parseInt($('placeCol').value, 10) || 1) - 1;
      commit(function (d) { d.placements.push({ page: page, row: row, col: col, text: text }); });
      toast('文字已放置到第 ' + (page + 1) + ' 页 ' + (row + 1) + ' 行 ' + (col + 1) + ' 列');
    });
    $('listPlacements').addEventListener('click', function () {
      var box = document.createElement('div');
      if (state.doc.placements.length) {
        var list = document.createElement('ul');
        list.className = 'gz-modal-list';
        state.doc.placements.forEach(function (p, i) {
          var li = document.createElement('li');
          li.textContent = (i + 1) + '. 第' + (p.page + 1) + '页 ' + (p.row + 1) + '行' + (p.col + 1) + '列「' + p.text + '」';
          list.appendChild(li);
        });
        box.appendChild(list);
      } else {
        var empty = document.createElement('p');
        empty.textContent = '暂无放置的文字。';
        box.appendChild(empty);
      }
      GZ.UI.openModal({
        title: '已放置的文字',
        body: box,
        actions: [{ label: '关闭', value: null, variant: 'secondary' }]
      });
    });
    $('clearPlacements').addEventListener('click', function () {
      commit(function (d) { d.placements = []; });
      toast('已清除所有放置文字');
    });
    if ($('clearOverrides')) {
      $('clearOverrides').addEventListener('click', function () {
        commit(function (d) { d.overrides = {}; });
        toast('已清除手动固定的单元格');
      });
    }

    $('saveTemplate').addEventListener('click', function () {
      var name = $('templateName').value.trim() || (state.doc.name + ' 副本');
      var list = customTemplates();
      list = list.filter(function (t) { return t.name !== name; });
      list.push({ name: name, doc: GZ.clone(state.doc) });
      try {
        localStorage.setItem(TKEY, JSON.stringify(list));
      } catch (e) { toast('模板保存失败：' + e.message); return; }
      refreshTemplateOptions();
      $('templateSelect').value = 'custom:' + name;
      toast('已保存自定义模板：' + name);
    });

    document.addEventListener('keydown', function (e) {
      var ctrl = e.ctrlKey || e.metaKey;
      if (!ctrl) return;
      var k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (k === 'y') { e.preventDefault(); redo(); }
      else if (k === 's') { e.preventDefault(); saveProject(); }
    });

    initCellEditor();
    initPreviewClicks();
  }

  function setZoom(v) {
    state.zoom = clamp(v, 20, 200);
    $('zoomRange').value = state.zoom;
    $('zoomLabel').textContent = state.zoom + '%';
    renderPages();
  }
  function setUiMode(mode) {
    state.uiMode = mode;
    $('modeText').classList.toggle('active', mode === 'text');
    $('modePreview').classList.toggle('active', mode === 'preview');
    $('modeText').setAttribute('aria-selected', mode === 'text' ? 'true' : 'false');
    $('modePreview').setAttribute('aria-selected', mode === 'preview' ? 'true' : 'false');
    if (GZ.UI) GZ.UI.syncTabs();
    /* 只在回到文本模式时清除框选；预览模式必须保留勾选，
     * 否则先勾选「框选合并」再切到预览会丢失工具状态。 */
    if (mode === 'text') {
      state.selectTool = false;
      $('selectTool').checked = false;
      state.selection = null;
    }
    renderPages();
  }

  /* 导出前统一阻断溢出。用户明确确认后才应用首选方案并继续，杜绝静默裁切。 */
  async function guardExport(action) {
    var err = GZ.Export.checkOverflow(state.doc, state.layout);
    if (!err) return action({});
    var opts = err.suggestions || [];
    var preferred = opts.filter(function (o) { return o.id === 'shrink'; })[0] || opts[0];
    if (!preferred) {
      toast('内容超出纸张，且没有可用修复方案');
      return;
    }

    var box = document.createElement('div');
    var msg = document.createElement('p');
    msg.textContent = err.message;
    box.appendChild(msg);
    var list = document.createElement('ul');
    list.className = 'gz-modal-list';
    opts.forEach(function (o) {
      var li = document.createElement('li');
      li.textContent = o.label + '：' + o.detail;
      list.appendChild(li);
    });
    box.appendChild(list);
    var note = document.createElement('p');
    note.textContent = '确认后将应用「' + preferred.label + '」并继续导出。';
    box.appendChild(note);

    var ok = await GZ.UI.confirm({
      title: '导出前需要调整',
      body: box,
      confirmLabel: '应用并导出',
      cancelLabel: '取消'
    });
    if (!ok) return;
    replaceDoc(preferred.apply(state.doc));
    return action({});
  }

  /* ---------------- 预览交互 ---------------- */
  function initPreviewClicks() {
    $('pages').addEventListener('click', function (e) {
      var rect = e.target.closest ? e.target.closest('rect[data-r]') : null;
      if (!rect) return;
      var wrap = rect.closest('.page-wrap');
      if (!wrap) return;
      var pi = parseInt(wrap.dataset.page, 10);
      var r = parseInt(rect.getAttribute('data-r'), 10);
      var c = parseInt(rect.getAttribute('data-c'), 10);
      state.currentPage = pi;
      if (state.selectTool) {
        /* 普通左键不再改变选区，避免连点误选；只有 Ctrl / Cmd + 点击才算框选。 */
        if (!(e.ctrlKey || e.metaKey)) return;
        if (!state.selection || state.selection.page !== pi || state.selection.stage === 2) {
          state.selection = { page: pi, r1: r, c1: c, r2: r, c2: c, stage: 1 };
        } else {
          state.selection.r2 = r; state.selection.c2 = c; state.selection.stage = 2;
        }
        applyHighlight();
        syncSelectionBar();
        return;
      }
      if (state.uiMode !== 'preview') {
        toast('当前为文本模式；切换到预览模式可点击单元格编辑');
        return;
      }
      openCellEditor(pi, r, c, rect);
    });
    $('pages').addEventListener('scroll', function () { closeCellEditor(false); });
    $('pages').addEventListener('contextmenu', function (e) {
      if (!state.selectTool) return;
      var rect = e.target.closest ? e.target.closest('rect[data-r]') : null;
      if (rect) showCellContextMenu(e, rect);
    });
    document.addEventListener('click', hideCellContextMenu, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') hideCellContextMenu();
    });
    window.addEventListener('scroll', hideCellContextMenu, true);
    $('ctxMergeBtn').addEventListener('click', function () {
      hideCellContextMenu();
      $('mergeBtn').click();
    });
    $('ctxSplitBtn').addEventListener('click', function () {
      hideCellContextMenu();
      $('splitBtn').click();
    });
  }

  function applyHighlight() {
    Array.prototype.forEach.call(document.querySelectorAll('rect.cell-selected'), function (el) {
      el.classList.remove('cell-selected');
    });
    var s = state.selection;
    if (!s || !s.stage) return;
    var r1 = Math.min(s.r1, s.r2), r2 = Math.max(s.r1, s.r2);
    var c1 = Math.min(s.c1, s.c2), c2 = Math.max(s.c1, s.c2);
    var wrap = document.querySelector('.page-wrap[data-page="' + s.page + '"]');
    if (!wrap) return;
    Array.prototype.forEach.call(wrap.querySelectorAll('rect[data-r]'), function (rect) {
      var r = parseInt(rect.getAttribute('data-r'), 10);
      var c = parseInt(rect.getAttribute('data-c'), 10);
      if (r >= r1 && r <= r2 && c >= c1 && c <= c2) rect.classList.add('cell-selected');
    });
  }

  function openCellEditor(pi, r, c, rect) {
    closeCellEditor(false);
    var svg = rect.ownerSVGElement;
    if (!svg) return;
    var box = GZ.Render.cellBox(state.layout.geo, state.layout.pages[pi], r, c);
    var bounds = svg.getBoundingClientRect();
    var sx = bounds.width / state.layout.pages[pi].width;
    var ed = $('cellEditor');
    ed.hidden = false;
    ed.style.left = (bounds.left + box.x * sx) + 'px';
    ed.style.top = (bounds.top + box.y * sx) + 'px';
    ed.style.width = Math.max(26, box.w * sx) + 'px';
    ed.style.height = Math.max(22, box.h * sx) + 'px';
    var key = pi + ':' + r + ':' + c;
    var current = state.doc.overrides[key];
    if (current === undefined) current = state.layout.pages[pi].cells[r][c];
    var input = $('cellInput');
    input.value = current || '';
    input.style.fontSize = Math.max(11, Math.min(28, box.h * sx * 0.7)) + 'px';
    ed._key = key;
    input.focus();
    input.select();
  }
  function closeCellEditor(doSave) {
    var ed = $('cellEditor');
    if (!ed._key) return;
    var key = ed._key;
    ed._key = null;
    ed.hidden = true;
    if (doSave) {
      var v = $('cellInput').value;
      commit(function (d) { d.overrides[key] = v; });
    }
  }
  function initCellEditor() {
    $('cellInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); closeCellEditor(true); }
      else if (e.key === 'Escape') { e.preventDefault(); closeCellEditor(false); }
    });
    $('cellInput').addEventListener('blur', function () {
      setTimeout(function () { if ($('cellEditor')._key) closeCellEditor(true); }, 0);
    });
  }

  /* 本地字体通过 @font-face 加载；Canvas / SVG 需要在字体就绪后重绘，
   * 否则首次渲染会临时回退到系统字体。 */
  function loadLocalFont(family, redraw) {
    if (!document.fonts || !document.fonts.load || !family) return;
    document.fonts.load('16px "' + family + '"', '字').then(function () {
      if (redraw && state.doc && state.doc.text.fontFamily === family) renderPages();
    }).catch(function () {});
  }

  /* 应用外壳必须永远贴住视口：点击面板深处的开关时，浏览器会为了让控件聚焦可见
   * 连带滚动 html / body，整个工作区被顶出视口 → 界面变成一片底色空白。
   * CSS 已用 overflow: clip 阻断，这里再兜一层：不支持 clip 的旧浏览器上
   * 一旦检测到文档被滚动，立刻归零。只处理文档本身，不动面板内部滚动。 */
  function lockPageScroll() {
    function reset() {
      var doc = document.scrollingElement || document.documentElement;
      if (doc && (doc.scrollTop || doc.scrollLeft)) { doc.scrollTop = 0; doc.scrollLeft = 0; }
      if (document.body && (document.body.scrollTop || document.body.scrollLeft)) {
        document.body.scrollTop = 0;
        document.body.scrollLeft = 0;
      }
    }
    window.addEventListener('scroll', function (e) {
      var t = e.target;
      if (t === document || t === document.body || t === document.documentElement) reset();
    }, true);
    window.addEventListener('focusin', function () { setTimeout(reset, 0); }, true);
    reset();
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    lockPageScroll();
    state.doc = GZ.Store.load();
    if (!state.doc.overrides) state.doc.overrides = {};
    markSaved();
    initControls();
    recompute();
    syncControls();
    renderPages();
    renderStats();
    if (GZ.UI) GZ.UI.syncTabs();
    GZ.FONTS.forEach(function (f) { if (f.local) loadLocalFont(f.value, true); });
    setStatus('已就绪 · 本地自动保存');
  }

  /* 刷新 / 关闭标签页时，如有未导出 JSON 的修改则调用浏览器原生确认框 */
  window.addEventListener('beforeunload', function (e) {
    if (!isDirty()) return;
    e.preventDefault();
    e.returnValue = '';
    return '';
  });

  state.isDirty = isDirty;
  state.markSaved = markSaved;
  GZ.app = state;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
