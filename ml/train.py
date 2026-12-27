"""Fine-tune a trusted local YOLO11n checkpoint. No automatic dataset downloads."""
from pathlib import Path
import argparse
import os
import sys

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT.parents[1] / '缓存' / 'NekoCut'
os.environ.setdefault('YOLO_CONFIG_DIR', str(CACHE / 'yolo'))
os.environ.setdefault('MPLCONFIGDIR', str(CACHE / 'matplotlib'))
os.environ.setdefault('TORCH_HOME', str(CACHE / 'torch'))
os.environ.setdefault('YOLO_OFFLINE', 'true')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--weights', required=True, type=Path)
    ap.add_argument('--data', required=True, type=Path)
    ap.add_argument('--epochs', type=int, required=True)
    ap.add_argument('--batch', type=int, required=True)
    ap.add_argument('--device', default='cpu')
    ap.add_argument('--workers',type=int,default=0)
    ap.add_argument('--name',default='cat_head')
    args = ap.parse_args()
    import yaml
    import ultralytics
    from ultralytics import YOLO, settings
    settings.update({'sync':False})
    config = yaml.safe_load(args.data.read_text(encoding='utf-8'))
    if config.get('names') not in (['cat_head'], {0: 'cat_head'}) or 'download' in config:
        sys.exit('Use a local, single-class cat_head dataset.')
    if not args.weights.is_file() or args.weights.name != 'yolo11n.pt':
        sys.exit('Provide the verified local yolo11n.pt baseline.')
    base = Path(config['path'])
    for part in ('train', 'val', 'test'):
        split = base / config[part]
        if not base.is_absolute() or not split.is_dir() or not any(split.iterdir()):
            sys.exit(f'Missing split: {split}')
        if not any((base / 'labels' / part).glob('*.txt')):
            sys.exit(f'No annotations for {part}')
    print('ultralytics', ultralytics.__version__, args)
    model = YOLO(str(args.weights.resolve()))
    def progress(trainer):
        print('finished epoch', trainer.epoch + 1, trainer.metrics, flush=True)
    model.add_callback('on_fit_epoch_end', progress)
    model.train(data=str(args.data.resolve()), imgsz=640, epochs=args.epochs,
                batch=args.batch, device=args.device, workers=args.workers, amp=args.device!='cpu',
                optimizer='AdamW', lr0=0.0015, lrf=0.08, cos_lr=True, warmup_epochs=1.5,
                warmup_bias_lr=0.0, weight_decay=0.0005, nbs=32,
                mosaic=0.85, close_mosaic=4, degrees=32.0, translate=0.14, scale=0.55,
                fliplr=0.5, hsv_v=0.5, hsv_s=0.65, hsv_h=0.012,
                plots=False, patience=9, verbose=False, cache=False,
                project=str(CACHE / 'runs'), name=args.name, seed=17)


if __name__ == '__main__':
    main()

