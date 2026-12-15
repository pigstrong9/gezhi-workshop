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

  GZ.Store = {
    load: function () {
      try {
        var raw = window.localStorage.getItem(GZ.STORAGE_KEY);
        if (raw) return GZ.normalizeDoc(JSON.parse(raw));
      } catch (e) {
        console.warn('本地存储读取失败', e);
      }
      /* 首次打开（无本地存档）给一张空白网格，不再塞「留言条」示例内容 */
      return GZ.newDoc('blank');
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
