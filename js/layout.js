/* 格纸工坊 - 统一排版引擎
 * 输出统一 layout 对象，供 SVG 预览、PDF / DOCX / PNG 导出共同使用。
 * 所有坐标单位均为毫米。
 */
(function () {
  'use strict';
  var GZ = (window.GZ = window.GZ || {});

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function grid2d(rows, cols, fn) {
    var a = [];
    for (var r = 0; r < rows; r++) {
      a[r] = [];
      for (var c = 0; c < cols; c++) a[r][c] = fn ? fn(r, c) : null;
    }
    return a;
  }

  function geometry(doc) {
    var p = doc.page, g = doc.grid;
    var rows = g.rows, cols = g.cols;
    var colW = [], rowH = [], xPos = [], yPos = [];
    var x = 0, y = 0, c, r;
    for (c = 0; c < cols; c++) {
      var cw = parseFloat(doc.colWidths[c]);
      colW[c] = isNaN(cw) || cw <= 0 ? g.cellW : cw;
      xPos[c] = x; x += colW[c];
    }
    for (r = 0; r < rows; r++) {
      var rh = parseFloat(doc.rowHeights[r]);
      rowH[r] = isNaN(rh) || rh <= 0 ? g.cellH : rh;
      yPos[r] = y; y += rowH[r];
    }
    var gridW = x, gridH = y;
    var contentW = p.width - p.marginLeft - p.marginRight;
    var contentH = p.height - p.marginTop - p.marginBottom;
    var ox = p.marginLeft + (doc.layout.centerGrid ? Math.max(0, (contentW - gridW) / 2) : 0);
    var oy = p.marginTop;
    return {
      rows: rows, cols: cols, colW: colW, rowH: rowH,
      xPos: xPos, yPos: yPos, gridW: gridW, gridH: gridH,
      ox: ox, oy: oy,
      pageW: p.width, pageH: p.height,
      contentW: contentW, contentH: contentH
    };
  }

  function makeOwner(doc, geo, pageIndex) {
    var owner = grid2d(geo.rows, geo.cols, null);
    (doc.merges || []).forEach(function (m) {
      if (typeof m.page === 'number' && m.page >= 0 && m.page !== pageIndex) return;
      var r1 = clamp(Math.round(m.r1), 0, geo.rows - 1);
      var c1 = clamp(Math.round(m.c1), 0, geo.cols - 1);
      var r2 = clamp(Math.round(m.r2), r1, geo.rows - 1);
      var c2 = clamp(Math.round(m.c2), c1, geo.cols - 1);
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
    function jumpRow(pos, extra) {
      pos.r += 1 + (extra || 0);
      pos.c = 0;
      while (pos.r >= rows) { pos.r -= rows; pos.p++; ensurePage(pos.p); }
    }
    function nextSlot(pos) {
      var guard = 0;
      while (guard++ < rows * cols * 4) {
        var m = pages[pos.p].owner[pos.r][pos.c];
        if (!m || m.root) return;
        advance(pos);
      }
    }
    function writeChar(pos, ch) {
      var guard = 0;
      while (guard++ < rows * cols * 8) {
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
      var pi = clamp(Math.floor(pl.page || 0), 0, 9999);
      ensurePage(pi);
      var r = clamp(Math.round(pl.row || 0), 0, rows - 1);
      var c = clamp(Math.round(pl.col || 0), 0, cols - 1);
      var text = String(pl.text == null ? '' : pl.text);
      var m = pages[pi].owner[r][c];
      if (m && m.root && (m.spanCols > 1 || m.spanRows > 1)) {
        pages[pi].cells[r][c] = text;
        pages[pi].reserved[r][c] = true;
        return;
      }
      var pos = { p: pi, r: r, c: c };
      nextSlot(pos);
      Array.from(text).forEach(function (ch) {
        if (ch === '\n') { jumpRow(pos, 0); nextSlot(pos); return; }
        writeChar(pos, ch);
        advance(pos);
        nextSlot(pos);
      });
    });

    /* 2) 预览模式逐格修改：占格且不被自动排版覆盖 */
    Object.keys(doc.overrides || {}).forEach(function (key) {
      var parts = key.split(':').map(Number);
      if (parts.length < 3 || parts.some(function (v) { return !isFinite(v); })) return;
      var pi = clamp(parts[0], 0, 9999);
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
          jumpRow(pos, doc.layout.paragraphSpacing || 0);
          nextSlot(pos);
        }
        Array.from(para).forEach(function (ch) {
          if (ch === '\t') ch = ' ';
          if (ch === ' ' && doc.text.spaceMode === 'gap') return;
          writeChar(pos, ch);
          advance(pos);
          nextSlot(pos);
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
        chars: Array.from(String(doc.content || '')).length,
        used: used,
        total: total,
        gridW: geo.gridW,
        gridH: geo.gridH,
        overflow: geo.gridW > geo.contentW + 0.01 || geo.gridH > geo.contentH + 0.01
      }
    };
  }

  GZ.Layout = { build: build, geometry: geometry, makeOwner: makeOwner };
})();
