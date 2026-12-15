/* 格纸工坊 - 统一排版引擎
 * 输出统一 layout 对象，供 SVG 预览、PDF / DOCX / PNG 导出共同使用。
 * 所有坐标单位均为毫米。
 */
(function () {
  'use strict';
  var GZ = (window.GZ = window.GZ || {});

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function round3(v) { return Math.round(v * 1000) / 1000; }
  /* 外部构造的 doc 可能绕过 normalizeDoc；这里再做一次整数 / 上限防御。 */
  function indexOrZero(v, max) {
    var n = Math.floor(Number(v));
    return isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
  }

  /* 自动纸张尺寸：宽 / 高 = 网格实际占用（含逐行、逐列覆盖与行间距）+ 页边距。
   * 结果回写 doc.page.width / height，保证预览、PDF MediaBox、DOCX pgSz
   * 与本地保存的 JSON 使用同一组数值；选择固定纸张后不再回写。 */
  function applyAutoPage(doc) {
    var p = doc.page, g = doc.grid;
    if (!p || p.size !== 'auto') return p;
    var c, r, w = 0, h = 0;
    var cols = Math.max(1, Math.round(g.cols)), rows = Math.max(1, Math.round(g.rows));
    for (c = 0; c < cols; c++) {
      var cw = parseFloat(doc.colWidths[c]);
      w += isNaN(cw) || cw <= 0 ? g.cellW : cw;
    }
    var gap = Math.max(0, parseFloat(g.rowGap) || 0);
    for (r = 0; r < rows; r++) {
      var rh = parseFloat(doc.rowHeights[r]);
      h += isNaN(rh) || rh <= 0 ? g.cellH : rh;
      if (r < rows - 1) h += gap;
    }
    /* Word/WPS 把每行、每列换算为 twips 时存在舍入误差；行列越多累计越大。
     * 留一个随行列数增长的小余量，避免末行被挤到空白第二页。 */
    var pad = Math.max(2, (rows + cols) * 0.04);
    p.width = round3(w + p.marginLeft + p.marginRight + pad);
    p.height = round3(h + p.marginTop + p.marginBottom + pad);
    return p;
  }

  /* 逐字符排版：优先按 Unicode grapheme cluster 分割。
   * emoji 序列（含 ZWJ / 肤色修饰符 / 变体选择符）和带组合音调的字符
   * 必须整体进入同一个格子，否则会显示成两个孤立的字形。 */
  var segmenter = null;
  var hasSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
  if (hasSegmenter) {
    try { segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); }
    catch (e) { hasSegmenter = false; }
  }

  function isCombining(cp) {
    return (cp >= 0x0300 && cp <= 0x036F) || (cp >= 0x1AB0 && cp <= 0x1AFF) ||
      (cp >= 0x1DC0 && cp <= 0x1DFF) || (cp >= 0x20D0 && cp <= 0x20FF) ||
      (cp >= 0xFE20 && cp <= 0xFE2F);
  }
  function isRegionalIndicator(cp) { return cp >= 0x1F1E6 && cp <= 0x1F1FF; }
  function isSkinTone(cp) { return cp >= 0x1F3FB && cp <= 0x1F3FF; }

  function segmentFallback(text) {
    var out = [], cur = '', curLen = 0;
    Array.from(text).forEach(function (ch) {
      var cp = ch.codePointAt(0);
      if (!cur) { cur = ch; curLen = 1; return; }
      var prevCp = Array.from(cur).pop().codePointAt(0);
      var join = isCombining(cp) || cp === 0xFE0E || cp === 0xFE0F || cp === 0x200D ||
        isSkinTone(cp) || prevCp === 0x200D ||
        (isRegionalIndicator(cp) && isRegionalIndicator(prevCp) && curLen % 2 === 1);
      if (join) { cur += ch; curLen++; }
      else { out.push(cur); cur = ch; curLen = 1; }
    });
    if (cur) out.push(cur);
    return out;
  }

  function segment(text) {
    var s = String(text == null ? '' : text);
    if (!segmenter) return segmentFallback(s);
    return Array.from(segmenter.segment(s), function (part) { return part.segment; });
  }

  /* 字数与自动排版一致：段落换行用于分行，不作为占格字符计数。
   * 统计单位仍是 grapheme cluster，emoji / 组合字符各算一个。 */
  function count(text) {
    return segment(text).filter(function (g) { return g !== '\n' && g !== '\r'; }).length;
  }

  GZ.Text = {
    segment: segment,
    segmentFallback: segmentFallback,
    count: count,
    isGraphemeAware: hasSegmenter
  };

  function grid2d(rows, cols, fn) {
    var a = [];
    for (var r = 0; r < rows; r++) {
      a[r] = [];
      for (var c = 0; c < cols; c++) a[r][c] = fn ? fn(r, c) : null;
    }
    return a;
  }

  function geometry(doc) {
    applyAutoPage(doc);
    var p = doc.page, g = doc.grid;
    var rows = g.rows, cols = g.cols;
    var colW = [], rowH = [], xPos = [], yPos = [];
    var x = 0, y = 0, c, r;
    for (c = 0; c < cols; c++) {
      var cw = parseFloat(doc.colWidths[c]);
      colW[c] = isNaN(cw) || cw <= 0 ? g.cellW : cw;
      xPos[c] = x; x += colW[c];
    }
    var gap = Math.max(0, parseFloat(g.rowGap) || 0);
    for (r = 0; r < rows; r++) {
      var rh = parseFloat(doc.rowHeights[r]);
      rowH[r] = isNaN(rh) || rh <= 0 ? g.cellH : rh;
      yPos[r] = y; y += rowH[r];
      if (r < rows - 1) y += gap;
    }
    var gridW = x, gridH = y;
    var contentW = p.width - p.marginLeft - p.marginRight;
    var contentH = p.height - p.marginTop - p.marginBottom;
    /* 外框必须落在页边距内，避免越出可打印区域。 */
    var frame = Math.min(Math.max(0, parseFloat(g.framePadding) || 0),
      p.marginLeft, p.marginRight, p.marginTop, p.marginBottom);
    var ox = p.marginLeft + (doc.layout.centerGrid ? Math.max(0, (contentW - gridW) / 2) : 0);
    var oy = p.marginTop;
    var overflowW = Math.max(0, gridW - contentW);
    var overflowH = Math.max(0, gridH - contentH);
    var overflowX = overflowW > 0.01;
    var overflowY = overflowH > 0.01;
    return {
      rows: rows, cols: cols, colW: colW, rowH: rowH, rowGap: gap, frame: frame,
      xPos: xPos, yPos: yPos, gridW: gridW, gridH: gridH,
      ox: ox, oy: oy,
      pageW: p.width, pageH: p.height,
      contentW: contentW, contentH: contentH,
      overflowW: overflowW, overflowH: overflowH,
      overflowX: overflowX, overflowY: overflowY,
      overflow: overflowX || overflowY
    };
  }

  /* 按指定比例缩放单元格尺寸（含逐行 / 逐列覆盖值），返回新的 doc。 */
  function scaledDoc(doc, scale) {
    var next = GZ.clone(doc);
    next.grid.cellW = round3(Math.max(2, next.grid.cellW * scale));
    next.grid.cellH = round3(Math.max(2, next.grid.cellH * scale));
    Object.keys(next.colWidths).forEach(function (k) {
      next.colWidths[k] = round3(Math.max(2, parseFloat(next.colWidths[k]) * scale));
    });
    Object.keys(next.rowHeights).forEach(function (k) {
      next.rowHeights[k] = round3(Math.max(2, parseFloat(next.rowHeights[k]) * scale));
    });
    next.grid.rowGap = round3((next.grid.rowGap || 0) * scale);
    next.grid.framePadding = round3((next.grid.framePadding || 0) * scale);
    return next;
  }

  /** 给出可落地的适配方案；每项返回新的 doc，不修改入参。 */
  function suggestFit(doc, layout) {
    var geo = (layout && layout.geo) || geometry(doc);
    var out = [];
    if (!geo.overflow) return out;
    var p = doc.page;
    var scale = Math.min(geo.contentW / geo.gridW, geo.contentH / geo.gridH);
    if (scale < 1 && geo.gridW * scale >= geo.cols * 2 && geo.gridH * scale >= geo.rows * 2) {
      out.push({
        id: 'shrink', label: '等比缩小单元格',
        detail: '缩放至 ' + (scale * 100).toFixed(1) + '%（格宽 ' +
          round3(doc.grid.cellW * scale) + ' mm，格高 ' + round3(doc.grid.cellH * scale) + ' mm）',
        apply: function (d) { return scaledDoc(d, scale); }
      });
    }
    var avgW = geo.gridW / geo.cols;
    var totalRowH = geo.rowH.reduce(function (a, b) { return a + b; }, 0);
    var avgH = totalRowH / geo.rows;
    var gap = geo.rowGap || 0;
    var rowsFit = Math.max(1, Math.floor((geo.contentH + gap) / (avgH + gap)));
    var colsFit = Math.max(1, Math.floor(geo.contentW / avgW));
    if (rowsFit < geo.rows || colsFit < geo.cols) {
      out.push({
        id: 'rowsCols', label: '调整行列数',
        detail: '建议 ' + rowsFit + ' 行 × ' + colsFit + ' 列（超出内容会自动续页，不裁切）',
        rows: rowsFit, cols: colsFit,
        apply: function (d) {
          var next = GZ.clone(d);
          next.grid.rows = rowsFit; next.grid.cols = colsFit;
          return next;
        }
      });
    }
    var needW = Math.ceil(geo.overflowW / 2), needH = Math.ceil(geo.overflowH / 2);
    var ml = Math.max(2, p.marginLeft - (geo.overflowX ? needW : 0));
    var mr = Math.max(2, p.marginRight - (geo.overflowX ? needW : 0));
    var mt = Math.max(2, p.marginTop - (geo.overflowY ? needH : 0));
    var mb = Math.max(2, p.marginBottom - (geo.overflowY ? needH : 0));
    if (ml !== p.marginLeft || mr !== p.marginRight || mt !== p.marginTop || mb !== p.marginBottom) {
      out.push({
        id: 'margins', label: '缩小页边距',
        detail: '页边距调整为 上' + mt + ' / 下' + mb + ' / 左' + ml + ' / 右' + mr + ' mm',
        apply: function (d) {
          var next = GZ.clone(d);
          next.page.marginTop = mt; next.page.marginBottom = mb;
          next.page.marginLeft = ml; next.page.marginRight = mr;
          return next;
        }
      });
    }
    if (p.width !== p.height) {
      out.push({
        id: 'orientation', label: '切换纸张方向',
        detail: '改为' + (p.orientation === 'landscape' ? '纵向' : '横向') + '后可用区域 ' +
          Math.round(p.height - p.marginLeft - p.marginRight) + ' × ' +
          Math.round(p.width - p.marginTop - p.marginBottom) + ' mm',
        apply: function (d) {
          var next = GZ.clone(d);
          var w = next.page.width;
          next.page.width = next.page.height; next.page.height = w;
          next.page.orientation = next.page.orientation === 'landscape' ? 'portrait' : 'landscape';
          next.page.size = 'custom';
          return next;
        }
      });
    }
    return out;
  }

  function makeOwner(doc, geo, pageIndex) {
    var owner = grid2d(geo.rows, geo.cols, null);
    (doc.merges || []).forEach(function (m) {
      if (typeof m.page === 'number' && m.page >= 0 && m.page !== pageIndex) return;
      var r1 = clamp(Math.round(m.r1), 0, geo.rows - 1);
      var c1 = clamp(Math.round(m.c1), 0, geo.cols - 1);
      var r2 = clamp(Math.round(m.r2), r1, geo.rows - 1);
      var c2 = clamp(Math.round(m.c2), c1, geo.cols - 1);
      /* 重叠合并会让同一格归属两个矩形，DOCX 一行写出的列数会超过 tblGrid
       * 导致表格错位；后到的合并若与已占用的格子相交，整体跳过。 */
      for (var vr = r1; vr <= r2; vr++) {
        for (var vc = c1; vc <= c2; vc++) {
          if (owner[vr][vc]) return;
        }
      }
      for (var r = r1; r <= r2; r++) {
        for (var c = c1; c <= c2; c++) {
          owner[r][c] = {
            r1: r1, c1: c1, r2: r2, c2: c2,
            root: (r === r1 && c === c1),
            spanCols: c2 - c1 + 1,
            spanRows: r2 - r1 + 1,
            page: pageIndex
          };
        }
      }
    });
    return owner;
  }

  function build(doc) {
    var geo = geometry(doc);
    var rows = geo.rows, cols = geo.cols;
    var pages = [];

    function newPage(i) {
      return {
        index: i,
        width: geo.pageW,
        height: geo.pageH,
        cells: grid2d(rows, cols, ''),
        reserved: grid2d(rows, cols, false),
        owner: makeOwner(doc, geo, i)
      };
    }
    function ensurePage(i) {
      while (pages.length <= i) pages.push(newPage(pages.length));
      return pages[i];
    }
    function advance(pos) {
      pos.c++;
      if (pos.c >= cols) { pos.c = 0; pos.r++; }
      if (pos.r >= rows) { pos.r = 0; pos.p++; ensurePage(pos.p); }
    }
    /* 换行（段落结束 / 手动回车）。pos.lineFull 表示上一次写入恰好占满最后一列：
     * 此时 advance() 已经把光标换到下一行行首，若再无条件 +1 行就会多出一条空行。
     * 只有当光标仍停在本行中间时，才需要真正下移一行；extra 是额外段间距。 */
    function lineBreak(pos, extra) {
      var gapRows = Math.max(0, Math.round(extra || 0));
      if (!pos.lineFull) pos.r += 1;
      pos.lineFull = false;
      pos.r += gapRows;
      pos.c = 0;
      while (pos.r >= rows) { pos.r -= rows; pos.p++; ensurePage(pos.p); }
    }
    /* reserved / 合并格可能覆盖很多页；逐步新建页后上限按当前页数放宽，
     * 避免尾部字符因固定的 8 页上限被静默丢弃。 */
    function slotLimit() { return rows * cols * (pages.length + 2); }
    function nextSlot(pos) {
      var guard = 0, limit = slotLimit();
      while (guard++ < limit) {
        var m = pages[pos.p].owner[pos.r][pos.c];
        if (!m || m.root) return;
        advance(pos);
      }
    }
    function writeChar(pos, ch) {
      var guard = 0, limit = slotLimit();
      while (guard++ < limit) {
        var pg = pages[pos.p];
        var m = pg.owner[pos.r][pos.c];
        if (pg.reserved[pos.r][pos.c] || (m && !m.root)) { advance(pos); continue; }
        pg.cells[pos.r][pos.c] = ch;
        pg.reserved[pos.r][pos.c] = true;
        return;
      }
    }

    ensurePage(0);

    /* 1) 手动放置的标题 / 署名 / 日期：优先占位 */
    (doc.placements || []).forEach(function (pl) {
      var pi = indexOrZero(pl.page, 200);
      ensurePage(pi);
      var r = indexOrZero(pl.row, rows - 1);
      var c = indexOrZero(pl.col, cols - 1);
      var text = String(pl.text == null ? '' : pl.text);
      var m = pages[pi].owner[r][c];
      if (m && m.root && (m.spanCols > 1 || m.spanRows > 1)) {
        pages[pi].cells[r][c] = text;
        pages[pi].reserved[r][c] = true;
        return;
      }
      var pos = { p: pi, r: r, c: c };
      nextSlot(pos);
      GZ.Text.segment(text).forEach(function (ch) {
        if (ch === '\n') { lineBreak(pos, 0); nextSlot(pos); return; }
        var lp = pos.p, lr = pos.r;
        writeChar(pos, ch);
        advance(pos);
        nextSlot(pos);
        /* 光标已换到新行（含 nextSlot 跳过合并格导致的换行）才算本行已写满 */
        pos.lineFull = (pos.p !== lp || pos.r !== lr);
      });
    });

    /* 2) 预览模式逐格修改：占格且不被自动排版覆盖 */
    Object.keys(doc.overrides || {}).forEach(function (key) {
      var parts = key.split(':').map(Number);
      if (parts.length < 3 || parts.some(function (v) { return !isFinite(v); })) return;
      /* 与 placements 同一页码上限，防止畸形 key 创建上万页拖垮渲染 */
      var pi = indexOrZero(parts[0], 200);
      ensurePage(pi);
      var r = clamp(parts[1], 0, rows - 1);
      var c = clamp(parts[2], 0, cols - 1);
      var m = pages[pi].owner[r][c];
      if (m && !m.root) return;
      pages[pi].cells[r][c] = String(doc.overrides[key]);
      pages[pi].reserved[r][c] = true;
    });

    /* 3) 自动排版：逐字符入格，段落 / 空行独立处理 */
    if (doc.layout.mode === 'auto') {
      var paras = String(doc.content == null ? '' : doc.content)
        .replace(/\r\n?/g, '\n').split('\n');
      if (!doc.layout.preserveBlankLines) {
        paras = paras.filter(function (s) { return s !== ''; });
      }
      var pos = { p: 0, r: 0, c: 0 };
      nextSlot(pos);
      paras.forEach(function (para, idx) {
        if (idx > 0) {
          lineBreak(pos, doc.layout.paragraphSpacing || 0);
          nextSlot(pos);
        }
        GZ.Text.segment(para).forEach(function (ch) {
          if (ch === '\t') ch = ' ';
          if (ch === ' ' && doc.text.spaceMode === 'gap') return;
          /* 写入前记下所在行；advance + nextSlot 之后若行号变了，
           * 说明本行已满（包括行尾合并格把光标推到下一行的情况），
           * 记录给下一段的 lineBreak 判断，避免多跳一行。 */
          var lp = pos.p, lr = pos.r;
          writeChar(pos, ch);
          advance(pos);
          nextSlot(pos);
          pos.lineFull = (pos.p !== lp || pos.r !== lr);
        });
      });
    }

    var used = 0, total = 0;
    pages.forEach(function (pg) {
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          total++;
          var m = pg.owner[r][c];
          if (pg.cells[r][c] && (!m || m.root)) used++;
        }
      }
    });

    return {
      doc: doc,
      geo: geo,
      pages: pages,
      stats: {
        pages: pages.length,
        chars: GZ.Text.count(String(doc.content || '')),
        used: used,
        total: total,
        gridW: geo.gridW,
        gridH: geo.gridH,
        contentW: geo.contentW,
        contentH: geo.contentH,
        overflowW: geo.overflowW,
        overflowH: geo.overflowH,
        overflowX: geo.overflowX,
        overflowY: geo.overflowY,
        overflow: geo.overflow
      }
    };
  }

  GZ.Layout = {
    build: build, geometry: geometry, makeOwner: makeOwner,
    suggestFit: suggestFit, scaledDoc: scaledDoc, applyAutoPage: applyAutoPage
  };
})();
