/* 格纸工坊 - 常量、默认配置与内置模板 */
(function () {
  'use strict';
  var GZ = (window.GZ = window.GZ || {});

  GZ.PAPERS = {
    A4: [210, 297],
    A5: [148, 210],
    B5: [176, 250]
  };

  GZ.FONTS = [
    { value: 'SimSun', label: '宋体', docx: '宋体' },
    { value: 'SimHei', label: '黑体', docx: '黑体' },
    { value: 'KaiTi', label: '楷体', docx: '楷体' },
    { value: 'FangSong', label: '仿宋', docx: '仿宋' },
    { value: 'Microsoft YaHei', label: '微软雅黑', docx: '微软雅黑' },
    /* 随项目附带的本地字体：file:// 断网下也能在预览 / PNG / PDF 中正确显示 */
    { value: '方正楷体简体', label: '方正楷体简体（内置）', docx: '方正楷体简体', local: true }
  ];

  GZ.STORAGE_KEY = 'gezhi-workshop/doc/v1';
  GZ.VERSION = '1.1.0';

  GZ.TEMPLATES = [
    { key: 'note', name: '留言条' },
    { key: 'action', name: '连续动作描写' },
    { key: 'blank', name: '空白矩形格' }
  ];

  function baseDoc() {
    return {
      version: GZ.VERSION,
      name: '未命名文档',
      template: 'blank',
      page: {
        /* auto：纸张尺寸由网格内容与页边距实时推算，不固定为 A4 */
        size: 'auto',
        orientation: 'portrait',
        /* 自动纸张：14 列×10 + 上下左右各 10 + 2 mm 安全余量 = 162×176 */
        width: 162,
        height: 176,
        marginTop: 10,
        marginRight: 10,
        marginBottom: 10,
        marginLeft: 10,
        bg: '#ffffff'
      },
      grid: {
        /* 默认 13 行（竖）× 14 列（横），行间距 2 mm */
        rows: 13,
        cols: 14,
        cellW: 10,
        cellH: 10,
        lineColor: '#9099a3',
        lineWidth: 0.25,
        lineStyle: 'solid',
        mode: 'rect',
        rowGap: 2,
        /* 行间空白带内是否延续竖向分隔线 */
        gapVertical: true,
        /* 网格外框与格子之间的留白；0 表示不绘制外框 */
        framePadding: 3
      },
      text: {
        fontFamily: '方正楷体简体',
        fontSize: 11,
        color: '#111111',
        bold: false,
        align: 'center',
        valign: 'middle',
        autoFit: true,
        spaceMode: 'cell'
      },
      layout: {
        mode: 'auto',
        paragraphSpacing: 0,
        centerGrid: true,
        preserveBlankLines: true
      },
      content: '',
      merges: [],
      placements: [],
      overrides: {},
      rowHeights: {},
      colWidths: {},
      export: { dpi: 300, pdfDpi: 300, pngScope: 'all', pdfMode: 'bitmap' }
    };
  }

  GZ.baseDoc = baseDoc;

  GZ.newDoc = function (template) {
    var doc = baseDoc();
    doc.template = template || 'blank';

    if (template === 'note') {
      doc.name = '留言条';
      doc.page = {
        size: 'auto', orientation: 'portrait', width: 162, height: 176,
        marginTop: 10, marginRight: 10, marginBottom: 10, marginLeft: 10,
        bg: '#ffffff'
      };
      doc.grid.rows = 13;
      doc.grid.cols = 14;
      doc.grid.cellW = 10;
      doc.grid.cellH = 10;
      doc.content = '李老师：\n\n我来办公室还书，您不在。书放在您的办公桌上了。';
      /* 13 列时日期占 8 格：起点列改为 5，且不再放在最后一行，
       * 避免写完最后一格后 advance 产生空白页 */
      doc.placements = [
        { page: 0, row: 11, col: 10, text: '小明' },
        { page: 0, row: 12, col: 5, text: '11月30日下午' }
      ];
    } else if (template === 'action') {
      doc.name = '连续动作描写';
      doc.grid.rows = 13;
      doc.grid.cols = 14;
      doc.grid.cellW = 10;
      doc.grid.cellH = 10;
      doc.content = '我放下书包，拿出课本，坐在椅子上朗读。\n\n老师拿起粉笔，转过身写下生字。\n\n我推开窗户，伸出双手接住飘落的雪花。';
    } else {
      doc.name = '空白矩形格';
      doc.grid.rows = 13;
      doc.grid.cols = 14;
      doc.grid.cellW = 10;
      doc.grid.cellH = 10;
      doc.content = '';
    }
    return doc;
  };

  /** 兼容旧版本 / 手工编辑的 JSON：补齐缺失字段 */
  GZ.normalizeDoc = function (raw) {
    var d = baseDoc();
    if (!raw || typeof raw !== 'object') return d;
    var rawVersion = raw.version;
    var currentVersion = d.version;
    ['version', 'name', 'template', 'content'].forEach(function (k) {
      if (typeof raw[k] === typeof d[k]) d[k] = raw[k];
    });
    ['page', 'grid', 'text', 'layout', 'export'].forEach(function (group) {
      if (!raw[group] || typeof raw[group] !== 'object') return;
      Object.keys(d[group]).forEach(function (k) {
        if (typeof raw[group][k] === typeof d[group][k]) d[group][k] = raw[group][k];
      });
    });
    if (Array.isArray(raw.merges)) d.merges = raw.merges.filter(function (m) {
      return m && [m.page, m.r1, m.c1, m.r2, m.c2].every(function (v) { return typeof v === 'number'; });
    });
    if (Array.isArray(raw.placements)) d.placements = raw.placements.filter(function (p) {
      return p && typeof p.text === 'string';
    });
    if (raw.overrides && typeof raw.overrides === 'object') {
      Object.keys(raw.overrides).forEach(function (k) {
        if (typeof raw.overrides[k] === 'string') d.overrides[k] = raw.overrides[k];
      });
    }
    ['rowHeights', 'colWidths'].forEach(function (k) {
      if (raw[k] && typeof raw[k] === 'object') {
        Object.keys(raw[k]).forEach(function (idx) {
          var v = parseFloat(raw[k][idx]);
          if (!isNaN(v) && v > 0) d[k][idx] = v;
        });
      }
    });
    /* 旧版本本地存档若仍是「14 行×13 列、行间距 0、边距 18、A4」，
     * 升级时套用本版默认设置；用户自行改过的值保持不变。 */
    if (rawVersion && rawVersion !== currentVersion) {
      var og = raw.grid || {}, op = raw.page || {};
      if (og.rows === 14 && og.cols === 13) { d.grid.rows = 13; d.grid.cols = 14; }
      if (!(og.rowGap > 0)) d.grid.rowGap = 2;
      ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'].forEach(function (k) {
        if (op[k] === 18) d.page[k] = 10;
      });
      if (op.size === 'A4') d.page.size = 'auto';
    }
    /* 已移除的字体统一映射到内置字体；旧版默认宋体也升级为新默认，
     * 其他用户自选字体保持不变。 */
    if (d.text.fontFamily === '方正教材规范楷体' ||
        (rawVersion && rawVersion !== currentVersion && d.text.fontFamily === 'SimSun')) {
      d.text.fontFamily = '方正楷体简体';
    }
    d.grid.rows = Math.max(1, Math.min(100, Math.round(d.grid.rows)));
    d.grid.cols = Math.max(1, Math.min(100, Math.round(d.grid.cols)));
    d.grid.cellW = Math.max(2, d.grid.cellW);
    d.grid.cellH = Math.max(2, d.grid.cellH);
    return d;
  };

  GZ.clone = function (obj) { return JSON.parse(JSON.stringify(obj)); };
})();
