# 格纸工坊 V2 优化报告

日期：2026-12-08
范围：基于 `pigstrong9/gezhi-workshop` 现有架构的第二阶段优化。未引入新框架或运行时依赖，未重写现有模块。

---

## 1. 修改文件清单

### 修改
| 文件 | 主要变更 |
|---|---|
| `js/layout.js` | grapheme cluster 分格；`geometry()` 输出横向/纵向溢出量；新增 `suggestFit()` / `scaledDoc()`；`stats` 增加溢出细分字段；新增 `grid.rowGap` 行间距与 `grid.framePadding` 外框留白；新增 `applyAutoPage()` 自动纸张尺寸 |
| `js/render.js` | 抽出 `cellPad()` / `fitFontSize()` 供预览与 Word 共用；`drawPageToCanvas()` 支持 `textOnly` 文字层；`cellBox()` 计入行间距，`cellAtPoint()` 忽略行间空白 |
| `js/export.js` | 导出前溢出阻断；Word 零内边距 / 字体表 / 行高策略 / 分页 / 行间距间隔行；PDF 矢量网格模式；`buildPDFBytes()`；自动纸张 `pgSz` 与零高度尾段落 |
| `js/app.js` | 分项警告 + 一键适配按钮；三种导出统一经过 `guardExport()`；PDF 模式控件；本地字体加载后重绘；未提交修改离开页面提示 |
| `js/constants.js` | 默认配置新增 `export.pdfMode`、`grid.rowGap`、`grid.framePadding=3`；默认 13 行 × 14 列、行间距 2 mm、外框留白 3 mm、四边边距 10 mm、自动纸张；移除方正教材规范楷体，默认并内置方正楷体简体；旧版存档迁移 |
| `index.html` | 新增 PDF 模式下拉框、「行间距(mm)」输入框与「自动（跟随网格）」纸张档位 |
| `css/style.css` | 警告区按钮样式；`@font-face` 加载随项目附带的方正楷体简体 |
| `tests/node-selftest.js` | 加载 V2 自检并汇总失败状态 |
| `README.md` | 更新导出说明、验收记录与已知取舍 |

### 新增
| 文件 | 用途 |
|---|---|
| `tests/v2-selftest.js` | 92 项 V2/V3/V4/V7 Node 断言（含 grapheme 一致性、行间距 0/2/5、行间竖线、外框、GitHub 图标、自动纸张、内置字体与默认迁移） |
| `tests/check-browser-v3.py` | 汇总断网浏览器自检、导出载体、字体加载与主应用 DOM 状态 |
| `tests/browser-harness.html` | 浏览器内真实生成 PDF / DOCX / PNG 的验证载体，含本地字体像素签名 |
| `tests/ui-defaults.html` | 在真实主应用中读取打开后的默认设置 |
| `fonts/方正楷体简体.ttf` | 随项目附带的中文字体（3.8 MB），用于离线预览 / PNG / PDF |
| `tests/extract-artifacts.py` | 从浏览器 DOM 输出提取导出文件 |
| `tests/verify-artifacts.py` | PDF / DOCX / PNG 结构解析与渲染 |
| `tests/artifacts/` | 真实导出文件与渲染预览（PDF / DOCX / PNG / JSON 报告） |
| `V2-OPTIMIZATION-REPORT.md` | 本报告 |

---

## 2. 每项问题的修复说明

### 一、网格尺寸与页面溢出（P0）
1. `Layout.geometry()` 现在返回 `overflowX` / `overflowY` / `overflowW` / `overflowH`，`stats` 同步暴露；界面右侧分两行显示「横向超出 X mm」「纵向超出 Y mm」。
2. `GZ.Export.checkOverflow()` 在 PDF / DOCX / PNG 三条导出路径入口统一调用；溢出时抛出 `OverflowError`，不生成被裁切的文件。
3. `GZ.Layout.suggestFit()` 提供四类可落地方案：等比缩小单元格、调整行列数、缩小页边距、切换纸张方向；每项 `apply()` 返回**新的** doc，不修改原状态。
4. 警告区直接渲染方案按钮；导出时若溢出，弹窗列出方案，确认后自动应用首选方案并继续导出，取消则中止。不存在静默裁切。

### 二、Word 导出质量（P0）
| 检查项 | 处理 |
|---|---|
| 单元格内边距 | `<w:tblCellMar>` 上下左右全部 0 dxa，`<w:tblCellSpacing>` 为 0，消除 Word 默认内边距导致的文字偏移 |
| 宽高与预览一致 | `<w:tblLayout w:type="fixed"/>`、`w:tblW` / `w:gridCol` / `w:trHeight` 均由同一 `geo` 换算 twips；`w:tblInd` 为 0 |
| 垂直对齐 | 保留并明确输出 `<w:vAlign>`（top / center / bottom） |
| 跨行跨列合并 | 横向 `gridSpan`、纵向 `restart` + 空 `continue`；跨行跨列混合时续格同样带 `gridSpan` |
| 自动分页 | 每页一个原生 `w:tbl`，页间插入 1 pt 高的 `<w:br w:type="page"/>` 段落；实测 Word 打开为 3 页 3 表 |
| 自定义字体 | `w:rFonts` 同时写 ascii / hAnsi / eastAsia / cs + `w:hint="eastAsia"`；新增 `word/fontTable.xml` 并在内容与关系清单中声明 |
| 行高 / 列宽覆盖 | 优先 `hRule="exact"`；仅当实际字号超过行高时改为 `atLeast`，避免裁字 |
| 字号溢出 | `cellXml()` 调用与预览相同的 `Render.fitFontSize()`，自动缩小时 DOCX 与 SVG 字号一致 |
| WPS / Word 兼容 | OOXML 元素顺序遵循 ECMA-376 常见写法；Word 2007 实测无修复提示、文字层可提取 |
| 页面边距与表格位置 | `w:pgMar` 使用文档设置；表格居中由 `w:jc` 控制，表格宽度为内容宽度，不超出页边距 |

Word 仍为原生可编辑 `w:tbl`，未改为图片。

### 三、PDF 矢量化（P1）
新增 `vector-grid` 模式：网格线由 PDF 原生 `re S` 路径指令绘制（300 个矢量矩形，含合并后的大格），通过 `2.8346 0 0 -2.8346 0 h cm` 变换把毫米坐标映射到 PDF 点坐标，支持虚线、自定义线宽与颜色；多页与自定义 MediaBox 复用原分页逻辑。

文字层仍以 200–300 dpi JPEG 嵌入。原因：在零依赖约束下无法可靠地把任意用户自定义中文字体嵌入 PDF（需要字体文件读取 + subset + ToUnicode CMap），按需求中的回退条款优先保证中文不乱码。默认仍为 `bitmap` 模式，用户可在「模板与导出」中切换。

### 四、特殊字符（P1）
- 新增 `GZ.Text.segment()`，优先 `Intl.Segmenter(granularity: 'grapheme')`。
- 不支持时回退到码点遍历 + 组合记号 / 变体选择符 / ZWJ / 肤色修饰符 / 区域指示符成对合并。
- 自动排版与指定位置文字均改用该分割函数；`stats.chars` 按 grapheme 计数。
- 中文标点、英文、数字、空格规则未改动。

### 五、离线能力（P1）
- 静态扫描：`index.html` 只引用本地 CSS/JS；7 个 JS 文件无 `fetch` / `XHR` / `importScripts` / `sendBeacon`。
- 实机验证：Chrome 158 与 Edge 在 `--host-resolver-rules="MAP * ~NOTFOUND"` 断网条件下，以 `file://` 打开验证载体，13 个导出文件全部生成，脚本错误为 0。
- 主界面 `index.html` 在同样断网的 `file://` 条件下正常启动并渲染 SVG 页面。
- `localStorage` 写入/读取往返在两种浏览器中均成功。

### 六、行间距模式（后续追加）
- 新增 `grid.rowGap`（mm，V4 起默认 2）。`geometry()` 将行间距计入 `yPos` / `gridH` / 溢出检测；`cellBox()` 计入跨行合并的高度；`cellAtPoint()` 忽略行间空白。
- SVG 预览、PNG、PDF 自动按行分段：同一行格子紧挨，行与行之间留白，竖线不贯通。
- Word 用同一张原生表格中的**无边框间隔行**实现：间隔行四边边框 `nil`、高度为 `rowGap`，因此上下两条横线之间留白；跨行合并通过间隔行中的 `vMerge continue` 延续，保持一个完整高格。
- 左侧「网格设置」新增「行间距(mm)」输入，范围 0–20 mm。

### 七、默认配置与自动纸张（V3）
- 默认网格先改为 **13 列（横）× 14 行（竖）**；V4 再按用户截图调整为 **13 行（竖）× 14 列（横）**，三个内置模板同步；留言条署名 / 日期位置按新列数重排，避免产生空白页。
- 默认纸张改为「自动（跟随网格）」：`applyAutoPage()` 用网格实际占用（含逐行 / 逐列覆盖与行间距）+ 页边距 + 随行列数增长的安全余量推算宽高，并回写 `doc.page`，使预览、PDF MediaBox、DOCX `pgSz` 与保存的 JSON 一致。切换 A4 / A5 / B5 / 自定义后停止回写。
- 自动模式下宽高输入框置灰并实时显示推算值；列宽、行高、行间距、页边距变化都会即时更新纸张尺寸。
- 曾新增「方正教材规范楷体」字体选项；V5 按用户要求移除，旧存档中的该字体自动映射到内置字体。
- Word 导出补 1 pt 零高度尾段落：修正自动纸张恰好贴合表格时末行被挤到第二页的问题。

### 八、启动默认设置与内置字体（V4）
- 默认设置按截图固化：13 行 × 14 列、格 10 × 10 mm、行间距 2 mm、四边边距 10 mm、纸张「自动（跟随网格）」、线色 `#9099a3`、线宽 0.25 mm、实线。自动纸张初始为 162 × 176 mm（宽高为派生值，不可直接固定）。
- `GZ.VERSION` 升至 `1.1.0`；`normalizeDoc()` 对旧版本地存档做保守迁移：仅当仍是「14 行 × 13 列 / 行间距 0 / 边距 18 / A4」时套用新默认，用户自行改过的值不变。
- 新增随项目附带的 `fonts/方正楷体简体.ttf`（用户指定来源），通过 `css/style.css` 的 `@font-face` 本地加载；应用启动时 `document.fonts.load()` 完成后重绘，保证首次预览与导出即用真实字形。
- 字体下拉新增「方正楷体简体（内置）」并设为默认（V5 起移除「方正教材规范楷体」）；DOCX 的 `w:rFonts` 与 `fontTable.xml` 使用同名。`file://` 断网下像素签名验证字体确实生效，无需系统安装。

### 九、未提交修改离开提示（V6）
- 用「最近一次保存项目 / 导入项目时的 JSON 快照」与当前文档比较判断脏状态，不依赖逐处 mutation 标记，避免漏判。
- 浏览器本地自动保存只写 `localStorage`，不清除脏状态；只有点击「保存项目」或按 `Ctrl+S` 导出 JSON，以及成功导入项目后才清空。
- 刷新 / 关闭标签页时，若脏则调用浏览器原生 `beforeunload` 确认框；`tests/ui-defaults.html` 实测：刚打开 `false`、修改后 `true`、标记已保存后 `false`。

### 十、第三轮审查修复（V7）
- **字符统计修正**：`GZ.Text.count()` 排除段落换行，只统计 grapheme cluster；自动排版、指定位置文字、字数统计三条路径使用同一分割函数。实测家庭 / 肤色 / ZWJ Emoji、国旗、组合音标、中文标点均整体占一格。
- **跨行合并点选修正**：行间空白通常不属于任何格子；若被跨行合并覆盖，点击该空白现在返回合并格根部，而不是 `null`。
- **行间距全格式核对**：0 / 2 / 5 mm 三种值在 `geometry()`、`cellBox()`、`primitives()`、SVG、Canvas、PDF 矢量路径、DOCX 间隔行中坐标一致；自动纸张与溢出计算均包含行间距。
- **新增网格外框**：`grid.framePadding`（默认 3 mm）在整张网格外画一圈边框，SVG / PNG / PDF 用独立 `frame` 绘图指令，DOCX 用 `w:pgBorders` 页面边框；对应照片样式的「逐行独立 + 行间留白 + 外框」效果。
- **行间只保留外框竖线**：`grid.gapVertical`（默认 `true`）在行间空白带只延续最左 / 最右外框边界，格子内部竖线不穿过；关闭后行间不画竖线。SVG / Canvas 用 `vline` 指令，PDF 用 `m/l S` 路径，DOCX 在间隔行只给首 / 末单元格绘制左右边框。
- **顶部 GitHub 入口**：工具栏新增内联 SVG GitHub 图标按钮，`target="_blank"` + `rel="noopener noreferrer"` 打开项目主页；不引入外部图标库或额外网络请求。
- 未做大规模重构；所有行为仍由同一份 `layout` 派生。

---

## 3. 自动化测试结果

```text
node tests/node-selftest.js
通过 44 / 44        （原有验收场景）
V2 通过 92 / 92     （V2 + V3 + V4/V5/V7 新增场景）
合计 136 / 136，失败 0
```

新增覆盖：横向超出、纵向超出、自动缩小、行列建议、导出阻断、Word 单元格内边距、Word 合并结构、Word 多页、Word 自定义字体与自动字号、矢量 PDF 指令、多页/自定义尺寸 PDF、ZWJ emoji、组合字符、国旗 emoji、中文标点、行间距与跨行合并、默认 13×14 与自动纸张、纸张随网格变化、方正字体 OOXML、默认设置与旧存档迁移、内置方正楷体简体、离线静态检查。

浏览器内 `tests/selftest.html` 同样全绿：原 44 / 44，V2 89 / 89（三项依赖 `fs` 的静态扫描只在 Node 运行）。浏览器载体额外断言（Chrome 158.0.8127.108 与 Edge 158.0.4370.61，断网 `file://`）：无脚本错误、`Intl.Segmenter` 可用、溢出被阻断且修复后不溢出、localStorage 往返成功、两种浏览器均生成 **27 个导出文件**；`localFontLoaded=true`、`fontApplied=true`（字体与回退字体像素签名不同）。`tests/ui-defaults.html` 实测主应用启动后的全部默认字段（含行间距 2 mm、外框留白 3 mm）、默认字体与未提交离开提示三态。

---

## 4. 实际导出文件验证结果

产物目录：`tests/artifacts/`

| 文件 | 实际验证 |
|---|---|
| `note-bitmap.pdf` | 1 页，自动纸张 459.2×498.9 pt（162×176 mm），1 张 JPEG 图像，0 条矢量路径；渲染后中文、网格、署名均正常 |
| `note-vector-grid.pdf` | 1 页，同尺寸，**182 条矢量路径**（13×14 格）+ 1 张文字层 JPEG；PyMuPDF 渲染与位图版逐格一致，中文无乱码 |
| `multi.pdf` | 3 页，自动纸张 204.1×226.8 pt（5×5 格）；多页计数正确 |
| `note.docx` | 6 个 OOXML 部件；1 表 / 25 行（13 数据行 + 12 间隔行）/ 350 格；零内边距、字体表、自动纸张 `pgSz` 正确；Word COM 实测 1 页 |
| `font.docx` / `font.png` | 内置方正楷体简体写入 `w:rFonts` / `fontTable.xml`；断网 PNG 目视无方框乱码；字体像素签名与回退字体不同 |
| `merges.docx` | 61 个 `w:tc`，4 处 `gridSpan`，2 处 `vMerge restart`，6 处 `vMerge continue`；Word COM 实测 1 页 1 表 11 行 55 格 |
| `multi.docx` | 3 表 / 2 个分页符；Word COM 实测 3 页 |
| `note.png` / `merges.png` / `unicode.png` | 200 dpi；PNG 解码正常，目视确认网格、合并、emoji 与中文标点显示 |
| `*.word.pdf` | Word COM 实际打开上述 DOCX 后另存 PDF：`font` / `note` / `merges` / `rowgap` 均为 1 页；渲染图与编辑器预览一致 |
| `rowgap.png` / `rowgap.pdf` | 8 行 × 16 列、格高 8 mm、行间距 2 mm；目视确认每行独立、竖线不贯通，矢量 PDF 检出 128 条矢量路径 |
| `rowgap.docx` / `rowgap-merge.docx` | Word COM 实测 1 页 1 表 15 行（8 数据行 + 7 间隔行）；含跨行合并版本仍为 1 页，合并格贯穿间隔区且无内部横线 |
| `style-frame.png` / `.pdf` / `.docx` | 照片样式：13 行 × 14 列、行间距 2 mm、外框留白 3 mm、行间只保留外框竖线；PNG 与矢量 PDF 均为 182 个单元格框 + 1 个外框 + 24 条行间外框竖线（PDF 207 条路径）；Word COM 1 页 350 格，含 `w:pgBorders` 与间隔行首尾边框，另存 PDF 后外框、横线与外框竖线均与预览一致 |
| `gap0.*` / `gap2.*` / `gap5.*` | 4×3 格、行间距 0 / 2 / 5 mm、行间只保留外框竖线；矢量 PDF 为 12 / 18 / 18 条路径；DOCX 分别 4 / 7 / 7 行，间隔行 0 / 3 / 3，页面高度 175.8 / 192.8 / 218.3 pt；关闭该选项后间隔行边框恢复为 nil |

目视结论：矢量网格 PDF 与位图 PDF 在 1.4× 渲染下无可辨差异；Word 生成 PDF 的表格线、格宽、行高、文字居中与预览一致；合并格内部无多余线条。

---

## 5. 尚未解决的问题

1. **PDF 文字未矢量**：`vector-grid` 仅网格线矢量，文字仍是位图，不可选中/搜索。完全矢量中文需嵌入字体子集，与「不引入不必要依赖、字体授权可控」冲突，按回退条款保留。
2. **WPS 未做 GUI 实测**：本机无 WPS，仅通过 OOXML 结构检查与 Microsoft Word 2007 实际打开佐证兼容性。
3. **Firefox / Safari 未实测**：本机仅有 Chrome 与 Edge（Chromium 内核）。
4. **回退分格算法为近似实现**：极新的 Unicode grapheme 规则在无 `Intl.Segmenter` 的老浏览器上可能与规范有细微差异；现代浏览器走原生实现，不受影响。
5. **自动缩小会等比改变所有格尺寸**：可能对某些手写练习场景偏小，需用户按提示再手动微调；提供的是建议与一键方案，不强制。
6. `tests/artifacts/` 是验证产物，包含二进制文件；是否纳入版本库由维护者决定。
7. **方正教材规范楷体已移除**：按用户要求从字体列表删除；旧存档中引用该字体时会映射到内置的方正楷体简体。内置字体随项目附带，不受系统是否安装影响。
8. **截图中的 172 × 250.5 mm 未作为固定值写入**：该两项在「自动」档位由网格推算且置灰；按截图的可编辑项（13×14、10 mm、边距 10 mm、行间距 2 mm）算出 162 × 176 mm。两者与 13×14 的格数不自洽，若必须得到 172 × 250.5 mm，需改用「自定义」纸张或增加最小纸张约束。
9. **内置字体文件体积**：`fonts/方正楷体简体.ttf` 约 3.8 MB，随仓库分发；未做子集化，以保持字形完整与离线可用。
