/* 格纸工坊 - 导出模块：PDF / DOCX(原生表格) / PNG
 * 三者均从同一 layout 结果生成，保证与预览一致。
 * 位图 PDF 为默认；矢量网格 PDF 用原生 PDF 绘图指令画网格，
 * 中文文字仍以高分辨率位图嵌入，避免字体嵌入失败导致乱码。
 */
(function () {
  'use strict';
  var GZ = (window.GZ = window.GZ || {});
  var WNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

  function enc(s) { return new TextEncoder().encode(s); }
  function concat(parts) {
    var len = 0, i;
    for (i = 0; i < parts.length; i++) len += parts[i].length;
    var out = new Uint8Array(len), off = 0;
    for (i = 0; i < parts.length; i++) { out.set(parts[i], off); off += parts[i].length; }
    return out;
  }
  function xmlEsc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function safeName(doc) { return (doc.name || '格纸工坊').replace(/[\\/:*?"<>|]/g, '_'); }
  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------------------- 溢出检查（导出前必须执行） ---------------------- */
  function checkOverflow(doc, layout, opts) {
    opts = opts || {};
    if (opts.allowOverflow || !layout || !layout.stats.overflow) return null;
    var s = layout.stats;
    var parts = [];
    if (s.overflowX) parts.push('横向超出 ' + s.overflowW.toFixed(1) + ' mm');
    if (s.overflowY) parts.push('纵向超出 ' + s.overflowH.toFixed(1) + ' mm');
    var err = new Error('网格超出页面可打印区域（' + parts.join('，') + '）。已阻止导出，以免静默裁切内容。');
    err.name = 'OverflowError';
    err.overflow = {
      x: s.overflowX, y: s.overflowY, width: s.overflowW, height: s.overflowH,
      gridW: s.gridW, gridH: s.gridH, contentW: s.contentW, contentH: s.contentH
    };
    err.suggestions = GZ.Layout.suggestFit(doc, layout);
    return err;
  }
  function assertExportable(doc, layout, opts) {
    var err = checkOverflow(doc, layout, opts);
    if (err) throw err;
  }

  /* ------------------------------ PDF ------------------------------ */
  function pdfColor(hex) {
    var h = String(hex || '').replace('#', '');
    /* 非 6 位十六进制颜色会让内容流出现 NaN 指令，校验失败时回退黑色 */
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return '0 0 0';
    return [0, 2, 4].map(function (i) {
      return (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4);
    }).join(' ');
  }
  function num2(v) { return (Math.round(v * 10000) / 10000).toString(); }

  function buildPDF(metas) {
    var n = metas.length;
    var objects = new Array(2 + 3 * n);
    var kids = [];
    for (var i = 0; i < n; i++) kids.push((3 + 3 * i) + ' 0 R');
    objects[0] = enc('<< /Type /Catalog /Pages 2 0 R >>');
    objects[1] = enc('<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>');

    metas.forEach(function (m, i) {
      var pageNum = 3 + 3 * i, contentNum = 4 + 3 * i, imgNum = 5 + 3 * i;
      objects[pageNum - 1] = enc(
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + m.wpt.toFixed(2) + ' ' + m.hpt.toFixed(2) +
        '] /Resources << /XObject << /Im0 ' + imgNum + ' 0 R >> >> /Contents ' + contentNum + ' 0 R >>');
      var content = 'q\n' + m.wpt.toFixed(2) + ' 0 0 ' + m.hpt.toFixed(2) + ' 0 0 cm\n/Im0 Do\nQ\n';
      if (m.paths && m.paths.length) {
        /* 矢量网格：以 mm 为单位描述，通过变换矩阵映射到 PDF 点坐标。
         * d 为负表示 Y 轴翻转，与预览的左上原点坐标系一致。 */
        var k = 72 / 25.4;
        content += 'q\n' + num2(k) + ' 0 0 -' + num2(k) + ' 0 ' + m.hpt.toFixed(2) + ' cm\n';
        m.paths.forEach(function (p) {
          var d = Array.isArray(p.dash) ? p.dash : (p.dash ? [p.sw * 4, p.sw * 3] : null);
          content += pdfColor(p.color) + ' RG\n' + num2(p.sw) + ' w\n';
          content += (d ? '[' + num2(d[0]) + ' ' + num2(d[1]) + '] 0 d\n' : '[] 0 d\n');
          if (p.t === 'vline') {
            content += num2(p.x) + ' ' + num2(p.y1) + ' m\n' + num2(p.x) + ' ' + num2(p.y2) + ' l S\n';
          } else if (p.t === 'guide') {
            content += num2(p.x1) + ' ' + num2(p.y1) + ' m\n' + num2(p.x2) + ' ' + num2(p.y2) + ' l S\n';
          } else {
            content += num2(p.x) + ' ' + num2(p.y) + ' ' + num2(p.w) + ' ' + num2(p.h) + ' re S\n';
          }
        });
        content += 'Q\n';
      }
      var cb = enc(content);
      objects[contentNum - 1] = concat([
        enc('<< /Length ' + cb.length + ' >>\nstream\n'), cb, enc('\nendstream')
      ]);
      objects[imgNum - 1] = concat([
        enc('<< /Type /XObject /Subtype /Image /Width ' + m.wpx + ' /Height ' + m.hpx +
          ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + m.jpeg.length +
          ' >>\nstream\n'),
        m.jpeg,
        enc('\nendstream')
      ]);
    });

    var chunks = [enc('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
    var offsets = [];
    var pos = chunks[0].length;
    objects.forEach(function (body, idx) {
      var header = enc((idx + 1) + ' 0 obj\n');
      var footer = enc('\nendobj\n');
      offsets.push(pos);
      chunks.push(header, body, footer);
      pos += header.length + body.length + footer.length;
    });
    var xrefPos = pos;
    var xref = ['xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n'];
    offsets.forEach(function (o) {
      xref.push(('0000000000' + o).slice(-10) + ' 00000 n \n');
    });
    xref.push('trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' +
      xrefPos + '\n%%EOF\n');
    chunks.push(enc(xref.join('')));
    return concat(chunks);
  }

  function buildPDFBytes(doc, layout, dpi, opts) {
    opts = opts || {};
    assertExportable(doc, layout, opts);
    dpi = dpi || doc.export.pdfDpi || 300;
    var mode = opts.mode || doc.export.pdfMode || 'bitmap';
    var vectorGrid = mode === 'vector-grid';
    var metas = [];
    for (var i = 0; i < layout.pages.length; i++) {
      var canvas = document.createElement('canvas');
      GZ.Render.drawPageToCanvas(layout, i, canvas, dpi, vectorGrid ? { textOnly: true } : null);
      var dataUrl = canvas.toDataURL('image/jpeg', 0.94);
      var bin = atob(dataUrl.split(',')[1]);
      var jpeg = new Uint8Array(bin.length);
      for (var k = 0; k < bin.length; k++) jpeg[k] = bin.charCodeAt(k);
      metas.push({
        jpeg: jpeg, wpx: canvas.width, hpx: canvas.height,
        wpt: layout.pages[i].width * 72 / 25.4,
        hpt: layout.pages[i].height * 72 / 25.4,
        paths: vectorGrid ? GZ.Render.primitives(layout, i).filter(function (p) {
          return p.t === 'rect' || p.t === 'frame' || p.t === 'vline' || p.t === 'guide';
        }) : null
      });
    }
    return buildPDF(metas);
  }

  async function exportPDF(doc, layout, dpi, opts) {
    opts = opts || {};
    var mode = opts.mode || doc.export.pdfMode || 'bitmap';
    var pdf = buildPDFBytes(doc, layout, dpi, opts);
    var suffix = mode === 'vector-grid' ? '_矢量网格.pdf' : '.pdf';
    GZ.saveBlob(new Blob([pdf], { type: 'application/pdf' }), safeName(doc) + suffix);
  }

  /* ------------------------------ DOCX ------------------------------ */
  function twips(mm) { return Math.round(mm / 25.4 * 1440); }
  function lineSz(mm) { return Math.max(2, Math.round(mm * 72 / 25.4 * 8)); }
  /* 颜色写入 OOXML 的 w:val 属性；白名单校验防止畸形字符串闭合属性注入 XML */
  function hex(c) {
    var s = String(c || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.slice(1).toUpperCase();
    if (/^[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
    return '000000';
  }
  function docFont(t) {
    var font = GZ.FONTS.filter(function (f) { return f.value === t.fontFamily; })[0];
    return font ? font.docx : (t.fontFamily || 'SimSun');
  }

  /* 零内边距：Word / WPS 默认的 0.08" 左右内边距会让文字视觉上偏离预览中心。 */
  var ZERO_MARGINS = '<w:tblCellMar>' +
    '<w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/>' +
    '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/>' +
    '</w:tblCellMar>';

  function cellXml(doc, layout, pg, r, c, m, isContinuation) {
    var geo = layout.geo, t = doc.text;
    var span = m ? m.spanCols : 1;
    var w = 0;
    for (var i = c; i < c + span; i++) w += geo.colW[i];
    var pr = ['<w:tcPr><w:tcW w:w="' + twips(w) + '" w:type="dxa"/>'];
    if (span > 1) pr.push('<w:gridSpan w:val="' + span + '"/>');
    if (m && m.spanRows > 1) {
      pr.push(isContinuation ? '<w:vMerge/>' : '<w:vMerge w:val="restart"/>');
    }
    pr.push('<w:vAlign w:val="' + (t.valign === 'top' ? 'top' : t.valign === 'bottom' ? 'bottom' : 'center') + '"/>');
    pr.push('</w:tcPr>');

    var text = isContinuation ? '' : (pg.cells[r][c] || '');
    var fontName = docFont(t);
    var box = GZ.Render.cellBox(geo, pg, r, c);
    var fsMm = text ? GZ.Render.fitFontSize(text, box, t) : GZ.Render.pt2mm(t.fontSize);
    var halfPt = Math.max(2, Math.round(fsMm * 72 / 25.4 * 2));
    var rpr = '<w:rPr><w:rFonts w:ascii="' + xmlEsc(fontName) + '" w:hAnsi="' + xmlEsc(fontName) +
      '" w:eastAsia="' + xmlEsc(fontName) + '" w:cs="' + xmlEsc(fontName) + '" w:hint="eastAsia"/>' +
      (t.bold ? '<w:b/><w:bCs/>' : '') +
      '<w:color w:val="' + hex(t.color) + '"/>' +
      '<w:sz w:val="' + halfPt + '"/>' +
      '<w:szCs w:val="' + halfPt + '"/>' +
      '<w:lang w:eastAsia="zh-CN"/></w:rPr>';
    var ppr = '<w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>' +
      '<w:ind w:left="0" w:right="0" w:firstLine="0"/>' +
      '<w:snapToGrid w:val="0"/><w:widowControl w:val="0"/>' +
      '<w:jc w:val="' + (t.align === 'left' ? 'left' : t.align === 'right' ? 'right' : 'center') + '"/></w:pPr>';
    var run = text ? '<w:r>' + rpr + '<w:t xml:space="preserve">' + xmlEsc(text) + '</w:t></w:r>' : '';
    return '<w:tc>' + pr.join('') + '<w:p>' + ppr + run + '</w:p></w:tc>';
  }

  function spacerCellXml(w, span, vMerge, left, right, grid) {
    function side(name, on) {
      if (!on) return '<w:' + name + ' w:val="nil"/>';
      return '<w:' + name + ' w:val="' + (grid.lineStyle === 'dashed' ? 'dashed' : 'single') +
        '" w:sz="' + lineSz(grid.lineWidth) + '" w:color="' + hex(grid.lineColor) + '"/>';
    }
    var borders = '<w:tcBorders><w:top w:val="nil"/><w:bottom w:val="nil"/>' +
      side('left', left) + side('right', right) + '</w:tcBorders>';
    return '<w:tc><w:tcPr><w:tcW w:w="' + twips(w) + '" w:type="dxa"/>' +
      (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : '') +
      (vMerge ? '<w:vMerge/>' : '') + borders + '</w:tcPr>' +
      '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>' +
      '<w:snapToGrid w:val="0"/></w:pPr>' +
      '<w:r><w:rPr><w:sz w:val="2"/></w:rPr></w:r></w:p></w:tc>';
  }

  /* 行间距用「无边框的间隔行」实现：整张表仍是原生可编辑表格，
   * 行与行之间的竖线不贯通；跨行合并会在间隔行中延续 vMerge。 */
  function spacerRowXml(doc, layout, pg, r) {
    var geo = layout.geo, s = [];
    s.push('<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="' + twips(geo.rowGap) +
      '" w:hRule="exact"/></w:trPr>');
    var grid = doc.grid, c = 0;
    while (c < geo.cols) {
      var m = pg.owner[r + 1][c];
      if (m && m.r1 <= r && m.r2 >= r + 1) {
        var w = 0;
        for (var i = m.c1; i <= m.c2; i++) w += geo.colW[i];
        s.push(spacerCellXml(w, m.spanCols, true,
          grid.gapVertical !== false && m.c1 === 0,
          grid.gapVertical !== false && m.c2 === geo.cols - 1, grid));
        c = m.c2 + 1;
      } else {
        s.push(spacerCellXml(geo.colW[c], 1, false,
          grid.gapVertical !== false && c === 0,
          grid.gapVertical !== false && c === geo.cols - 1, grid));
        c++;
      }
    }
    s.push('</w:tr>');
    return s.join('');
  }

  function tableXml(doc, layout, pgIndex) {
    var geo = layout.geo, pg = layout.pages[pgIndex], grid = doc.grid;
    var s = [];
    s.push('<w:tbl><w:tblPr><w:tblW w:w="' + twips(geo.gridW) + '" w:type="dxa"/>');
    s.push('<w:tblInd w:w="0" w:type="dxa"/><w:tblCellSpacing w:w="0" w:type="dxa"/>');
    if (doc.layout.centerGrid) s.push('<w:jc w:val="center"/>');
    s.push(ZERO_MARGINS);
    s.push('<w:tblBorders>');
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].forEach(function (side) {
      s.push('<w:' + side + ' w:val="' + (grid.lineStyle === 'dashed' ? 'dashed' : 'single') +
        '" w:sz="' + lineSz(grid.lineWidth) + '" w:color="' + hex(grid.lineColor) + '"/>');
    });
    s.push('</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>');
    for (var c = 0; c < geo.cols; c++) s.push('<w:gridCol w:w="' + twips(geo.colW[c]) + '"/>');
    s.push('</w:tblGrid>');

    for (var r = 0; r < geo.rows; r++) {
      /* 行高优先 exact 与预览一致；仅当字号确实超过该行可用高度时放宽为 atLeast，
       * 防止 Word 把超出行高的文字裁掉。 */
      var need = 0;
      for (var q = 0; q < geo.cols; q++) {
        var txt = pg.cells[r][q];
        if (!txt) continue;
        var own = pg.owner[r][q];
        if (own && !own.root) continue;
        need = Math.max(need, GZ.Render.fitFontSize(txt, GZ.Render.cellBox(geo, pg, r, q), doc.text));
      }
      var rule = geo.rowH[r] + 0.01 >= need * 1.15 ? 'exact' : 'atLeast';
      s.push('<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="' + twips(geo.rowH[r]) +
        '" w:hRule="' + rule + '"/></w:trPr>');
      for (var cc = 0; cc < geo.cols; cc++) {
        var m = pg.owner[r][cc];
        if (!m) { s.push(cellXml(doc, layout, pg, r, cc, null, false)); }
        else if (m.root) { s.push(cellXml(doc, layout, pg, r, cc, m, false)); }
        else if (cc === m.c1 && r > m.r1) { s.push(cellXml(doc, layout, pg, r, cc, m, true)); }
      }
      s.push('</w:tr>');
      if (geo.rowGap > 0 && r < geo.rows - 1) s.push(spacerRowXml(doc, layout, pg, r));
    }
    s.push('</w:tbl>');
    return s.join('');
  }

  /* 网格外框在 DOCX 中用页面边框实现，位置 = 页边距 - framePadding。
   * offsetFrom=page，w:space 单位为磅，Word 上限 31。 */
  function pageBordersXml(doc, layout) {
    var geo = layout.geo;
    if (!(geo.frame > 0)) return '';
    var p = doc.page, grid = doc.grid;
    function space(margin) {
      return Math.max(0, Math.min(31, Math.round((margin - geo.frame) * 72 / 25.4)));
    }
    var attrs = ' w:val="' + (grid.lineStyle === 'dashed' ? 'dashed' : 'single') +
      '" w:sz="' + lineSz(grid.lineWidth) + '" w:color="' + hex(grid.lineColor) + '"';
    return '<w:pgBorders w:offsetFrom="page">' +
      ['top', 'right', 'bottom', 'left'].map(function (side) {
        var margin = side === 'top' ? p.marginTop : side === 'right' ? p.marginRight :
          side === 'bottom' ? p.marginBottom : p.marginLeft;
        return '<w:' + side + attrs + ' w:space="' + space(margin) + '"/>';
      }).join('') + '</w:pgBorders>';
  }

  /* ------------------ DOCX 格内辅助线（整页透明底图） ------------------
   * 原生表格的 tcBorders 只能画四边，无法画格内十字 / 对角线。
   * 用与预览相同的 layout 生成透明 PNG，以 behindDoc 锚定到当前页左上角、
   * 衬于表格下方：表格仍为原生可编辑表格，辅助线坐标与格子完全一致。 */
  var DOC_GUIDE_NS = ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"' +
    ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"' +
    ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"' +
    ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

  function dataUrlBytes(dataUrl) {
    var bin = atob(dataUrl.split(',')[1]);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function guideImageParagraph(rid, id, wMm, hMm) {
    var cx = Math.round(wMm * 36000), cy = Math.round(hMm * 36000);
    return '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>' +
      '<w:snapToGrid w:val="0"/></w:pPr><w:r><w:drawing>' +
      '<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0"' +
      ' behindDoc="1" locked="0" layoutInCell="0" allowOverlap="1">' +
      '<wp:simplePos x="0" y="0"/>' +
      '<wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>' +
      '<wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>' +
      '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
      '<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>' +
      '<wp:docPr id="' + id + '" name="格内辅助线 ' + id + '"/>' +
      '<wp:cNvGraphicFramePr/>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="格内辅助线"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
      '</pic:pic></a:graphicData></a:graphic>' +
      '</wp:anchor></w:drawing></w:r></w:p>';
  }

  function buildDOCX(doc, layout, opts) {
    assertExportable(doc, layout, opts);
    GZ.Layout.applyAutoPage(doc);
    var p = doc.page;
    var w = twips(p.width), h = twips(p.height);
    var withGuides = GZ.hasGuides(doc.grid.mode);
    var guideParts = [], guideRels = [];
    var body = [];
    layout.pages.forEach(function (pg, i) {
      if (i > 0) {
        body.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>' +
          '<w:snapToGrid w:val="0"/></w:pPr>' +
          '<w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:br w:type="page"/></w:r></w:p>');
      }
      if (withGuides) {
        var rid = 'rIdGuide' + (i + 1);
        var fname = 'guides-' + (i + 1) + '.png';
        var canvas = document.createElement('canvas');
        GZ.Render.drawGuidesToCanvas(layout, i, canvas, doc.export.dpi || 300);
        guideParts.push({ name: 'word/media/' + fname, data: dataUrlBytes(canvas.toDataURL('image/png')) });
        guideRels.push('<Relationship Id="' + rid +
          '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"' +
          ' Target="media/' + fname + '"/>');
        body.push(guideImageParagraph(rid, i + 1, pg.width, pg.height));
      }
      body.push(tableXml(doc, layout, i));
    });
    /* Word 要求在表格后保留一个段落标记；显式给出 1pt 的零高度段落，
     * 防止自动纸张刚好贴合表格时凭空多出一页。 */
    body.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>' +
      '<w:snapToGrid w:val="0"/></w:pPr>' +
      '<w:r><w:rPr><w:sz w:val="2"/></w:rPr></w:r></w:p>');
    body.push('<w:sectPr><w:pgSz w:w="' + w + '" w:h="' + h +
      '" w:orient="' + (p.orientation === 'landscape' ? 'landscape' : 'portrait') + '"/>' +
      '<w:pgMar w:top="' + twips(p.marginTop) + '" w:right="' + twips(p.marginRight) +
      '" w:bottom="' + twips(p.marginBottom) + '" w:left="' + twips(p.marginLeft) +
      '" w:header="0" w:footer="0" w:gutter="0"/>' +
      pageBordersXml(doc, layout) +
      '<w:cols w:space="0"/></w:sectPr>');

    var documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="' + WNS + '"' + (withGuides ? DOC_GUIDE_NS : '') + '>' +
      '<w:body>' + body.join('') + '</w:body></w:document>';
    var fontNames = GZ.FONTS.map(function (f) { return f.docx; });
    var custom = docFont(doc.text);
    if (fontNames.indexOf(custom) < 0) fontNames.push(custom);
    var fontsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:fonts xmlns:w="' + WNS + '">' + fontNames.map(function (n) {
        return '<w:font w:name="' + xmlEsc(n) + '"><w:altName w:val="' + xmlEsc(n) +
          '"/><w:family w:val="auto"/><w:charset w:val="86"/></w:font>';
      }).join('') + '</w:fonts>';
    var stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="' + WNS + '">' +
      '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="SimSun" w:hAnsi="SimSun" w:eastAsia="宋体"/>' +
      '<w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>';
    var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      (withGuides ? '<Default Extension="png" ContentType="image/png"/>' : '') +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>' +
      '</Types>';
    var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';
    var docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>' +
      guideRels.join('') + '</Relationships>';

    return GZ.Zip.zip([
      { name: '[Content_Types].xml', data: enc(contentTypes) },
      { name: '_rels/.rels', data: enc(rels) },
      { name: 'word/document.xml', data: enc(documentXml) },
      { name: 'word/_rels/document.xml.rels', data: enc(docRels) },
      { name: 'word/styles.xml', data: enc(stylesXml) },
      { name: 'word/fontTable.xml', data: enc(fontsXml) }
    ].concat(guideParts));
  }

  function exportDOCX(doc, layout, opts) {
    assertExportable(doc, layout, opts);
    var bytes = buildDOCX(doc, layout, opts);
    GZ.saveBlob(new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    }), safeName(doc) + '.docx');
  }

  /* ------------------------------ PNG ------------------------------ */
  async function exportPNG(doc, layout, opts) {
    opts = opts || {};
    assertExportable(doc, layout, opts);
    var dpi = opts.dpi || doc.export.dpi || 300;
    var scope = opts.scope || doc.export.pngScope || 'all';
    var lastPage = layout.pages.length - 1;
    function validIndex(i) {
      i = Math.floor(Number(i) || 0);
      return Math.max(0, Math.min(lastPage, i));
    }
    /* 当前页索引可能因页数变少而越界，统一钳制到有效页范围 */
    var indices = scope === 'current' ? [validIndex(opts.currentPage)]
      : layout.pages.map(function (_, i) { return i; });
    for (var k = 0; k < indices.length; k++) {
      var i = validIndex(indices[k]);
      var canvas = document.createElement('canvas');
      GZ.Render.drawPageToCanvas(layout, i, canvas, dpi);
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); });
      GZ.saveBlob(blob, safeName(doc) + '_第' + (i + 1) + '页_' + dpi + 'dpi.png');
      if (k < indices.length - 1) await delay(350);
    }
  }

  GZ.Export = {
    exportPDF: exportPDF, exportDOCX: exportDOCX, exportPNG: exportPNG,
    buildDOCX: buildDOCX, buildPDF: buildPDF, buildPDFBytes: buildPDFBytes,
    checkOverflow: checkOverflow, assertExportable: assertExportable
  };
})();
