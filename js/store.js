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
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  GZ.Store = {
    load: function () {
      try {
        var raw = window.localStorage.getItem(GZ.STORAGE_KEY);
        if (raw) return GZ.normalizeDoc(JSON.parse(raw));
      } catch (e) {
        console.warn('本地存储读取失败', e);
      }
      return GZ.newDoc('note');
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

    exportJSON: function (doc) {
      var payload = JSON.stringify(doc, null, 2);
      saveBlob(new Blob([payload], { type: 'application/json;charset=utf-8' }),
        (doc.name || '格纸工坊项目') + '.gezhi.json');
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
