"""Report the held-out set separately from the user-supplied regression case."""
import argparse
import json
from pathlib import Path
from train import CACHE

def main():
    from ultralytics import YOLO
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('checkpoint',type=Path)
    ap.add_argument('--case',type=Path)
    args=ap.parse_args()
    model=YOLO(str(args.checkpoint.resolve()))
    if args.case:
        result=model.predict(str(args.case),conf=.01,device=0,imgsz=640,rect=False,verbose=False)[0]
        print('case', result.orig_shape, result.boxes.data.tolist()[:5],flush=True)
    data=CACHE/'pets/cat-head.yaml'
    m=model.val(data=str(data),split='test',imgsz=640,rect=False,batch=24,
                workers=0,plots=False,device=0,verbose=False,project=str(CACHE/'runs'),name='heldout')
    stats={'best_checkpoint':args.checkpoint.name,'split':'test','metrics':m.results_dict}
    print(stats)
    (CACHE/'v2/metrics.json').write_text(json.dumps(stats,indent=2))

if __name__=='__main__':
    main()
