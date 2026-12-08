/* 格纸工坊 - 渲染层：从统一 layout 生成绘图指令，再输出 SVG 或 Canvas */
(function () {
  'use strict';
  var GZ = (window.GZ = window.GZ || {});
  var measureCtx = null;

  function pt2mm(pt) { return pt * 25.4 / 72; }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function num(v) { return Math.round(v * 10000) / 10000; }

  function measureWidth(text, family, bold) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = (bold ? 'bold ' : '') + '100px ' + family;
    return measureCtx.measureText(text).width / 100; // 每 1px 字号对应的宽度（mm 基准）
  }

  function cellPad(box) { return Math.min(0.7, box.w * 0.08, box.h * 0.08); }

  /** 预览与 Word 导出共用的字号计算，保证两种输出对自动缩小的判断一致。 */
  function fitFontSize(text, box, t) {
    var fs = pt2mm(t.fontSize);
    if (t.autoFit) {
      var pad = cellPad(box);
      var ratio = measureWidth(text, t.fontFamily, t.bold);
      if (ratio > 0) fs = Math.min(fs, (box.w - 2 * pad) / ratio);
      fs = Math.min(fs, (box.h - 2 * pad) / 1.12);
      fs = Math.max(fs, 1.2);
    }
    return fs;
  }

  function cellBox(geo, pg, r, c) {
    var m = pg.owner[r][c];
    var r1 = m ? m.r1 : r, c1 = m ? m.c1 : c, r2 = m ? m.r2 : r, c2 = m ? m.c2 : c;
    var w = 0, h = 0;
    for (var i = c1; i <= c2; i++) w += geo.colW[i];
    for (var j = r1; j <= r2; j++) h += geo.rowH[j];
    h += (geo.rowGap || 0) * (r2 - r1);
    return {
      x: geo.ox + geo.xPos[c1], y: geo.oy + geo.yPos[r1],
      w: w, h: h, r1: r1, c1: c1, r2: r2, c2: c2
    };
  }

  /** 生成页面绘图指令（单位 mm），预览与所有导出共用 */
  function primitives(layout, pageIndex) {
    var doc = layout.doc, geo = layout.geo, pg = layout.pages[pageIndex];
    var grid = doc.grid, t = doc.text;
    var out = [];
    out.push({ t: 'bg', x: 0, y: 0, w: pg.width, h: pg.height, color: doc.page.bg || '#ffffff' });

    for (var r = 0; r < geo.rows; r++) {
      for (var c = 0; c < geo.cols; c++) {
        var m = pg.owner[r][c];
        if (m && !m.root) continue;
        var b = cellBox(geo, pg, r, c);
        out.push({
          t: 'rect', x: b.x, y: b.y, w: b.w, h: b.h,
          r: r, c: c,
          color: grid.lineColor, sw: grid.lineWidth,
          dash: grid.lineStyle === 'dashed'
        });
      }
    }

    for (var rr = 0; rr < geo.rows; rr++) {
      for (var cc = 0; cc < geo.cols; cc++) {
        var text = pg.cells[rr][cc];
        if (!text) continue;
        var mm = pg.owner[rr][cc];
        if (mm && !mm.root) continue;
        var box = cellBox(geo, pg, rr, cc);
        var pad = cellPad(box);
        var fs = fitFontSize(text, box, t);
        var ax, anchor;
        if (t.align === 'left') { ax = box.x + pad; anchor = 'start'; }
        else if (t.align === 'right') { ax = box.x + box.w - pad; anchor = 'end'; }
        else { ax = box.x + box.w / 2; anchor = 'middle'; }
        var ay;
        if (t.valign === 'top') ay = box.y + pad + fs * 0.55;
        else if (t.valign === 'bottom') ay = box.y + box.h - pad - fs * 0.55;
        else ay = box.y + box.h / 2;
        out.push({
          t: 'text', x: ax, y: ay, text: text,
          family: t.fontFamily, size: fs, color: t.color,
          bold: !!t.bold, anchor: anchor
        });
      }
    }
    return out;
  }

  function toSVG(layout, pageIndex, scale) {
    scale = scale || 96 / 25.4;
    var pg = layout.pages[pageIndex];
    var W = pg.width, H = pg.height;
    var s = ['<svg xmlns="http://www.w3.org/2000/svg" width="' + num(W * scale) +
      '" height="' + num(H * scale) + '" viewBox="0 0 ' + num(W) + ' ' + num(H) +
      '" preserveAspectRatio="xMidYMid meet">'];
    primitives(layout, pageIndex).forEach(function (p) {
      if (p.t === 'bg') {
        s.push('<rect x="0" y="0" width="' + num(p.w) + '" height="' + num(p.h) +
          '" fill="' + esc(p.color) + '"/>');
      } else if (p.t === 'rect') {
        s.push('<rect x="' + num(p.x) + '" y="' + num(p.y) + '" width="' + num(p.w) +
          '" height="' + num(p.h) + '" fill="none" stroke="' + esc(p.color) +
          '" stroke-width="' + num(p.sw) + '"' +
          (p.dash ? ' stroke-dasharray="' + num(p.sw * 4) + ' ' + num(p.sw * 3) + '"' : '') +
          ' data-r="' + p.r + '" data-c="' + p.c + '"/>');
      } else if (p.t === 'text') {
        s.push('<text x="' + num(p.x) + '" y="' + num(p.y) + '" font-family="' + esc(p.family) +
          '" font-size="' + num(p.size) + '" fill="' + esc(p.color) +
          '" font-weight="' + (p.bold ? '700' : '400') +
          '" text-anchor="' + p.anchor + '" dominant-baseline="central" pointer-events="none">' +
          esc(p.text) + '</text>');
      }
    });
    s.push('</svg>');
    return s.join('');
  }

  function drawPageToCanvas(layout, pageIndex, canvas, dpi, opts) {
    opts = opts || {};
    var pg = layout.pages[pageIndex];
    var pxPerMm = dpi / 25.4;
    canvas.width = Math.round(pg.width * pxPerMm);
    canvas.height = Math.round(pg.height * pxPerMm);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(pxPerMm, pxPerMm);
    primitives(layout, pageIndex).forEach(function (p) {
      if (opts.textOnly && p.t === 'rect') return;
      if (p.t === 'bg') {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.w, p.h);
      } else if (p.t === 'rect') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.sw;
        ctx.setLineDash(p.dash ? [p.sw * 4, p.sw * 3] : []);
        ctx.strokeRect(p.x, p.y, p.w, p.h);
      } else if (p.t === 'text') {
        ctx.setLineDash([]);
        ctx.fillStyle = p.color;
        ctx.font = (p.bold ? 'bold ' : '') + p.size + 'px ' + p.family;
        // SVG 用 text-anchor="middle"，Canvas 的合法值是 "center"，必须映射
        ctx.textAlign = p.anchor === 'middle' ? 'center' : p.anchor;
        ctx.textBaseline = 'middle';
        ctx.fillText(p.text, p.x, p.y);
      }
    });
    ctx.restore();
    return canvas;
  }

  function cellAtPoint(layout, pageIndex, px, py) {
    var geo = layout.geo, pg = layout.pages[pageIndex];
    var x = px - geo.ox, y = py - geo.oy;
    if (x < 0 || y < 0 || x > geo.gridW || y > geo.gridH) return null;
    var c = 0, r = 0;
    while (c < geo.cols - 1 && x >= geo.xPos[c] + geo.colW[c]) c++;
    while (r < geo.rows - 1 && y >= geo.yPos[r] + geo.rowH[r]) r++;
    if (y < geo.yPos[r] - 0.01 || y > geo.yPos[r] + geo.rowH[r] + 0.01) return null; // 行间空白不属于任何格子
    var m = pg.owner[r][c];
    if (m) return { page: pageIndex, r: m.r1, c: m.c1 };
    return { page: pageIndex, r: r, c: c };
  }

  GZ.Render = {
    primitives: primitives,
    toSVG: toSVG,
    drawPageToCanvas: drawPageToCanvas,
    cellAtPoint: cellAtPoint,
    cellBox: cellBox,
    cellPad: cellPad,
    measureWidth: measureWidth,
    fitFontSize: fitFontSize,
    pt2mm: pt2mm
  };
})();
