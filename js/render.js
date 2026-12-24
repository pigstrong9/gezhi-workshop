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

  /* dash 为布尔时沿用边框虚线比例；为数组时是显式 [实线, 空白]（mm） */
  function dashArray(p) {
    if (Array.isArray(p.dash)) return p.dash;
    if (p.dash === true) return [p.sw * 4, p.sw * 3];
    return null;
  }
  function dashAttr(p) {
    var d = dashArray(p);
    return d ? ' stroke-dasharray="' + num(d[0]) + ' ' + num(d[1]) + '"' : '';
  }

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
    var gap = Math.max(0, parseFloat(grid.rowGap) || 0);
    var hasGuide = GZ.hasGuides(grid.mode);
    var guideSw = Math.max(0.08, Math.min(0.18, grid.lineWidth * 0.7));
    var guideDash = [guideSw * 3, guideSw * 2.5];
    var out = [];
    out.push({ t: 'bg', x: 0, y: 0, w: pg.width, h: pg.height, color: doc.page.bg || '#ffffff' });
    if (geo.frame > 0) {
      out.push({
        t: 'frame', x: geo.ox - geo.frame, y: geo.oy - geo.frame,
        w: geo.gridW + 2 * geo.frame, h: geo.gridH + 2 * geo.frame,
        color: grid.lineColor, sw: grid.lineWidth
      });
    }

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
        /* 田字格 / 米字格：在每个未合并格（或合并格根）内画虚线辅助线，
         * 合并后的格子保持整块，不切十字。 */
        if (hasGuide && !(m && !m.root)) {
          var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
          out.push({ t: 'guide', x1: b.x, y1: cy, x2: b.x + b.w, y2: cy,
            color: grid.lineColor, sw: guideSw, dash: guideDash });
          out.push({ t: 'guide', x1: cx, y1: b.y, x2: cx, y2: b.y + b.h,
            color: grid.lineColor, sw: guideSw, dash: guideDash });
          if (grid.mode === 'mizi') {
            out.push({ t: 'guide', x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y + b.h,
              color: grid.lineColor, sw: guideSw, dash: guideDash });
            out.push({ t: 'guide', x1: b.x + b.w, y1: b.y, x2: b.x, y2: b.y + b.h,
              color: grid.lineColor, sw: guideSw, dash: guideDash });
          }
        }
      }
    }

    /* 行间空白带只延续最外侧边框的左右两条竖线，不画每个格子的内部竖线。 */
    if (gap > 0 && grid.gapVertical !== false) {
      for (var gr = 0; gr < geo.rows - 1; gr++) {
        [0, geo.cols].forEach(function (b) {
          out.push({
            t: 'vline',
            x: geo.ox + (b === 0 ? 0 : geo.gridW),
            y1: geo.oy + geo.yPos[gr] + geo.rowH[gr],
            y2: geo.oy + geo.yPos[gr + 1],
            color: grid.lineColor, sw: grid.lineWidth,
            dash: grid.lineStyle === 'dashed'
          });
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
      } else if (p.t === 'rect' || p.t === 'frame') {
        s.push('<rect x="' + num(p.x) + '" y="' + num(p.y) + '" width="' + num(p.w) +
          '" height="' + num(p.h) + '" fill="none" stroke="' + esc(p.color) +
          '" stroke-width="' + num(p.sw) + '"' +
          dashAttr(p) +
          /* fill=none 的 SVG 矩形默认只有描边可命中；格子内部点不到
           * 会让预览模式的点击编辑失效，这里显式放开整格命中。 */
          (p.t === 'rect' ? ' data-r="' + p.r + '" data-c="' + p.c + '" pointer-events="all"' : '') + '/>');
      } else if (p.t === 'vline') {
        s.push('<line x1="' + num(p.x) + '" y1="' + num(p.y1) + '" x2="' + num(p.x) +
          '" y2="' + num(p.y2) + '" stroke="' + esc(p.color) +
          '" stroke-width="' + num(p.sw) + '"' + dashAttr(p) + '/>');
      } else if (p.t === 'guide') {
        s.push('<line x1="' + num(p.x1) + '" y1="' + num(p.y1) + '" x2="' + num(p.x2) +
          '" y2="' + num(p.y2) + '" stroke="' + esc(p.color) +
          '" stroke-width="' + num(p.sw) + '"' + dashAttr(p) +
          ' pointer-events="none"/>');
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

  function strokeLine(ctx, p, x1, y1, x2, y2) {
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.sw;
    var d = dashArray(p);
    ctx.setLineDash(d || []);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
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
      if (opts.textOnly && (p.t === 'rect' || p.t === 'frame' || p.t === 'vline' || p.t === 'guide')) return;
      if (p.t === 'bg') {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.w, p.h);
      } else if (p.t === 'rect' || p.t === 'frame') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.sw;
        var d = dashArray(p);
        ctx.setLineDash(d || []);
        ctx.strokeRect(p.x, p.y, p.w, p.h);
      } else if (p.t === 'vline') {
        strokeLine(ctx, p, p.x, p.y1, p.x, p.y2);
      } else if (p.t === 'guide') {
        strokeLine(ctx, p, p.x1, p.y1, p.x2, p.y2);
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

  /** 仅绘制格内辅助线的透明画布，供 DOCX 衬于原生表格下方的整页底图使用 */
  function drawGuidesToCanvas(layout, pageIndex, canvas, dpi) {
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
      if (p.t === 'guide') strokeLine(ctx, p, p.x1, p.y1, p.x2, p.y2);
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
    var m = pg.owner[r][c];
    /* 行间空白通常不属于任何格子；但若被跨行合并覆盖，则仍属于该合并格。 */
    if (y < geo.yPos[r] - 0.01) {
      var prev = r > 0 ? pg.owner[r - 1][c] : null;
      if (prev && prev.r1 <= r - 1 && prev.r2 >= r) {
        return { page: pageIndex, r: prev.r1, c: prev.c1 };
      }
      return null;
    }
    if (y > geo.yPos[r] + geo.rowH[r] + 0.01) {
      if (m && m.r1 <= r && m.r2 >= r + 1) {
        return { page: pageIndex, r: m.r1, c: m.c1 };
      }
      return null;
    }
    if (m) return { page: pageIndex, r: m.r1, c: m.c1 };
    return { page: pageIndex, r: r, c: c };
  }

  GZ.Render = {
    primitives: primitives,
    toSVG: toSVG,
    drawPageToCanvas: drawPageToCanvas,
    drawGuidesToCanvas: drawGuidesToCanvas,
    cellAtPoint: cellAtPoint,
    cellBox: cellBox,
    cellPad: cellPad,
    measureWidth: measureWidth,
    fitFontSize: fitFontSize,
    pt2mm: pt2mm
  };
})();
