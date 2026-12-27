"""Export a compact, secondary COCO animal check. Never supplies head coordinates."""
from pathlib import Path
import hashlib
import json
import argparse
import numpy as np
import onnx
from onnx import helper, numpy_helper, TensorProto
import onnxruntime as ort
from train import ROOT, CACHE

BASE_HASH='0ebbc80d4a7680d14987a577cd21342b65ecfd94632bd9a8da63ae6417644ee1'

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--base',type=Path,default=CACHE/'v2/yolo11n.pt')
    args=ap.parse_args()
    if hashlib.sha256(args.base.read_bytes()).hexdigest()!=BASE_HASH:
        raise ValueError('Unverified weights')
    from ultralytics import YOLO
    model=YOLO(str(args.base.resolve()))
    assert model.names[15]=='cat' and model.names[16]=='dog'
    src=model.export(format='onnx',imgsz=320,batch=1,dynamic=False,half=False,
                     nms=False,simplify=False,opset=17,device='cpu')
    m=onnx.load(src)
    g=m.graph
    assert [x.dim_value for x in g.output[0].type.tensor_type.shape.dim]==[1,84,2100]
    # Store the bulky constants as FP16 and cast them back before computing
    # with the portable FP32 WASM operators. Retain only box + cat/dog channels.
    casts=[]
    for t in g.initializer:
        if t.data_type==TensorProto.FLOAT and len(t.raw_data)>=2048:
            name=t.name
            arr=numpy_helper.to_array(t).astype(np.float16)
            assert np.isfinite(arr).all()
            t.CopyFrom(numpy_helper.from_array(arr,name+'.half'))
            casts.append(helper.make_node('Cast',[t.name],[name],to=TensorProto.FLOAT))
    for node in reversed(casts): g.node.insert(0,node)
    keep=numpy_helper.from_array(np.array([0,1,2,3,19,20],dtype=np.int64),'animal_ids')
    g.initializer.append(keep)
    g.node.append(helper.make_node('Gather',[g.output[0].name,keep.name],['animals'],axis=1))
    g.output[0].CopyFrom(helper.make_tensor_value_info('animals',TensorProto.FLOAT,[1,6,2100]))
    for item in m.metadata_props:
        if item.key=='names': item.value="{0: 'cat', 1: 'dog'}"
        if item.key=='description': item.value='NekoCut auxiliary cat/dog check, YOLO11n COCO, packed weights'
    onnx.checker.check_model(m)
    dest=ROOT/'public/models'
    f=dest/'animals.bin'
    onnx.save(m,f)
    session=ort.InferenceSession(str(f),providers=['CPUExecutionProvider'])
    y,=session.run(None,{'images':np.full((1,3,320,320),.5,dtype=np.float32)})
    assert y.shape==(1,6,2100) and np.isfinite(y).all()
    p=dest/'manifest.json'
    data=json.loads(p.read_text(encoding='utf-8'))
    data['context']=dict(file=f.name,sha256=hashlib.sha256(f.read_bytes()).hexdigest(),
        architecture='YOLO11n',classes=['cat','dog'],input='images',output='animals',
        inputShape=[1,3,320,320],outputShape=[1,6,2100],dtype='float32',opset=17,
        source='Ultralytics YOLO11n COCO '+BASE_HASH,license='AGPL-3.0',
        format='FP16 packed constants, FP32 computation. RGB NCHW /255, center pad 114, cxcywh and activated class scores, no NMS.')
    p.write_text(json.dumps(data,indent=2,ensure_ascii=False),encoding='utf-8')
    print(f,f.stat().st_size,data['context'])

if __name__=='__main__': main()
