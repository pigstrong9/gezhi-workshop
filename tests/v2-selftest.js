/* V2 自检：溢出、自动适配、Word 质量、矢量网格 PDF、grapheme 分格与离线静态检查 */
(function () {
  'use strict';
  var GZ = window.GZ;
  var fs = typeof require === 'function' ? require('fs') : null;
  var path = typeof require === 'function' ? require('path') : null;
  var results = [];
  function check(name, cond, detail) {
    results.push({ name: name, ok: !!cond, detail: detail || '' });
  }
  function decode(bytes) { return new TextDecoder('utf-8').decode(bytes); }
  function unzipEntry(bytes, wanted) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var off = 0;
    while (off + 30 <= bytes.length && dv.getUint32(off, true) === 0x04034b50) {
      var n = dv.getUint16(off + 26, true), e = dv.getUint16(off + 28, true);
      var size = dv.getUint32(off + 18, true);
      var name = decode(bytes.slice(off + 30, off + 30 + n));
      var start = off + 30 + n + e;
      if (name === wanted) return decode(bytes.slice(start, start + size));
      off = start + size;
    }
    return '';
  }
  function finish() {
    var pass = results.filter(function (r) { return r.ok; }).length;
    var lines = results.map(function (r) {
      return (r.ok ? '[PASS] ' : '[FAIL] ') + r.name + (r.detail ? '  → ' + r.detail : '');
    });
    lines.unshift('V2 通过 ' + pass + ' / ' + results.length + '\n');
    var el = document.getElementById('out2');
    if (el) el.textContent = lines.join('\n');
  }

  try {
    /* ---- 横向 / 纵向溢出 ---- */
    var dx = GZ.newDoc('blank');
    dx.page.size = 'A5'; dx.page.width = 148; dx.page.height = 210;
    dx.grid.rows = 15; dx.grid.cols = 15; dx.grid.cellW = 10; dx.grid.cellH = 10;
    var Lx = GZ.Layout.build(dx);
    check('V2 横向超纸张标记', Lx.stats.overflowX && !Lx.stats.overflowY,
      '超出=' + Lx.stats.overflowW.toFixed(1) + 'mm, contentW=' + Lx.stats.contentW);
    check('V2 横向超出量正确', Math.abs(Lx.stats.overflowW - 22) < 0.01,
      String(Lx.stats.overflowW));

    var dy = GZ.clone(dx);
    dy.grid.rows = 20; dy.grid.cols = 10;
    var Ly = GZ.Layout.build(dy);
    check('V2 纵向超纸张标记', Ly.stats.overflowY && !Ly.stats.overflowX,
      '超出=' + Ly.stats.overflowH.toFixed(1) + 'mm');

    /* ---- 自动缩小 / 行列建议 ---- */
    var opts = GZ.Layout.suggestFit(dx, Lx);
    var shrink = opts.filter(function (o) { return o.id === 'shrink'; })[0];
    var rc = opts.filter(function (o) { return o.id === 'rowsCols'; })[0];
    check('V2 提供缩小与行列建议', !!shrink && !!rc,
      opts.map(function (o) { return o.id; }).join(','));
    if (shrink) {
      var fixed = shrink.apply(dx);
      var Lf = GZ.Layout.build(fixed);
      check('V2 自动缩小后不溢出', !Lf.stats.overflow,
        fixed.grid.cols + '×' + fixed.grid.cellW + 'mm → gridW=' + Lf.stats.gridW.toFixed(1));
      check('V2 自动缩小不修改原文档', dx.grid.cellW === 10 && dx.grid.cellH === 10);
    }
    if (rc) {
      var resized = rc.apply(dx);
      var Lr = GZ.Layout.build(resized);
      check('V2 行列建议后不溢出', !Lr.stats.overflow,
        resized.grid.rows + '行 × ' + resized.grid.cols + '列');
    }

    /* ---- 导出前阻断，不允许静默裁切 ---- */
    var err = GZ.Export.checkOverflow(dx, Lx);
    check('V2 溢出导出被阻断', !!err && err.name === 'OverflowError', err && err.message);
    var threw = false;
    try { GZ.Export.buildDOCX(dx, Lx); } catch (e) { threw = e.name === 'OverflowError'; }
    check('V2 DOCX 构建拒绝溢出', threw);
    var forced = GZ.Export.buildDOCX(dx, Lx, { allowOverflow: true });
    check('V2 显式允许后才导出', forced && forced[0] === 0x50);

    /* ---- Word：内边距、字体、行高、页面 ---- */
    var dw = GZ.newDoc('note');
    var Lw = GZ.Layout.build(dw);
    var wx = decode(GZ.Export.buildDOCX(dw, Lw));
    check('Word 单元格内边距归零',
      wx.indexOf('<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/>' +
        '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar>') >= 0);
    check('Word 表格间距归零', wx.indexOf('<w:tblCellSpacing w:w="0" w:type="dxa"/>') >= 0);
    check('Word 固定列宽布局', wx.indexOf('<w:tblLayout w:type="fixed"/>') >= 0);
    check('Word 垂直对齐', wx.indexOf('<w:vAlign w:val="center"/>') >= 0);
    check('Word 取消文档网格吸附', wx.indexOf('<w:snapToGrid w:val="0"/>') >= 0);
    check('Word 段落零缩进', wx.indexOf('<w:ind w:left="0" w:right="0" w:firstLine="0"/>') >= 0);
    check('Word 字体表部件', decode(GZ.Export.buildDOCX(dw, Lw)).indexOf('fontTable') >= 0 ||
      unzipEntry(GZ.Export.buildDOCX(dw, Lw), '[Content_Types].xml').indexOf('fontTable.xml') >= 0);
    check('Word 页面边距', wx.indexOf('<w:pgMar w:top="567"') >= 0,
      '10mm=567twips');

    var dc = GZ.clone(dw);
    dc.text.fontFamily = '华文楷体';
    var wc = decode(GZ.Export.buildDOCX(dc, GZ.Layout.build(dc)));
    check('Word 自定义字体映射到 OOXML', wc.indexOf('w:ascii="华文楷体"') >= 0 &&
      wc.indexOf('w:eastAsia="华文楷体"') >= 0);
    check('Word fontTable 含自定义字体',
      unzipEntry(GZ.Export.buildDOCX(dc, GZ.Layout.build(dc)), 'word/fontTable.xml')
        .indexOf('华文楷体') >= 0);

    var db = GZ.clone(dw);
    db.text.fontSize = 36; db.text.autoFit = false; db.grid.cellH = 8;
    var wb = decode(GZ.Export.buildDOCX(db, GZ.Layout.build(db)));
    check('Word 字号超行高时放宽行高', wb.indexOf('w:hRule="atLeast"') >= 0);

    var da = GZ.clone(dw);
    da.grid.cellW = 4; da.grid.cellH = 5; da.text.autoFit = true;
    da.overrides = { '0:0:0': '这是一段很长的文字用来强制自动缩小' };
    var wa = decode(GZ.Export.buildDOCX(da, GZ.Layout.build(da)));
    var sizes = (wa.match(/<w:sz w:val="(\d+)"/g) || []).map(function (s) {
      return parseInt(s.match(/\d+/)[0], 10);
    });
    check('Word 自动缩小字号与预览一致', sizes.length > 0 && sizes[0] < 22,
      '首个有字单元格 half-point=' + sizes[0]);

    /* ---- Word：跨行跨列合并结构 ---- */
    var dm = GZ.newDoc('blank');
    dm.grid.rows = 6; dm.grid.cols = 6; dm.grid.cellW = 8; dm.grid.cellH = 8;
    dm.merges = [
      { page: 0, r1: 0, c1: 0, r2: 0, c2: 2 },
      { page: 0, r1: 2, c1: 3, r2: 4, c2: 3 },
      { page: 0, r1: 1, c1: 4, r2: 2, c2: 5 }
    ];
    var dmx = decode(GZ.Export.buildDOCX(dm, GZ.Layout.build(dm)));
    check('Word 跨列合并 gridSpan', dmx.indexOf('<w:gridSpan w:val="3"/>') >= 0 &&
      dmx.indexOf('<w:gridSpan w:val="2"/>') >= 0);
    check('Word 跨行合并 restart/continue',
      (dmx.match(/<w:vMerge w:val="restart"\/>/g) || []).length === 2 &&
      (dmx.match(/<w:vMerge\/>/g) || []).length === 6,
      'restart=' + (dmx.match(/<w:vMerge w:val="restart"\/>/g) || []).length +
      ', continue=' + (dmx.match(/<w:vMerge\/>/g) || []).length);
    check('Word 合并后单元格数', (dmx.match(/<w:tc>/g) || []).length === 61,
      String((dmx.match(/<w:tc>/g) || []).length));
    check('Word 行不跨页拆分', dmx.indexOf('<w:cantSplit/>') >= 0);

    /* ---- Word：多页 ---- */
    var dp = GZ.newDoc('blank');
    dp.grid.rows = 5; dp.grid.cols = 5;
    dp.content = new Array(61).join('文');
    var Lp = GZ.Layout.build(dp);
    var wpx = decode(GZ.Export.buildDOCX(dp, Lp));
    check('Word 多页表格数量', (wpx.match(/<w:tbl>/g) || []).length === Lp.pages.length,
      'tables=' + (wpx.match(/<w:tbl>/g) || []).length + ', pages=' + Lp.pages.length);
    check('Word 多页分页符', (wpx.match(/<w:br w:type="page"\/>/g) || []).length === Lp.pages.length - 1);

    /* ---- PDF：矢量网格 / 多页 / 自定义尺寸 ---- */
    var jpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9]);
    var p1 = GZ.Export.buildPDF([{
      jpeg: jpeg, wpx: 10, hpx: 10, wpt: 400, hpt: 600,
      paths: [{ x: 10, y: 20, w: 30, h: 40, color: '#9099A3', sw: 0.25, dash: false }]
    }]);
    var ptxt = new TextDecoder('latin1').decode(p1);
    check('PDF 矢量网格绘图指令', ptxt.indexOf(' re S') >= 0 && ptxt.indexOf(' RG') >= 0 &&
      ptxt.indexOf('2.8346 0 0 -2.8346 0 600.00 cm') >= 0);
    check('PDF 位图文字层仍存在', ptxt.indexOf('/Im0 Do') >= 0 && ptxt.indexOf('/DCTDecode') >= 0);
    var p0 = GZ.Export.buildPDF([{ jpeg: jpeg, wpx: 10, hpx: 10, wpt: 595.28, hpt: 841.89 }]);
    check('PDF 位图模式不产生矢量路径',
      new TextDecoder('latin1').decode(p0).indexOf(' re S') < 0);
    var pm = GZ.Export.buildPDF([
      { jpeg: jpeg, wpx: 10, hpx: 10, wpt: 400, hpt: 600, paths: [] },
      { jpeg: jpeg, wpx: 10, hpx: 10, wpt: 400, hpt: 600, paths: [] }
    ]);
    var pmt = new TextDecoder('latin1').decode(pm);
    check('PDF 多页与自定义尺寸', pmt.indexOf('/Count 2') >= 0 &&
      pmt.indexOf('/MediaBox [0 0 400.00 600.00]') >= 0);

    /* ---- grapheme cluster 分格 ---- */
    var family = '👨‍👩‍👧‍👦', combining = 'e\u0301', flag = '🇨🇳';
    var du = GZ.newDoc('blank');
    du.grid.rows = 3; du.grid.cols = 20; du.grid.cellW = 8; du.grid.cellH = 8;
    du.content = family + combining + flag + '，A1';
    var Lu = GZ.Layout.build(du);
    var row0 = Lu.pages[0].cells[0];
    check('Emoji ZWJ 序列同格', row0.indexOf(family) >= 0, row0.join('|'));
    check('组合字符同格', row0.indexOf(combining) >= 0);
    check('国旗 emoji 同格', row0.indexOf(flag) >= 0);
    check('中文标点与英文数字规则不变',
      row0.filter(function (x) { return x === '，' || x === 'A' || x === '1'; }).length === 3);
    var fb = GZ.Text.segmentFallback(family + combining + flag);
    check('Intl.Segmenter 缺失时的回退',
      fb.length === 3 && fb[0] === family && fb[1] === combining && fb[2] === flag,
      JSON.stringify(fb));
    check('Node 环境使用 Intl.Segmenter', GZ.Text.isGraphemeAware);

    /* ---- 行间距（每行独立、行间留白） ---- */
    var dg = GZ.newDoc('blank');
    dg.grid.rows = 3; dg.grid.cols = 2;
    dg.grid.cellW = 10; dg.grid.cellH = 10; dg.grid.rowGap = 2;
    var Lg = GZ.Layout.build(dg);
    check('行间距计入网格高度', Math.abs(Lg.stats.gridH - 34) < 0.01 &&
      Math.abs(Lg.geo.yPos[1] - 12) < 0.01,
      'gridH=' + Lg.stats.gridH + ', y1=' + Lg.geo.yPos[1]);
    var rectsG = GZ.Render.primitives(Lg, 0).filter(function (p) { return p.t === 'rect'; });
    check('行间不画竖线', rectsG.length === 6 &&
      Math.abs(rectsG[2].y - rectsG[0].y - 12) < 0.01,
      'rects=' + rectsG.length + ', 行距=' + (rectsG[2].y - rectsG[0].y));
    check('行间空白不选中格子', GZ.Render.cellAtPoint(Lg, 0, Lg.geo.ox + 1, Lg.geo.oy + 11) === null &&
      !!GZ.Render.cellAtPoint(Lg, 0, Lg.geo.ox + 1, Lg.geo.oy + 5));
    var dgm = GZ.clone(dg);
    dgm.merges = [{ page: 0, r1: 0, c1: 0, r2: 2, c2: 0 }];
    var Lgm = GZ.Layout.build(dgm);
    check('跨行合并包含行间距',
      Math.abs(GZ.Render.cellBox(Lgm.geo, Lgm.pages[0], 0, 0).h - 34) < 0.01,
      'merged h=' + GZ.Render.cellBox(Lgm.geo, Lgm.pages[0], 0, 0).h);
    var xg = decode(GZ.Export.buildDOCX(dg, Lg));
    check('Word 插入无边框间隔行', (xg.match(/<w:tr>/g) || []).length === 5 &&
      xg.indexOf('<w:top w:val="nil"/>') >= 0 &&
      xg.indexOf('<w:trHeight w:val="113" w:hRule="exact"/>') >= 0,
      'tr=' + (xg.match(/<w:tr>/g) || []).length);
    var xgm = decode(GZ.Export.buildDOCX(dgm, Lgm));
    check('Word 跨行合并在间隔行延续',
      (xgm.match(/<w:vMerge\/>/g) || []).length === 4,
      'continue=' + (xgm.match(/<w:vMerge\/>/g) || []).length);

    /* ---- V3/V4：默认 13×14、自动纸张、内置方正楷体简体 ---- */
    var dDef = GZ.newDoc('blank');
    check('默认网格 14 列 13 行、行间距 2mm',
      dDef.grid.cols === 14 && dDef.grid.rows === 13 && dDef.grid.rowGap === 2,
      dDef.grid.cols + '×' + dDef.grid.rows + ' gap=' + dDef.grid.rowGap);
    check('默认四边边距 10mm',
      dDef.page.marginTop === 10 && dDef.page.marginRight === 10 &&
      dDef.page.marginBottom === 10 && dDef.page.marginLeft === 10);
    check('默认纸张为自动档位', dDef.page.size === 'auto', dDef.page.size);
    check('旧版本地存档自动套用新默认',
      (function () {
        var old = {
          version: '1.0.0',
          page: { size: 'A4', marginTop: 18, marginRight: 18, marginBottom: 18, marginLeft: 18 },
          grid: { rows: 14, cols: 13, rowGap: 0 },
          text: { fontFamily: 'SimSun' }
        };
        var n = GZ.normalizeDoc(old);
        return n.grid.rows === 13 && n.grid.cols === 14 && n.grid.rowGap === 2 &&
          n.page.marginTop === 10 && n.page.size === 'auto' &&
          n.text.fontFamily === '方正楷体简体';
      })());
    check('默认字体为方正楷体简体', dDef.text.fontFamily === '方正楷体简体',
      dDef.text.fontFamily);
    check('已移除方正教材规范楷体选项',
      !GZ.FONTS.some(function (f) { return f.value === '方正教材规范楷体'; }));
    check('旧存档中的已移除字体映射到内置字体',
      GZ.normalizeDoc({ version: '1.1.0', text: { fontFamily: '方正教材规范楷体' } })
        .text.fontFamily === '方正楷体简体');

    check('字体表含内置方正楷体简体',
      GZ.FONTS.some(function (f) {
        return f.value === '方正楷体简体' && f.docx === '方正楷体简体' && f.local;
      }));
    var dLocal = GZ.clone(dDef);
    dLocal.text.fontFamily = '方正楷体简体';
    dLocal.content = '楷';
    var xl = decode(GZ.Export.buildDOCX(dLocal, GZ.Layout.build(dLocal)));
    check('方正楷体简体写入 OOXML',
      xl.indexOf('w:eastAsia="方正楷体简体"') >= 0 &&
      unzipEntry(GZ.Export.buildDOCX(dLocal, GZ.Layout.build(dLocal)), 'word/fontTable.xml')
        .indexOf('方正楷体简体') >= 0);

    var dAuto = GZ.newDoc('blank');
    dAuto.grid.rows = 3; dAuto.grid.cols = 4;
    dAuto.grid.cellW = 10; dAuto.grid.cellH = 10; dAuto.grid.rowGap = 2;
    var LA = GZ.Layout.build(dAuto);
    check('自动纸张宽 = 网格宽 + 左右边距 + 舍入余量',
      Math.abs(dAuto.page.width - 62) < 0.01, 'page.width=' + dAuto.page.width);
    check('自动纸张高 = 网格高 + 行间距 + 上下边距 + 舍入余量',
      Math.abs(dAuto.page.height - 56) < 0.01, 'page.height=' + dAuto.page.height);
    check('自动纸张下网格不溢出', !LA.stats.overflow &&
      LA.pages[0].width === dAuto.page.width && LA.pages[0].height === dAuto.page.height);
    var xa = decode(GZ.Export.buildDOCX(dAuto, LA));
    var tw = Math.round(dAuto.page.width / 25.4 * 1440);
    var th = Math.round(dAuto.page.height / 25.4 * 1440);
    check('自动纸张写入 Word pgSz',
      xa.indexOf('<w:pgSz w:w="' + tw + '" w:h="' + th + '"') >= 0, tw + '×' + th);
    dAuto.grid.cols = 6;
    var LA2 = GZ.Layout.build(dAuto);
    check('自动纸张随列数实时变化',
      Math.abs(dAuto.page.width - 82) < 0.01 && LA2.pages[0].width === dAuto.page.width,
      'page.width=' + dAuto.page.width);
    dAuto.page.size = 'A4'; dAuto.page.width = 210; dAuto.page.height = 297;
    GZ.Layout.build(dAuto);
    check('切换固定纸张后不再回写',
      dAuto.page.width === 210 && dAuto.page.height === 297,
      dAuto.page.width + '×' + dAuto.page.height);

    /* ---- V7：graphemes 在自动排版 / 指定位置 / 统计中一致 ---- */
    var graphemes = [
      { name: '家庭 Emoji', text: '👨‍👩‍👧‍👦', n: 1 },
      { name: '肤色 Emoji', text: '👍🏽', n: 1 },
      { name: 'ZWJ Emoji', text: '👩‍💻', n: 1 },
      { name: '国旗 Emoji', text: '🇨🇳', n: 1 },
      { name: '组合字符', text: 'e\u0301', n: 1 },
      { name: '中文标点', text: '，。！？', n: 4 }
    ];
    check('grapheme 主实现与降级实现一致', graphemes.every(function (s) {
      var a = GZ.Text.segment(s.text), b = GZ.Text.segmentFallback(s.text);
      return a.length === s.n && b.length === s.n && a.join('') === b.join('');
    }), graphemes.map(function (s) {
      return s.name + ':' + GZ.Text.segment(s.text).length + '/' +
        GZ.Text.segmentFallback(s.text).length;
    }).join(' '));

    check('自动排版每个感知字符占一格', graphemes.every(function (s) {
      var d = GZ.newDoc('blank');
      d.content = s.text;
      var L = GZ.Layout.build(d), cells = L.pages[0].cells[0];
      var filled = cells.filter(function (x) { return !!x; });
      return filled.length === s.n && GZ.Text.segment(s.text).every(function (g, i) {
        return filled[i] === g;
      });
    }));

    check('指定位置文字使用同一分割规则', graphemes.every(function (s) {
      var d = GZ.newDoc('blank');
      d.content = '';
      d.placements = [{ page: 0, row: 0, col: 0, text: s.text }];
      var cells = GZ.Layout.build(d).pages[0].cells[0];
      var filled = cells.filter(function (x) { return !!x; });
      return filled.length === s.n && GZ.Text.segment(s.text).every(function (g, i) {
        return filled[i] === g;
      });
    }));

    check('字数统计与 grapheme 一致',
      GZ.Text.count('👨‍👩‍👧‍👦👍🏽🇨🇳e\u0301，A\n\n下一段') === 9 &&
      GZ.Text.count('\n\n') === 0,
      String(GZ.Text.count('👨‍👩‍👧‍👦👍🏽🇨🇳e\u0301，A\n\n下一段')));

    /* ---- V7：行间距 0 / 2 / 5 mm 在各格式一致 ---- */
    [0, 2, 5].forEach(function (gap) {
      var d = GZ.newDoc('blank');
      d.grid.rows = 4; d.grid.cols = 3; d.grid.rowGap = gap;
      d.grid.framePadding = 0;
      var L = GZ.Layout.build(d), geo = L.geo;
      check('行间距 ' + gap + 'mm：布局高度与坐标',
        Math.abs(geo.gridH - (40 + 3 * gap)) < 0.01 &&
        Math.abs(geo.yPos[1] - (10 + gap)) < 0.01 &&
        Math.abs(d.page.height - (40 + 3 * gap + 20 + 2)) < 0.02,
        'gridH=' + geo.gridH + ' y1=' + geo.yPos[1] + ' pageH=' + d.page.height);

      var prim = GZ.Render.primitives(L, 0);
      var rects = prim.filter(function (p) { return p.t === 'rect'; });
      var row1 = rects.filter(function (p) { return p.c === 0 && p.r === 1; })[0];
      check('行间距 ' + gap + 'mm：绘图指令不含间隙线',
        rects.length === 12 && !!row1 && Math.abs(row1.y - (geo.oy + 10 + gap)) < 0.01 &&
        rects.every(function (p) { return Math.abs(p.h - 10) < 0.01; }),
        'rects=' + rects.length + ' y1=' + (row1 && row1.y));

      var svg = GZ.Render.toSVG(L, 0);
      check('行间距 ' + gap + 'mm：SVG 使用同一坐标',
        svg.indexOf('y="' + (geo.oy + 10 + gap) + '"') >= 0);

      var wx = decode(GZ.Export.buildDOCX(d, L));
      var spacerCells = (wx.match(/<w:tcBorders><w:top w:val="nil"\/>/g) || []).length;
      var gapTwips = Math.round(gap / 25.4 * 1440);
      check('行间距 ' + gap + 'mm：DOCX 间隔行',
        spacerCells === (gap > 0 ? 9 : 0) &&
        (gap === 0 || wx.indexOf('w:val="' + gapTwips + '" w:hRule="exact"') >= 0),
        'spacerCells=' + spacerCells + ' twips=' + gapTwips);

      var pdf = new TextDecoder('latin1').decode(GZ.Export.buildPDFBytes(d, L, 72, { mode: 'vector-grid' }));
      var rowCellCmd = num2pdf(geo.ox) + ' ' + num2pdf(geo.oy + 10 + gap) +
        ' ' + num2pdf(geo.colW[0]) + ' 10 re S';
      check('行间距 ' + gap + 'mm：PDF 矢量网格使用同一坐标',
        pdf.indexOf(rowCellCmd) >= 0 && (pdf.match(/ re S/g) || []).length === 12,
        'paths=' + (pdf.match(/ re S/g) || []).length + ' cmd=' + rowCellCmd);
    });

    function num2pdf(v) { return (Math.round(v * 10000) / 10000).toString(); }

    var dmGap = GZ.newDoc('blank');
    dmGap.grid.rows = 5; dmGap.grid.cols = 3; dmGap.grid.rowGap = 5;
    dmGap.grid.framePadding = 0;
    dmGap.merges = [{ page: 0, r1: 1, c1: 1, r2: 3, c2: 1 }];
    var LMG = GZ.Layout.build(dmGap);
    var mergedBox = GZ.Render.cellBox(LMG.geo, LMG.pages[0], 1, 1);
    check('跨行合并跨越行间距（绘图）',
      Math.abs(mergedBox.h - 40) < 0.01 &&
      Math.abs(GZ.Render.cellAtPoint(LMG, 0, LMG.geo.ox + LMG.geo.xPos[1] + 1,
        LMG.geo.oy + LMG.geo.yPos[1] + 10 + 2).r - 1) < 0.01 &&
      GZ.Render.cellAtPoint(LMG, 0, LMG.geo.ox + LMG.geo.xPos[0] + 1,
        LMG.geo.oy + LMG.geo.yPos[0] + 10 + 2) === null,
      'h=' + mergedBox.h);
    var xmg = decode(GZ.Export.buildDOCX(dmGap, LMG));
    check('跨行合并跨越行间距（DOCX）',
      (xmg.match(/<w:vMerge w:val="restart"\/>/g) || []).length === 1 &&
      (xmg.match(/<w:vMerge\/>/g) || []).length === 4,
      'continue=' + (xmg.match(/<w:vMerge\/>/g) || []).length);

    var dv = GZ.newDoc('blank');
    dv.grid.rows = 4; dv.grid.cols = 3; dv.grid.rowGap = 5; dv.grid.framePadding = 0;
    var Lv = GZ.Layout.build(dv), pv = GZ.Render.primitives(Lv, 0);
    var vlines = pv.filter(function (p) { return p.t === 'vline'; });
    check('行间只保留外框竖线：每条空白带两条',
      vlines.length === 6 && vlines.every(function (p) {
        return Math.abs(p.y2 - p.y1 - 5) < 0.01;
      }), 'vlines=' + vlines.length);
    check('行间外框竖线：SVG / PDF 使用同一线段',
      GZ.Render.toSVG(Lv, 0).indexOf('<line ') >= 0 &&
      ((new TextDecoder('latin1').decode(GZ.Export.buildPDFBytes(dv, Lv, 72, { mode: 'vector-grid' })))
        .match(/ l S/g) || []).length === 6,
      'pdfLines=' + ((new TextDecoder('latin1').decode(GZ.Export.buildPDFBytes(dv, Lv, 72, { mode: 'vector-grid' })))
        .match(/ l S/g) || []).length);
    var xv = decode(GZ.Export.buildDOCX(dv, Lv));
    check('行间外框竖线：DOCX 只画最左/最右边框',
      (xv.match(/<w:tcBorders>[^]*?<w:left w:val="single"/g) || []).length === 3 &&
      (xv.match(/<w:tcBorders>[^]*?<w:right w:val="single"/g) || []).length === 3);

    var dvOff = GZ.clone(dv);
    dvOff.grid.gapVertical = false;
    var LvOff = GZ.Layout.build(dvOff);
    check('行间竖线可关闭',
      GZ.Render.primitives(LvOff, 0).filter(function (p) { return p.t === 'vline'; }).length === 0 &&
      decode(GZ.Export.buildDOCX(dvOff, LvOff)).indexOf('<w:left w:val="nil"/>') >= 0);

    var dvm = GZ.clone(dv);
    dvm.merges = [{ page: 0, r1: 1, c1: 0, r2: 2, c2: 1 }];
    var Lvm = GZ.Layout.build(dvm);
    check('跨列合并不影响外框竖线',
      GZ.Render.primitives(Lvm, 0).filter(function (p) { return p.t === 'vline'; }).length === 6,
      'vlines=' + GZ.Render.primitives(Lvm, 0).filter(function (p) { return p.t === 'vline'; }).length);

    var dOf = GZ.newDoc('blank');
    dOf.page.size = 'A5'; dOf.page.width = 148; dOf.page.height = 210;
    dOf.grid.rows = 20; dOf.grid.cols = 10; dOf.grid.rowGap = 0;
    var lOf0 = GZ.Layout.build(dOf);
    dOf.grid.rowGap = 5;
    var lOf5 = GZ.Layout.build(dOf);
    check('溢出计算包含行间距',
      Math.abs(lOf5.stats.overflowH - lOf0.stats.overflowH - 95) < 0.01,
      lOf0.stats.overflowH + ' → ' + lOf5.stats.overflowH);

    /* ---- V7：网格外框与所有格式一致 ---- */
    var dfm = GZ.newDoc('blank');
    dfm.grid.rows = 3; dfm.grid.cols = 4; dfm.grid.framePadding = 3;
    var Lfm = GZ.Layout.build(dfm), pf = GZ.Render.primitives(Lfm, 0);
    var frame = pf.filter(function (p) { return p.t === 'frame'; })[0];
    check('外框尺寸与留白',
      !!frame && Math.abs(frame.w - (Lfm.geo.gridW + 6)) < 0.01 &&
      Math.abs(frame.x - (Lfm.geo.ox - 3)) < 0.01);
    check('外框写入 SVG / PDF',
      GZ.Render.toSVG(Lfm, 0).indexOf('data-r=') >= 0 &&
      (GZ.Render.toSVG(Lfm, 0).match(/<rect/g) || []).length === pf.filter(function (p) {
        return p.t === 'rect' || p.t === 'frame';
      }).length + 1 &&
      ((new TextDecoder('latin1').decode(GZ.Export.buildPDFBytes(dfm, Lfm, 72, { mode: 'vector-grid' })))
        .match(/ re S/g) || []).length === 13,
      'svgRects=' + (GZ.Render.toSVG(Lfm, 0).match(/<rect/g) || []).length);
    var xfm = decode(GZ.Export.buildDOCX(dfm, Lfm));
    check('外框写入 DOCX 页面边框',
      xfm.indexOf('<w:pgBorders w:offsetFrom="page">') >= 0 &&
      xfm.indexOf('<w:top w:val="single"') >= 0,
      'pgBorders=' + xfm.indexOf('<w:pgBorders'));

    /* ---- 审查修复项：输入校验 / 畸形 JSON / 自动排版不丢字 ---- */
    check('畸形 placement 数值被归一化且不抛错', (function () {
      var bad = GZ.normalizeDoc({ placements: [
        { text: 'x', page: 'abc', row: 'abc', col: null },
        { text: 'y', page: -5, row: 2.8, col: 3.2 }
      ] });
      var L = GZ.Layout.build(bad);
      return bad.placements[0].page === 0 && bad.placements[0].row === 0 &&
        bad.placements[1].page === 0 && bad.placements[1].row === 2 &&
        bad.placements[1].col === 3 && L.pages.length >= 1;
    })());

    check('placement 页码有上限', GZ.normalizeDoc({
      placements: [{ text: 'z', page: 9999, row: 0, col: 0 }]
    }).placements[0].page === 200);

    check('放置页码输入与数据层上限一致',
      GZ.normPlacementPage(300) === 201 &&
      GZ.normPlacementPage('abc') === 1 &&
      GZ.normPlacementPage(2) === 2 &&
      GZ.limitInput('placementPage', 299) === 200);

    check('输入限幅 helper 钳制行列与单元格',
      GZ.limitInput('rows', 100000) === 100 &&
      GZ.limitInput('cols', -3) === 1 &&
      GZ.limitInput('cellW', 999) === 50 &&
      GZ.limitInput('rowHeight', 'abc') === 2);

    check('旧存档超大行高列宽被钳制', (function () {
      var n = GZ.normalizeDoc({ rowHeights: { 0: '99999' }, colWidths: { 0: 100000 } });
      return n.rowHeights[0] === 100 && n.colWidths[0] === 100;
    })());

    check('非法自定义模板 JSON 被安全忽略', (function () {
      var key = 'gz:fix:templates';
      localStorage.setItem(key, '{}');
      var a = GZ.Store.readTemplates(key);
      localStorage.setItem(key, JSON.stringify([
        null, { name: 'ok', doc: GZ.baseDoc() }, { name: 'bad' }
      ]));
      var b = GZ.Store.readTemplates(key);
      localStorage.removeItem(key);
      return a.length === 0 && b.length === 1 && b[0].name === 'ok';
    })());

    check('自动排版跨多页 reserved 格不丢字', (function () {
      var d = GZ.newDoc('blank');
      d.grid.rows = 2; d.grid.cols = 2;
      for (var p = 0; p < 12; p++) {
        for (var r = 0; r < 2; r++) {
          for (var c = 0; c < 2; c++) d.overrides[p + ':' + r + ':' + c] = 'X';
        }
      }
      d.content = 'ABCDEFGH';
      var L = GZ.Layout.build(d), out = '';
      L.pages.forEach(function (pg) {
        pg.cells.forEach(function (row) { out += row.join(''); });
      });
      return out.indexOf('ABCDEFGH') >= 0;
    })());

    check('预览格子 SVG 整格可命中', (function () {
      var d = GZ.newDoc('blank');
      var svg = GZ.Render.toSVG(GZ.Layout.build(d), 0);
      return /<rect[^>]*data-r="0" data-c="0" pointer-events="all"/.test(svg) &&
        (svg.match(/pointer-events="all"/g) || []).length === d.grid.rows * d.grid.cols;
    })());

    /* ---- 二轮审查修复：合并跨行不跳行 / overrides 上限 / 颜色校验 / 重叠合并 ---- */
    check('合并格跨行时段落不跳行', (function () {
      var d = GZ.newDoc('blank');
      d.grid.rows = 5; d.grid.cols = 5; d.grid.rowGap = 0;
      d.page.size = 'custom'; d.page.width = 100; d.page.height = 100;
      d.content = 'abcd\nefgh';
      d.merges = [{ page: 0, r1: 0, c1: 3, r2: 1, c2: 4 }];
      var p = GZ.Layout.build(d).pages[0];
      /* 第 1 段写到 0..3 列，行尾合并格跨到第 2 行：第 2 段紧接第 2 行剩余格，
       * 不能因合并格跳过而额外空出一整行 */
      return p.cells[1][0] === 'e' && p.cells[1][1] === 'f' && p.cells[1][2] === 'g' &&
        p.cells[2][0] === 'h' && !p.cells[1][4];
    })());

    check('overrides 页码越界被过滤且 build 兜底限页', (function () {
      var n = GZ.normalizeDoc({ overrides: {
        '0:0:0': 'ok', '9999:0:0': 'bad', 'x:y:z': 'bad2', '2:0:0': 'ok2'
      } });
      var keys = Object.keys(n.overrides).sort().join(',');
      var d = GZ.newDoc('blank');
      d.overrides = { '9999:0:0': 'a' };
      var L = GZ.Layout.build(d);
      return keys === '0:0:0,2:0:0' && L.pages.length === 201;
    })());

    check('越界字号/线宽/页边距导入被钳制', (function () {
      var n = GZ.normalizeDoc({
        text: { fontSize: 999 },
        grid: { lineWidth: 99 },
        layout: { spacingV4: true, paragraphSpacing: -5 },
        page: { marginLeft: 999, width: 9999 }
      });
      return n.text.fontSize === 36 && n.grid.lineWidth === 2 &&
        n.layout.paragraphSpacing === 0 && n.page.marginLeft === 100 && n.page.width === 600;
    })());

    check('非法颜色导入时回退默认值', (function () {
      var n = GZ.normalizeDoc({
        page: { bg: '#abc' },
        grid: { lineColor: '#fff" /><w:evil/>' },
        text: { color: 123 }
      });
      return n.page.bg === '#ffffff' && n.grid.lineColor === '#9099a3' && n.text.color === '#111111';
    })());

    check('手改颜色不注入 DOCX XML 且 PDF 无 NaN', (function () {
      var d = GZ.newDoc('blank');
      d.grid.lineColor = '#fff" /><w:evil/>';
      d.text.color = 'red';
      d.content = '字';
      var L = GZ.Layout.build(d);
      var xml = decode(GZ.Export.buildDOCX(d, L));
      var pdf = new TextDecoder('latin1').decode(
        GZ.Export.buildPDFBytes(d, L, 72, { mode: 'vector-grid' }));
      return xml.indexOf('evil') < 0 && pdf.indexOf('NaN') < 0 &&
        xml.indexOf('w:color w:val="000000"') >= 0;
    })());

    check('重叠合并只保留先到的一块', (function () {
      var d = GZ.newDoc('blank');
      d.grid.rows = 3; d.grid.cols = 5; d.grid.rowGap = 0;
      d.merges = [
        { page: 0, r1: 0, c1: 0, r2: 0, c2: 1 },
        { page: 0, r1: 0, c1: 1, r2: 0, c2: 2 }
      ];
      var L = GZ.Layout.build(d), p = L.pages[0];
      var xml = decode(GZ.Export.buildDOCX(d, L));
      var spans = (xml.match(/<w:gridSpan w:val="\d+"\/>/g) || []).join(',');
      return p.owner[0][1].c1 === 0 && p.owner[0][1].c2 === 1 && !p.owner[0][2] &&
        spans === '<w:gridSpan w:val="2"/>';
    })());

    /* ---- 田字格 / 米字格全通道导出 ---- */
    var dt = GZ.newDoc('tianzi');
    dt.grid.rows = 4; dt.grid.cols = 4;
    var Lt = GZ.Layout.build(dt);
    var tXml = decode(GZ.Export.buildDOCX(dt, Lt));
    check('田字格 Word 保留原生表格 + 辅助线底图',
      tXml.indexOf('<w:tbl>') >= 0 && tXml.indexOf('behindDoc="1"') >= 0 &&
      tXml.indexOf('r:embed="rIdGuide1"') >= 0 &&
      tXml.indexOf('Extension="png"') >= 0 &&
      tXml.indexOf('Target="media/guides-1.png"') >= 0);
    var tPdf = new TextDecoder('latin1').decode(
      GZ.Export.buildPDFBytes(dt, Lt, 72, { mode: 'vector-grid' }));
    check('田字格矢量 PDF 含虚线直线路径',
      tPdf.indexOf('] 0 d') >= 0 && (tPdf.match(/ l S/g) || []).length === 4 * 4 * 2,
      '直线段=' + (tPdf.match(/ l S/g) || []).length);
    var cGuide = document.createElement('canvas');
    GZ.Render.drawGuidesToCanvas(Lt, 0, cGuide, 72);
    var gData = cGuide.getContext('2d').getImageData(0, 0, cGuide.width, cGuide.height).data;
    var gNonEmpty = 0;
    for (var gi = 3; gi < gData.length; gi += 4) if (gData[gi] > 0) gNonEmpty++;
    check('田字格透明辅助线画布非空', gNonEmpty > 100 && cGuide.width > 0, '像素=' + gNonEmpty);

    /* ---- 离线静态检查 ---- */
    if (fs && path) {
      var root = path.join(__dirname, '..');
      var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
      var srcs = (html.match(/(?:src|href)="([^"]+)"/g) || []);
      var external = srcs.filter(function (s) { return /https?:\/\//i.test(s); });
      check('页面只引用本地资源与显式 GitHub 链接',
        external.length === 1 &&
        external[0] === 'href="https://github.com/pigstrong9/gezhi-workshop"' &&
        /<a id="btnGithub"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/.test(html),
        external.join(' '));
      check('GitHub 按钮使用内联 SVG 图标',
        /<a id="btnGithub"[\s\S]*?<svg viewBox="0 0 16 16"[\s\S]*?<\/svg>[\s\S]*?<\/a>/.test(html) &&
        !/<a id="btnGithub"[\s\S]*?<img/.test(html));
      var jsFiles = ['constants', 'store', 'layout', 'render', 'zip', 'export', 'app'];
      var netCalls = [];
      jsFiles.forEach(function (n) {
        var code = fs.readFileSync(path.join(root, 'js', n + '.js'), 'utf8');
        if (/\b(fetch|XMLHttpRequest|importScripts|navigator\.sendBeacon)\s*\(/.test(code)) netCalls.push(n);
      });
      check('运行时无网络请求代码', netCalls.length === 0, netCalls.join(','));
      var appCode = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
      check('项目删除入口存在',
        /id="btnDeleteProject"/.test(html) &&
        /action:delete/.test(appCode) &&
        /function deleteCurrentProject/.test(appCode));
      check('符号栏入口存在',
        /id="symbolBar"[\s\S]*id="symbolToggle"[\s\S]*id="symbolTabs"[\s\S]*id="symbolSubtabs"[\s\S]*id="symbolItems"[\s\S]*id="contentInput"/.test(html) &&
        /function initSymbols/.test(appCode) &&
        /\.symbol-bar\.is-collapsed/.test(fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8')));
    }
  } catch (e) {
    results.push({ name: 'V2 自检执行异常', ok: false, detail: e.message + '\n' + e.stack });
  }

  finish();
})();
