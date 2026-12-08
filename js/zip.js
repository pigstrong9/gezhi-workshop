/* 格纸工坊 - 极简 ZIP 打包器（store 模式，无外部依赖，用于生成 DOCX） */
(function () {
  'use strict';
  var GZ = (window.GZ = window.GZ || {});

  var crcTable = null;
  function CRC32(buf) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (var i = 0; i < 256; i++) {
        var c = i;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[i] = c >>> 0;
      }
    }
    var crc = 0xFFFFFFFF;
    for (var j = 0; j < buf.length; j++) crc = crcTable[(crc ^ buf[j]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function BW() { this.chunks = []; this.length = 0; }
  BW.prototype.raw = function (u8) {
    this.chunks.push(u8); this.length += u8.length; return this;
  };
  BW.prototype.u16 = function (v) {
    var b = new Uint8Array(2);
    b[0] = v & 0xFF; b[1] = (v >>> 8) & 0xFF;
    return this.raw(b);
  };
  BW.prototype.u32 = function (v) {
    var b = new Uint8Array(4);
    b[0] = v & 0xFF; b[1] = (v >>> 8) & 0xFF;
    b[2] = (v >>> 16) & 0xFF; b[3] = (v >>> 24) & 0xFF;
    return this.raw(b);
  };
  BW.prototype.str = function (s) {
    var bytes = (typeof TextEncoder !== 'undefined')
      ? new TextEncoder().encode(s)
      : (function () {
        var out = [], i, c;
        for (i = 0; i < s.length; i++) {
          c = s.charCodeAt(i);
          if (c < 128) out.push(c);
          else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
          else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
        }
        return new Uint8Array(out);
      })();
    return this.raw(bytes);
  };
  BW.prototype.finish = function () {
    var out = new Uint8Array(this.length), off = 0;
    for (var i = 0; i < this.chunks.length; i++) {
      out.set(this.chunks[i], off); off += this.chunks[i].length;
    }
    return out;
  };

  function zip(files) {
    var local = new BW();
    var central = new BW();
    var now = new Date();
    var dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() / 2) & 31);
    var dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

    files.forEach(function (f) {
      var nameBytes = (typeof TextEncoder !== 'undefined')
        ? new TextEncoder().encode(f.name) : new BW().str(f.name).finish();
      var data = f.data;
      var crc = CRC32(data);
      var offset = local.length;

      local.u32(0x04034b50).u16(20).u16(0).u16(0).u16(dosTime).u16(dosDate)
        .u32(crc).u32(data.length).u32(data.length)
        .u16(nameBytes.length).u16(0).raw(nameBytes).raw(data);

      central.u32(0x02014b50).u16(20).u16(20).u16(0).u16(0).u16(dosTime).u16(dosDate)
        .u32(crc).u32(data.length).u32(data.length)
        .u16(nameBytes.length).u16(0).u16(0).u16(0).u16(0).u32(0).u32(offset)
        .raw(nameBytes);
    });

    var eocd = new BW();
    eocd.u32(0x06054b50).u16(0).u16(0).u16(files.length).u16(files.length)
      .u32(central.length).u32(local.length).u16(0);

    var all = new BW();
    all.raw(local.finish()).raw(central.finish()).raw(eocd.finish());
    return all.finish();
  }

  GZ.Zip = { zip: zip, crc32: CRC32 };
})();
