#!/usr/bin/env python3
"""Reconcile collected Fitify data against a read-only production catalogue export.
Offline only: this command never connects to a database or downloads/uploads media.
"""
from collections import Counter, defaultdict
from copy import deepcopy
from difflib import SequenceMatcher
import argparse
import hashlib
import json
from pathlib import Path
import re
from fitify_movement_rules import (PROFILES, ID_PROFILES, CHAIR_CODES, SINGLE_DB,
    FLAT_BENCH, INCLINE_BENCH, PLATFORM_CODES, SUPPORTED_DB, PLATES_OBSERVED, RACK_CODES, AMBIGUITIES, TWO_HAND_SINGLE, EXCLUDED_OBSERVATIONS, SEQUENCE_REVIEWED, RESOLVED_SEQUENCE_NOTES)

ROOT = Path(__file__).resolve().parents[1]
CLASSIFICATIONS = ('Existing exercise update', 'New exercise ready for import', 'Requires manual review', 'Excluded')
MUSCLE_MAP = {'abs':'abdominals','obliques':'obliques','chest':'chest','biceps':'biceps','triceps':'triceps',
 'quads':'quadriceps','glutes':'glutes','lats':'lats','hams':'hamstrings','calves':'calves',
 'shoulders_front':'anterior-deltoids','shoulders_side':'lateral-deltoids','shoulders_back':'posterior-deltoids',
 'lower_back':'lower-back','adductors':'adductors','forearm_anterior':'forearms','forearm_posterior':'forearms',
 'traps':'trapezius','abductors':'hip-abductors'}
# IDs are source keys; slugs on the right are looked up exclusively in the current DB export.
ALIASES = dict(x.split(':',1) for x in '''
db004:incline-dumbbell-press db006:dumbbell-chest-fly db008:incline-dumbbell-chest-fly
db011:seated-incline-dumbbell-biceps-curl db017:lying-dumbbell-triceps-extension
db038:dumbbell-romanian-deadlift db041:one-arm-dumbbell-row db050:goblet-squat
db051:dumbbell-squat db025:dumbbell-lateral-raise db029:dumbbell-reverse-fly
db030:dumbbell-triceps-kickback db031:dumbbell-front-raise db048:dumbbell-biceps-curl
db047:hammer-curl db202:dumbbell-thruster db001:dumbbell-chest-press
bb025:barbell-deadlift bb022:barbell-bent-over-row bo009:bodyweight-squat
bo016:reverse-lunge bo233:push-up bo310:plank bo198:step-up
db058:calf-raises db066:dumbbell-side-bend db063:russian-twist db235:renegade-row
db034:dumbbell-shrug db226:incline-bench-pulls
'''.split())
PROHIBITED = re.compile(r'\b(trx|suspension trainer|medicine balls?|med balls?|foam rollers?|bosu|chairs?|resistance bands?|exercise bands?|swiss balls?|stability balls?|pull[- ]?up bars?|kettlebells?|yoga|smith|cable)\b',re.I)
# Deliberately do not match "triangle" inside Outer Thigh Triangle or the code plank_pose.
YOGA = re.compile(r'\bpose\b|\bwarrior\b|\bcobra\b|\bpigeon\b|namaste|forward fold|shoulder stand|threading the needle|^half triangle$|^triangle pose$|^side angle extension$',re.I)

def has(pattern, text): return bool(re.search(pattern, text, re.I))
def code(r): return r['fitifyId'].split('_')[0]
def sha(path): return hashlib.sha256(path.read_bytes()).hexdigest()
def normal(name):
    name = name.lower().replace('flyes','fly').replace('bicep','biceps').replace('tricep','triceps')
    name = re.sub(r'\b(dumbbell|barbell|bodyweight)\b','',name)
    return ' '.join(w[:-1] if w.endswith('s') and not w.endswith(('ss','ps')) else w for w in re.findall(r'[a-z0-9]+',name))
def variants(name):
    return sorted(k for k,pat in {'incline':'incline','decline':'decline','floor':'floor','seated':'seated|sitting',
     'standing':'standing','single-arm':'one.arm|single.arm','single-leg':'single.leg|one.leg|pistol',
     'alternating':'alternat','neutral-grip':'neutral|hammer','reverse-grip':'reverse.grip|supinat',
     'wide':'wide','close':'narrow|close.grip','sumo':'sumo|plie','romanian':'romanian|\\brdl\\b'}.items() if has(pat,name))

def category(e, equipment):
    # Equipment and load semantics jointly determine match compatibility, never names alone.
    if e['loadTrackingType'] in ('BODYWEIGHT','REPS_ONLY'): return 'bodyweight'
    if e['loadEntryMode']=='STACK_TOTAL': return 'machine'
    required=[x['equipment']['type'] for x in e.get('requiredEquipment',[])]
    if has('barbell', e['name']) or 'BARBELL' in required: return 'barbell'
    if e.get('equipmentSlug')=='dumbbells' or 'DUMBBELL' in required: return 'dumbbell'
    return equipment.get(e.get('equipmentSlug'),{}).get('type','unknown').lower()

def movement(r):
    c=code(r); n=r['originalName']; key=ID_PROFILES.get(c)
    if key: return deepcopy(PROFILES[key])
    if has('stretch|forward bend|wide leg bend|wide legged bend|shoulder opener',n):
        target=next((m for pat,m in [('ham|string|legged bend|forward bend','hamstrings'),('quadricep','quadriceps'),('calf','calves'),('hip flexor','hip-flexors'),('glute','glutes'),('chest','chest'),('wrist|forearm','forearms'),('tricep','triceps'),('deltoid|shoulder','anterior-deltoids'),('butterfly','adductors'),('side oblique','obliques')] if has(pat,n)), 'upper-back')
        return dict(key='stretch',primary=target,secondary=[],instructions=f"Set up for {n.lower()} in a stable position. Ease into a mild stretch of the {target.replace('-', ' ')}, hold while breathing normally, then release slowly.",technique='Use a comfortable range without bouncing or forcing the joint. Repeat on the other side when appropriate.',rest=45,reps=12,measurement='DURATION')
    patterns=[('skull-crusher','skull crusher'),('kickback','tricep.*kickback'),('triceps-extension','tricep.*extension'),('lateral-raise','lateral raise'),('front-raise','front.*raise'),('reverse-fly','reverse fly'),('chest-fly','chest fly'),('arnold-press','arnold press'),('shoulder-press','shoulder press|z-press'),('chest-press','bench press|floor press|hex press|close grip press|fly to press'),('curl',r'\bcurls?\b'),('shrug','shrug'),('romanian-deadlift','romanian|single leg deadlift'),('deadlift','deadlift'),('good-morning','good morning'),('calf-raise','calf raise'),('row',r'\brows?\b'),('lunge','lunge|split squat|bulgarian'),('squat','squat'),('side-bend','side bend'),('rotation','twist|wood chopper'),('reverse-crunch','reverse crunch'),('crunch','crunch|elbow to the knee'),('leg-raise','leg lift|leg raise'),('push-up','push-up'),('hip-bridge','bridge'),('mobility','circle|opener')]
    return next((deepcopy(PROFILES[k]) for k,pat in patterns if has(pat,n)), None)

def customise(r,p):
    """Resolve concrete setup, hand position and counting without duplicating source tips as steps."""
    c=code(r); n=r['originalName']; cat=r['fitifyCategory']; instructions=p['instructions']; extras=[]
    if c in INCLINE_BENCH:
        angle='a decline' if has('decline',n) else 'an incline'
        extras.append(f'Secure an adjustable bench at {angle}.')
    elif c in FLAT_BENCH: extras.append('Use a stable flat weight bench.')
    if c in ('db022','db023','db024','db015','db016','db060','bb011','bb216'): extras.append('Perform the movement seated on the bench, with feet planted.')
    if c in ('db229','db231'): extras.append('Lie on the floor with knees bent; let the upper arms approach the floor under control.')
    if c=='db232': extras.append('Sit on the floor with the legs extended and the torso upright.')
    if c in ('db240','db241','bo212','bo213','bo214','bo215'): extras.append('Keep the knees on the floor as the lower-body support.')
    if has('wide',n): extras.append('Use the wider hand/foot spacing appropriate to this movement; keep joint alignment comfortable.')
    if has('narrow|close grip|hex press|diamond',n): extras.append('Use a close hand position; for the hex press keep the dumbbells close together above the chest.')
    if has('neutral|hammer',n): extras.append('Keep the palms facing inward toward each other.')
    if has('supinated',n): extras.append('Use an underhand grip with palms facing forward/upward as the elbows bend.')
    if has('pronated',n): extras.append('Use an overhand grip with palms facing toward the body at the start.')
    if c=='db002': extras.append('Rotate the palms smoothly as the weights rise; reverse the rotation while lowering.')
    if c=='db219': instructions='Lie on a flat bench. Lower the dumbbells in a fly arc, return them above the chest, then perform one controlled dumbbell press. This fly-plus-press sequence is one repetition.'
    if c=='db204': instructions='Stand holding dumbbells at the sides. Curl both to the shoulders, press overhead, lower to the shoulders and uncurl to the start. Count one complete curl-plus-press cycle as one repetition.'
    if c=='db043': extras.append('Rotate the palm upward during each curl and back inward while lowering.')
    if c=='db046': extras.append('Rotate both palms upward as you curl and inward as you lower.')
    if c=='db208': extras.append('Curl the working dumbbell diagonally across the torso toward the opposite shoulder.')
    if c=='db013': instructions='Stand behind an incline bench with one upper arm supported on the back pad. Curl one dumbbell toward the shoulder, then lower with control.'
    if c=='db226': instructions='Lie chest-supported on an incline bench holding two dumbbells with the arms hanging down. Draw both elbows back toward the ribs, then lower the dumbbells slowly without lifting the chest from the pad.'
    if c=='db012': instructions='Lie face up on a flat bench with arms hanging beside it and palms facing up. Curl the dumbbells without lifting the upper arms, then lower slowly.'
    if c in ('db019','db020'): extras.append('Sit on the bench and support the forearms on the thighs, with wrists free beyond the knees.')
    if c=='bb005': instructions='Stand with the bar held behind the thighs, palms facing backward. Keep the forearms still, curl the wrists to raise the bar slightly, then release the wrists under control.'
    if c=='bb006': extras.append('Stand with the bar in front of the thighs and palms facing down; keep the forearms still.')
    if c=='db224': instructions='Hold a light dumbbell at the side, allow it to roll gently toward the fingers, then close the grip and curl the wrist to bring it back into the palm.'
    if c=='db205': extras.append('Hold one dumbbell securely with both hands at the upper chest/shoulders; do not rest it on the cervical spine.')
    if c in SINGLE_DB and cat=='dumbbell': extras.append('Use one dumbbell, not the combined weight of a pair.')
    if c in ('db015','db037','db039','db050','db056','db057','db062','db063','db064','db205','db214','db216'): extras.append('Hold the single implement with both hands for this variation.')
    if c=='db065': extras.append('Secure one light dumbbell between the feet before starting; do not proceed if the grip is unreliable.')
    if c=='db237': extras.append('Hold the two dumbbells above the chest while performing the reverse crunch; they remain a static load.')
    if c=='db235': instructions='Hold a high plank on two stable dumbbells. Row one dumbbell toward the ribs, replace it carefully and row the other side.'
    if c=='db236': instructions='Hold a high plank with a single dumbbell beside one hand. Reach the opposite hand beneath the chest to drag it to the other side, replace the hand and alternate.'
    if c in SUPPORTED_DB: extras.append('Use stable flat-sided dumbbells as hand supports; do not use implements that can roll.')
    if c=='db211': extras.append('Hold one dumbbell securely overhead with the elbow extended throughout the interval.')
    if c=='db210': extras.append('Carry one dumbbell at one side; complete a separate timed set for the other hand.')
    if c=='db209': extras.append('Carry one dumbbell in each hand at the sides.')
    if c=='bb002': instructions='Lie with the upper back on the floor, knees bent and a padded bar across the hips. Drive the hips upward, then lower with control.'
    if c=='bb216': instructions='Sit on a flat bench with feet wide and a light bar secured across the upper back. Hinge forward at the hips, then return upright without rounding the back.'
    if c in RACK_CODES: extras.append('Use a suitable rack and correctly positioned safeties to set up and re-rack the bar.')
    if c=='bb204': extras.append('Hold a single weight plate in front of the chest; no barbell is required.')
    if c=='bb029': extras.append('Hold the light bar overhead and use only a small controlled side-bending range.')
    if c=='bb211': instructions='Stand with the light bar resting securely across the upper back. Rotate the trunk through a controlled range, return to centre and alternate sides.'
    if c in ('bo313','bo314'): extras.append('Use the bent lower knee on the floor as the shortened support lever.')
    if c=='bo205': extras.append('Lift one hand from the floor while keeping the hips square; complete separate timed sets for each support side.')
    if c in ('bo206','bo321'): extras.append('Lift one straight leg without rotating the pelvis; complete separate timed sets for each raised leg.')
    if c=='bo207': extras.append('Reach the opposite arm and leg away from the floor; complete separate timed sets for the other diagonal.')
    if c=='bo208': extras.append('Use a forearm support on one side and a straight-arm hand support on the other; switch supports between timed sets.')
    if c=='bo076': extras.append('Include one push-up in the plank phase of each complete burpee.')
    if c=='bo075': extras.append('Use the basic plank phase without adding a push-up.')
    if c=='bo078': extras.append('Include alternating running knee drives during the plank phase before returning to standing.')
    if c=='bo366': instructions='Perform a jumping jack, then a basic burpee. Repeat the jack-plus-burpee combination; record time rather than an ambiguous mixed repetition count.'
    if c=='bo188': extras.append('Drive each knee diagonally toward the opposite side of the chest.')
    if c=='bo333': extras.append('Step the knees forward and back at a controlled walking pace rather than running.')
    if c in ('bo040','bo077','bo100','bo319'): extras.append('Raise or extend one leg at a time, returning to a stable support before switching sides.')
    if c=='bo316': instructions='Sit with legs extended and hands behind the hips. Press through hands and heels to lift the pelvis, then hold the reverse plank with the trunk aligned.'
    if c=='bo044': extras.append('Keep the working knee extended and raise the upper leg vertically from the side-lying position.')
    if c=='bo042': extras.append('Move the upper leg in a controlled cycling path while lying on the side; count a complete circle as one repetition.')
    if c=='bo043': extras.append('Trace a small triangular path with the upper leg while side lying; count a complete triangle as one repetition.')
    if c=='bo064': extras.append('Keep the knee bent while opening the thigh to the side.')
    if c in ('bo326','bo330'): extras.append('Support the chest and abdomen on a stable exercise platform, leaving the hips and legs free to move.')
    if c=='bo326': extras.append('Alternate straight-leg hip extensions; avoid twisting the pelvis.')
    if c=='bo330': extras.append('Lift both legs together through hip extension and lower slowly.')
    if c=='bo323': extras.append('Place the hands on a stable exercise platform while keeping the feet on the floor.')
    if c=='bo351': instructions='Place both hands on a stable wall and step the feet back. Bend the elbows to bring the forearms toward the wall, then extend the elbows to press away.'
    if c=='bo332': instructions='Lie on one side with the upper hand planted in front of the chest. Press the upper torso away from the floor by extending that elbow, then lower slowly.'
    if c=='bo358': instructions='Lie on the back with knees bent and feet planted. Lift one bent knee toward the torso, lower the foot and alternate while keeping the pelvis still.'
    if c=='bo153': instructions='Lie on the back with legs extended. Bend one hip to draw the knee toward the chest, extend the leg and alternate sides.'
    if c=='bo039': instructions='Lie on the back with one leg raised. Trace controlled circles with that leg while the pelvis stays still; repeat on the other side.'
    if c in ('bo095','bo096','bo122','bo133','bo239','bo337'): instructions=f"Stand tall and move the arms through controlled {'backward' if c in ('bo095','bo239') else 'opposite-direction' if c=='bo337' else 'forward'} circles. Keep the trunk still and reduce the circle size if control is lost."
    if c=='bo060': instructions='Hold the arms forward and move the wrists through gentle controlled circles. Reverse direction halfway through the timed set.'
    if c=='bo084': instructions='Stand with knees softly bent, hands resting lightly above them. Move the knees through small controlled circles without forcing the range.'
    if c=='bo085': instructions='Stand with hands on hips. Trace controlled circles with the pelvis, keeping the feet planted; reverse direction halfway through the set.'
    if c=='bo159': instructions='Stand supported as needed, lift one foot slightly and rotate the ankle through small circles. Repeat in both directions and on both sides.'
    if c=='bo143': instructions='Stand with arms extended to the sides. Rotate the arms so the thumbs turn up and down through a comfortable shoulder range.'
    if c in ('bo352','bo353'): instructions=f"Stand with the hips hinged and trunk stable. Move both arms through a controlled simulated {'butterfly' if c=='bo352' else 'alternating crawl'} swimming stroke without added load."
    stretch_steps = {
      'bo126':'Stand with one heel forward and knee straight. Hinge at the hips while drawing those toes upward to stretch the back of the leg. Hold, release and switch legs.',
      'bo127':'Stand tall and clasp the hands behind the body. Gently extend the arms backward to open the chest, hold and release.',
      'bo057':'Kneel and gently place the backs of the hands on the floor with fingers pointing toward the body. Ease into a comfortable wrist stretch, hold and release.',
      'bo058':'Kneel with palms on the floor and fingers pointing toward the knees. Shift the hips backward gently to stretch the wrists, hold and release.',
      'bo061':'Extend one arm forward with palm facing down. Use the other hand to gently draw the fingers toward the body, hold and release before switching.',
      'bo098':'Bring one arm across the front of the chest. Support it above the elbow with the other arm, gently draw it closer, hold and release.',
      'bo121':'Lie on the back, bend one hip and support the back of that thigh. Extend the knee to a comfortable hamstring stretch, hold and switch sides.',
      'bo144':'Stand with feet planted, hinge forward and reach the arms behind the body to open the chest. Hold without forcing the shoulders, then release.',
      'bo145':'Stand tall and hold the hands together behind the back. Gently press the arms backward against the clasp to stretch the chest, hold and release.',
      'bo154':'Stand with knees softly bent. Hinge forward and allow the arms to hang toward the floor; hold a comfortable back-of-leg stretch and rise slowly.',
      'bo155':'Stand in a wide stance. Hinge forward with controlled knees, reach toward the floor between the feet and hold without bouncing.',
      'bo037':'Stand with feet wide and knees softly bent. Fold forward from the hips, hold a comfortable inner-thigh/hamstring stretch and return slowly.',
      'bo162':'Sit with the soles of the feet together and knees opening outward. Hold the feet and hinge forward gently, without pressing the knees down.',
      'bo165':'Sit with both legs extended. Hinge forward from the hips and reach toward the feet, holding a comfortable hamstring stretch.',
      'bo166':'Lie on the back and cross one ankle over the opposite thigh. Draw the supporting thigh toward the torso, hold and switch sides.',
      'bo238':'Kneel on hands and knees. Reach one arm forward along the floor and gently lower that shoulder toward the floor, hold and repeat on the other side.',
      'bo146':'Set a high-plank-like support with one heel reaching toward the floor and the other knee bent. Press the straight-leg heel down for a calf stretch; hold and switch sides.',
      'bo335':'Raise one arm overhead and bend the elbow to bring the hand behind the upper back. Guide the elbow gently with the other hand, hold and switch arms.',
      'bo059':'Stand with knees soft and hands supported above the knees. Round the upper back gently to spread the shoulder blades, hold and release.',
    }
    if c in stretch_steps: instructions=stretch_steps[c]
    if c=='bo363': instructions='Stand with feet apart. Reach one hand down the same-side thigh while the other arm reaches overhead, return upright and alternate sides.'
    if c=='bo183': return instructions, extras  # retained as genuine review item
    if c in ('bo035','bo036'): extras.append('Use small controlled arm pulses while maintaining the lifted leg/trunk position for the timed interval.')
    if c=='bo131': extras.append('Extend the legs as you raise the torso into a V position, then lower under control.')
    if c=='bo062': extras.append('After standing from the squat, drive one knee upward; alternate the driving knee between repetitions.')
    if c=='bo124': extras.append('Reach the arms forward as you squat and return them as you stand.')
    if c=='db057': extras.append('Move the single dumbbell from the low squat position toward chest/shoulder height while standing.')
    if c=='bo227': extras.append('Add alternating forward punches while maintaining the squat rhythm.')
    if c=='bo003': extras.append('Shift controlled weight toward the toes and heels while maintaining the squat, without losing balance.')
    if c=='bo329': extras.append('Use small squat pulses without bouncing out of the knees.')
    if c in ('bo007','bo192'): extras.append('Use the indicated toe-balance variation only within a stable, controlled stance.')
    if c=='bo055': extras.append('Hold the hips and knees bent with the shins elevated; no bench is required.')
    if c=='bo177': extras.append('Keep the legs vertical and reach the hands toward the toes as the shoulders curl upward.')
    if c=='bo317': instructions='Lie on the back with knees bent. Rotate the knees gently to one side, then curl the shoulders up in a small oblique crunch. Lower and complete the other side.'
    if c=='bo308': instructions='Lie face down with the arms beside the body. Lift the chest slightly and reach one hand toward the same-side heel, then alternate sides without jerking the trunk.'
    if c=='bo307': extras.append('Keep the rounded tuck controlled during the gentle backward/forward roll; do not roll onto the neck.')
    if c=='bo363': instructions='Stand with feet apart. Reach one hand down the same-side thigh while the other arm reaches overhead, return upright and alternate sides.'
    running_steps = {
      'bo012':'March in place and lift one knee at a time, clapping the hands with the rhythm of the steps.',
      'bo013':'Jog with light alternating steps for the timed interval, maintaining an upright posture.',
      'bo014':'Run in place with alternating foot contacts beneath the hips and relaxed arm swing.',
      'bo015':'Run in place with a sprinter-like arm drive and controlled knee lift for the timed interval.',
      'bo025':'Mimic skipping rope without a rope: make small two-foot hops while circling the wrists.',
      'bo026':'Mimic skipping rope on one leg without a rope. Keep the hops small and repeat the timed set on the other leg.',
      'bo027':'Run or march in place, alternately raising each knee toward hip height without leaning backward.',
      'bo029':'Run in place while alternately lifting each heel toward the buttock; keep the knees pointing downward.',
      'bo069':'Use quick alternating steps in a shallow split stance, moving the front and rear foot rhythmically while keeping the trunk stable.',
      'bo079':'Step sideways, bring the other foot in to touch beside it and repeat in the opposite direction.',
      'bo080':'Walk forward with controlled steps, reaching toward the raised opposite foot without forcing the knee or spine.',
      'bo083':'Stand in a shallow athletic stance and alternate slow forward punches, turning the trunk gently with each arm.',
      'bo120':'Raise both arms overhead to clap, then lower them and repeat smoothly during the timed interval.',
      'bo179':'Alternate diagonal running/lunge steps with a knee drive, maintaining a low controlled stance.',
      'bo182':'Step into a lateral lunge, push back toward centre and lift the knee in a marching action; alternate sides.',
      'bo185':'Alternate forward and backward split-foot steps with opposite arm swings, mimicking cross-country running.',
      'bo186':'Alternate light scissor-like steps with one foot forward and one behind, keeping the trunk upright.',
      'bo338':'Balance on one leg and alternate the other leg between a rear reach and a forward knee drive, then switch support legs.',
    }
    if c in running_steps: instructions=running_steps[c]
    jumping_steps = {
      'bo004':'Squat down, jump forward with both feet, land softly and reset before the next jump.',
      'bo020':'Lower into a split stance, jump to switch the legs and land in the opposite lunge.',
      'bo021':'Lower into a squat, jump upward and land into a controlled squat before repeating.',
      'bo022':'Bend the hips and knees, jump vertically with an arm swing and land softly before resetting.',
      'bo023':'Balance on one leg, make a controlled forward jump and land on the same leg; repeat on the other side.',
      'bo024':'Make small two-foot jumps from side to side, absorbing each landing with soft knees.',
      'bo067':'Jump laterally between squat landings, keeping the knees aligned over the feet.',
      'bo070':'Hop on one supporting leg while extending the other leg forward in a controlled cancan-style kick; alternate supports.',
      'bo081':'Begin in a shallow squat, jump while spreading arms and legs into a star, then land softly with the feet beneath you.',
      'bo087':'Leap sideways from one foot to the other, letting the free leg pass behind in a skater-like movement.',
      'bo088':'Make small vertical hops on one leg, land with control and repeat on the other leg.',
      'bo190':'Jump from a shallow squat while driving one knee upward, land softly and alternate the knee drive.',
      'bo220':'Use small two-foot hops in a diagonal side-to-side slalom pattern with controlled landings.',
      'bo228':'Hop laterally on one leg in a small range, then switch the supporting leg.',
    }
    if c in jumping_steps: instructions=jumping_steps[c]
    if c=='bo221': instructions='Step one foot out to the side while raising the arms, return it and alternate sides for a low-impact jack.'
    if c=='bo082': instructions='Hold a shallow squat and make small jack-like foot movements while keeping the torso stable.'
    if c=='bo071': instructions='Perform small rhythmic jack-like hops, moving the feet apart and together with the arms held outward.'
    if c=='bo072': instructions='Perform light two-foot hops while rotating the whole body a small amount from side to side; land with control.'
    if c=='bo301': instructions='Hold a forearm plank, then move the shoulder blades slightly together and apart by pressing through the forearms; keep the elbows planted.'
    # Execution modifiers are generated from exact variation names, not source marketing prose.
    if has('alternat',n) and p['measurement']=='REPETITIONS': extras.append('Alternate sides and complete equal work on each side.')
    if has('single leg|one leg|pistol',n) and p['key'] in ('squat','romanian-deadlift','calf-raise','push-up'): extras.append('Use the indicated single-leg support and repeat on the other leg.')
    return ' '.join(extras[:2]+[instructions]+extras[2:]), extras


def reconcile(args):
    source_path=ROOT/'data/exercises.json'; production_path=args.vicgym_catalogue_json
    raw=json.loads(source_path.read_text()); db=json.loads(production_path.read_text())
    if db.get('source')!='production-read-only' or db.get('readOnly')!='on': raise ValueError('Require a complete read-only production catalogue export, not seed or name-only data')
    existing=db['exercises']; muscles={m['slug']:m for m in db['muscles']}; equipment={e['slug']:e for e in db['equipment']}; by_slug={e['slug']:e for e in existing}
    if len(by_slug)!=len(existing) or any(not e.get('id') for e in existing): raise ValueError('Production identities must have unique slugs and real IDs')
    if not {'trapezius','hip-abductors','serratus-anterior'}<=muscles.keys() or 'DURATION' not in db['measurementTypes']: raise ValueError('Production capability export is incomplete')
    rows=raw['exercises']; reserved=set(by_slug); out=[]; media_cache={}; observations=[]
    if len({r['fitifyId'] for r in rows})!=len(rows): raise ValueError('Duplicate source IDs')
    for r in rows:
        c=code(r); n=r['originalName']; cat=r['fitifyCategory']; fid=r['fitifyId']; reasons=[]; exclude=[]; warnings=[]
        text=' '.join([n,r.get('description') or '',*(r.get('instructions') or [])])
        terms=sorted(set(m.group().lower() for m in PROHIBITED.finditer(text)))
        if terms: exclude.append('Prohibited equipment/activity: '+', '.join(terms))
        if YOGA.search(n) and c not in ('bo216',): exclude.append('Yoga-labelled pose or yoga movement outside requested scope')
        if has(r'\bneck\b',n) and c!='bb004': exclude.append('Neck exercise outside requested scope')
        if c in EXCLUDED_OBSERVATIONS: exclude.append(EXCLUDED_OBSERVATIONS[c])
        if c in CHAIR_CODES: exclude.append('Chair visible in sampled source video; do not replace its association with an approved bench variation')
        if cat not in ('bodyweight','dumbbell','barbell'): exclude.append('Smith/cable or unsupported source equipment category')
        p=movement(r)
        if not p:
            p=deepcopy(PROFILES['mobility']); reasons.append('Unresolved movement: source name and setup do not establish a safe, distinct definition')
        if c in ('bo366','bo320'): p['measurement']='DURATION'
        if c in ('db204','db219'): p['rest']=90
        if c=='bo363': p=deepcopy(PROFILES['side-bend'])
        if c=='bo317': p['primary']='obliques';p['secondary']=['abdominals']
        if c=='bo308': p['primary']='lower-back';p['secondary']=['obliques']
        if c=='bo001': p['primary']='hip-flexors';p['secondary']=['abdominals']
        if c in ('bo153','bo039','bo358'): p['primary']='hip-flexors';p['secondary']=['abdominals'];p['measurement']='REPETITIONS'
        if c in ('bo060','bo159'): p['primary']='forearms' if c=='bo060' else 'calves';p['secondary']=[]
        if c in ('bo084',): p['primary']='quadriceps';p['secondary']=[]
        if c in ('bo085',): p['primary']='hip-abductors';p['secondary']=['glutes']
        if c in ('bo095','bo096','bo122','bo133','bo143','bo239','bo337','bo352','bo353'): p['primary']='anterior-deltoids';p['secondary']=['posterior-deltoids']
        if c in AMBIGUITIES: reasons.append(AMBIGUITIES[c])
        required=[]; optional=[]; environment=[]
        if cat=='dumbbell': required=['dumbbells']
        if cat=='barbell': required=['barbell']; (required if c in PLATES_OBSERVED else optional).append('weight-plates')
        if c=='bb204': required=['weight-plates'];optional=[]
        if c in FLAT_BENCH: required.append('flat-bench')
        if c in INCLINE_BENCH: required.append('incline-bench')
        if c in PLATFORM_CODES: required.append('exercise-platform')
        if c in RACK_CODES: required.append('squat-rack-safeties')
        if c in ('bo018','bo197','bo351'): environment=['stable wall']
        if c in SUPPORTED_DB: warnings.append('Use stable anti-roll dumbbells as hand supports')
        if c in RESOLVED_SEQUENCE_NOTES: warnings.append(RESOLVED_SEQUENCE_NOTES[c])
        if c in CHAIR_CODES: required.append('prohibited-chair')
        if c=='bo322': required.append('exercise-platform');warnings.append('Support height/shape unresolved')
        required=list(dict.fromkeys(required)); optional=list(dict.fromkeys(optional))
        missing_equipment=sorted(set(required)-equipment.keys()-{'prohibited-chair'})
        if missing_equipment: reasons.append('Unknown production equipment identities: '+', '.join(missing_equipment))
        missing_muscles=sorted(set([p['primary']]+p['secondary'])-muscles.keys())
        if missing_muscles: reasons.append('Missing production muscle identities: '+', '.join(missing_muscles))
        db_count=(1 if c in SINGLE_DB else 2) if cat=='dumbbell' else None
        unilateral=has('one.arm|single.arm|single.leg|one.leg|single calf|one calf|alternat|lunges?|split squat|bulgarian|side bend|side crunch|side plank|wood chopper|donkey kick',n) or c in ('db010','db013','db018','db042','bo064','bo044','bo042','bo043','bo045')
        timed=p['measurement']=='DURATION'
        entry='BODYWEIGHT' if cat=='bodyweight' or c in SUPPORTED_DB else 'TOTAL_LOAD' if cat=='barbell' or c in TWO_HAND_SINGLE else 'PER_DUMBBELL'
        tracking='BODYWEIGHT' if entry=='BODYWEIGHT' else 'KILOGRAM'
        # Do not count static dumbbell supports as lifted resistance.
        if c=='db235': entry='PER_DUMBBELL';tracking='KILOGRAM'
        if c=='db237': warnings.append('Dumbbells are held statically; load/volume recording remains an explicit review item')
        multiplier=(db_count if entry=='PER_DUMBBELL' else 1) or 1
        rep_mode='PER_SIDE' if unilateral and not timed else 'TOTAL'
        if rep_mode=='PER_SIDE' and tracking=='KILOGRAM': multiplier=2 if c in ('db215','db235') or has('alternat',n) and p['key'] in ('curl','hammer-curl','shoulder-press','row') or db_count==1 or cat=='barbell' else 4
        if timed: multiplier=1 # no kilogram-rep volume is computed for duration sets
        training=dict(measurementType=p['measurement'],defaultDurationSeconds=(20 if p['key']=='stretch' else 30) if timed else None,
          defaultTargetReps=12 if timed else p['reps'],userFacingTargetReps=None if timed else p['reps'],
          defaultRestSeconds=p['rest'],volumePolicy='EXCLUDE_KG_REP_VOLUME' if timed else 'KG_X_REPS_X_MULTIPLIER_ONLY_FOR_KILOGRAM',repetitionDefinition='One complete cycle per logged repetition; PER_SIDE targets apply to each side' if not timed else 'Record seconds per logged set; never encode seconds as repetitions',repMode=rep_mode,loadTrackingType=tracking,loadEntryMode=entry,loadMultiplier=multiplier)
        suggested=deepcopy(training)
        # Equipment compatible explicit aliases resolve routine synonyms; fuzzy scores never decide identity.
        matched=by_slug.get(ALIASES.get(c,'')); related=None; decision='No equivalent current identity established'
        if matched and category(matched,equipment)!=cat: raise ValueError('Curated alias crosses equipment categories: '+fid)
        if matched and matched['measurementType']!=p['measurement']:
            related=deepcopy(matched);matched=None;decision='Same movement but incompatible measurement; create a separate duration identity and preserve legacy repetitions'
        elif matched:
            decision='Equipment-compatible curated movement/variation alias against current production ID'
            for k in ('measurementType','repMode','loadTrackingType','loadEntryMode','loadMultiplier','defaultTargetReps','defaultDurationSeconds','defaultRestSeconds'): training[k]=matched[k]
            training['userFacingTargetReps']=None if matched['measurementType']=='DURATION' else matched['defaultTargetReps']
            if matched['measurementType']=='REPETITIONS': training['defaultDurationSeconds']=None
            # New revision may propose a default target/rest, never alter load/count meaning.
            if any(training[k]!=suggested[k] for k in ('repMode','loadEntryMode','loadMultiplier')): warnings.append('Current production measurement conventions override physical-volume/counting recommendations')
        candidates=[]
        for e in existing:
            if category(e,equipment)!=cat: continue
            score=SequenceMatcher(None,normal(n),normal(e['name'])).ratio()
            ep=movement({'fitifyId':'existing','originalName':e['name']})
            compatible=ep and ep['key']==p['key'] and variants(n)==variants(e['name'])
            if score>=.67 or compatible:
                candidates.append(dict(id=e['id'],slug=e['slug'],name=e['name'],similarity=round(score,3),movementCompatible=bool(ep and ep['key']==p['key']),variationCompatible=variants(n)==variants(e['name']),measurementCompatible=e['measurementType']==p['measurement']))
        candidates.sort(key=lambda x:x['similarity'],reverse=True)
        # Only exact normalised names AND compatible movement+variation+units can become automatic matches.
        exact=[x for x in candidates if normal(x['name'])==normal(n) and x['movementCompatible'] and x['variationCompatible'] and x['measurementCompatible']]
        if not matched and not related and len(exact)==1 and c not in AMBIGUITIES:
            matched=deepcopy(by_slug[exact[0]['slug']]);decision='Exact name, equipment, movement, variation and measurement agreement'
            for k in ('measurementType','repMode','loadTrackingType','loadEntryMode','loadMultiplier','defaultTargetReps','defaultDurationSeconds','defaultRestSeconds'): training[k]=matched[k]
            training['userFacingTargetReps']=None if matched['measurementType']=='DURATION' else matched['defaultTargetReps']
        elif not matched and not related and not exact:
            # Similar variants are legitimate distinct entries; do not flag every ordinary squat/curl/plank.
            high=[x for x in candidates if x['similarity']>=.94 and x['variationCompatible'] and x['movementCompatible'] and x['measurementCompatible']]
            if len(high)>1: reasons.append('Multiple equivalent current identities; resolve duplicate identity before update')
        proposed_slug=matched['slug'] if matched else cat+'-'+r['fitifySlug'] if not r['fitifySlug'].startswith(cat+'-') else r['fitifySlug']
        if related: proposed_slug+='-duration'
        if not matched:
            if proposed_slug in reserved: proposed_slug+='-'+c
            if proposed_slug in reserved: raise ValueError('Proposed slug collision '+fid)
            reserved.add(proposed_slug)
        steps,modifiers=customise(r,p)
        if not matched and rep_mode=='PER_SIDE': steps+=' Complete equal repetitions on each side.'
        if timed and unilateral: steps+=' Log a separate timed set for each side; seconds are per logged set.'
        if matched and training['repMode']=='TOTAL' and unilateral and not timed: steps+=' Follow the existing total-repetition convention: each alternating side action counts as one repetition.'
        # Keep raw source tips as evidence; do not promote generic or conflicting cues (e.g.
        # universal knees-behind-toes / maximum-speed instructions) into curated technique.
        technique=p['technique']+(' Breathe steadily throughout the timed interval.' if timed else ' Control the return phase before beginning the next repetition.')
        video=deepcopy(r['video']);metadata_provenance='source metadata'
        if video.get('duplicateOf'):
            canonical=next((x for x in rows if x['fitifyId']!=fid and x.get('demonstrationVideoUrl')==r.get('demonstrationVideoUrl') and x['video'].get('path')==video.get('path') and x['video'].get('sha256')),None)
            if canonical:
                for k in ('fileSizeBytes','sha256','durationSeconds','width','height'):
                    if video.get(k) is None: video[k]=canonical['video'].get(k)
                metadata_provenance='Missing metadata filled from same-URL, same-path canonical record '+canonical['fitifyId']
        path=ROOT/video['path'] if video.get('path') else None
        media_issues=[]
        if not path or not path.is_file(): media_issues.append('No collected local MP4')
        else:
            if str(path) not in media_cache: media_cache[str(path)]=(path.stat().st_size,sha(path))
            size,digest=media_cache[str(path)]
            if size!=video.get('fileSizeBytes') or digest!=video.get('sha256'): media_issues.append('Local video size/checksum mismatch')
        if not r.get('thumbnailUrl') or not r.get('demonstrationVideoUrl'): media_issues.append('Missing original video or thumbnail URL')
        reasons.extend(media_issues)
        if r['collectionStatus']=='excluded' and not exclude: warnings.append('Original exclusion not substantiated by retained exercise-local text; do not inherit it blindly. Missing media still blocks readiness.')
        activation=r.get('fitifyMuscleIntensity',{})
        evidence=[dict(fitifyKey=k,activation=v,muscleSlug=MUSCLE_MAP.get(k),role='PRIMARY' if MUSCLE_MAP.get(k)==p['primary'] else 'SECONDARY' if MUSCLE_MAP.get(k) in p['secondary'] else 'UNASSIGNED_EVIDENCE') for k,v in activation.items()]
        peak=max(activation.values(),default=0); source_leads={MUSCLE_MAP.get(k) for k,v in activation.items() if v==peak}
        if source_leads and p['primary'] not in source_leads: warnings.append('Source activation leader differs from movement-based prime mover; supporting evidence retained, not treated as definitive role data')
        unavailable=[s for s in required if s in equipment and not equipment[s]['available']]
        if 'incline-bench' in required and equipment['incline-bench']['type']!='BENCH': warnings.append('Existing adjustable bench uses legacy STEP type; preserve its identity and metadata')
        classification='Excluded' if exclude else 'Requires manual review' if reasons else 'Existing exercise update' if matched else 'New exercise ready for import'
        observations.append(dict(fitifyId=fid,sequenceFractions=[.05,.22,.39,.56,.73,.90] if c in SEQUENCE_REVIEWED else None,resolvedSequenceNote=RESOLVED_SEQUENCE_NOTES.get(c),sampledSetupFrameSeconds=.2 if path else None,sourceVideoSha256=video.get('sha256'),dumbbellCount=db_count,requiredEquipment=required,chairObserved=c in CHAIR_CODES,note='Setup-frame review only, not a full movement or clinical suitability assessment'))
        row=dict(fitifyId=fid,originalName=n,fitifySlug=r['fitifySlug'],fitifyCategory=cat,sourcePageUrl=r['sourcePageUrl'],classification=classification,
          reviewReasons=list(dict.fromkeys(reasons)),exclusionReasons=list(dict.fromkeys(exclude)),warnings=list(dict.fromkeys(warnings)),
          proposedSlug=proposed_slug,existingExercise=deepcopy(matched),relatedExistingExercise=related,matchDecision=decision,possibleMatches=candidates[:5],
          expectedCurrentRevisionId=matched['currentRevisionId'] if matched else None,
          proposedName=matched['name'] if matched else n+(' (duration)' if related else ''),
          movementPattern=p['key'],variationTags=variants(n),muscles=dict(primary=[p['primary']],secondary=p['secondary'],primaryMuscleId=muscles.get(p['primary'],{}).get('id'),secondaryMuscleIds=[muscles[s]['id'] for s in p['secondary'] if s in muscles],activationEvidence=evidence,status='proposed editorial classification; never rewrite historical revisions'),
          equipment=dict(requiredItems=required,requiredIds=[equipment[s]['id'] for s in required if s in equipment],optionalItems=optional,environmentRequirements=environment,dumbbellsInUse=db_count,unavailableItems=unavailable,status='explicit identifiers and sampled setup; availability is a separate publication gate'),
          training=training,suggestedPhysicalTraining=suggested,trainingIntent='mobility' if p['key'] in ('stretch','mobility') else 'conditioning' if p['key'] in ('running','jumping-jack','burpee') else 'strength',
          instructions=steps,techniqueGuidance=technique,guidanceProvenance='Curated movement-specific steps and technique plus exact variation/setup modifiers; unfiltered source tips and breathing retained as evidence, not automatically endorsed',
          publication=dict(canPublishActive=not unavailable and not reasons and not exclude,requiredAvailabilityConfirmation=unavailable),
          currentGuidancePolicy='Retain existing accepted instructions/defaults unless a specific new revision is approved',
          mediaPolicy='Preserve all current media on existing identities; Fitify assets are staged alternatives requiring later explicit publication, not automatic replacements',
          currentMedia=deepcopy(matched.get('media',[])) if matched else [],demonstrationVideoUrl=r.get('demonstrationVideoUrl'),thumbnailUrl=r.get('thumbnailUrl'),videoFilename=r.get('videoFilename'),video=video,sourceVideoMetadata=deepcopy(r['video']),mediaMetadataProvenance=metadata_provenance,mediaValidationIssues=media_issues,
          sourceInstructions=r.get('instructions'),sourceTechniqueGuidance=r.get('techniqueGuidance'),sourceBreathingGuidance=r.get('breathingGuidance'),sourceDescription=r.get('description'),difficulty=r.get('difficulty'),sourceCollectionStatus=r['collectionStatus'])
        out.append(row)
    # Exact asset duplicates collapse to a canonical source ID, not two conflicting imports.
    media_groups=defaultdict(list)
    for row in out:
        if row['video'].get('sha256'): media_groups[(row['fitifyCategory'],row['video']['sha256'],row['training']['measurementType'])].append(row)
    for group in media_groups.values():
        if len(group)<2: continue
        group.sort(key=lambda r:r['fitifyId']);canonical=group[0]
        for duplicate in group[1:]:
            duplicate['duplicateOfFitifyId']=canonical['fitifyId'];duplicate['exclusionReasons'].append('Exact same-equipment/source video duplicate; canonical source '+canonical['fitifyId'])
            duplicate['classification']='Excluded';duplicate['publication']['canPublishActive']=False
    # Multiple proposed updates to one DB ID need a canonical decision, never last-write-wins.
    updates=defaultdict(list)
    for row in out:
        if row['existingExercise'] and row['classification']!='Excluded': updates[row['existingExercise']['id']].append(row)
    for group in updates.values():
        if len(group)>1:
            for row in group:
                row['reviewReasons'].append('Multiple Fitify records target the same production identity; choose one canonical proposal')
                row['classification']='Requires manual review';row['publication']['canPublishActive']=False
    counts=Counter(r['classification'] for r in out)
    metadata=dict(schemaVersion=2,sourceSha256=sha(source_path),comparisonSource='current production read-only catalogue export',productionExportSha256=sha(production_path),productionExportedAt=db['exportedAt'],records=len(out),counts={k:counts[k] for k in CLASSIFICATIONS},notAnImportPayload=True)
    (ROOT/'data/reconciled-exercises.json').write_text(json.dumps({**metadata,'exercises':out},indent=2,ensure_ascii=False)+'\n')
    mapping_keys=['fitifyId','originalName','fitifySlug','fitifyCategory','classification','proposedSlug','existingExercise','relatedExistingExercise','expectedCurrentRevisionId','matchDecision','possibleMatches','reviewReasons','exclusionReasons','warnings','mediaPolicy','currentMedia','demonstrationVideoUrl','thumbnailUrl','videoFilename','video','publication']
    (ROOT/'data/reconciled-mapping.json').write_text(json.dumps({**metadata,'existingCatalogueBaseline':existing,'mappings':[{k:r[k] for k in mapping_keys}|({'duplicateOfFitifyId':r['duplicateOfFitifyId']} if r.get('duplicateOfFitifyId') else {}) for r in out]},indent=2,ensure_ascii=False)+'\n')
    (ROOT/'data/reconciliation-media-observations.json').write_text(json.dumps({'schemaVersion':1,'evidence':'sampled local video setup frames; selected multi-position checks','observations':observations},indent=2)+'\n')
    (ROOT/'data/proposed-catalogue-extensions.json').write_text(json.dumps({'schemaVersion':2,'status':'deployed muscles, equipment and seconds are supported; no additional schema needed for reconciled ready records','unimplementedCapabilities':['distance-based targets/actuals are not supported and are not proposed here'],'preserveLegacyEquipmentMetadata':{'incline-bench':'Existing STEP type retained; ID resolves to the deployed adjustable bench'},'missingRequiredMuscles':sorted({s for r in out for s in r['muscles']['primary']+r['muscles']['secondary'] if s not in muscles}),'missingRequiredEquipment':sorted({s for r in out if r['classification']!='Excluded' for s in r['equipment']['requiredItems'] if s not in equipment})},indent=2)+'\n')
    report(out,metadata,db)
    print(json.dumps(metadata,indent=2))


def report(rows,metadata,db):
    counts=metadata['counts']; eligible=[r for r in rows if r['sourceCollectionStatus']=='eligible']
    ready=[r for r in rows if r['classification'] in CLASSIFICATIONS[:2]]
    lines=['# Final Fitify catalogue reconciliation','','## Production baseline','',f"Read-only repeatable-read export: **{db['exportedAt']}** from {db['origin']}. Exported {len(db['exercises'])} exercises, {len(db['muscles'])} muscles and {len(db['equipment'])} equipment records with real IDs, current revision IDs, full measurement conventions, required-equipment joins and current media. No seed definitions are read by this reconciliation.",'',f"Source SHA-256: `{metadata['sourceSha256']}`",f"Production export SHA-256: `{metadata['productionExportSha256']}`",'', '## Final results','',f"All **{len(rows)} source records** are accounted for, including the **{len(eligible)} originally eligible downloaded exercises**, original exclusions and Gym & Other review entries.",'','| Classification | All collected | Originally eligible |','| --- | ---: | ---: |']
    for k in CLASSIFICATIONS: lines.append(f"| {k} | {counts[k]} | {sum(r['classification']==k for r in eligible)} |")
    lines+=['','| Source category | Existing update | New ready | Manual review | Excluded |','| --- | ---: | ---: | ---: | ---: |']
    for cat in sorted({r['fitifyCategory'] for r in rows}):
        c=Counter(r['classification'] for r in rows if r['fitifyCategory']==cat);lines.append('| '+cat+' | '+' | '.join(str(c[k]) for k in CLASSIFICATIONS)+' |')
    lines+=['','## Decisions and preserved contracts','',
     '- Current production identities, defaults and exact measurement fields win over new recommendations. Matched proposals carry expectedCurrentRevisionId for optimistic concurrency; all current media are retained. No identity, programme or history changes are made.',
     '- Barbell Shoulder Press is seated in the sampled demonstration and requires a bench; it cannot match Machine Shoulder Press or a standing dumbbell press. Bodyweight Calf Raises cannot match the weighted Calf Raises identity. Seated concentration curls cannot silently replace the standing concentration curl.',
     '- Fuzzy names only provide compatible suggestions. Known routine synonyms resolve with equipment-compatible curated aliases. Different grip, posture, implement and measurement variations remain distinct without sending every related squat/curl/plank to manual review.',
     '- The current Plank identity is REPETITIONS. Its timed Fitify equivalent receives a new duration slug and a relatedExistingExercise reference; it never changes the old identity into seconds. Do not infer seconds from the legacy target of 12 reps.',
     '- Trapezius, hip abductors and serratus anterior resolve to actual production Muscle IDs. Movement rules assign one prime mover and a restrained list of synergists. All Fitify intensities remain supporting evidence; activation-only/stabiliser muscles are not automatically counted as secondary.',
     '- Routine exercise steps are specialised for grip, posture, support, unilateral execution and combination cycles. Curated technique avoids blindly endorsing generic source speed/position cues; original technique/breathing tips remain separately preserved. Sampled setup frames were reviewed for every downloaded association, with selected multi-position checks; this is not a claim of full-clip biomechanical or clinical verification.',
     '- Required equipment resolves actual DB IDs. The adjustable bench uses existing slug incline-bench and retains its legacy STEP metadata. Unavailable barbell/plate/rack/platform rows are an explicit activation gate, not an ambiguous definition. A ready proposal does not automatically enable equipment or active publication.',
     '- Bare-bar demonstrations list plates as optional unless present in the sampled setup; loaded barbell demonstrations require plates. Rack/safeties are required for rack-dependent lifts. Walls are documented as environmental support, not silently invented Equipment rows.',
     '- Source demonstrations containing chairs are excluded even if a bench version could be performed. No video is reassigned to a substitute exercise. Yoga and neck movements and all previously prohibited equipment remain outside scope. Original exclusions without corroborating retained evidence remain review items if their media is missing, rather than being blindly re-excluded.',
     '- Duration uses integer seconds and separate timed sets per side. Carries and conditioning can use time without requiring unsupported distance fields. New duration proposals retain defaultTargetReps=12 solely because the deployed schema keeps that legacy required column; userFacingTargetReps is null and defaultDurationSeconds is authoritative.',
     '- Repetition recommendations use 45–90 second rest. New per-dumbbell simultaneous work uses multiplier 2; two-dumbbell lunges logged per side use 4; alternating single-arm lifts logged per side use 2. TOTAL_LOAD is the complete external implement load. Existing multipliers/rep modes are preserved even where a physical-volume recommendation differs. Duration does not contribute kg-rep volume.',
     '- Remaining taxonomy proposal: Scarecrow demonstrates external shoulder rotation. A rotator-cuff primary classification is not in the deployed catalogue; that record remains manual review. No further schema changes are needed for ready records.',
     '', '## Readiness and media validation','',
     f"- Ready existing/new proposals: {len(ready)}; timed proposals among them: {sum(r['training']['measurementType']=='DURATION' for r in ready)}.",
     f"- Ready proposals requiring equipment availability confirmation before active publication: {sum(bool(r['publication']['requiredAvailabilityConfirmation']) for r in ready)}.",
     f"- Downloaded associations with validated local checksum/size and source URLs: {sum(not r['mediaValidationIssues'] for r in rows)}.",
     '- The two same-name Single Leg Plank source identifiers use exactly the same source URL and local asset. Missing duplicate metadata is filled only from that canonical same-URL/same-path record; original metadata is retained separately. The duplicate is excluded from import, with a canonical Fitify ID. Other semantic duplicates require an explicit decision rather than arbitrary media replacement.',
     '- Every row retains Fitify ID, source page, source video URL, thumbnail URL, original video filename/path and checksum. Proposed new slugs do not rename any media. Existing current media and staged Fitify media are separate.',
     '', '## Outstanding manual decisions','']
    for r in rows:
        if r['classification']=='Requires manual review': lines.append(f"- `{r['fitifyId']}` — **{r['originalName']}**: {'; '.join(r['reviewReasons'])}")
    lines+=['','## Excluded records','']
    for r in rows:
        if r['classification']=='Excluded': lines.append(f"- `{r['fitifyId']}` — {r['originalName']}: {'; '.join(r['exclusionReasons'])}")
    lines+=['','## Reproduce and import boundary','',
     '`python3 fitify-catalogue/scripts/reconcile_fitify.py` reads the saved production-catalogue.json and original exercises.json and regenerates only reconciliation outputs. `--vicgym-catalogue-json` may select another complete export with the same schema. A new production export is needed if administrators edit catalogue data before bulk import.',
     'The export came from an explicitly read-only database transaction. The reconciliation command is offline and has no database connection, writes, Cloudinary uploads, media downloads or seed dependency. The future importer must recheck IDs/current revision IDs, preserve existing load/count/measurement semantics, and stage media replacements for review. No Fitify exercises have been imported.',
     '', '## Validation','',
     'The companion validate_reconciliation.py verifies full record accounting, real production muscle/equipment IDs, classification gates, duplicate/collision safety, preserved matched conventions, duration semantics, source media associations, local video checksums and original-file hashes. Run it after regenerating the files.','']
    (ROOT/'reconciliation-report.md').write_text('\n'.join(lines))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--vicgym-catalogue-json',type=Path,default=ROOT/'data/production-catalogue.json')
    reconcile(parser.parse_args())
