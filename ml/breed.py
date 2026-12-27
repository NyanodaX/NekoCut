"""12-way, head-crop breed resemblance model. No pedigree inference."""
from train import CACHE,ROOT
from context import BASE_HASH
import numpy as np
import cv2,torch,random,json,hashlib
from torch import nn
from ultralytics import YOLO
from pathlib import Path
import onnx, onnxruntime
cv2.setNumThreads(1)
DIR=CACHE/'pets'
OUT=ROOT/'ml/run'
SIDE=224
CLASSES=['Abyssinian','Bengal','Birman','Bombay','British_Shorthair','Egyptian_Mau','Maine_Coon','Persian','Ragdoll','Russian_Blue','Siamese','Sphynx']

def inputs(split):
    data=[];labels=[]
    for f in sorted((DIR/'labels'/split).glob('*.txt')):
        txt=f.read_text().strip()
        if not txt: continue
        im=cv2.imdecode(np.fromfile(DIR/'images'/split/(f.stem+'.jpg'),np.uint8),cv2.IMREAD_COLOR)
        h,w=im.shape[:2]
        for line in txt.splitlines():
            _,x,y,r,s=map(float,line.split())
            edge=max(r*w,s*h)*1.16
            cx=min(max(x*w,edge/2),max(edge/2,w-edge/2)) if w>=edge else w/2
            cy=min(max(y*h,edge/2),max(edge/2,h-edge/2)) if h>=edge else h/2
            k=SIDE/edge
            M=np.array([[k,0,SIDE/2-cx*k],[0,k,SIDE/2-cy*k]])
            patch=cv2.warpAffine(im,M,(SIDE,SIDE),borderMode=cv2.BORDER_CONSTANT,borderValue=(243,246,247))
            data.append(patch[:,:,::-1])
            labels.append(CLASSES.index(f.stem.rsplit('_',1)[0]))
    return torch.tensor(np.stack(data),device='cuda').permute(0,3,1,2).float()/255,torch.tensor(labels,device='cuda')

def augment(x):
    b=len(x)
    def rand():return torch.rand(b,device=x.device)
    a=(rand()-.5)*.52; scale=.82+.34*rand()
    u,v=a.cos()*scale,a.sin()*scale
    m=torch.where(rand()<.5,1,-1)
    T=torch.stack((u*m,v,(rand()-.5)*.20,-v*m,u,(rand()-.5)*.20),1).view(-1,2,3)
    grid=nn.functional.affine_grid(T,x.shape,align_corners=False)
    x=nn.functional.grid_sample(x,grid,padding_mode='reflection',align_corners=False)
    return (x*(.78+.4*rand()[:,None,None,None])*(.95+.1*torch.rand((b,3,1,1),device=x.device))).clamp(0,1)

def main():
    torch.manual_seed(17);np.random.seed(17);random.seed(17)
    base=CACHE/'v2/yolo11n.pt'
    assert hashlib.sha256(base.read_bytes()).hexdigest()==BASE_HASH
    bb=YOLO(str(base)).model.model[:11].float()
    bb.requires_grad_(True)
    fc=nn.Sequential(nn.Conv2d(256,384,1,bias=False),nn.BatchNorm2d(384),nn.SiLU(),nn.AdaptiveAvgPool2d(1),nn.Flatten(),nn.Dropout(.25),nn.Linear(384,12))
    model=nn.Sequential(bb,fc).cuda()
    tr,ty=inputs('train');va,vy=inputs('val')
    opt=torch.optim.AdamW([{'params':bb.parameters(),'lr':.00036},{'params':fc.parameters(),'lr':.0025}],weight_decay=.015)
    sched=torch.optim.lr_scheduler.CosineAnnealingLR(opt,T_max=30,eta_min=.000012)
    loss=nn.CrossEntropyLoss(label_smoothing=.06)
    @torch.no_grad()
    def check(x,y):
        model.eval()
        z=torch.cat([(model(inp)+model(inp.flip(3)))*.5 for inp in x.split(48)])
        score,pred=z.softmax(1).max(1); ok=(pred==y)
        print('top1',ok.float().mean().item(),'n',len(y),'at 0.72',int(ok[score>=.72].sum()),int((score>=.72).sum()),flush=True)
        return nn.functional.cross_entropy(z,y).item(),ok.float().mean().item()
    best=1000
    for i in range(30):
        model.train()
        for idx in torch.randperm(len(tr),device='cuda').split(48):
            opt.zero_grad(set_to_none=True)
            y=model(augment(tr[idx]))
            l=loss(y,ty[idx])
            l.backward()
            opt.step()
        sched.step()
        print('epoch',i+1,end=' ')
        value,_=check(va,vy)
        if value<best:
            torch.save(model.state_dict(),OUT/'breed.pt');best=value
    model.load_state_dict(torch.load(OUT/'breed.pt',weights_only=True))
    print('best val');check(va,vy)
    print('test');check(*inputs('test'))
    model.cpu().eval()
    target=ROOT/'public/models/breed.bin'
    torch.onnx.export(model,torch.zeros((1,3,SIDE,SIDE)),str(target),dynamo=False,opset_version=17,input_names=['portrait'],output_names=['logits'])
    graph=onnx.load(target)
    onnx.checker.check_model(graph)
    m=onnxruntime.InferenceSession(str(target),providers=['CPUExecutionProvider'])
    assert m.run(None,{'portrait':np.zeros((1,3,SIDE,SIDE),dtype='f')})[0].shape==(1,12)
    path=target.with_name('manifest.json')
    metadata=json.loads(path.read_text(encoding='utf-8'))
    metadata['breed']=dict(file=target.name,sha256=hashlib.sha256(target.read_bytes()).hexdigest(),classes=CLASSES,input='portrait',output='logits',inputShape=[1,3,224,224],outputShape=[1,12],dtype='float32',opset=17,source='Oxford-IIIT Pet cat heads; YOLO11n backbone with classification head. RGB NCHW /255',license='AGPL-3.0')
    path.write_text(json.dumps(metadata,indent=2,ensure_ascii=False),encoding='utf-8')
    print(metadata['breed'])

if __name__=='__main__':main()
