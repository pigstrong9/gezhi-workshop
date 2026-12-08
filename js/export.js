/* 格纸工坊 - 导出模块：PDF / DOCX(原生表格) / PNG
 * 三者均从同一 layout 结果生成，保证与预览一致。
 */
(function () {
  'use strict';
  var GZ = (window.GZ = window.GZ || {});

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

  /* ------------------------------ PDF ------------------------------ */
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

  async function exportPDF(doc, layout, dpi) {
    dpi = dpi || doc.export.pdfDpi || 300;
    var metas = [];
    for (var i = 0; i < layout.pages.length; i++) {
      var canvas = document.createElement('canvas');
      GZ.Render.drawPageToCanvas(layout, i, canvas, dpi);
      var dataUrl = canvas.toDataURL('image/jpeg', 0.94);
      var bin = atob(dataUrl.split(',')[1]);
      var jpeg = new Uint8Array(bin.length);
      for (var k = 0; k < bin.length; k++) jpeg[k] = bin.charCodeAt(k);
      metas.push({
        jpeg: jpeg, wpx: canvas.width, hpx: canvas.height,
        wpt: layout.pages[i].width * 72 / 25.4,
        hpt: layout.pages[i].height * 72 / 25.4
      });
    }
    var pdf = buildPDF(metas);
    GZ.saveBlob(new Blob([pdf], { type: 'application/pdf' }), safeName(doc) + '.pdf');
  }

  /* ------------------------------ DOCX ------------------------------ */
  function twips(mm) { return Math.round(mm / 25.4 * 1440); }
  function lineSz(mm) { return Math.max(2, Math.round(mm * 72 / 25.4 * 8)); }
  function hex(c) { return String(c || '#000000').replace('#', '').toUpperCase(); }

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
    var font = GZ.FONTS.filter(function (f) { return f.value === t.fontFamily; })[0];
    var fontName = font ? font.docx : t.fontFamily;
    var rpr = '<w:rPr><w:rFonts w:ascii="' + xmlEsc(fontName) + '" w:hAnsi="' + xmlEsc(fontName) +
      '" w:eastAsia="' + xmlEsc(fontName) + '"/>' +
      (t.bold ? '<w:b/><w:bCs/>' : '') +
      '<w:color w:val="' + hex(t.color) + '"/>' +
      '<w:sz w:val="' + Math.round(t.fontSize * 2) + '"/>' +
      '<w:szCs w:val="' + Math.round(t.fontSize * 2) + '"/></w:rPr>';
    var ppr = '<w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>' +
      '<w:jc w:val="' + (t.align === 'left' ? 'left' : t.align === 'right' ? 'right' : 'center') + '"/></w:pPr>';
    var run = text ? '<w:r>' + rpr + '<w:t xml:space="preserve">' + xmlEsc(text) + '</w:t></w:r>' : '';
    return '<w:tc>' + pr.join('') + '<w:p>' + ppr + run + '</w:p></w:tc>';
  }

  function tableXml(doc, layout, pgIndex) {
    var geo = layout.geo, pg = layout.pages[pgIndex], grid = doc.grid;
    var s = [];
    s.push('<w:tbl><w:tblPr><w:tblW w:w="' + twips(geo.gridW) + '" w:type="dxa"/>');
    if (doc.layout.centerGrid) s.push('<w:jc w:val="center"/>');
    s.push('<w:tblBorders>');
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].forEach(function (side) {
      s.push('<w:' + side + ' w:val="' + (grid.lineStyle === 'dashed' ? 'dashed' : 'single') +
        '" w:sz="' + lineSz(grid.lineWidth) + '" w:color="' + hex(grid.lineColor) + '"/>');
    });
    s.push('</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>');
    for (var c = 0; c < geo.cols; c++) s.push('<w:gridCol w:w="' + twips(geo.colW[c]) + '"/>');
    s.push('</w:tblGrid>');

    for (var r = 0; r < geo.rows; r++) {
      s.push('<w:tr><w:trPr><w:trHeight w:val="' + twips(geo.rowH[r]) + '" w:hRule="exact"/></w:trPr>');
      for (var cc = 0; cc < geo.cols; cc++) {
        var m = pg.owner[r][cc];
        if (!m) { s.push(cellXml(doc, layout, pg, r, cc, null, false)); }
        else if (m.root) { s.push(cellXml(doc, layout, pg, r, cc, m, false)); }
        else if (cc === m.c1 && r > m.r1) { s.push(cellXml(doc, layout, pg, r, cc, m, true)); }
      }
      s.push('</w:tr>');
    }
    s.push('</w:tbl>');
    return s.join('');
  }

  function buildDOCX(doc, layout) {
    var p = doc.page;
    var w = twips(p.width), h = twips(p.height);
    var body = [];
    layout.pages.forEach(function (_, i) {
      if (i > 0) {
        body.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>' +
          '<w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:br w:type="page"/></w:r></w:p>');
      }
      body.push(tableXml(doc, layout, i));
    });
    body.push('<w:sectPr><w:pgSz w:w="' + w + '" w:h="' + h +
      '" w:orient="' + (p.orientation === 'landscape' ? 'landscape' : 'portrait') + '"/>' +
      '<w:pgMar w:top="' + twips(p.marginTop) + '" w:right="' + twips(p.marginRight) +
      '" w:bottom="' + twips(p.marginBottom) + '" w:left="' + twips(p.marginLeft) +
      '" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>');

    var documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:body>' + body.join('') + '</w:body></w:document>';
    var stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="SimSun" w:hAnsi="SimSun" w:eastAsia="宋体"/>' +
      '<w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>';
    var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '</Types>';
    var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';
    var docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';

    return GZ.Zip.zip([
      { name: '[Content_Types].xml', data: enc(contentTypes) },
      { name: '_rels/.rels', data: enc(rels) },
      { name: 'word/document.xml', data: enc(documentXml) },
      { name: 'word/_rels/document.xml.rels', data: enc(docRels) },
      { name: 'word/styles.xml', data: enc(stylesXml) }
    ]);
  }

  function exportDOCX(doc, layout) {
    var bytes = buildDOCX(doc, layout);
    GZ.saveBlob(new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    }), safeName(doc) + '.docx');
  }

  /* ------------------------------ PNG ------------------------------ */
  async function exportPNG(doc, layout, opts) {
    opts = opts || {};
    var dpi = opts.dpi || doc.export.dpi || 300;
    var scope = opts.scope || doc.export.pngScope || 'all';
    var indices = scope === 'current' ? [opts.currentPage || 0]
      : layout.pages.map(function (_, i) { return i; });
    for (var k = 0; k < indices.length; k++) {
      var i = indices[k];
      var canvas = document.createElement('canvas');
      GZ.Render.drawPageToCanvas(layout, i, canvas, dpi);
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); });
      GZ.saveBlob(blob, safeName(doc) + '_第' + (i + 1) + '页_' + dpi + 'dpi.png');
      if (k < indices.length - 1) await delay(350);
    }
  }

  GZ.Export = {
    exportPDF: exportPDF, exportDOCX: exportDOCX, exportPNG: exportPNG,
    buildDOCX: buildDOCX, buildPDF: buildPDF
  };
})();
