#!/usr/bin/env python3
"""Build the reviewed local VicGym ZIP. No database writes or network operations."""
from pathlib import Path
import hashlib
import json
import zipfile
from collect_thumbnails import approved_records, association, checksum, validate_image

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ('measurementType', 'defaultDurationSeconds', 'defaultTargetReps', 'defaultRestSeconds', 'repMode', 'loadTrackingType', 'loadEntryMode', 'loadMultiplier')

def main():
    records, provenance = approved_records(ROOT)
    state = json.loads((ROOT / 'data/thumbnail-downloads.json').read_text())
    assert all(state[k] == v for k, v in provenance.items()), 'Thumbnail manifest provenance mismatch'
    thumbnails = {i['fitifyId']: i for i in state['items']}
    manifest = dict(format='vicgym-exercises-v1', name='Fitify approved catalogue — 338 exercises', source='fitify', exercises=[])
    files = {}
    inactive = 0
    for record in records:
        item = thumbnails[record['fitifyId']]
        assert item['association'] == association(record)
        thumb = item['thumbnail']
        assert thumb['status'] == 'downloaded'
        for key, value in validate_image(ROOT / thumb['path']).items():
            assert thumb[key] == value, (record['fitifyId'], key)
        existing = record['existingExercise']
        training = {key: record['training'][key] for key in FIELDS}
        # Current identities retain every load/counting convention, accepted defaults and guidance.
        if existing:
            training.update({key: existing.get(key, training[key]) for key in FIELDS})
        active = existing['active'] if existing else record['publication']['canPublishActive']
        inactive += not active
        definition = dict(**training, baseRevisionId=record['expectedCurrentRevisionId'], slug=record['proposedSlug'],
            name=record['proposedName'], active=active,
            instructions=(existing or {}).get('instructions') or record['instructions'],
            techniqueGuidance=(existing or {}).get('techniqueGuidance') or record['techniqueGuidance'],
            primaryMuscleId=record['muscles']['primaryMuscleId'], secondaryMuscleIds=record['muscles']['secondaryMuscleIds'],
            equipmentIds=record['equipment']['requiredIds'], techniqueUrl=(existing or {}).get('techniqueUrl') or '', image=dict(action='keep'), video=dict(action='keep'))
        if existing:
            definition['exerciseId'] = existing['id']
        output = dict(sourceId=record['fitifyId'], sourceUrl=record['sourcePageUrl'], input=definition,
            primaryMuscle=record['muscles']['primary'][0], secondaryMuscles=record['muscles']['secondary'], equipment=record['equipment']['requiredItems'])
        for kind, meta in [('image', thumb), ('video', record['video'])]:
            source = ROOT / meta['path']
            assert source.resolve().is_relative_to(ROOT.resolve())
            assert checksum(source) == meta['sha256']
            # Separate identities stay associated even when video bytes are identical.
            path = f"media/{record['fitifyId']}{source.suffix.lower()}"
            output[kind] = dict(path=path, sha256=meta['sha256'], bytes=source.stat().st_size)
            files[path] = source
        manifest['exercises'].append(output)
    folder = ROOT / 'packages'
    folder.mkdir(exist_ok=True)
    destination = folder / 'fitify-approved-338-v1.zip'
    temporary = destination.with_suffix('.zip.part')
    content = json.dumps(manifest, ensure_ascii=False, separators=(',', ':')).encode()
    with zipfile.ZipFile(temporary, 'w', compression=zipfile.ZIP_STORED) as archive:
        for name, data in [('manifest.json', content)] + [(key, source.read_bytes()) for key, source in sorted(files.items())]:
            info = zipfile.ZipInfo(name, date_time=(2026, 12, 5, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    temporary.replace(destination)
    # Re-open and validate every archived byte and CRC before declaring the package ready.
    with zipfile.ZipFile(destination) as archive:
        assert archive.testzip() is None
        parsed = json.loads(archive.read('manifest.json'))
        assert len(parsed['exercises']) == 338
        for record in parsed['exercises']:
            for key in ('image', 'video'):
                meta = record[key]; data = archive.read(meta['path'])
                assert len(data) == meta['bytes'] and hashlib.sha256(data).hexdigest() == meta['sha256']
    summary = dict(package=str(destination.relative_to(ROOT)), records=len(records), existing=sum(bool(r['existingExercise']) for r in records),
        new=sum(not r['existingExercise'] for r in records), initiallyInactive=inactive, images=len(records), videos=len(records), mediaBytes=sum(p.stat().st_size for p in files.values()),
        zipBytes=destination.stat().st_size, zipSha256=checksum(destination), sourceProvenance=provenance)
    (folder / 'fitify-approved-338-v1-summary.json').write_text(json.dumps(summary, indent=2) + '\n')
    print(json.dumps(summary, indent=2))

if __name__ == '__main__':
    main()
