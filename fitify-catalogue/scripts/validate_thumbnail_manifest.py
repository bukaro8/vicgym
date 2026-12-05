#!/usr/bin/env python3
"""Verify all approved local thumbnails and identity/video associations; no network access."""
import json
from pathlib import Path
from collect_thumbnails import approved_records, association, checksum, validate_image

ROOT=Path(__file__).resolve().parents[1]
def main():
    records, provenance=approved_records(ROOT)
    state=json.loads((ROOT/'data/thumbnail-downloads.json').read_text())
    assert all(state[k]==v for k,v in provenance.items()), 'Manifest provenance mismatch'
    items={i['fitifyId']:i for i in state['items']}
    assert len(items)==len(state['items'])==len(records)==338
    assert set(items)=={r['fitifyId'] for r in records}
    paths=set(); storage=0
    for r in records:
        item=items[r['fitifyId']]
        assert item['association']==association(r), r['fitifyId']
        thumb=item['thumbnail']
        assert thumb['status']=='downloaded', (r['fitifyId'],thumb['status'])
        path=(ROOT/thumb['path']).resolve()
        assert path.parent==(ROOT/'thumbnails').resolve(), 'Unexpected image path'
        assert path not in paths, 'Duplicate local thumbnail filename'
        paths.add(path)
        verified=validate_image(path)
        for k,v in verified.items(): assert thumb[k]==v,(r['fitifyId'],k)
        assert thumb['sourceUrl']==r['thumbnailUrl'] and thumb['finalUrl']==r['thumbnailUrl']
        storage+=verified['fileSizeBytes']
    assert state['summary']['downloadedAndValidated']==338
    assert state['summary']['failed']==state['summary']['remaining']==0
    assert state['summary']['thumbnailStorageBytes']==storage
    print(json.dumps({'validatedRecords':len(items),'uniqueThumbnailFiles':len(paths),'thumbnailBytes':storage,'failures':0,'protectedData':{
      str(p.relative_to(ROOT)):checksum(p) for p in (ROOT/'data/exercises.json',ROOT/'data/reconciled-exercises.json',ROOT/'data/reconciled-mapping.json')
    }},indent=2))
if __name__=='__main__': main()
