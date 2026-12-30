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

  /* 网格类型白名单：rect/square 仅画边框，tianzi/mizi 额外画格内虚线辅助线 */
  GZ.GRID_MODES = ['rect', 'square', 'tianzi', 'mizi'];
  GZ.hasGuides = function (mode) { return mode === 'tianzi' || mode === 'mizi'; };

  /* 数值输入统一限幅：UI 写入与 JSON 导入共用，避免超大行列 / 页码
   * 进入 Layout.build() 后生成百万级单元格并阻塞主线程。 */
  var INPUT_LIMITS = {
    rows: [1, 100], cols: [1, 100], cellW: [2, 50], cellH: [2, 50],
    rowHeight: [2, 100], colWidth: [2, 100], placementPage: [0, 200],
    rowGap: [0, 20], framePadding: [0, 20],
    fontSize: [6, 36], lineWidth: [0.05, 2], margin: [0, 100],
    pageSize: [50, 600], paragraphSpacing: [0, 10]
  };
  /* 颜色只接受标准 #rrggbb：颜色会被拼进 SVG 属性、PDF 指令与 OOXML 的
   * w:color 值，任意字符串可能破坏文档结构，导入时统一白名单校验。 */
  var HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
  GZ.isHexColor = function (v) { return typeof v === 'string' && HEX_COLOR.test(v); };
  GZ.limitInput = function (name, v) {
    var r = INPUT_LIMITS[name];
    if (!r) return v;
    var n = Number(v);
    if (!isFinite(n)) return r[0];
    n = Math.max(r[0], Math.min(r[1], n));
    return (name === 'rows' || name === 'cols') ? Math.round(n) : n;
  };
  function placementIndex(v, max) {
    var n = Math.floor(Number(v));
    return isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
  }
  /* UI 的页码是 1 起，数据层是 0 起；统一在此转换并钳制，
   * 避免 toast / 输入框与 Layout.build() 实际落点不一致。 */
  GZ.normPlacementPage = function (value) {
    var n = parseInt(value, 10);
    if (!isFinite(n) || n < 1) n = 1;
    return GZ.limitInput('placementPage', n - 1) + 1;
  };

  /* 内置模板只保留「田字格」与「课文本」：
   * 课文本以原「连续动作描写」配置为底座（配置仍保留在 newDoc 中，
   * 供兼容旧项目与自检测试），内容空白、字号 18pt。 */
  GZ.TEMPLATES = [
    { key: 'tianzi', name: '田字格' },
    { key: 'lesson', name: '课文本' }
  ];

  function baseDoc() {
    return {
      version: GZ.VERSION,
      projectId: '',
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
        /* 默认保留空行：用户在正文里连敲两次回车，网格上就真的空一行。 */
        preserveBlankLines: true,
        /* 一次性迁移标记：确保「回车=换行、不空行」的默认值只升级一次，
         * 之后用户手动调整的段落间距 / 空行设置不再被覆盖。 */
        spacingV4: true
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
    } else if (template === 'tianzi') {
      doc.name = '田字格';
      doc.grid.rows = 12;
      doc.grid.cols = 7;
      doc.grid.cellW = 16;
      doc.grid.cellH = 16;
      doc.grid.mode = 'tianzi';
      doc.grid.rowGap = 0;
      doc.grid.framePadding = 3;
      doc.content = '';
    } else if (template === 'lesson') {
      /* 课文本：复用「连续动作描写」的页面 / 网格 / 排版底座，内容空白、默认字号 18pt */
      doc = GZ.newDoc('action');
      doc.template = 'lesson';
      doc.name = '课文本';
      doc.content = '';
      doc.text.fontSize = 18;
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
    ['version', 'projectId', 'name', 'template', 'content'].forEach(function (k) {
      if (typeof raw[k] === typeof d[k]) d[k] = raw[k];
    });
    ['page', 'grid', 'text', 'layout', 'export'].forEach(function (group) {
      if (!raw[group] || typeof raw[group] !== 'object') return;
      Object.keys(d[group]).forEach(function (k) {
        if (typeof raw[group][k] === typeof d[group][k]) d[group][k] = raw[group][k];
      });
    });
    if (Array.isArray(raw.merges)) d.merges = raw.merges.filter(function (m) {
      return m && [m.page, m.r1, m.c1, m.r2, m.c2].every(function (v) {
        return typeof v === 'number' && isFinite(v);
      });
    });
    if (Array.isArray(raw.placements)) d.placements = raw.placements.filter(function (p) {
      return p && typeof p === 'object' && typeof p.text === 'string';
    }).map(function (p) {
      /* 页码 / 行 / 列必须是有限整数：非法值归零，避免 NaN 索引使
       * Layout.build() 抛出 TypeError；页码另设上限防止一次导入生成上万页。 */
      return {
        page: placementIndex(p.page, INPUT_LIMITS.placementPage[1]),
        row: placementIndex(p.row, 9999),
        col: placementIndex(p.col, 9999),
        text: p.text
      };
    });
    if (raw.overrides && typeof raw.overrides === 'object') {
      /* key 必须是 "页:行:列" 纯数字且页号不超过 placement 的同一上限，
       * 否则一个 { "9999:0:0": "a" } 就足以让 build 生成上万页并卡死渲染。 */
      Object.keys(raw.overrides).forEach(function (k) {
        var parts = /^(\d+):(\d+):(\d+)$/.exec(k);
        if (!parts) return;
        if (Number(parts[1]) > INPUT_LIMITS.placementPage[1]) return;
        if (typeof raw.overrides[k] === 'string') d.overrides[k] = raw.overrides[k];
      });
    }
    ['rowHeights', 'colWidths'].forEach(function (k) {
      if (raw[k] && typeof raw[k] === 'object') {
        Object.keys(raw[k]).forEach(function (idx) {
          var v = parseFloat(raw[k][idx]);
          if (!isNaN(v) && v > 0) {
            d[k][idx] = GZ.limitInput(k === 'rowHeights' ? 'rowHeight' : 'colWidth', v);
          }
        });
      }
    });
    /* 段落排版定版：回车=换行；空行按「保留空行」开关决定是否占行。
     * spacingV4 只负责把历史遗留的段间距归零；
     * blankLinesV1 负责把「保留空行」默认值从未保留切到保留（只升级一次，
     * 之后用户自己关掉不再被覆盖）。标记名不复用，避免中间态误判。 */
    var ol = raw.layout || {};
    if (ol.spacingV4 !== true) d.layout.paragraphSpacing = 0;
    if (ol.blankLinesV1 !== true) d.layout.preserveBlankLines = true;
    d.layout.blankLinesV1 = true;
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
    if (GZ.GRID_MODES.indexOf(d.grid.mode) < 0) d.grid.mode = 'rect';
    if (!GZ.isHexColor(d.page.bg)) d.page.bg = '#ffffff';
    if (!GZ.isHexColor(d.grid.lineColor)) d.grid.lineColor = '#9099a3';
    if (!GZ.isHexColor(d.text.color)) d.text.color = '#111111';
    d.grid.rows = GZ.limitInput('rows', d.grid.rows);
    d.grid.cols = GZ.limitInput('cols', d.grid.cols);
    d.grid.cellW = GZ.limitInput('cellW', d.grid.cellW);
    d.grid.cellH = GZ.limitInput('cellH', d.grid.cellH);
    d.grid.lineWidth = GZ.limitInput('lineWidth', d.grid.lineWidth);
    d.text.fontSize = GZ.limitInput('fontSize', d.text.fontSize);
    d.layout.paragraphSpacing = GZ.limitInput('paragraphSpacing', d.layout.paragraphSpacing);
    d.page.width = GZ.limitInput('pageSize', d.page.width);
    d.page.height = GZ.limitInput('pageSize', d.page.height);
    ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'].forEach(function (k) {
      d.page[k] = GZ.limitInput('margin', d.page[k]);
    });
    return d;
  };

  /* 符号栏分类：与 WPS「符号」面板一致的分类思路，面向小学语数作业常用符号 */
  function charRange(from, to) {
    var out = [];
    for (var cp = from; cp <= to; cp++) out.push(String.fromCharCode(cp));
    return out;
  }
  GZ.SYMBOL_CATEGORIES = [
    { key: '序号', groups: [
      { label: '带圈', items: ['⓪'].concat(
        charRange(0x2460, 0x2473),   /* ①-⑳ */
        charRange(0x3251, 0x325F),   /* ㉑-㉟ */
        charRange(0x32B1, 0x32BF),   /* ㊱-㊿ */
        charRange(0x24EB, 0x24F4),   /* ⓫-⓴ */
        charRange(0x2776, 0x277F)    /* ❶-❿ */
      ) },
      { label: '括号', items: charRange(0x2474, 0x2487) /* ⑴-⒇ */
        .concat(charRange(0x2488, 0x249B),              /* ⒈-⒛ */
          charRange(0x3220, 0x3229)) },                 /* ㈠-㈩ */
      { label: '罗马', items: charRange(0x2160, 0x216B) /* Ⅰ-Ⅻ */
        .concat(charRange(0x2170, 0x217B)) },           /* ⅰ-ⅻ */
      { label: '汉字', items: ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
        .concat(charRange(0x3280, 0x3289),              /* ㊀-㊉ */
          ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾']) }
    ] },
    { key: '标点', items: ['，', '。', '、', '；', '：', '？', '！', '“', '”', '‘', '’',
      '（', '）', '《', '》', '〈', '〉', '【', '】', '—', '…', '·', '～', '￥', '％', '＃', '＆', '＠'] },
    { key: '数学', items: ['＋', '－', '×', '÷', '＝', '≠', '＜', '＞', '≤', '≥', '≈',
      '±', '√', '∞', '∑', '∫', '°', '′', '″', '‰', '½', '¼', '¾', '∵', '∴', '⊥', '∥'] },
    { key: '单位', items: ['㎡', '㎝', '㎜', '㎞', '㎏', 'ɡ', '㎎', '㎖', '㎗', '℃', '℉',
      '¥', '$', '€', '£', 'm²', 'cm', 'mm', 'kg', 'km', 'mL'] },
    { key: '字母', items: ['ā', 'á', 'ǎ', 'à', 'ē', 'é', 'ě', 'è', 'ī', 'í', 'ǐ', 'ì',
      'ō', 'ó', 'ǒ', 'ò', 'ū', 'ú', 'ǔ', 'ù', 'ǖ', 'ǘ', 'ǚ', 'ǜ',
      'α', 'β', 'γ', 'δ', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'φ', 'ω', 'Δ', 'Θ', 'Π', 'Σ', 'Ω'] },
    { key: '图形', items: ['→', '←', '↑', '↓', '↔', '★', '☆', '●', '○', '■', '□',
      '▲', '△', '♥', '♦', '♣', '♠', '✓', '✗', '✦', '※', '§', '¶'] }
  ];
  GZ.RECENT_SYMBOLS_KEY = '{{SECRET_9w8k3m2q}}';

  /* 在文本指定区间插入符号；返回新文本与新光标位置（UTF-16 偏移，与 textarea 一致） */
  GZ.insertSymbol = function (text, start, end, symbol) {
    var s = String(text || '');
    var a = clampIndex(start, s.length);
    var b = clampIndex(end, s.length);
    if (b < a) { var t = a; a = b; b = t; }
    var sym = String(symbol || '');
    return { text: s.slice(0, a) + sym + s.slice(b), caret: a + sym.length };
  };
  function clampIndex(v, max) {
    var n = Number(v);
    return isFinite(n) ? Math.max(0, Math.min(max, Math.floor(n))) : 0;
  }

  GZ.clone = function (obj) { return JSON.parse(JSON.stringify(obj)); };
})();
