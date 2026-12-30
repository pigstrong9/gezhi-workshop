/* 格纸工坊自检：验收场景 1-5 的自动化断言 */
(function () {
  'use strict';
  var GZ = window.GZ;
  var results = [];
  function check(name, cond, detail) {
    results.push({ name: name, ok: !!cond, detail: detail || '' });
  }
  function row(pg, r) { return pg.cells[r].join(''); }
  function finish() {
    var pass = results.filter(function (r) { return r.ok; }).length;
    var lines = results.map(function (r) {
      return (r.ok ? '[PASS] ' : '[FAIL] ') + r.name + (r.detail ? '  → ' + r.detail : '');
    });
    lines.unshift('通过 ' + pass + ' / ' + results.length + '\n');
    var el = document.getElementById('out');
    el.textContent = lines.join('\n');
  }

  try {
    /* ---- 测试 1：留言条 ---- */
    var d1 = GZ.newDoc('note');
    var L1 = GZ.Layout.build(d1);
    var p1 = L1.pages[0];
    check('T1 单页', L1.pages.length === 1, '页数=' + L1.pages.length);
    check('T1 标题逐格', row(p1, 0).slice(0, 4) === '李老师：', row(p1, 0).slice(0, 4));
    check('T1 空行按回车保留', row(p1, 1) === '', '第2行="' + row(p1, 1) + '"');
    check('T1 正文自动换行', row(p1, 2).indexOf('我来办公室还书') >= 0 && row(p1, 3).indexOf('在您的办公桌上了') >= 0, row(p1, 3));
    check('T1 中文标点保留', row(p1, 0).indexOf('：') >= 0 && row(p1, 2).indexOf('，') >= 0);
    check('T1 署名右下角', p1.cells[11][10] === '小' && p1.cells[11][11] === '明', row(p1, 11));
    check('T1 日期右下角', row(p1, 12) === '11月30日下午', row(p1, 12));
    var prim1 = GZ.Render.primitives(L1, 0);
    var rects1 = prim1.filter(function (x) { return x.t === 'rect'; }).length;
    check('T1 无田字格辅助线', rects1 === d1.grid.rows * d1.grid.cols && prim1.every(function (x) {
      return x.t === 'bg' || x.t === 'rect' || x.t === 'frame' || x.t === 'vline' || x.t === 'text';
    }), '边框数=' + rects1 + '，期望=' + (d1.grid.rows * d1.grid.cols));
    check('T1 SVG 可渲染', GZ.Render.toSVG(L1, 0).indexOf('<svg') === 0);

    /* 默认文档：首次打开是一张空白田字格，且默认保留空行 */
    var rawBackup = localStorage.getItem(GZ.STORAGE_KEY);
    localStorage.removeItem(GZ.STORAGE_KEY);
    var fresh = GZ.Store.load();
    check('T1 首次打开为空白田字格', fresh.content === '' && fresh.grid.mode === 'tianzi' &&
      fresh.grid.rows === 12 && fresh.grid.cols === 7,
      'content=' + JSON.stringify(fresh.content) + ' 网格=' + fresh.grid.rows + '×' + fresh.grid.cols +
      ' 类型=' + fresh.grid.mode);
    check('T1 默认保留空行', fresh.layout.preserveBlankLines === true);
    if (rawBackup !== null) localStorage.setItem(GZ.STORAGE_KEY, rawBackup);

    /* ---- 测试 2：连续动作描写 ---- */
    var d2 = GZ.newDoc('action');
    var L2 = GZ.Layout.build(d2);
    var p2 = L2.pages[0];
    check('T2 第一段', row(p2, 0).slice(0, 5) === '我放下书包', row(p2, 0).slice(0, 8));
    check('T2 段落空行保留', row(p2, 2) === '', '第3行="' + row(p2, 2).slice(0, 8) + '"');
    check('T2 第二段', row(p2, 3).slice(0, 6) === '老师拿起粉笔' && row(p2, 3).indexOf('转过身写下生字') >= 0, row(p2, 3).slice(0, 8));
    check('T2 第三段', row(p2, 6).slice(0, 5) === '我推开窗户', row(p2, 6).slice(0, 8));
    check('T2 字节对应格', GZ.Layout.build(d2).stats.used > 40, '已用=' + L2.stats.used);

    /* ---- 测试 3：自定义网格 ---- */
    var d3 = GZ.newDoc('blank');
    d3.page.size = 'A4'; d3.page.orientation = 'portrait';
    d3.page.width = 210; d3.page.height = 297;
    d3.grid.rows = 15; d3.grid.cols = 18;
    d3.grid.cellW = 8; d3.grid.cellH = 10;
    d3.grid.lineWidth = 0.5;
    d3.content = '自定义网格排版测试，一行文字逐格排列。';
    var L3 = GZ.Layout.build(d3);
    check('T3 网格尺寸', Math.abs(L3.stats.gridW - 144) < 0.01 && Math.abs(L3.stats.gridH - 178) < 0.01,
      L3.stats.gridW + '×' + L3.stats.gridH);
    check('T3 不溢出', !L3.stats.overflow);
    check('T3 排版正确', row(L3.pages[0], 0).slice(0, 9) === '自定义网格排版测试', row(L3.pages[0], 0).slice(0, 10));
    check('T3 线宽生效', GZ.Render.primitives(L3, 0).filter(function (x) { return x.t === 'rect'; })[0].sw === 0.5);

    /* ---- 测试 4：合并 / 拆分 / 行高列宽 ---- */
    var d4 = GZ.clone(d3);
    d4.merges = [
      { page: 0, r1: 0, c1: 0, r2: 0, c2: 2 },
      { page: 0, r1: 2, c1: 3, r2: 4, c2: 3 }
    ];
    d4.rowHeights[0] = 14;
    d4.colWidths[5] = 12;
    var L4 = GZ.Layout.build(d4);
    var rects4 = GZ.Render.primitives(L4, 0).filter(function (x) { return x.t === 'rect'; }).length;
    check('T4 合并改变网格结构', rects4 === 15 * 18 - 2 - 2, '边框数=' + rects4);
    check('T4 行高列宽生效', Math.abs(L4.geo.rowH[0] - 14) < 0.01 && Math.abs(L4.geo.colW[5] - 12) < 0.01);
    check('T4 合并后文字不丢失', L4.stats.used > 0, '已用=' + L4.stats.used);

    /* ---- 测试 5：DOCX 原生表格 ---- */
    var bytes = GZ.Export.buildDOCX(d4, L4);
    var xml = new TextDecoder('utf-8').decode(bytes);
    check('DOCX ZIP 头', bytes[0] === 0x50 && bytes[1] === 0x4b, '首字节=' + bytes[0] + ',' + bytes[1]);
    check('DOCX 原生表格', xml.indexOf('<w:tbl>') >= 0);
    check('DOCX 单元格数量', (xml.match(/<w:tc>/g) || []).length === 520,
      'w:tc 数量=' + (xml.match(/<w:tc>/g) || []).length);
    check('DOCX 横向合并 gridSpan', xml.indexOf('<w:gridSpan w:val="3"/>') >= 0);
    check('DOCX 纵向合并 vMerge', xml.indexOf('<w:vMerge w:val="restart"/>') >= 0 && xml.indexOf('<w:vMerge/>') >= 0);
    check('DOCX 中文字体', xml.indexOf('宋体') >= 0);
    check('DOCX 页面尺寸', xml.indexOf('<w:pgSz') >= 0 && xml.indexOf('w:w="11906"') >= 0, 'A4=11906 twips');
    check('DOCX 表格边框', xml.indexOf('<w:tblBorders>') >= 0 && xml.indexOf('w:insideV') >= 0);
    check('DOCX 中文内容', xml.indexOf('>自</w:t>') >= 0 && xml.indexOf('>义</w:t>') >= 0 && xml.indexOf('>测</w:t>') >= 0);

    /* ---- 测试 6：PDF ---- */
    var canvas = document.createElement('canvas');
    GZ.Render.drawPageToCanvas(L1, 0, canvas, 72);
    var dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    var bin = atob(dataUrl.split(',')[1]);
    var jpeg = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i);
    var pdf = GZ.Export.buildPDF([{
      jpeg: jpeg, wpx: canvas.width, hpx: canvas.height,
      wpt: L1.pages[0].width * 72 / 25.4, hpt: L1.pages[0].height * 72 / 25.4
    }]);
    var pdfText = new TextDecoder('latin1').decode(pdf);
    check('PDF 文件头', pdfText.indexOf('%PDF-1.4') === 0);
    var expectWpt = (L1.pages[0].width * 72 / 25.4).toFixed(2);
    var expectHpt = (L1.pages[0].height * 72 / 25.4).toFixed(2);
    check('PDF 自动纸张 MediaBox', pdfText.indexOf('/MediaBox [0 0 ' + expectWpt + ' ' + expectHpt + ']') >= 0,
      L1.pages[0].width + '×' + L1.pages[0].height + 'mm');
    check('PDF 图像嵌入', pdfText.indexOf('/DCTDecode') >= 0 && pdfText.indexOf('/Im0 Do') >= 0);
    check('PDF xref 完整', pdfText.indexOf('xref\n0 ') > 0 && pdfText.indexOf('%%EOF') > 0);

    /* ---- 测试 7：PNG 画布 ---- */
    var c2 = document.createElement('canvas');
    var ctx2 = c2.getContext('2d');
    var observedAlign = null, origFillText = ctx2.fillText;
    ctx2.fillText = function () { observedAlign = this.textAlign; return origFillText.apply(this, arguments); };
    GZ.Render.drawPageToCanvas(L1, 0, c2, 300);
    ctx2.fillText = origFillText;
    var pxW = Math.round(L1.pages[0].width * 300 / 25.4);
    var pxH = Math.round(L1.pages[0].height * 300 / 25.4);
    check('PNG 300dpi 尺寸', c2.width === pxW && c2.height === pxH, c2.width + '×' + c2.height);
    check('Canvas 水平居中映射', observedAlign === 'center', 'textAlign=' + observedAlign);
    var c3 = document.createElement('canvas');
    GZ.Render.drawPageToCanvas(L1, 0, c3, 72);
    var img = c3.getContext('2d').getImageData(0, 0, c3.width, c3.height).data;
    var nonWhite = 0;
    for (var k = 0; k < img.length; k += 4) if (img[k] < 230 || img[k + 1] < 230 || img[k + 2] < 230) nonWhite++;
    check('PNG 含线条与文字', nonWhite > 300, '非白像素=' + nonWhite);

    /* ---- 测试 8：自动分页 ---- */
    var d8 = GZ.newDoc('blank');
    d8.grid.rows = 10; d8.grid.cols = 10;
    d8.content = new Array(141).join('文');
    var L8 = GZ.Layout.build(d8);
    check('自动分页', L8.pages.length === 2, '页数=' + L8.pages.length);
    check('分页后数据完整', L8.stats.used === 140, '已用=' + L8.stats.used);

    /* ---- 测试 9：自由排版 / 空格模式 ---- */
    var d9 = GZ.newDoc('blank');
    d9.content = '不该自动出现';
    d9.layout.mode = 'free';
    d9.overrides = { '0:0:0': '测', '0:1:2': '试' };
    var L9 = GZ.Layout.build(d9);
    check('自由排版不自动填充', row(L9.pages[0], 0).indexOf('不') < 0 && L9.pages[0].cells[0][0] === '测' && L9.pages[0].cells[1][2] === '试');
    var d10 = GZ.newDoc('blank');
    d10.content = 'a b';
    d10.text.spaceMode = 'gap';
    check('空格不占格', row(GZ.Layout.build(d10).pages[0], 0).slice(0, 2) === 'ab');
    d10.text.spaceMode = 'cell';
    check('空格占一格', row(GZ.Layout.build(d10).pages[0], 0).slice(0, 3) === 'a b');

    /* ---- 测试 10：多页导出 ---- */
    var multiDocx = new TextDecoder('utf-8').decode(GZ.Export.buildDOCX(d8, L8));
    check('DOCX 多页分页符', (multiDocx.match(/<w:br w:type="page"\/>/g) || []).length === L8.pages.length - 1);
    var multiPdf = new TextDecoder('latin1').decode(GZ.Export.buildPDF([
      { jpeg: jpeg, wpx: canvas.width, hpx: canvas.height, wpt: 595.28, hpt: 841.89 },
      { jpeg: jpeg, wpx: canvas.width, hpx: canvas.height, wpt: 595.28, hpt: 841.89 }
    ]));
    check('PDF 多页计数', multiPdf.indexOf('/Count 2') >= 0);

    /* ---- 测试 11：整行写满后的回车不多出空行 ---- */
    var d11 = GZ.newDoc('blank');
    d11.placements = [];
    d11.grid.rows = 6; d11.grid.cols = 6; d11.grid.rowGap = 0;
    d11.content = new Array(7).join('文') + '\n' + new Array(7).join('库') + '\n短句';
    var p11 = GZ.Layout.build(d11).pages[0];
    check('T11 满行段落不产生空行', row(p11, 0) === '文文文文文文' && row(p11, 1) === '库库库库库库' &&
      row(p11, 2).slice(0, 2) === '短句', '第2行="' + row(p11, 1) + '" 第3行="' + row(p11, 2) + '"');

    /* 满行 + 页末：换行不得多出空白页 */
    var d11b = GZ.clone(d11);
    d11b.grid.rows = 2;
    d11b.content = new Array(7).join('文') + '\n尾';
    var L11b = GZ.Layout.build(d11b);
    check('T11 页末满行不产生空白页', L11b.pages.length === 1 && L11b.pages[0].cells[1][0] === '尾',
      '页数=' + L11b.pages.length);

    /* 满行 + 段间距：只按段间距空行，不能因满行再叠一行 */
    var d11e = GZ.clone(d11);
    d11e.content = new Array(7).join('文') + '\n库';
    d11e.layout.paragraphSpacing = 1;
    var p11e = GZ.Layout.build(d11e).pages[0];
    check('T11 满行 + 段间距只空一行', row(p11e, 0) === '文文文文文文' && row(p11e, 1) === '' &&
      row(p11e, 2).slice(0, 1) === '库' && row(p11e, 3) === '',
      '第2行="' + row(p11e, 1) + '" 第3行="' + row(p11e, 2) + '"');

    /* 段间距 / 保留空行仍然生效 */
    var d11c = GZ.clone(d11);
    d11c.content = '甲乙\n丙丁';
    d11c.layout.paragraphSpacing = 1;
    var p11c = GZ.Layout.build(d11c).pages[0];
    check('T11 段间距 1 行仍保留空行', row(p11c, 0).slice(0, 2) === '甲乙' && row(p11c, 1) === '' &&
      row(p11c, 2).slice(0, 2) === '丙丁', '第2行="' + row(p11c, 1) + '"');
    var d11d = GZ.clone(d11);
    d11d.content = '甲乙\n\n丙丁';
    d11d.layout.preserveBlankLines = true;
    var p11d = GZ.Layout.build(d11d).pages[0];
    check('T11 保留空行仍生效', row(p11d, 0).slice(0, 2) === '甲乙' && row(p11d, 1) === '' &&
      row(p11d, 2).slice(0, 2) === '丙丁', '第2行="' + row(p11d, 1) + '"');

    /* ---- 测试 12：本地存储往返 ---- */
    var raw = localStorage.getItem(GZ.STORAGE_KEY);
    GZ.Store.save(d3);
    var loaded = GZ.Store.load();
    check('本地存储往返', loaded.grid.rows === 15 && loaded.grid.cols === 18 && loaded.content === d3.content);
    if (raw === null) localStorage.removeItem(GZ.STORAGE_KEY);
    else localStorage.setItem(GZ.STORAGE_KEY, raw);

    /* ---- 测试 13：田字格 / 米字格辅助线 ---- */
    var d13 = GZ.newDoc('tianzi');
    check('T13 田字格模板', d13.grid.mode === 'tianzi' && d13.grid.rows === 12 &&
      d13.grid.cols === 7 && d13.grid.cellW === d13.grid.cellH && d13.grid.rowGap === 0);
    var L13 = GZ.Layout.build(d13);
    var guide13 = GZ.Render.primitives(L13, 0).filter(function (x) { return x.t === 'guide'; });
    check('T13 每格两条虚线十字', guide13.length === d13.grid.rows * d13.grid.cols * 2,
      '辅助线=' + guide13.length);
    var svg13 = GZ.Render.toSVG(L13, 0);
    check('T13 辅助线虚线且不拦截点击',
      svg13.indexOf('stroke-dasharray') >= 0 && svg13.indexOf('pointer-events="none"') >= 0);
    var d13m = GZ.clone(d13);
    d13m.grid.mode = 'mizi';
    var guideM = GZ.Render.primitives(GZ.Layout.build(d13m), 0).filter(function (x) { return x.t === 'guide'; });
    check('T13 米字格每格四条辅助线', guideM.length === d13.grid.rows * d13.grid.cols * 4,
      '辅助线=' + guideM.length);
    var d13b = GZ.clone(d13);
    d13b.grid.rows = 3; d13b.grid.cols = 3;
    d13b.merges = [{ page: 0, r1: 0, c1: 0, r2: 0, c2: 1 }];
    var guideB = GZ.Render.primitives(GZ.Layout.build(d13b), 0).filter(function (x) { return x.t === 'guide'; });
    check('T13 合并格不画辅助线', guideB.length === (9 - 1) * 2, '辅助线=' + guideB.length);
    var d13n = GZ.clone(d13); d13n.grid.mode = 'evil';
    check('T13 非法网格类型回落', GZ.normalizeDoc(d13n).grid.mode === 'rect');

    /* ---- 测试 14：内置模板清单与课文本 ---- */
    var keys = GZ.TEMPLATES.map(function (t) { return t.key; });
    check('T14 内置模板仅田字格与课文本', keys.join(',') === 'tianzi,lesson', keys.join(','));
    var dAct = GZ.newDoc('action');
    var d14 = GZ.newDoc('lesson');
    check('T14 课文本以连续动作描写为底座',
      d14.name === '课文本' && d14.template === 'lesson' &&
      d14.grid.rows === dAct.grid.rows && d14.grid.cols === dAct.grid.cols &&
      d14.grid.cellW === dAct.grid.cellW && d14.grid.cellH === dAct.grid.cellH &&
      d14.grid.mode === dAct.grid.mode && d14.grid.rowGap === dAct.grid.rowGap &&
      d14.page.width === dAct.page.width && d14.page.height === dAct.page.height &&
      d14.layout.preserveBlankLines === dAct.layout.preserveBlankLines);
    check('T14 课文本内容空白且字号 18', d14.content === '' && d14.text.fontSize === 18 &&
      d14.placements.length === 0 && d14.merges.length === 0,
      '字号=' + d14.text.fontSize + ' 内容长度=' + d14.content.length);
    check('T14 课文本布局可渲染', GZ.Render.toSVG(GZ.Layout.build(d14), 0).indexOf('<svg') === 0);

    /* ---- 测试 15：浏览器缓存项目清单 ---- */
    var oldProjects = localStorage.getItem(GZ.PROJECTS_KEY);
    localStorage.removeItem(GZ.PROJECTS_KEY);
    var pa = GZ.newDoc('tianzi'); pa.name = '冲刺冲刺吃';
    var pb = GZ.newDoc('lesson'); pb.name = '课文本练习';
    var r1 = GZ.Store.saveProject(pa);
    var r2 = GZ.Store.saveProject(pb);
    var plist = GZ.Store.listProjects();
    check('T15 新建项目逐个入缓存清单', r1.ok && r2.ok && plist.length === 2 &&
      plist.map(function (x) { return x.name; }).sort().join(',') === '冲刺冲刺吃,课文本练习',
      '数量=' + plist.length);
    check('T15 项目 ID 可随文档归一化保留',
      typeof pa.projectId === 'string' && GZ.normalizeDoc(pa).projectId === pa.projectId);
    pa.name = '冲刺冲刺吃（改名）';
    var r3 = GZ.Store.saveProject(pa);
    check('T15 同名 ID 更新不产生重复条目', r3.ok && r3.count === 2 &&
      GZ.Store.getProject(pa.projectId).name === '冲刺冲刺吃（改名）');
    check('T15 删除项目', GZ.Store.deleteProject(pb.projectId) &&
      GZ.Store.listProjects().length === 1 && GZ.Store.getProject(pb.projectId) === null);
    if (oldProjects === null) localStorage.removeItem(GZ.PROJECTS_KEY);
    else localStorage.setItem(GZ.PROJECTS_KEY, oldProjects);

    /* ---- 测试 16：符号栏数据与光标插入 ---- */
    var cats = GZ.SYMBOL_CATEGORIES || [];
    check('T16 符号分类完整且非空', cats.length >= 6 &&
      cats.every(function (c) {
        return (c.items && c.items.length >= 10) || (c.groups && c.groups.length >= 2);
      }), '分类=' + cats.length);
    var allSymbols = cats.reduce(function (acc, c) {
      return acc.concat(c.items || [], (c.groups || []).reduce(function (g, x) {
        return g.concat(x.items);
      }, []));
    }, []);
    check('T16 常用符号覆盖', ['①', '，', '×', '℃', 'ā', '★'].every(function (s) {
      return allSymbols.indexOf(s) >= 0;
    }));
    check('T16 序号符号扩充（带圈/括号/罗马/汉字）',
      ['⓪', '①', '⑳', '㉑', '㊿', '⓫', '❿', '⑴', '⒇', '⒈', '㈠', 'Ⅰ', 'Ⅻ', 'ⅻ', '㊀', '壹']
        .every(function (s) { return allSymbols.indexOf(s) >= 0; }) &&
      allSymbols.length >= 180, '符号总数=' + allSymbols.length);
    var ins1 = GZ.insertSymbol('语文', 1, 1, '①');
    check('T16 光标处插入符号', ins1.text === '语①文' && ins1.caret === 2, ins1.text + ' / ' + ins1.caret);
    var ins2 = GZ.insertSymbol('abcde', 1, 3, '×');
    check('T16 选中文本替换为符号', ins2.text === 'a×de' && ins2.caret === 2, ins2.text + ' / ' + ins2.caret);
    var ins3 = GZ.insertSymbol('abc', 99, 99, '☆');
    check('T16 越界光标钳制到末尾', ins3.text === 'abc☆' && ins3.caret === 4, ins3.text);
  } catch (e) {
    results.push({ name: '自检执行异常', ok: false, detail: e.message + '\n' + e.stack });
  }

  finish();
})();
