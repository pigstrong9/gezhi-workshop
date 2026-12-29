/* Node 环境自检运行器：无需浏览器即可验证排版 / 导出数据层 */
'use strict';
var path = require('path');
var noop = function () {};

global.window = global;
var fakeCtx = {
  font: '', fillStyle: '', strokeStyle: '', lineWidth: 0, textAlign: '', textBaseline: '',
  measureText: function (t) { return { width: String(t).length * 100 }; },
  setTransform: noop, clearRect: noop, save: noop, restore: noop, scale: noop,
  fillRect: noop, strokeRect: noop, setLineDash: noop, fillText: noop,
  beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop,
  getImageData: function (x, y, w, h) {
    var data = new Uint8ClampedArray(w * h * 4);
    data.fill(255);
    for (var i = 0; i < w; i++) { data[i * 4] = 0; }
    return { data: data };
  }
};
var outEls = {};
global.document = {
  createElement: function (tag) {
    if (tag === 'canvas') {
      return {
        width: 0, height: 0,
        getContext: function () { return fakeCtx; },
        toDataURL: function () {
          return 'data:image/jpeg;base64,' + Buffer.from([0xFF, 0xD8, 0xFF, 0xD9]).toString('base64');
        },
        toBlob: function (cb) { cb({}); }
      };
    }
    return {};
  },
  getElementById: function (id) {
    if (!outEls[id]) outEls[id] = { textContent: '' };
    return outEls[id];
  }
};
global.localStorage = {
  _s: {},
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
  setItem: function (k, v) { this._s[k] = String(v); },
  removeItem: function (k) { delete this._s[k]; }
};
global.atob = global.atob || function (s) { return Buffer.from(s, 'base64').toString('binary'); };

['constants', 'store', 'layout', 'render', 'zip', 'export'].forEach(function (name) {
  require(path.join(__dirname, '..', 'js', name + '.js'));
});
require('./selftest.js');
require('./v2-selftest.js');
require('./project-delete-selftest.js');
console.log(outEls.out.textContent);
console.log(outEls.out2.textContent);
console.log(outEls.out3.textContent);
if (/\[FAIL\]/.test(outEls.out.textContent + outEls.out2.textContent + outEls.out3.textContent)) process.exitCode = 1;
