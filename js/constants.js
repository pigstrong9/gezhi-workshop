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
    { value: 'Microsoft YaHei', label: '微软雅黑', docx: '微软雅黑' }
  ];

  GZ.STORAGE_KEY = 'gezhi-workshop/doc/v1';
  GZ.VERSION = '1.0.0';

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
        size: 'A4',
        orientation: 'portrait',
        width: 210,
        height: 297,
        marginTop: 18,
        marginRight: 18,
        marginBottom: 18,
        marginLeft: 18,
        bg: '#ffffff'
      },
      grid: {
        rows: 20,
        cols: 15,
        cellW: 10,
        cellH: 10,
        lineColor: '#9099a3',
        lineWidth: 0.25,
        lineStyle: 'solid',
        mode: 'rect'
      },
      text: {
        fontFamily: 'SimSun',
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
      export: { dpi: 300, pdfDpi: 300, pngScope: 'all' }
    };
  }

  GZ.baseDoc = baseDoc;

  GZ.newDoc = function (template) {
    var doc = baseDoc();
    doc.template = template || 'blank';

    if (template === 'note') {
      doc.name = '留言条';
      doc.page = {
        size: 'A4', orientation: 'portrait', width: 210, height: 297,
        marginTop: 18, marginRight: 18, marginBottom: 18, marginLeft: 18,
        bg: '#ffffff'
      };
      doc.grid.rows = 20;
      doc.grid.cols = 15;
      doc.grid.cellW = 10;
      doc.grid.cellH = 10;
      doc.content = '李老师：\n\n我来办公室还书，您不在。书放在您的办公桌上了。';
      doc.placements = [
        { page: 0, row: 16, col: 10, text: '小明' },
        { page: 0, row: 17, col: 7, text: '11月30日下午' }
      ];
    } else if (template === 'action') {
      doc.name = '连续动作描写';
      doc.grid.rows = 22;
      doc.grid.cols = 16;
      doc.grid.cellW = 9;
      doc.grid.cellH = 10;
      doc.content = '我放下书包，拿出课本，坐在椅子上朗读。\n\n老师拿起粉笔，转过身写下生字。\n\n我推开窗户，伸出双手接住飘落的雪花。';
    } else {
      doc.name = '空白矩形格';
      doc.grid.rows = 24;
      doc.grid.cols = 16;
      doc.grid.cellW = 9;
      doc.grid.cellH = 10;
      doc.content = '';
    }
    return doc;
  };

  /** 兼容旧版本 / 手工编辑的 JSON：补齐缺失字段 */
  GZ.normalizeDoc = function (raw) {
    var d = baseDoc();
    if (!raw || typeof raw !== 'object') return d;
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
    d.grid.rows = Math.max(1, Math.min(100, Math.round(d.grid.rows)));
    d.grid.cols = Math.max(1, Math.min(100, Math.round(d.grid.cols)));
    d.grid.cellW = Math.max(2, d.grid.cellW);
    d.grid.cellH = Math.max(2, d.grid.cellH);
    return d;
  };

  GZ.clone = function (obj) { return JSON.parse(JSON.stringify(obj)); };
})();
