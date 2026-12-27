"""Export only a trusted, trained single-class YOLO11n checkpoint."""
from pathlib import Path
import argparse
import json
from train import ROOT
from verify import require, verify


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('weights', type=Path)
    for key in ('version', 'source', 'license'):
        ap.add_argument('--' + key, required=True)
    ap.add_argument('--opset', type=int, default=17)
    args = ap.parse_args()
    require(args.weights.is_file(), 'missing trained checkpoint')
    import ultralytics
    import onnx
    from ultralytics import YOLO
    model = YOLO(str(args.weights.resolve()))
    require(model.names == {0: 'cat_head'} and model.task == 'detect', 'not a cat head detector')
    cfg = model.model.yaml
    require(cfg.get('scale') == 'n' and 'yolo11' in Path(cfg.get('yaml_file', '')).name,
            'expected a YOLO11n checkpoint')
    export = Path(model.export(format='onnx', imgsz=640, batch=1, dynamic=False, half=False,
                               nms=False, simplify=False, opset=args.opset, device='cpu'))
    # Ultralytics includes an absolute training path by default.
    graph = onnx.load(export)
    for item in graph.metadata_props:
        if item.key == 'description':
            item.value = 'NekoCut YOLO11n cat_head, fine-tuned on Oxford-IIIT Pet head ROI'
    onnx.save(graph, export)
    metadata = verify(export)
    metadata.update(file='cat-head.bin', version=args.version, source=args.source,
                    license=args.license, exporter=f'ultralytics {ultralytics.__version__}, onnx {onnx.__version__}')
    target = ROOT / 'public' / 'models'
    target.mkdir(parents=True, exist_ok=True)
    (target / metadata['file']).write_bytes(export.read_bytes())
    (target / 'manifest.json').write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding='utf-8')
    print(export, target, metadata)


if __name__ == '__main__':
    main()
