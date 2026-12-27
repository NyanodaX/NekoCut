"""Compare model output from the browser with Python ONNX Runtime."""
import argparse
from pathlib import Path
import json
import numpy as np
from train import CACHE, ROOT
from verify import verify

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dir',type=Path,default=CACHE/'v2')
    folder=parser.parse_args().dir
    out=folder/'python.f32'
    root=ROOT/'public/models'
    meta=verify(root/'cat-head.bin',folder/'input.f32',out)
    manifest=json.loads((root/'manifest.json').read_text(encoding='utf-8'))
    assert all(manifest[k]==v for k,v in meta.items())
    a,b=[np.fromfile(f,dtype='<f4').reshape(5,8400) for f in [out,folder/'web.f32']]
    stats=dict(sha256=meta['sha256'],atol=1e-3,rtol=1e-4,
               max_abs_error_by_channel=np.max(abs(a-b),axis=1).tolist(),
               changed_at_candidate_cutoff=int(np.sum((a[4]>=.23)!=(b[4]>=.23))))
    print(stats)
    np.testing.assert_allclose(a,b,atol=stats['atol'],rtol=stats['rtol'])
    assert not stats['changed_at_candidate_cutoff']
    (folder/'comparison.json').write_text(json.dumps(stats,indent=2))

if __name__=='__main__': main()
