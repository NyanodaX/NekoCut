"""Build a single-class head dataset from verified Oxford-IIIT Pet archives.
No user-selected photos or local QA photos are used.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import tarfile
import xml.etree.ElementTree as ET

from PIL import Image, ImageOps
import yaml
from train import CACHE

HASHES = {
    'images': '67195c5e1c01f1ab5f9b6a5d22b8c27a580d896ece458917e61d459337fa318d',
    'annotations': '52425fb6de5c424942b7626b428656fcbd798db970a937df61750c0f1d358e91',
}


def archive(root, kind):
    path = root / (kind + '.tar.gz')
    with path.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != HASHES[kind]:
            raise ValueError(f'Unexpected {kind} archive')
    return tarfile.open(path, 'r|gz')


def build(root, dest):
    labels = {}
    with archive(root, 'annotations') as tar:
        for f in tar:
            if not f.isfile() or not re.fullmatch(r'annotations/xmls/\w+\.xml', f.name):
                continue
            anno = ET.fromstring(tar.extractfile(f).read())
            name = PurePosixPath(f.name).stem
            objects = anno.findall('object')
            if not objects:
                continue
            names = {x.findtext('name') for x in objects}
            cat = name[0].isupper()
            if names != ({'cat'} if cat else {'dog'}):
                continue
            wh = [int(anno.findtext('size/' + k)) for k in ('width', 'height')]
            boxes = [] if not cat else [[int(o.findtext('bndbox/' + k)) for k in
                      ('xmin','ymin','xmax','ymax')] for o in objects]
            labels[name] = (wh, boxes)
    print('XML', len(labels))
    for split in ('train', 'val', 'test'):
        for folder in ('images', 'labels'):
            (dest / folder / split).mkdir(parents=True, exist_ok=True)
    records, stats, seen = [], Counter(), set()
    # Preserve adjacent-number groups of the same breed. Remove exact image
    # duplicates and very close perceptual duplicates across all splits.
    with archive(root, 'images') as tar:
        for f in tar:
            name = PurePosixPath(f.name).stem
            if not f.isfile() or not f.name.endswith('.jpg') or name not in labels:
                continue
            (w,h), boxes = labels[name]
            breed, number = name.rsplit('_', 1)
            group = breed + '_' + str((int(number)-1)//8)
            bucket = int(hashlib.sha256(('neko-6-'+group).encode()).hexdigest()[:8], 16) % 10
            split = 'test' if bucket == 0 else 'val' if bucket == 1 else 'train'
            if not boxes and int(number) % (5 if split == 'train' else 2) != 0:
                continue
            try:
                im = Image.open(io.BytesIO(tar.extractfile(f).read()))
                if im.size != (w,h) or im.getexif().get(274,1) != 1:
                    continue
                im = im.convert('RGB')
            except (ValueError, OSError, SyntaxError):
                continue
            small = ImageOps.grayscale(im).resize((17,16))
            values = list(small.tobytes())
            dhash = sum(1 << (y*16+x) for y in range(16) for x in range(16)
                        if values[y*17+x] > values[y*17+x+1])
            if any((old ^ dhash).bit_count() <= 10 for old in seen):
                continue
            seen.add(dhash)
            lines = []
            for x1,y1,x2,y2 in boxes:
                x1, y1 = max(0,x1-1), max(0,y1-1)
                x2, y2 = min(w,x2), min(h,y2)
                if min(x2-x1,y2-y1)<6:
                    continue
                lines.append('0 %.8f %.8f %.8f %.8f' % (
                    (x1+x2)/(2*w),(y1+y2)/(2*h),(x2-x1)/w,(y2-y1)/h))
            if boxes and not lines:
                continue
            im.save(dest / 'images' / split / (name+'.jpg'),quality=95)
            (dest / 'labels' / split / (name+'.txt')).write_text('\n'.join(lines),encoding='ascii')
            records.append([name,group,split,len(lines)])
            stats[split+('_cat' if boxes else '_dog')] += 1
    for split in ('train','val','test'):
        assert stats[split+'_cat'] and stats[split+'_dog']
    assert len({(r[1],r[2]) for r in records}) == len({r[1] for r in records})
    (dest/'split.json').write_text(json.dumps({'sha256': HASHES, 'stats':stats,'samples':records},indent=2))
    (dest/'cat-head.yaml').write_text(yaml.safe_dump({
        'path':dest.resolve().as_posix(), 'train':'images/train','val':'images/val',
        'test':'images/test','names':['cat_head']},allow_unicode=True),encoding='utf-8')
    print(stats)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archives',type=Path,default=CACHE/'v2')
    parser.add_argument('--dest',type=Path,default=CACHE/'pets')
    args = parser.parse_args()
    build(args.archives,args.dest)
