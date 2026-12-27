"""Validate metadata, tensor shapes and one real ONNX forward pass."""
from pathlib import Path
import argparse
import ast
import hashlib
import json

SPEC = dict(architecture='YOLO11n', classes=['cat_head'], inputShape=[1, 3, 640, 640],
            outputShape=[1, 5, 8400], dtype='float32', layout='NCHW', color='RGB',
            divisor=255, pad=114, resize='letterbox-center', boxes='cxcywh-pixels',
            scores='activated', nms=False)


def require(ok, problem):
    if not ok:
        raise ValueError(problem)


def verify(path, tensor=None, dump=None):
    import numpy as np
    import onnx
    import onnxruntime as ort
    model = onnx.load(path, load_external_data=False)
    onnx.checker.check_model(model)
    meta = {p.key: p.value for p in model.metadata_props}
    require(ast.literal_eval(meta.get('names', '{}')) == {0: 'cat_head'}, 'wrong classes')
    require(meta.get('task') == 'detect', 'unexpected task')
    require(not any(n.op_type == 'NonMaxSuppression' for n in model.graph.node), 'embedded NMS')
    require(not any(t.external_data for t in model.graph.initializer), 'external tensors')
    session = ort.InferenceSession(str(path), providers=['CPUExecutionProvider'])
    x, = session.get_inputs()
    y, = session.get_outputs()
    for io, key in [(x, 'inputShape'), (y, 'outputShape')]:
        require(io.type == 'tensor(float)' and io.shape == SPEC[key], f'wrong {key}')
    a = (np.fromfile(tensor, dtype='<f4').reshape(x.shape) if tensor else
         np.full(x.shape, 114 / 255, dtype=np.float32))
    out, = session.run([y.name], {x.name: a})
    require(np.isfinite(out).all() and (0 <= out[:, 4]).all() and (out[:, 4] <= 1).all(),
            'broken coordinates or invalid score range')
    if dump:
        out.astype('<f4').tofile(dump)
    return dict(**SPEC, input=x.name, output=y.name,
                opset=next(o.version for o in model.opset_import if not o.domain),
                sha256=hashlib.sha256(path.read_bytes()).hexdigest())


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('model', type=Path)
    ap.add_argument('--tensor', type=Path)
    ap.add_argument('--dump', type=Path)
    ap.add_argument('--manifest', type=Path)
    args = ap.parse_args()
    result = verify(args.model, args.tensor, args.dump)
    if args.manifest:
        m = json.loads(args.manifest.read_text(encoding='utf-8'))
        require(all(m.get(k) == v for k, v in result.items()), 'manifest mismatch')
    print(json.dumps(result, indent=2))
