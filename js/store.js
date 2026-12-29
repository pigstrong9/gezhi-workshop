/* 格纸工坊 - 本地存储与项目文件读写 */
(function () {
  'use strict';
  var GZ = (window.GZ = window.GZ || {});

  function saveBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    /* 大文件（多页高 DPI PNG / PDF）下载可能晚于固定短延时启动；
     * 延长释放窗口，并在页面卸载时兜底回收。 */
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    if (window.addEventListener) {
      window.addEventListener('pagehide', function () { URL.revokeObjectURL(url); }, { once: true });
    }
  }

  /* 浏览器缓存中的项目清单（与当前打开文档的自动保存槽分开）：
   * 每个新建 / 保存的项目都以独立条目留存，可在「项目列表」中查看与切换。 */
  GZ.PROJECTS_KEY = 'gezhi-workshop/projects/v1';
  GZ.newProjectId = function () {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };
  function readProjects() {
    try {
      var list = JSON.parse(window.localStorage.getItem(GZ.PROJECTS_KEY) || '[]');
      if (!Array.isArray(list)) return [];
      return list.filter(function (it) {
        return it && typeof it === 'object' && typeof it.id === 'string' && it.doc;
      });
    } catch (e) { return []; }
  }

  GZ.Store = {
    listProjects: function () {
      return readProjects().map(function (it) {
        return {
          id: it.id,
          name: typeof it.name === 'string' ? it.name : '未命名文档',
          updatedAt: Number(it.updatedAt) || 0,
          doc: GZ.normalizeDoc(it.doc)
        };
      }).sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    },

    getProject: function (id) {
      var hit = readProjects().filter(function (it) { return it.id === id; })[0];
      return hit ? GZ.normalizeDoc(hit.doc) : null;
    },

    /* opts.onlyIfExists：仅更新清单中已存在的同 ID 条目，不新建。
     * 自动保存走此模式，避免其他标签页删除项目后被当前页复活。 */
    saveProject: function (doc, opts) {
      var id = typeof doc.projectId === 'string' && doc.projectId ? doc.projectId : GZ.newProjectId();
      doc.projectId = id;
      var raw = readProjects();
      var exists = raw.some(function (it) { return it.id === id; });
      if (opts && opts.onlyIfExists && !exists) {
        return { ok: true, id: id, count: raw.length, skipped: true };
      }
      var list = raw.filter(function (it) { return it.id !== id; });
      list.unshift({
        id: id,
        name: String(doc.name || '未命名文档'),
        updatedAt: Date.now(),
        doc: GZ.clone(doc)
      });
      try {
        window.localStorage.setItem(GZ.PROJECTS_KEY, JSON.stringify(list));
        return { ok: true, id: id, count: list.length };
      } catch (e) {
        console.warn('项目清单写入失败', e);
        return { ok: false, id: id, count: list.length };
      }
    },

    deleteProject: function (id) {
      var list = readProjects().filter(function (it) { return it.id !== id; });
      try {
        window.localStorage.setItem(GZ.PROJECTS_KEY, JSON.stringify(list));
        return true;
      } catch (e) {
        console.warn('项目清单删除失败', e);
        return false;
      }
    },

    load: function () {
      try {
        var raw = window.localStorage.getItem(GZ.STORAGE_KEY);
        if (raw) return GZ.normalizeDoc(JSON.parse(raw));
      } catch (e) {
        console.warn('本地存储读取失败', e);
      }
      /* 首次打开（无本地存档）给一张空白田字格，不再塞示例内容 */
      return GZ.newDoc('tianzi');
    },

    save: function (doc) {
      try {
        window.localStorage.setItem(GZ.STORAGE_KEY, JSON.stringify(doc));
        return true;
      } catch (e) {
        console.warn('本地存储写入失败', e);
        return false;
      }
    },

    clear: function () {
      try { window.localStorage.removeItem(GZ.STORAGE_KEY); } catch (e) {}
    },

    /* 自定义模板来自 localStorage：可能是旧版本或被其他脚本写成非数组，
     * 在这里统一过滤，保证 refreshTemplateOptions() 不会因 .forEach 崩溃。 */
    readTemplates: function (key) {
      try {
        var list = JSON.parse(window.localStorage.getItem(key) || '[]');
        if (!Array.isArray(list)) return [];
        return list.filter(function (t) {
          return t && typeof t === 'object' && typeof t.name === 'string' &&
            t.doc && typeof t.doc === 'object';
        });
      } catch (e) { return []; }
    },

    exportJSON: function (doc) {
      var payload = JSON.stringify(doc, null, 2);
      /* 与 export.js 的 safeName 保持一致：项目名可能含路径分隔符或非法字符 */
      var name = String(doc.name || '格纸工坊项目').replace(/[\\/:*?"<>|]/g, '_');
      saveBlob(new Blob([payload], { type: 'application/json;charset=utf-8' }),
        name + '.gezhi.json');
    },

    importJSON: function (file, cb) {
      var reader = new FileReader();
      reader.onload = function () {
        try {
          cb(null, GZ.normalizeDoc(JSON.parse(String(reader.result))));
        } catch (e) {
          cb(e);
        }
      };
      reader.onerror = function () { cb(reader.error || new Error('读取失败')); };
      reader.readAsText(file, 'utf-8');
    }
  };

  GZ.saveBlob = saveBlob;
})();
