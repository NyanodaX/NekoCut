# 本机验收记录

2026 年 12 月 27 日，Windows，Edge 159.0.4402.78、WebKit 26.0。下列结果只描述本机样例，没有和预训练权重的原始训练图做过去重，不估算总体识别率。

## 自动检测

| 本机测试输入 | 观察 |
| --- | --- |
| Cat03.jpg、Cat_August_2010-4.jpg、Cat_November_2010-1a.jpg | 三张各找到一张猫脸。开发阶段曾在歪头照片漏检，在猫鼻和腿部重复出框，增加角度复查和邻域过滤后复检 |
| 1920×1080 双猫拼图 | 自动 2 张，主动精细查找后无重复。测试图由两张实拍裁片合成 |
| 1920×1080 远景模拟图 | 使用实拍猫脸缩小到约 64 像素，自动找到 1 张，精细后无重复。未覆盖自然远景的全部模糊情况 |
| Wikimedia 六猫拼图，缩小至 1920 宽 | 自动 6 张，精细后累计 6 张。旧级联曾漏掉上排中间的侧脸 |
| Chelsea 特写 | 自动找到 1 张 |
| 狗、玩具熊、纯色 WebP | 各 0 张，手动入口保留 |

### 回归范围

- 同一张户外单猫照片测试原图、镜像、90°、180°、270°、25°、−25°、半亮度、缩小到宽 960 共九种输入，九种都自动定位到头部。原图精细查找后没有重复框。只检验定位，旋转后导出的图片保留输入方向。原图未进入模型训练或发布包。
- Oxford-IIIT Pet 的 277 张浏览器回归样本包含 135 张猫图、142 张狗图。以 IoU ≥ 0.5 一对一匹配，命中 133，漏检 2，误报 6，其中 5 张狗图上出现检测框。精确率 95.68%，召回率 98.52%。这些样本曾用于检查和改进犬类排除策略，结果仅代表这组回归图。
- 网页和 Python 对同一输入张量比对，检测坐标最大绝对误差约 0.00061，分数最大绝对误差约 0.0000009，在 0.23 阈值下判定一致。
- 品种分类器使用标注框单独评估，135 张已知品种的测试图中 125 张首选正确，其中达到 0.72 的 122 张有 119 张正确。测试子集只覆盖 11 个品种，不能推断混种、其他品种或真实自动裁剪的正确率。网页增加镜像一致性要求。

## 浏览器流程

- 19 项单元测试涵盖缩小不放大、边角和虚拟补边、预览留白、工作图与切片偏移、切片覆盖与预算、按通道解码、NMS、模型契约不符和不支持的图像。仅解码测试使用合成张量。
- Edge 真实下载 PNG 并经 sharp 解码，检查尺寸、文件名、标签与无 EXIF。原框边长 298、90、48 分别下载为 128、90、48 和 64、64、48。纯色 WebP 过界后角像素为 RGB(247,246,243)，中心仍为 RGB(18,37,72)。关闭透明和动效、切换尺寸再还原后的解码像素相同。
- EXIF 方向 6 与正向的 1920×1080 猫图对照了位置和导出像素，实际平均差见 [回归日志](../../../缓存/NekoCut/qa/browser.json)。已检查快速换图、延迟编码、调整边距、删除、取消精细查找、取消编辑与焦点返回。
- 检查过损坏图片、GIF、文件超限和像素超限。用测试拦截分别模拟模型清单 404、500、错误结构与 toBlob 空值，恢复后点击重试均可出图。Web 版只观察到本机页面和资源 GET、浏览器内 Blob 与 Edge 下载面板，无照片外发。
- 页面在桌面、390 和 320 CSS 像素宽度查看过。320 宽字体 200% 空态无横向滚动。检查了键盘、指针拖动、强制颜色、手动关闭透明和动效。原图、白色区域、暗底和纹理复杂区域上，框用双色边线，正文和操作置于图像外。未实测所有系统辅助技术。
- Windows WebKit 使用 390×844 触控仿真和设备比例 2，测试了双猫识别、点按编辑和 48×48 PNG 预览。Edge 断网以 file:// 打开单文件双猫出图，并下载 64×64 PNG。
- Toy 使用模拟的 SDK 桥测试了 safeArea 和 saveImageToAlbum 的 PNG 数据，脚本不可用时实测可通过下载链接保存。无法据此确认真实 App 内选图、相册授权、下载、WebView Worker 策略和设备性能。实际验收需在预览中分别使用 iOS 和 Android 选图、撤销相册权限、保存、换图与取消精细查找。
- 断网单文件页面保存 960 × 1280 评分卡，切换头像上限到 64 后名称和等级一致。六猫结果逐一核验四项分数和总分在 85–100。纯色图无评分。

测试日志及截图输出到本机 缓存/NekoCut/qa，个人照片和相关文件不随源码分发。

## 样本来源

首页与投稿海报使用 Alvesgaspar 的 [Cat August 2010-4](https://commons.wikimedia.org/wiki/File:Cat_August_2010-4.jpg)，照片和改编海报沿用 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)。[封面记录](../assets/cover.json) 包含原图和 WebP 的 SHA-256。本次按宽 2280 像素等比缩小原图，使用 sharp 以质量 88 转成 WebP，内容与仓库一致。海报由同一张 WebP 居中裁切、叠加文字和品牌标识生成，附摄影者、作品名、改动、来源与许可。其他样本和实测截图仅供本机验收。缓存 samples 目录保留原文件，qa 目录保留生成的缩放、拼合、旋转和裁剪样例。

- Wikimedia Commons 的 [Cat03](https://commons.wikimedia.org/wiki/File:Cat03.jpg)、[Cat August 2010-4](https://commons.wikimedia.org/wiki/File:Cat_August_2010-4.jpg)、[Cat November 2010-1a](https://commons.wikimedia.org/wiki/File:Cat_November_2010-1a.jpg)。作者和许可见各自文件页。
- [Cat poster 1](https://commons.wikimedia.org/wiki/File:Cat_poster_1.jpg) 来自 Alvesgaspar、Martin Bahmann、Hisashi、Von.grzanka、Dovenetel， [Teddy bear](https://commons.wikimedia.org/wiki/File:Teddy_bear.jpg) 来自 prawdapunk，均按 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) 标注。
- scikit-image [Chelsea](https://github.com/scikit-image/scikit-image/blob/v0.22.0/skimage/data/chelsea.png) 和 PyTorch Hub [dog.jpg](https://github.com/pytorch/hub/blob/master/images/dog.jpg)。
