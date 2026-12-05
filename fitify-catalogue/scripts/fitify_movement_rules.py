"""Curated movement rules for offline import preparation, not medical prescriptions.
Source names/tips, activation evidence and sampled local video setups inform these rules.
"""
# profile: primary, meaningful secondary muscles, execution steps, technique, rest, reps, measurement
PROFILES = {}
def profile(key, primary, secondary, steps, technique, rest=60, reps=12, measurement='REPETITIONS'):
    PROFILES[key] = dict(key=key, primary=primary, secondary=secondary.split(',' ) if secondary else [], instructions=steps, technique=technique, rest=rest, reps=reps, measurement=measurement)

profile('squat','quadriceps','glutes,adductors','Stand with feet planted. Bend the hips and knees to lower between the feet, then extend the legs to stand.','Keep knees tracking with toes and use a depth you can control.',90,10)
profile('lunge','quadriceps','glutes','Take the specified split stance or step. Bend both knees to lower the body, then push through the front foot to return.','Keep the front foot grounded and the pelvis level.',90,10)
profile('deadlift','glutes','hamstrings,quadriceps,lower-back','Brace the trunk, grip the load near the shins and push through the feet to stand. Lower it by bending at the hips and knees.','Keep the load close and avoid rounding or jerking the back.',90,10)
profile('romanian-deadlift','hamstrings','glutes,lower-back','Start standing with soft knees. Push the hips back to lower the load along the legs, then extend the hips to stand.','Keep knee bend nearly fixed and stop before the back or pelvis loses position.',90,10)
profile('good-morning','hamstrings','glutes,lower-back','Hold the load securely near the shoulders. Hinge forward at the hips, then extend the hips to return upright.','Use a light load and maintain a braced trunk throughout the hinge.',90,10)
profile('calf-raise','calves','','Rise onto the balls of the feet, pause, then lower the heels with control.','Keep pressure through the forefoot; avoid bouncing.',60,15)
profile('row','upper-back','lats,biceps','Brace in a hip-hinged or supported position. Draw the elbows back to pull the load toward the lower ribs, then lower slowly.','Keep the trunk still and avoid shrugging or rotating to lift the load.',75,10)
profile('one-arm-row','lats','upper-back,biceps','Support one hand and knee on a flat bench and hold one dumbbell in the other hand. Pull it toward the hip, then lower under control.','Keep the hips square; allow a controlled shoulder reach without twisting the torso.',75,10)
profile('reverse-fly','posterior-deltoids','upper-back','Hinge forward with a soft elbow bend. Open the arms out to the sides, then lower the weights under control.','Keep the torso steady and avoid turning the movement into a row.',60)
profile('chest-press','chest','triceps,anterior-deltoids','Lie supported with the load above the chest. Lower toward chest level, then press back above the chest.','Keep shoulder blades supported and wrists stacked over elbows.',90,10)
profile('chest-fly','chest','anterior-deltoids','Lie supported with dumbbells above the chest and elbows softly bent. Open the arms in a wide arc, then bring them together.','Keep the elbow angle fixed and stop at a comfortable shoulder stretch.',60)
profile('shoulder-press','anterior-deltoids','triceps,lateral-deltoids','Hold the load near shoulder height. Press overhead, then lower slowly to the starting position.','Keep ribs controlled and avoid arching the lower back.',90,10)
profile('arnold-press','anterior-deltoids','lateral-deltoids,triceps','Start with dumbbells in front of the shoulders, palms facing you. Rotate the palms forward while pressing overhead, then reverse the motion.','Keep the rotation smooth and use a load that allows stable shoulders.',90,10)
profile('lateral-raise','lateral-deltoids','','Raise the arms out to the sides to a comfortable height, then lower slowly.','Keep a soft elbow bend and avoid swinging or shrugging.',60)
profile('front-raise','anterior-deltoids','','Raise the dumbbells in front of the body to shoulder height, then lower with control.','Keep the trunk still and use the indicated grip.',60)
profile('shrug','trapezius','','Hold the load with arms straight. Elevate the shoulders toward the ears, pause, then lower slowly.','Move vertically; do not roll the shoulders or bend the elbows.',60,15)
profile('upright-row','lateral-deltoids','trapezius','Hold the load in front of the thighs. Lead the elbows upward to a comfortable height, then lower slowly.','Keep the load close and stop before any shoulder pinching.',75,10)
profile('curl','biceps','forearms','Hold the dumbbells or bar with elbows near the sides. Bend the elbows to raise the load, then extend them under control.','Keep upper arms still and avoid swinging the trunk.',60)
profile('hammer-curl','biceps','forearms','Hold dumbbells with palms facing inward. Curl toward the shoulders without turning the wrists, then lower slowly.','Keep elbows close to the sides and wrists straight.',60)
profile('reverse-curl','forearms','biceps','Hold the load with palms facing down. Bend the elbows to curl upward, then lower slowly.','Keep wrists neutral and use a lighter load than a palms-up curl.',60)
profile('zottman-curl','biceps','forearms','Curl palms-up, rotate to palms-down at the top, then lower slowly and return to palms-up.','Rotate smoothly without moving the upper arms.',60)
profile('concentration-curl','biceps','forearms','Sit on a flat bench with feet apart. Brace the upper arm against the inner thigh and curl one dumbbell, then lower it.','Keep the supporting arm stationary and avoid lifting the shoulder.',60)
profile('spider-curl','biceps','forearms','Lie chest-supported on an incline bench with arms hanging down. Curl the dumbbells, then lower fully under control.','Keep chest contact and upper arms still.',60)
profile('triceps-extension','triceps','','Hold the load overhead. Bend the elbows to lower it behind the head, then extend the elbows.','Keep upper arms stable and avoid flaring or arching the back.',60)
profile('skull-crusher','triceps','','Lie on a flat bench with the load above the shoulders. Bend the elbows to lower beside the head, then extend them.','Keep upper arms steady; do not drop the load over the face.',60)
profile('kickback','triceps','','Hinge at the hips and hold the upper arm beside the torso. Straighten the elbow behind you, then bend it under control.','Keep the shoulder and upper arm still; avoid swinging.',60)
profile('wrist-flexion','forearms','','Keep the forearms still with palms facing up. Flex the wrists to lift the load, then lower through a comfortable range.','Use a light load; the motion comes from the wrists, not the elbows.',60,15)
profile('wrist-extension','forearms','','Keep the forearms still with palms facing down. Extend the wrists to lift the load, then lower slowly.','Avoid forcing the end of the wrist range.',60,15)
profile('wrist-rotation','forearms','','Hold a light dumbbell with the elbow steady. Rotate the forearm between the palm-up and palm-down positions, then reverse.','Keep the movement slow and within a comfortable rotation range.',45,15)
profile('pullover','lats','chest,triceps','Lie on a flat bench holding one dumbbell above the chest with both hands. Lower it behind the head in an arc, then return above the chest.','Keep elbows softly bent and limit the range to what the shoulders can control.',75,10)
profile('hamstring-curl','hamstrings','','Lie face down on a flat bench holding one light dumbbell securely between the feet. Bend the knees to curl the load, then lower slowly.','Secure the implement before moving; stop if foot grip is unreliable.',75,10)
profile('thruster','quadriceps','glutes,anterior-deltoids,triceps','Hold dumbbells at the shoulders. Squat down, then drive up and continue into an overhead press. Lower to the shoulders before the next squat.','Coordinate the leg drive and press; keep the trunk braced.',90,10)
profile('clean','glutes','quadriceps,hamstrings,trapezius','Start with the load at the indicated floor or hang position. Extend the hips and legs, guide the load upward and receive it at shoulder height. Reset under control.','Keep the load close; practise the receiving position with a light load.',90,8)
profile('snatch','glutes','quadriceps,hamstrings,trapezius,anterior-deltoids','Start with a wide grip and the bar close to the shins. Drive through the legs and hips and receive the bar overhead. Reset under control.','Use a controlled learning load and a stable overhead position.',90,8)
profile('high-pull','trapezius','lateral-deltoids,glutes','From a standing or shallow hinged position, extend the hips and draw the elbows upward to guide the bar close to the body. Lower to reset.','Avoid pulling the bar away from the body or forcing shoulder height.',90,8)
profile('carry','forearms','trapezius,obliques','Hold the implement securely in the specified position. Walk with short controlled steps for the timed interval, then set it down safely.','Stay tall and avoid leaning or shrugging to one side.',75,measurement='DURATION')
profile('hip-bridge','glutes','hamstrings','Lie on the back with knees bent and feet planted. Drive through the feet to lift the hips, then lower with control.','Extend the hips without overextending the lower back.',75)
profile('hip-thrust','glutes','hamstrings','Support the upper back on a flat bench with the loaded bar padded across the hips. Drive the hips upward, then lower with control.','Keep the bench stable and finish with the ribs and pelvis controlled.',90,10)
profile('donkey-kick','glutes','hamstrings','Start on hands and knees. Keep the working knee bent and extend the hip to lift the foot behind you, then lower.','Keep the pelvis square and avoid lifting by arching the lower back.',60)
profile('straight-leg-kick','glutes','hamstrings','Support the torso in the indicated kneeling or bench position. Extend a straight leg behind the body, then lower without rotating the pelvis.','Keep the trunk still and limit height to controlled hip extension.',60)
profile('hip-abduction','hip-abductors','','Lie on one side with hips stacked. Lift the upper leg away from the midline, then lower slowly.','Keep toes roughly forward and avoid rolling the pelvis.',60,15)
profile('quadruped-abduction','hip-abductors','glutes','Start on hands and knees with knees bent. Lift one thigh out to the side, then return beneath the hip.','Keep the pelvis level; do not turn the movement into a trunk rotation.',60,15)
profile('hip-adduction','adductors','','Lie on one side with the top leg placed forward for support. Raise the lower leg toward the midline, then lower slowly.','Keep hips stacked and avoid swinging the lower leg.',60,15)
profile('push-up','chest','triceps,anterior-deltoids','Place the hands beneath or slightly outside the shoulders. Bend the elbows to lower the aligned body, then press back up.','Keep a stable trunk and use a controllable depth.',75,10)
profile('pike-push-up','anterior-deltoids','triceps','Set the hips high with hands on the floor. Bend the elbows to lower the head between and slightly forward of the hands, then press back up.','Keep the movement controlled and avoid loading the head or neck.',75,10)
profile('scapular-push-up','serratus-anterior','','In a straight-arm plank, allow the shoulder blades to move gently together, then push the floor away to spread them.','Keep elbows straight and avoid sagging through the trunk.',60)
profile('floor-triceps','triceps','anterior-deltoids','From the indicated kneeling or plank support, lower onto the forearms by bending the elbows, then extend the elbows to press back up.','Keep the elbows aligned and the trunk stable.',60)
profile('plank-hold','abdominals','obliques','Support the body on the indicated hands or forearms with the legs extended. Hold a straight line through the shoulders, pelvis and heels.','Breathe normally and end the interval if the hips sag or lift.',60,measurement='DURATION')
profile('side-plank-hold','obliques','hip-abductors','Support the body on one forearm and the side of the lower foot. Lift the pelvis and hold the body in a straight line.','Keep the shoulder supported and hips stacked.',60,measurement='DURATION')
profile('plank-tap','abdominals','obliques,serratus-anterior','Start in a high plank. Lift one hand to tap the opposite shoulder, replace it and alternate sides.','Keep the feet wide enough to prevent the pelvis rotating.',60)
profile('plank-leg-lift','abdominals','glutes','Hold the indicated plank support. Raise one leg behind you, return it to the floor and repeat on the other side.','Do not tilt the pelvis or arch the back to lift higher.',60)
profile('plank-arm-lift','abdominals','obliques','Start in a high plank. Reach one arm forward, return the hand beneath the shoulder and alternate.','Keep both hips facing the floor.',60)
profile('plank-up-down','abdominals','triceps,serratus-anterior','Start on forearms. Press up onto one hand and then the other; lower one forearm and then the other. Alternate the leading side.','Keep the pelvis level and avoid rocking from side to side.',60)
profile('plank-jack','abdominals','hip-abductors,adductors','Start in a high plank. Jump the feet apart and back together while maintaining the trunk position.','Land softly and keep the shoulders over the hands.',60)
profile('plank-tuck','abdominals','hip-flexors','Start in a high plank. Jump both feet toward the hands, then extend both legs back into the plank.','Use controlled landings and avoid collapsing through the shoulders.',60)
profile('side-plank-raise','obliques','hip-abductors','Begin in a side plank with the hip near the floor. Lift the pelvis into alignment, then lower with control.','Keep the supporting shoulder steady and avoid rolling forward.',60)
profile('plank-rotation','obliques','abdominals,serratus-anterior','From a high plank, rotate onto one side and reach the upper arm toward the ceiling. Return to plank and alternate sides.','Rotate the trunk and feet together while keeping the supporting shoulder stable.',60)
profile('bird-dog','glutes','lower-back,abdominals','Start on hands and knees. Extend the opposite arm and leg, return them beneath the body and alternate sides.','Keep the pelvis level and avoid arching the back.',60)
profile('mountain-climber','abdominals','hip-flexors','Start in a high plank. Draw one knee toward the chest, return it and alternate legs at a controlled pace.','Keep shoulders over hands and avoid bouncing the hips.',60,measurement='DURATION')
profile('jump','quadriceps','glutes,calves','Bend the hips and knees, jump in the specified direction and land softly with knees tracking the feet. Reset or repeat at a controlled rhythm.','Absorb each landing through the hips and knees.',75,10)
profile('jumping-jack','calves','hip-abductors,adductors,anterior-deltoids','Jump the feet apart while sweeping the arms upward. Jump the feet together as the arms return to the sides.','Land lightly and keep a rhythm that preserves control.',45,measurement='DURATION')
profile('running','hip-flexors','quadriceps,calves','Move the legs in the specified running or marching pattern, alternating sides for the timed interval.','Keep the torso upright and land softly beneath the body.',45,measurement='DURATION')
profile('burpee','quadriceps','glutes,chest,triceps,abdominals','Squat down and place the hands on the floor. Move the feet back to a plank, return them toward the hands and stand or jump as indicated.','Keep landings controlled; add a push-up only for the push-up variation.',90,10)
profile('crunch','abdominals','','Lie on the back with the indicated leg position. Curl the shoulders toward the pelvis, then lower with control.','Avoid pulling the head or jerking the neck.',60)
profile('reverse-crunch','abdominals','hip-flexors','Lie on the back and bring the knees toward the torso. Curl the pelvis gently off the floor, then lower slowly.','Lift the pelvis through abdominal control rather than swinging the legs.',60)
profile('leg-raise','hip-flexors','abdominals','Lie on the back with the legs extended. Raise the legs, then lower them only as far as the trunk stays controlled.','Keep the lower back supported and avoid momentum.',60)
profile('sit-up','abdominals','hip-flexors','Lie on the back with knees bent. Curl the trunk up toward sitting, then lower gradually to the floor.','Avoid pulling on the neck or using a fast rebound.',60)
profile('v-sit','abdominals','hip-flexors','Balance on the pelvis, bring the knees and chest toward each other, then extend the legs and lean back under control.','Keep the spine long and avoid dropping onto the lower back.',60)
profile('v-hold','abdominals','hip-flexors','Sit balanced on the pelvis with legs lifted and torso reclined. Hold the position while breathing normally.','Use a knee bend that allows the trunk to remain stable.',60,measurement='DURATION')
profile('rotation','obliques','abdominals','Brace the trunk and rotate in the indicated standing or seated position, then return and repeat to the other side.','Keep the motion controlled and avoid forcing lumbar rotation.',60)
profile('side-bend','obliques','','Stand tall and bend the trunk to one side within a controlled range. Return upright before repeating.','Keep the pelvis steady and avoid rotating the torso.',60)
profile('heel-touch','obliques','abdominals','Lie on the back with knees bent and shoulders slightly lifted. Reach toward one heel, then the other.','Keep a small controlled side bend without pulling the head forward.',60)
profile('bicycle-crunch','abdominals','obliques,hip-flexors','Lie on the back and lift the shoulders. Bring one knee toward the opposite elbow while extending the other leg, then alternate.','Rotate from the trunk without pulling the neck.',60)
profile('superman','lower-back','glutes,posterior-deltoids','Lie face down with arms extended. Lift the arms and legs slightly, then lower with control.','Lift only as far as comfortable; keep the neck aligned.',60)
profile('swimmer','lower-back','glutes,posterior-deltoids','Lie face down with arms extended. Lift opposite arm and leg, lower them and alternate.','Use a small range and avoid twisting the pelvis.',60)
profile('prone-back','upper-back','posterior-deltoids,trapezius','Lie face down with the arms in the indicated position. Raise the arms and move the shoulder blades together, then lower slowly.','Keep the neck neutral and avoid an excessive lower-back arch.',60)
profile('prone-y','trapezius','posterior-deltoids','Lie face down or hinge as indicated, with arms forming a Y. Lift the arms slightly, then lower under control.','Keep shoulders away from the ears; use a light load if weighted.',60)
profile('scapular-retraction','upper-back','posterior-deltoids','Stand tall with arms in front. Draw the elbows back and bring the shoulder blades together, then reach forward again.','Keep ribs controlled; this unloaded movement is not a weighted row.',45,15)
profile('wall-sit','quadriceps','glutes','Lean the back against a stable wall and slide down into a comfortable seated position. Hold while keeping the feet grounded.','Keep knees tracking with the toes and avoid pressing on the thighs.',60,measurement='DURATION')
profile('mobility','upper-back','','Move the indicated joints slowly through a comfortable range, then reverse the direction.','Avoid forcing end range or using momentum.',45,measurement='DURATION')

# Sets of precise identifiers resolve names with misleading generic substrings.
ID_PROFILES = {}
def assign(key, codes):
    for code in codes.split(): ID_PROFILES[code] = key
assign('prone-back','bo135 bo136 bo302 bo304 bo305')
assign('prone-y','bo137 db028')
assign('superman','bo306 bo047')
assign('swimmer','bo138')
assign('hip-bridge','bo077 bo100 bo173 bo319 bb002')
assign('hip-thrust','bb001')
assign('straight-leg-kick','bo364 bo326 bo330 bo178')
assign('donkey-kick','bo063')
assign('quadruped-abduction','bo064')
assign('hip-abduction','bo042 bo043 bo044')
assign('hip-adduction','bo045')
assign('plank-hold','bo111 bo205 bo206 bo207 bo208 bo310 bo321')
assign('side-plank-hold','bo191 bo311 bo313')
assign('side-plank-raise','bo312 bo314')
assign('plank-leg-lift','bo040')
assign('plank-arm-lift','bo204')
assign('plank-tap','bo065')
assign('plank-up-down','bo309')
assign('plank-jack','bo031')
assign('plank-tuck','bo030 bo066')
assign('plank-rotation','bo200 bo315')
assign('bird-dog','bo161')
assign('mountain-climber','bo002 bo188 bo333 bo350')
assign('pike-push-up','bo226 bo325')
assign('scapular-push-up','bo300 bo301')
assign('floor-triceps','bo219 bo331 bo334 bo351 bo332')
assign('jumping-jack','bo217 bo221 bo082 bo071 bo072')
assign('jump','bo004 bo020 bo021 bo022 bo023 bo024 bo067 bo070 bo081 bo087 bo088 bo190 bo220 bo228')
assign('running','bo012 bo013 bo014 bo015 bo025 bo026 bo027 bo029 bo069 bo079 bo080 bo083 bo120 bo179 bo182 bo185 bo186 bo338')
assign('burpee','bo075 bo076 bo078 bo366')
assign('crunch','bo055 bo056 bo177 bo203')
assign('reverse-crunch','bo357 db237')
assign('leg-raise','bo184 bo359 db065')
assign('sit-up','bo052 bo129 bo362')
assign('v-sit','bo054 bo128 bo131 bo307')
assign('v-hold','bo035 bo036 bo401')
assign('bicycle-crunch','bo355')
assign('heel-touch','bo356 bo308')
assign('rotation','bo053 bo130 bo148 bo169 bo195 bo367 db062 db063 db214 bb204 bb211')
assign('side-bend','bo117 bo141 bo317 bo363 db066 bb029')
assign('wall-sit','bo086 bo197')
assign('scapular-retraction','bo134')
assign('mobility','bo039 bo060 bo084 bo085 bo095 bo096 bo122 bo133 bo143 bo153 bo159 bo239 bo337 bo352 bo353 bo358')
assign('one-arm-row','db041')
assign('concentration-curl','db010 db013')
assign('spider-curl','db227')
assign('hammer-curl','db044 db047 db208 db223')
assign('reverse-curl','db049 bb013')
assign('zottman-curl','db203')
assign('wrist-flexion','db019 bb005 db224')
assign('wrist-extension','db020 bb006')
assign('wrist-rotation','db225')
assign('hamstring-curl','db021')
assign('pullover','db007')
assign('carry','db209 db210 db211')
assign('clean','db200 db201 bb017')
assign('snatch','bb018')
assign('high-pull','bb007')
assign('thruster','db202')
assign('upright-row','db033')

# Observations from local setup frames, with selected multi-position clips inspected separately.
CHAIR_CODES = set('db014 db059 bo196 bo198 bo199 bo324 bo325 bo327 bo328 bo360 bo361 bo365'.split())
SINGLE_DB = set('db036 db037 db039 db040 db041 db042 db050 db056 db057 db062 db063 db066 db010 db013 db015 db016 db018 db021 db064 db065 db205 db210 db211 db213 db214 db216 db218 db231 db236'.split())
FLAT_BENCH = set('db001 db002 db003 db006 db007 db009 db010 db012 db015 db016 db017 db018 db019 db020 db021 db218 db219 db220 db221 db222 db228 bb008 bb009 bb011 bb020 bb216 bb001'.split())
INCLINE_BENCH = set('db004 db005 db008 db011 db013 db022 db023 db024 db060 db223 db226 db227 bb010 bb021'.split())
PLATFORM_CODES = set('bo323 bo326 bo330 bb214'.split())
SUPPORTED_DB = set('db238 db239 db240 db241 db235'.split())
PLATES_OBSERVED = set('bb001 bb002 bb008 bb009 bb010 bb014 bb015 bb016 bb017 bb019 bb025 bb026 bb027'.split())
RACK_CODES = set('bb003 bb008 bb009 bb010 bb014 bb015 bb016 bb019 bb021'.split())
# Actual uncertainty, not generic family membership or faint activation evidence.
AMBIGUITIES = {
 'db226':'Title says incline row, but sampled support/arm arrangement needs full-clip confirmation before matching chest-supported Incline Bench Pulls.',
 'bb017':'Source title says Clean; source identifier says clean_and_jerk. Confirm whether the full clip includes the jerk before choosing the canonical movement.',
 'bb214':'Jefferson curl uses loaded spinal flexion and an elevated platform; coach must approve intended range and suitability.',
 'db035':'Shoulder circles is not a conventional vertical shrug; confirm the intended shoulder path before importing guidance.',
 'db213':'One-leg balance pass needs a precise pass path and repetition definition; confirm full clip.',
 'db207':'Scarecrow combines shoulder elevation/external rotation; verify joint path before choosing primary/secondary classifications.',
 'bo099':'Floor roll-over is not an ab-wheel rollout. Needs specialised spinal range and exercise naming review.',
 'bo174':'Corkscrew combines leg circles and pelvic roll; review full spinal/hip sequence and counting.',
 'bo322':'Bodyweight biceps curl uses an elevated hand support and substantial trunk lean; verify support, loading mechanism and instructions.',
 'bo223':'Push-up and pike combines two distinct actions; confirm one-repetition cycle and trunk path.',
 'bo225':'Hindu push-up has a flowing shoulder/spinal movement; confirm complete sequence and whether it belongs outside the yoga exclusion.',
 'bo303':'Seal push-up has a marked spinal extension component; confirm intended sequence and scope.',
 'bo183':'Walking plank may mean lateral travel or hand/forearm transitions; full path/counting needs confirmation.',
 'bo001':'Seated lateral leg sweep differs from side-lying hip abduction; confirm the exact hip path before assigning prime mover.',
 'bo216':'Table Pose may be a reverse-table strength variation or yoga; confirm scope before exclusion/import.',
 'db062':'Mason twist may duplicate the same-equipment Russian twist. Confirm whether a distinct variation is intended.',
 'bo053':'Mason twist may duplicate bodyweight Russian twist. Confirm whether a distinct variation is intended.',
 'bo320':'Rotation Resistance appears dynamic in setup frames; determine whether seconds or complete rotation cycles are the intended measurement.',
}

profile('reverse-plank','glutes','hamstrings,abdominals','Sit with legs extended and hands behind the hips. Press through hands and heels to lift the pelvis into a straight reverse plank, then hold.','Keep the shoulders stable and avoid thrusting the ribs upward.',60,measurement='DURATION')
profile('reverse-plank-kick','glutes','hamstrings,abdominals','Hold a reverse plank with the hands behind the body. Lift one straight leg, lower it to regain support and alternate legs.','Keep the pelvis lifted without sagging or rotating.',60)
profile('inchworm','abdominals','anterior-deltoids,hamstrings','From standing, hinge forward and place the hands on the floor. Walk the hands into a high plank, then walk them back and stand.','Use small steps and maintain a controlled trunk; one out-and-back sequence is one repetition.',60,8)
profile('plank-drag','obliques','abdominals,serratus-anterior','Hold a high plank with one dumbbell beside a hand. Reach the opposite hand underneath to drag it across, replace the hand and alternate.','Use a stable base and resist rotation rather than pulling with the trunk.',60)
profile('windmill','obliques','hamstrings,hip-abductors','Stand with feet apart and arms extended. Hinge and rotate to reach one hand toward the opposite foot while the other arm points upward, then return and alternate.','Use a light, controlled range; do not force the lower back into end-range rotation.',45,measurement='DURATION')
profile('low-runner','quadriceps','calves,glutes','Hold a shallow squat with arms forward. Alternate quick controlled foot lifts while maintaining the crouched position.','Keep the knees aligned and avoid rising out of the squat between steps.',45,measurement='DURATION')
profile('crab-walk','glutes','triceps,abdominals','Sit with knees bent and hands planted behind the hips. Lift the pelvis and travel in small coordinated hand-and-foot steps.','Keep shoulders stable; stop if the wrist or shoulder support becomes uncomfortable.',60,measurement='DURATION')
profile('front-kick','hip-flexors','quadriceps','Stand tall. Lift one knee and extend the lower leg into a controlled forward kick, bring the knee back and lower the foot; alternate legs.','Avoid snapping the knee straight or leaning the trunk backward.',45)
profile('scapular-plank','serratus-anterior','abdominals','Support the body in a forearm plank. Let the shoulder blades move slightly together, then press through the forearms to spread them.','Keep elbows planted and isolate the shoulder-blade movement without sagging the trunk.',60)
assign('reverse-plank','bo316')
assign('reverse-plank-kick','bo041')
assign('inchworm','bo354')
assign('plank-drag','db236')
assign('windmill','bo125')
assign('low-runner','bo180')
assign('crab-walk','bo368')
assign('front-kick','bo005')
assign('scapular-plank','bo301')
assign('donkey-kick','bo176')
assign('shoulder-press','bb004')
SINGLE_DB.add('db007')
TWO_HAND_SINGLE = set('db007 db015 db021 db037 db039 db050 db056 db057 db062 db063 db064 db065 db205 db213 db214 db216'.split())
AMBIGUITIES['db237']='Dumbbells are held statically overhead while the pelvis moves. Confirm the intended recorded load/volume convention instead of silently converting to pure bodyweight.'
# Additional exclusions established by source semantics or sampled setup, not a generic name substring.
EXCLUDED_OBSERVATIONS = {'bo097':'Armpit Check Stretch is a neck stretch in the source setup.', 'bo109':'Breathing-only yoga-style drill outside the requested resistance/bodyweight exercise scope.'}

# Seated presses in these clips use an ordinary horizontal bench, not an incline back pad.
for c in ('db022','db023','db024','db060'):
    INCLINE_BENCH.discard(c)
    FLAT_BENCH.add(c)
ID_PROFILES.pop('bo141', None)  # this is a held oblique stretch, not loaded side-bend repetitions
AMBIGUITIES['db222']='Close Grip Press and Hex Press have similar palms-in bench setups; confirm whether a distinct grip/squeeze variation warrants both identities.'

profile('walking-plank','abdominals','anterior-deltoids,serratus-anterior','Start in a high plank with feet planted. Walk the hands forward a few small steps, then walk them back beneath the shoulders. Count one out-and-back sequence as one repetition.','Keep the pelvis level and limit the reach to what the trunk can control.',60,8)
profile('balance-pass','hip-abductors','glutes,abdominals','Stand on one leg with the other knee lifted. Pass one dumbbell from hand to hand in front of the torso while holding the balance, then repeat the timed set on the other support leg.','Keep the pelvis level and pass a light load close enough to remain stable.',60,measurement='DURATION')
profile('shoulder-circle','trapezius','serratus-anterior','Stand holding two light dumbbells with arms straight. Move the shoulder girdle through small controlled circles, then reverse direction. Count one complete shoulder circle as one repetition.','Keep the neck neutral, avoid jerking and use a smaller range than a heavy shrug.',60,15)
profile('push-up-pike','chest','triceps,anterior-deltoids,abdominals','Perform one controlled push-up. Return to high plank, lift the hips into a pike, then lower the hips back into plank. Count the push-up-plus-pike sequence as one repetition.','Keep the shoulders supported and avoid dropping the lower back as the hips return.',75,10)
profile('corkscrew','abdominals','obliques,hip-flexors','Lie on the back with legs raised together. Trace a controlled small circle with the legs and a slight pelvic roll, return to centre and reverse the circular path.','Keep the range small and avoid transferring bodyweight onto the head or neck.',60,10)
profile('external-rotation','rotator-cuff','posterior-deltoids','Hold the upper arms out at shoulder height with elbows bent to 90 degrees. Rotate the forearms upward and downward while the elbows stay in place.','Use very light dumbbells and a comfortable shoulder rotation range.',60)
profile('jefferson-curl','lower-back','hamstrings','Stand on a stable elevated platform holding a very light bar. With controlled segmental spinal flexion, lower toward a comfortable range, then uncurl slowly.','This loaded spinal-flexion movement remains a coach-review item; do not reuse hip-hinge or biceps-curl instructions.',90,8)
assign('walking-plank','bo183')
assign('balance-pass','db213')
assign('shoulder-circle','db035')
assign('push-up-pike','bo223')
assign('corkscrew','bo174')
assign('rotation','bo320')
assign('external-rotation','db207')
assign('jefferson-curl','bb214')
for c in ('bb017','db226','db213','db035','bo183','bo320','bo223','bo174'):
    AMBIGUITIES.pop(c,None)
AMBIGUITIES['db207']='Sampled sequence confirms external shoulder rotation, whose prime movers need a rotator-cuff classification or an explicit coach-approved taxonomy decision; do not relabel it as an ordinary anterior-deltoid raise.'
SEQUENCE_REVIEWED = set('bb017 db226 db213 db035 bo183 bo001 bo320 bo223 bo322 bo174 bo099 db207'.split())
RESOLVED_SEQUENCE_NOTES = {
 'bb017':'Six positions show a floor-to-front-rack clean, without an overhead jerk; source title is retained and misleading identifier is recorded as provenance.',
 'db226':'Six positions confirm a two-dumbbell chest-supported row on an incline bench, matching the current Incline Bench Pulls identity.',
 'db213':'One-leg stance and hand-to-hand dumbbell pass confirmed; use timed balance intervals rather than ambiguous pass counts.',
 'db035':'Small shoulder-girdle circles with two dumbbells confirmed; retained as a distinct movement, not a synonym for a vertical shrug.',
 'bo183':'Hands walk forward and return while feet remain planted; this is not a forearm up/down plank or lateral travel.',
 'bo320':'Dynamic standing torso rotation confirmed; prescribe a timed interval so the misleading Resistance label does not imply a static hold.',
 'bo223':'Sequence is one push-up followed by a pike and return; a complete combination is defined as one repetition.',
 'bo174':'Leg circles with a small pelvic roll confirmed; an abdominal/oblique movement, not a straight hip-flexor raise.',
}
