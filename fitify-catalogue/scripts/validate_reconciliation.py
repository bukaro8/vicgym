#!/usr/bin/env python3
"""Validate independent reconciliation outputs without any database access."""
import hashlib
import json
from collections import Counter
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
def load(name): return json.loads((ROOT/'data'/name).read_text())
def digest(path): return hashlib.sha256(path.read_bytes()).hexdigest()

def validate():
    raw=load('exercises.json'); db=load('production-catalogue.json'); output=load('reconciled-exercises.json'); mappings=load('reconciled-mapping.json')
    assert db['source']=='production-read-only' and db['readOnly']=='on'
    assert output['sourceSha256']==digest(ROOT/'data/exercises.json')=='0fbd615689347b26ff9acbe87a785f842809d3a70a64b41d2841f894e2a6e594'
    assert output['productionExportSha256']==digest(ROOT/'data/production-catalogue.json')
    originals={r['fitifyId']:r for r in raw['exercises']}; rows=output['exercises']; by_id={r['fitifyId']:r for r in rows}
    assert len(rows)==len(originals)==len(by_id)==411
    assert len(mappings['mappings'])==411 and Counter(r['classification'] for r in rows)==output['counts']
    existing={e['id']:e for e in db['exercises']}; muscle_ids={m['id'] for m in db['muscles']}; equipment_ids={e['id'] for e in db['equipment']}
    new_slugs=[]; ready_updates=[]; checked_assets=set()
    for r in rows:
        original=originals[r['fitifyId']]
        for k in ('sourcePageUrl','demonstrationVideoUrl','thumbnailUrl','videoFilename'):
            assert r[k]==original.get(k),(r['fitifyId'],k)
        assert r['sourceVideoMetadata']==original['video']
        assert r['video'].get('path')==original['video'].get('path')
        if r['video'].get('path'):
            path=ROOT/r['video']['path']; assert path.is_file()
            assert digest(path)==r['video']['sha256'] and path.stat().st_size==r['video']['fileSizeBytes']
            checked_assets.add(str(path))
        t=r['training']; assert 45<=t['defaultRestSeconds']<=90
        if t['measurementType']=='DURATION':
            assert t['userFacingTargetReps'] is None and 1<=t['defaultDurationSeconds']<=86400
            assert t['volumePolicy']=='EXCLUDE_KG_REP_VOLUME'
        else: assert t['defaultDurationSeconds'] is None and t['defaultTargetReps']>=1
        e=r['existingExercise']
        if e:
            assert e==existing[e['id']]
            assert r['proposedSlug']==e['slug'] and r['expectedCurrentRevisionId']==e['currentRevisionId']
            for k in ('measurementType','repMode','loadTrackingType','loadEntryMode','loadMultiplier','defaultTargetReps','defaultDurationSeconds','defaultRestSeconds'):
                assert t[k]==e[k],(r['fitifyId'],k)
            assert r['currentMedia']==e['media']
        else:
            new_slugs.append(r['proposedSlug']); assert r['proposedSlug'] not in {e['slug'] for e in existing.values()}
        if r['classification'] in ('Existing exercise update','New exercise ready for import'):
            assert not r['reviewReasons'] and not r['exclusionReasons'] and not r['mediaValidationIssues']
            assert r['muscles']['primaryMuscleId'] in muscle_ids
            assert set(r['muscles']['secondaryMuscleIds'])<=muscle_ids
            assert len(r['equipment']['requiredIds'])==len(r['equipment']['requiredItems'])
            assert set(r['equipment']['requiredIds'])<=equipment_ids
            assert r['instructions'] and r['techniqueGuidance']!=r['instructions']
            assert r['publication']['canPublishActive']==(not r['equipment']['unavailableItems'])
            if e: ready_updates.append(e['id'])
        if r.get('duplicateOfFitifyId'):
            canonical=by_id[r['duplicateOfFitifyId']]
            assert r['classification']=='Excluded' and r['video']['sha256']==canonical['video']['sha256']
    assert len(new_slugs)==len(set(new_slugs)) and len(ready_updates)==len(set(ready_updates))
    assert by_id['bb011_shoulder_press']['existingExercise'] is None
    assert 'flat-bench' in by_id['bb011_shoulder_press']['equipment']['requiredItems']
    assert by_id['bo019_calf_raises']['existingExercise'] is None
    assert by_id['bo310_plank']['existingExercise'] is None and by_id['bo310_plank']['relatedExistingExercise']['slug']=='plank'
    assert by_id['bo310_plank']['training']['measurementType']=='DURATION'
    assert by_id['db052_forward_lunges']['training']['loadMultiplier']==4
    assert by_id['db043_alternating_rotational_curls']['training']['loadMultiplier']==2
    for c in ('db014','db059','bo198','bo196','bo199','bo324','bo325'):
        assert next(r for r in rows if r['fitifyId'].startswith(c+'_'))['classification']=='Excluded'
    assert by_id['bo043_outer_thigh_triangle']['classification']!='Excluded'
    print(json.dumps({'validatedRecords':len(rows),'validatedDownloadedAssociations':sum(not r['mediaValidationIssues'] for r in rows),'uniqueVideoFilesChecked':len(checked_assets),'classificationCounts':output['counts'],'reconciliationDatabaseAccess':'none; validates the saved read-only export'},indent=2))

if __name__=='__main__': validate()
