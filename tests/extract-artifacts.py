"""从 Chrome --dump-dom 输出中提取浏览器真实生成的导出文件。"""
import base64
import html
import json
import re
import sys
from pathlib import Path

dom_path = Path(sys.argv[1])
out_dir = Path(sys.argv[2])
out_dir.mkdir(parents=True, exist_ok=True)
text = dom_path.read_text(encoding="utf-8", errors="replace")
m = re.search(r'<pre id="result">(.*?)</pre>', text, re.S)
if not m:
    raise SystemExit("未找到验证结果节点")
payload = json.loads(html.unescape(m.group(1)))
for name, data in payload.pop("files").items():
    (out_dir / name).write_bytes(base64.b64decode(data))
(out_dir / "browser-meta.json").write_text(
    json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
)
print(json.dumps({k: v for k, v in payload.items() if k != "resources"}, ensure_ascii=False, indent=2))
print("资源请求:")
for r in payload.get("resources", []):
    print("  " + r)
