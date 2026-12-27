# 猫头模型 2.0

浏览器已部署 YOLO11n 的单类猫头检测器。检测框由 cat_head 模型直接预测，包含耳朵、脸颊与下巴。四周另加的 12% 可调边距由裁剪器处理。预训练的通用模型仅用来排除部分狗、建议二次搜索范围。它的整猫框无法直接生成头像。

## 数据和许可

- [Oxford-IIIT Pet](https://www.robots.ox.ac.uk/~vgg/data/pets/) 来自 O. M. Parkhi、A. Vedaldi、A. Zisserman、C. V. Jawahar，Cats and Dogs，CVPR 2012。官网列为 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)，原图版权归各自所有者。仅用带头部 ROI 标注的图片。将 XML 转成 cat_head 的归一化中心和宽高，狗作为空标签。派生标注沿用同一许可，不随网页分发原始数据。
- 取官网两份压缩包原始内容，使用 prepare_pets.py 内的 SHA-256 核对。此处通过 [数据镜像](https://huggingface.co/datasets/xingslong/oxford-iiit-pet) 取得。检查物种、像素尺寸、方向与标注，去掉极近的感知重复项。按品种和连续 8 个编号分组再做确定性切分。无法保证每只动物、摄影者和预训练集都完全独立。
- [Ultralytics YOLO11n](https://docs.ultralytics.com/models/yolo11/) 基础权重 SHA-256 见 context.py。基础模型、微调结果及其导出按 [Ultralytics 授权说明](https://www.ultralytics.com/license) 管理。使用社区授权对外提供时应以 AGPL-3.0 开放整个相应项目并提供源码获取方式，闭源部署需另行确认企业授权。本项目采用 AGPL-3.0。音效 CC0 与模型许可分开。
- 本机验证的橘猫照片及变换图从未加入训练。训练 927 猫、416 狗，验证 114 猫、118 狗，测试 135 猫、142 狗。清单在 run/split.json。网页测试按固定阈值运行，详见 [实测记录](../docs/validation.md)。

## 重建

日常使用和打包不需要 Python。模型训练环境为 Windows、Python 3.13.14、RTX 4080 Laptop、PyTorch 2.9.1+cu128 和 ultralytics 8.4.262。安装版本见 run/environment.txt，这是实测冻结清单。Torch 和 torchvision 来自 PyTorch cu128 索引，OpenCV 使用 headless 变体。训练参数和逐轮指标在 run/args.yaml、run/results.csv，去掉机器路径后保存的最佳权重在 run/best.pt。

在 work/NekoCut 下操作。将 images.tar.gz、annotations.tar.gz、可信的 yolo11n.pt 放在 ../../缓存/NekoCut/v2。运行训练需要本地数据和权重，重导出可直接使用 run/best.pt。旧数据存在时应选新的空目录，避免不同划分混入。默认训练采用 640、22 轮、批量 24、AdamW、随机种子 17，增强包含 ±32°、水平翻转、亮度与饱和度、缩放、平移和 Mosaic。

```powershell
python ml/prepare_pets.py
python ml/train.py --weights ../../缓存/NekoCut/v2/yolo11n.pt --data ../../缓存/NekoCut/pets/cat-head.yaml --device 0 --epochs 22 --batch 24 --workers 3 --name neko11
python ml/evaluate.py ml/run/best.pt
$m = Get-Content -Raw public/models/manifest.json | ConvertFrom-Json
python ml/export.py ml/run/best.pt --version 2.0.0 --source $m.source --license $m.license
python ml/context.py
python ml/breed.py
python ml/verify.py public/models/cat-head.bin --manifest public/models/manifest.json
npm run build
```

要评估新训练的模型，将上述两处 ml/run/best.pt 换成新训练目录 weights/best.pt。使用单独的自有数据时，每个 cat_head 一行 `0 xc yc width height`，归一化到方向正确的完整图像，空图配空 txt。按来源或动物身份切分，保留复杂背景、侧脸、多猫、远景和负例。

## 外观分类

ml/breed.py 以 YOLO11n 前 11 层为特征提取器，针对 12 个猫品种训练 30 轮，保存最佳状态到 run/breed.pt。该脚本会重训并写入权重，日常构建请直接使用仓库中的部署文件。导出到 public/models/breed.bin，输入为 224 × 224 的头部 RGB 图像。原图目标短边不足 76 像素、镜像与原始判断不一致、两次 logits 平均后最高概率不足 0.72 时省略品种。只做相似外观提示，未训练混种或开放集判别。毛色和软萌分在 src/profile.ts 单独计算。

## 浏览器推理

- 主模型为静态 FP32 ONNX，opset 17，RGB NCHW 除 255，等比缩放居中补 114。输入 [1,3,640,640]，输出 [1,5,8400]，逐通道中心、尺寸与已激活分数。前端做 NMS。辅助模型以 FP16 存放大常量并转回 FP32 计算，320 输入，输出 [1,6,2100]，只留猫狗两类。两个文件均以 .bin 后缀部署，契约、来源及哈希在 public/models/manifest.json。
- 模型和单线程 ONNX Runtime Web 在 Worker 里复用。先查整图，按需放大局部、翻转、提亮、扫描均匀重叠的窗口、旋转 ±25°、±90°、180°。分区边长取工作图长边的一半，最低 320 且不超各轴，最多 9 个窗口含中央窗口。主动精细查找追加分区提亮和三个直角方向的分区检测。将检测框逆投影回原图，剔除内部拼缝上的残缺框，合并多视角结果。相同方向和倍率的平移窗口不能互相确认低分框。复核只对低于 0.8 的候选排除明显犬类区域。
- tests/trace.mjs 接收本机样例路径，记录一次真实网页输入输出。随后 python ml/compare.py 比对同一张量。tests/heldout.mjs 通过实际生产网页选择本机测试照片，按原图坐标 IoU ≥ 0.5 一对一匹配。工具仅在本机运行。
- 原 OpenCV 级联留作开发对照。生产构建不含该级联。模型加载失败时提示重试，并保留手动裁剪入口。
