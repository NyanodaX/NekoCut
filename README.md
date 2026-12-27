# 哈基软软 NekoCut

给每只找到的小猫一张鉴定书，附送能单独保存的小头像。只读取一张 JPEG、PNG 或静态 WebP，最大 20 MiB、1200 万像素。检测和 PNG 编码在浏览器内完成。没有后端、图片遥测、云存档或账号读取。换图或刷新不会保留照片。

## 使用

- 本机可双击 [哈基软软 NekoCut.html](../../output/NekoCut/哈基软软%20NekoCut.html)。离线版已嵌入 YOLO11n 猫头模型、猫狗复核模型、外观分类器、WASM、界面、音效和许可。更新后请刷新原页面或重新打开文件。
- [启动哈基软软.cmd](../../output/NekoCut/启动哈基软软.cmd) 使用本机 Node 启动仅监听 127.0.0.1 的静态服务，关闭终端即可停止。部署到自己的静态服务时，取完整的 [web 目录](../../output/NekoCut/web/)。
- B 站只使用 [NekoCut-Toy.zip](../../output/NekoCut/NekoCut-Toy.zip) 或 [toy 目录](../../output/NekoCut/toy/)。图标、封面和投稿文案在 [投稿素材](../../output/NekoCut/投稿素材/)。上传时仅选择生产包。

项目按 [GNU AGPL-3.0](LICENSE) 开源。[完整源码及模型](https://github.com/NyanodaX/NekoCut) 包含微调检查点、配置、训练和构建脚本。Ultralytics 组件遵循[原作者许可说明](https://www.ultralytics.com/license)，第三方素材按各自许可使用。个人照片、本机截图和训练原始数据不随项目分发。

## 功能状态

| 模块 | 当前行为 |
| --- | --- |
| 原图 | 浏览器按 EXIF 解码，同一个原图对象用于检测输入与裁剪，最长边 1920 的工作图只用于检测 |
| 自动查找 | 整图、局部放大、镜像、阴影补偿、重叠分区和多角度复查。合照会追加分区检测。可主动精细查找、取消、换图或重试 |
| 模型限制 | 微调的单类 YOLO11n 直接找猫头。遮挡、极小目标、复杂背景或尖耳犬仍可能误判，可手动框选。训练过程和授权详见 [模型记录](ml/README.md) |
| 鉴定书 | 自动检测成功后，分别计算圆润度、绒毛感、光影感和上镜度。四项与总分均在 85–100 分，A 为 85–89，S 为 90–93，SS 为 94–96，SSS 为 97–100。没有猫头时不评分。手动新增只提供裁剪 |
| 称号 | 根据纹理、毛色、脸型生成绒感词 + 毛色 + 名词和趣味短评。毛色不明确时写「猫猫」。品种仅比较 12 种已知外观，证据不足时标为未确定。可另存 960 × 1280 PNG 评分卡 |
| 编辑 | 同时编辑一个结果，拖动方框、拖动四角、滑块、输入边长、方向键移动、加减缩放，Shift 快调，Esc 取消。小框用滑块缩放。每图最多 20 项 |
| 输出 | 正方形 PNG，保留背景，越界填 #F7F6F3。边长取方框边长向下取整和 128 或 64 上限的较小值，最低 1 像素。预览可以放大。默认边距 12%，可调 0 至 40%，不更改手调结果 |
| 环境 | 本机版无外部请求。Toy 版按 [平台 SDK](https://www.bilibili.com/toy/publish/sdk) 使用相册与安全区能力，仅在主动保存时将成品 PNG 交给相册接口。端外提供下载和长按保存 |

## 构建与测试

实测 Node 26.13.0、npm 11.20.0、React 19.3.1、TypeScript 7.1.2、Vite 8.4.6，onnxruntime-web 1.31.1。依赖以 package-lock.json 为准。Git 用户将仓库克隆到 work/NekoCut，源码包用户直接按内含的 work/NekoCut 层级解压。保持 work、缓存、output 三个父目录同级。下列命令从源目录运行，已有 node_modules 时可直接启动。

```powershell
$cache = Join-Path (Get-Location) '缓存\NekoCut'
New-Item -ItemType Directory -Force -Path $cache | Out-Null
$env:TEMP = $cache
$env:TMP = $cache
$env:NPM_CONFIG_CACHE = Join-Path $cache 'npm'
$env:NODE_COMPILE_CACHE = Join-Path $cache 'compile'
Set-Location 'work\NekoCut'
npm ci
npm run dev
```

在同一工作目录执行下列命令验证。打包会重建本项目专用的 web、toy 两个目录，封面输出使用 Edge。其他 Chromium 浏览器可设置 BROWSER_PATH 指定路径。浏览器回归以本机 Edge、缓存中的实拍样本为前提。heldout 需要 ml/prepare_pets.py 生成的数据。使用 node tests/multiview.mjs 加一张本机单猫 JPEG 路径可独立回归多角度识别。

```powershell
npm run build
npm test
npm run check:browser
node tests/offline.mjs
node tests/webkit.mjs
node tests/studio.mjs <本机测试照片路径>
node tests/detection.mjs
node tests/heldout.mjs
node scripts/source.mjs
```

- [验收记录](docs/validation.md) 记录照片样例、测试范围、已知遗漏与截图位置。WebKit 脚本复用本机已有的 WebKit 2215 和与之对应的 Playwright 1.56.1。
- [界面设计](docs/design.md) 说明排版、色彩和视觉取舍。透明效果用于可操作控件。减少透明、减少动效、强制颜色或缺少滤镜时退回稳定界面，预览和导出像素保持一致。
- scripts/prepare.mjs 校验模型、转换级联、合并音频和许可。scripts/package.mjs 打包生产资源，核对入口、路径、文件类型、体积和解压完整性。scripts/offline.mjs 生成可双击的离线单文件。node scripts/source.mjs 单独生成源码备份，内含训练脚本、微调权重和三份部署模型。
- src/geometry.ts 管理方框、切片、坐标和 NMS。src/detect.worker.ts 管理模型和查找。src/useProject.ts 隔离换图、结果版本和确认状态。src/Editor.tsx 分离草稿，src/images.ts 管理格式和原图导出。
- 音效来自源目录已有的 Kenney [Interface Sounds](https://kenney.nl/assets/interface-sounds)，CC0 1.0。click_001、drop_001、glass_001 对应 assets 中的 tap、fire、science，均为已转为单声道 24 kHz 的 PCM。当前合成一个 sounds.wav，右上角可静音。品牌为项目内手写 SVG，功能图标来自 Lucide。首页和海报使用 Alvesgaspar 的 [Cat August 2010-4](https://commons.wikimedia.org/wiki/File:Cat_August_2010-4.jpg)，缩放、转码、取景和海报改编沿用 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)。原图及封面的校验值见[封面记录](assets/cover.json)。等级图集采用 [Game-icons.net 的公开游戏素材](assets/Rank-Credits.txt)，原作者为 Delapouite 和 Lorc，按 CC BY 3.0 改色并添加等级字样。许可见 [CREDITS](public/CREDITS.txt)。
