/* P2-1 与多标签页删除复活回归：删除失败路径 + 跨标签页一致性 */
(function () {
  'use strict';
  var results = [];
  function check(name, cond, detail) {
    results.push({ name: name, ok: !!cond, detail: detail || '' });
  }
  var getOut = global.document.getElementById;
  var noop = function () {};
  function el() {
    return {
      textContent: '', hidden: false, value: '', innerHTML: '', disabled: false,
      dataset: {}, style: {}, options: [],
      classList: { toggle: noop, add: noop, remove: noop, contains: function () { return false; } },
      appendChild: noop, addEventListener: noop, setAttribute: noop,
      getAttribute: function () { return null; }, focus: noop, replaceChildren: noop,
      querySelector: function () { return el(); },
      querySelectorAll: function () { return []; }
    };
  }
  var els = {};
  global.document = {
    readyState: 'loading',
    addEventListener: noop,
    getElementById: function (id) { return els[id] || (els[id] = el()); },
    createElement: function () { return el(); },
    querySelector: function () { return el(); },
    querySelectorAll: function () { return []; }
  };
  var listeners = {};
  global.addEventListener = function (type, fn) {
    if (!listeners[type]) listeners[type] = [];
    listeners[type].push(fn);
  };
  global.dispatchEvent = function (evt) {
    (listeners[evt.type] || []).forEach(function (fn) { fn(evt); });
  };

  var confirmValue = true;
  window.GZ.UI = {
    /* 同步 thenable：使删除确认的异步分支可在同步自检中直接断言 */
    confirm: function () {
      return { then: function (cb) { cb(confirmValue); return this; } };
    }
  };
  require('../js/app.js');

  var GZ = window.GZ;
  var app = GZ.app;
  var orig = {
    listProjects: GZ.Store.listProjects,
    getProject: GZ.Store.getProject,
    deleteProject: GZ.Store.deleteProject,
    save: GZ.Store.save,
    saveProject: GZ.Store.saveProject,
    UI: GZ.UI
  };

  function setup() {
    document.getElementById('toast').textContent = '';
    var a = GZ.newDoc('tianzi'); a.projectId = 'p1'; a.name = '项目A';
    var b = GZ.newDoc('lesson'); b.projectId = 'p2'; b.name = '项目B';
    app.doc = a;
    var items = [
      { id: 'p1', name: '项目A', updatedAt: 2, doc: a },
      { id: 'p2', name: '项目B', updatedAt: 1, doc: b }
    ];
    GZ.Store.listProjects = function () { return items.slice(); };
    GZ.Store.getProject = function (id) {
      var hit = items.filter(function (it) { return it.id === id; })[0];
      return hit ? GZ.clone(hit.doc) : null;
    };
    GZ.Store.save = function () { return true; };
    GZ.Store.saveProject = function () { return { ok: true, id: 'p1', count: items.length }; };
    return { a: a, b: b, getItems: function () { return items; }, setItems: function (v) { items = v; } };
  }

  try {
    /* ---- P2-1：删除失败路径 ---- */
    var s1 = setup();
    var deleteCalls = 0;
    GZ.Store.deleteProject = function () { deleteCalls++; return false; };
    confirmValue = true;
    app.deleteCurrentProject();
    check('P2-1 删除失败提示存储异常', document.getElementById('toast').textContent === '删除失败：本地存储写入异常',
      document.getElementById('toast').textContent);
    check('P2-1 删除失败不切换当前项目', app.doc === s1.a && app.doc.name === '项目A', app.doc.name);
    check('P2-1 删除失败不提示已删除', document.getElementById('toast').textContent.indexOf('已删除') < 0 && deleteCalls === 1);

    var s2 = setup();
    deleteCalls = 0;
    GZ.Store.deleteProject = function () { deleteCalls++; return true; };
    confirmValue = false;
    app.deleteCurrentProject();
    check('P2-1 取消删除不落盘', deleteCalls === 0 && document.getElementById('toast').textContent === '' && app.doc === s2.a);

    var s3 = setup();
    GZ.Store.deleteProject = function () {
      s3.setItems(s3.getItems().filter(function (it) { return it.id !== 'p1'; }));
      return true;
    };
    confirmValue = true;
    app.deleteCurrentProject();
    check('P2-1 删除成功切换剩余项目', app.doc.name === '项目B' && app.doc.projectId === 'p2', app.doc.name);
    check('P2-1 删除成功提示正确', document.getElementById('toast').textContent === '已删除项目：项目A',
      document.getElementById('toast').textContent);

    var s4 = setup();
    s4.setItems([s4.getItems()[0]]);
    GZ.Store.deleteProject = function () { s4.setItems([]); return true; };
    app.deleteCurrentProject();
    check('P2-1 删除最后项目回落空白田字格', app.doc.name === '田字格' && app.doc.grid.mode === 'tianzi', app.doc.name);

    /* ---- 多标签页删除复活防护 ---- */
    var s5 = setup();
    var resurrected = [];
    GZ.Store.saveProject = function (doc, opts) {
      if (opts && opts.onlyIfExists && !GZ.Store.getProject(doc.projectId)) resurrected.push(doc.projectId);
      return { ok: true, id: doc.projectId, count: s5.getItems().length };
    };
    /* 模拟其他标签页删除了 p1：当前页仍持有 p1 作为活动文档 */
    s5.setItems(s5.getItems().filter(function (it) { return it.id !== 'p1'; }));
    app.syncProjectList(true, false);
    check('多标签 自动同步不复活已删项目', resurrected.length === 0 && app.doc.projectId === 'p2' &&
      app.doc.name === '项目B', app.doc.name);
    check('多标签 切换时给出明确提示', document.getElementById('toast').textContent === '当前项目已在其他标签页删除，已切换',
      document.getElementById('toast').textContent);

    /* store 层 onlyIfExists 契约 */
    GZ.Store.listProjects = orig.listProjects;
    GZ.Store.getProject = orig.getProject;
    GZ.Store.saveProject = orig.saveProject;
    var prevProjects = localStorage.getItem(GZ.PROJECTS_KEY);
    localStorage.removeItem(GZ.PROJECTS_KEY);
    var existing = GZ.newDoc('tianzi'); existing.projectId = 'keep'; existing.name = '保留项目';
    GZ.Store.saveProject(existing);
    var ghost = GZ.newDoc('tianzi'); ghost.projectId = 'deleted'; ghost.name = '已删项目';
    var res = GZ.Store.saveProject(ghost, { onlyIfExists: true });
    check('多标签 onlyIfExists 不新建缺失 ID', res.skipped === true && GZ.Store.listProjects().length === 1 &&
      GZ.Store.listProjects()[0].id === 'keep', '跳过=' + res.skipped + ' 数量=' + GZ.Store.listProjects().length);
    GZ.Store.saveProject(existing, { onlyIfExists: true });
    check('多标签 onlyIfExists 仍可更新已存在 ID', GZ.Store.listProjects().length === 1 &&
      GZ.Store.getProject('keep').name === '保留项目');
    if (prevProjects === null) localStorage.removeItem(GZ.PROJECTS_KEY);
    else localStorage.setItem(GZ.PROJECTS_KEY, prevProjects);

    /* storage 事件：其他标签页删除当前项目后立即切换 */
    var s6 = setup();
    s6.setItems(s6.getItems().filter(function (it) { return it.id !== 'p1'; }));
    global.dispatchEvent({ type: 'storage', key: GZ.PROJECTS_KEY });
    check('多标签 storage 事件切换已删当前项目', app.doc.projectId === 'p2' && app.doc.name === '项目B', app.doc.name);
  } catch (e) {
    results.push({ name: 'P2-1/多标签自检执行异常', ok: false, detail: e.message + '\n' + e.stack });
  }

  GZ.Store.listProjects = orig.listProjects;
  GZ.Store.getProject = orig.getProject;
  GZ.Store.deleteProject = orig.deleteProject;
  GZ.Store.save = orig.save;
  GZ.Store.saveProject = orig.saveProject;
  GZ.UI = orig.UI;

  var pass = results.filter(function (r) { return r.ok; }).length;
  var lines = results.map(function (r) {
    return (r.ok ? '[PASS] ' : '[FAIL] ') + r.name + (r.detail ? '  → ' + r.detail : '');
  });
  lines.unshift('P2-1/多标签回归通过 ' + pass + ' / ' + results.length + '\n');
  getOut('out3').textContent = lines.join('\n');
})();
