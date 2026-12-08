import html
import json
import re
import sys
from pathlib import Path

# 首个命令行参数可指定产物目录；不传时保持原有默认路径。
BASE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(r"C:/Users/pigstrong/AppData/Local/Temp/gz-verify")

s = (BASE / "selftest-dom.html").read_text(encoding="utf-8", errors="replace")
for block in re.findall(r'<pre id="out2?">(.*?)</pre>', s, re.S):
    text = html.unescape(block)
    print(text.splitlines()[0] if text else "(空)")
    for line in text.splitlines():
        if "[FAIL]" in line:
            print(line)

d = html.unescape((BASE / "dom.html").read_text(encoding="utf-8", errors="replace"))
m = re.search(r'<pre id="result">(.*?)</pre>', d, re.S)
if m:
    j = json.loads(m.group(1))
    print("HARNESS errors=", j.get("errors"), "files=", len(j.get("files", {})),
          "roundTrip=", j.get("localStorageRoundTrip"))
    print("HARNESS defaults=", j.get("appDefaults"), "fontOption=", j.get("fontOption"),
          "localFontLoaded=", j.get("localFontLoaded"), "fontResource=", j.get("fontResource"),
          "fontApplied=", j.get("fontApplied"), "fontWidths=", j.get("fontWidths"),
          "overflow=", (j.get("overflow") or {}).get("name"),
          "overflowFixed=", j.get("overflowFixed"))

a = (BASE / "app-dom.html").read_text(encoding="utf-8", errors="replace")
print("APP svg=", a.count("<svg"), "paper=", a.count('class="paper"'),
      "autoOpt=", ('value="auto"' in a))
m = re.search(r'<select id="pageSize"[^>]*>.*?<option value="([^"]+)" selected', a, re.S)
print("APP pageSize selected=", m.group(1) if m else "(not marked; checking JS)")
print("APP rows=", re.search(r'id="rows"[^>]*value="([^"]*)"', a).group(1)
      if re.search(r'id="rows"[^>]*value="([^"]*)"', a) else "n/a")
print("APP cols=", re.search(r'id="cols"[^>]*value="([^"]*)"', a).group(1)
      if re.search(r'id="cols"[^>]*value="([^"]*)"', a) else "n/a")
print("APP disabled pageW/pageH=", 'id="pageW" class="num" type="number" min="50" max="600" step="1" disabled=""' in a)

u = (BASE / "ui-dom.html").read_text(encoding="utf-8", errors="replace")
m = re.search(r'<pre id="result">(.*?)</pre>', u, re.S)
if m:
    j = json.loads(html.unescape(m.group(1)))
    print("UI framePadding=", j.get("framePadding"), "rowGap=", j.get("rowGap"),
          "gapVertical=", j.get("gapVertical"), "font=", j.get("font"))
    print("UI defaults font=", j.get("font"), "oldFontRemoved=",
          "方正教材规范楷体" not in (j.get("fontOptions") or []),
          "errors=", j.get("errors"))
    print("UI github=", j.get("github"))
    print("UI leave prompt: load=", j.get("leavePromptOnLoad"),
          "afterEdit=", j.get("leavePromptAfterEdit"),
          "afterSave=", j.get("leavePromptAfterSave"))
