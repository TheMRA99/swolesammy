/* ============================================================
   SWOLESAMMY — program (data) · spec v2, beginner volume
   Single source of truth: sammy-workout-program-spec.md
   KINDNESS RULE: user-facing strings describe what a thing BUILDS,
   never what it "fixes". Coaching rationale lives in comments only.
   ============================================================ */

/* Cycle weeks (week 1 = first week after a logged period start).
   [INTERNAL] Council v4 (Nov 2026): ovulation timing can't be assumed — so no "ovulation / strongest
   week / PB window" claims and no hormone stories. The weeks stay as a simple
   programming wave (period → building → a heavier week → steady); personal-best
   nudges come from the logged lifts, not the calendar. Keys stay for CSS. */
const PHASES = {
  1: {
    key: 'menstrual',
    phase: 'Period week',
    sub: 'Period week',
    intensity: 'gentle',
    goal: 'Rest well · move kindly',
    note: 'Period week. Rest is real training this week — pick whatever feels right below, and every option counts.',
    emoji: '🌙',
  },
  2: {
    key: 'follicular',
    phase: 'Building',
    sub: 'Steady build',
    intensity: 'push',
    goal: 'Build strength',
    note: 'Building week — steady, honest sessions. The app watches your lifts and tells you when to go for more.',
    emoji: '🌸',
  },
  3: {
    key: 'ovulation',
    phase: 'Heavier week',
    sub: 'A little heavier',
    intensity: 'peak',
    goal: 'Go a little heavier',
    note: 'Heavier week on the plan — a little more weight where last time felt comfortable, form staying pretty.',
    emoji: '☀️',
  },
  4: {
    key: 'luteal',
    phase: 'Steady',
    sub: 'Recover well',
    intensity: 'steady',
    goal: 'Keep it steady · recover well',
    note: 'Steady week — keep moving, skip the records, sleep lots.',
    emoji: '🤍',
  },
};

// "Your Month, Decoded" — plain, kind explanations per week (no hormone claims)
const PHASE_DECODE = {
  1: { what: 'Your period. Energy can dip, and cramps or headaches can drop by.', training: 'So the app goes gentle — a feelings-first menu, lighter volume, zero pressure. Rest genuinely counts as training this week.' },
  2: { what: 'Building week — the steady middle of your month.', training: 'The plan builds week by week, and the app watches your lifts to tell you when a little more weight is ready.' },
  3: { what: 'A heavier week on the plan.', training: 'Your main lifts go a touch heavier — only where last time moved well. Form first, always.' },
  4: { what: 'Steady week — sleep and recovery get a little more love.', training: 'The app eases volume a touch and leans on recovery — steady beats heroic here.' },
};

const DAY_TITLES = {
  1: 'Glutes & Hamstrings',
  2: 'Back & Shoulders',
  3: 'Glutes & Quads',
  4: 'Chest, Shoulders & Arms',
};
// Editorial stacked headers (P20)
const DAY_HERO = {
  1: { micro: 'DAY 01 · LOWER BODY A', big: 'GLUTE', small: 'DAY' },
  2: { micro: 'DAY 02 · BACK & SHOULDERS', big: 'PULL', small: 'DAY' },
  3: { micro: 'DAY 03 · LOWER BODY B', big: 'STRONG', small: 'DAY' },
  4: { micro: 'DAY 04 · UPPER BODY', big: 'PRESS', small: 'DAY' },
};
// Mixed-weight statement lines (render <b> as-is)
const DAY_TAGLINES = {
  1: 'Building <b>power</b>, one hip thrust at a time.',
  2: 'A strong <b>back</b> and capable <b>shoulders</b> carry you everywhere.',
  3: 'Heaviest hip thrust day — the <b>strong</b> one.',
  4: 'Building <b>strength</b>, keeping it <b>cute</b>.',
};

/* Scheduling is sequence-based (spec §5): Day 1 → 2 → 3 → 4 → repeat.
   No weekday mapping — the app serves whatever comes next in the rotation. */

/* Exercise schema:
   { name, scheme (string | {week:string}), rest ('90 sec'|'60 sec'),
     cues[], avoid?, note?, tag ('core'?), ramp?: true (1–2 lighter feel sets first),
     alts?: [{name, scheme, note}] — equipment substitutions (spec §10) }
   Default rest where unstated: 60–90 sec (90 on big lifts, 60 on isolation). */
// [INTERNAL] Council v3 (Nov 2026, evening tablet): standing up from the floor or a
// reclined machine is where a head-rush is likeliest. One shared, permanent good-form
// cue on the last floor move of each
// day and the reclined machines — never framed around medication.
const RISE_SLOW = 'Up slowly — sit a breath before you stand';
const DAYS = {
  1: {
    warmup: [
      'Treadmill walk · 5 min · easy 5 km/h',
      '90/90 breathing · 5 slow breaths',
      'Bodyweight squats · 2 × 10 · feet straight, knees over toes',
      'Glute bridges · 2 × 15 · 1-sec pause at top',
      'Hip abduction machine · 1 × 15–20 · very light & slow — wake the side-glutes up',
    ],
    ex: [
      { name: 'Hip Thrust Machine', scheme: { 1: '2×10', 2: '3×8–10', 3: '3×8 heavier', 4: '3×10' }, rest: '90 sec', ramp: true, cues: ['Chin tucked, ribs down', 'Drive through heels to full lockout', '1-sec squeeze at the top', 'Exhale as you lift', RISE_SLOW], avoid: 'Don\'t arch the lower back at the top.', note: 'Your main power lift.', alts: [
        { name: 'Glute Bridge', scheme: '3×12', tag: '💗', note: 'Floor version — shorter range, very back-friendly.' },
        { name: 'Single-Leg Hip Thrust', scheme: '2×10 each', tag: '🔄', note: 'Bodyweight or light — extra glute focus, evens out the sides.' },
        { name: 'Cable Pull-Through', scheme: '3×12', tag: '🔄', note: 'Rope between the legs, hinge and squeeze to stand. Keep it light.' },
      ] },
      { name: 'Romanian Deadlift', scheme: { 1: '2×10', 2: '3×10', 3: '3×10 heavier', 4: '3×10' }, rest: '90 sec', ramp: true, cues: ['Flat back, proud chest', 'Soft knees, push hips back', 'Feel the hamstring stretch', 'Exhale on the way up', '“Close a car door with your hips”', 'Earn your depth — lower only as far as your back stays flat (just below the knee to start). Your range grows on its own as you loosen up.'], avoid: 'If your back starts to round, that\'s your bottom — come back up. Don\'t chase a deeper stretch.', note: 'Deeper isn\'t better here — a flat back is. Depth comes with time.', alts: [
        { name: 'Seated Hamstring Curl', scheme: '3×12', tag: '💗', note: 'Isolates the hamstrings, zero spinal load — your safest hamstring builder.' },
        { name: 'Single-Leg RDL', scheme: '2×8 each', tag: '🔄', note: 'Balance + hamstring + glute. Keep it light, flat back.' },
        { name: 'Hip Thrust Machine', scheme: '3×10', tag: '💗', note: 'If RDLs ever bug your back, extra thrust covers the glutes.' },
      ] },
      { name: 'Seated Hamstring Curl', scheme: '2×12', rest: '60 sec', cues: ['2 sec down, 1 sec squeeze'], alts: [
        { name: 'Lying Hamstring Curl', scheme: '2×12', tag: '💗', note: 'Same muscle, different machine.' },
        { name: 'Stability Ball Leg Curl', scheme: '2×12', tag: '🔄', note: 'Heels on a ball, bridge up and curl it in. Core + hamstrings, no spinal load.' },
      ] },
      { name: 'Hip Abduction Machine', scheme: '2×15', rest: '60 sec', cues: ['Lean slightly forward', 'Push knees apart slowly', 'Feel the sides of the hips working'], note: 'Strong, steady hips — a confident stride.', alts: [
        { name: 'Seated Banded Abduction', scheme: '2×15–20', tag: '💗', note: 'Mini band above knees, any bench.' },
        { name: 'Banded Clamshells', scheme: '2×15 each side', tag: '💗', note: 'Side-lying, slow, 1-sec squeeze. Best home option.' },
        { name: 'Standing Banded Abduction', scheme: '2×15 each side', tag: '🔄', note: 'One leg out to the side, stand tall — adds balance.' },
      ] },
      { name: 'Hip Adduction Machine', scheme: '2×15', rest: '60 sec', cues: ['Slow control both directions', 'No slamming'], note: 'Inner-thigh balance work.', alts: [
        { name: 'Glute Bridge + Cushion Squeeze', scheme: '2×15', tag: '💗', note: 'Squeeze a cushion between the knees through the bridge.' },
        { name: 'Side-Lying Adduction Raise', scheme: '2×12 each side', tag: '💗', note: 'Small slow range is perfect.' },
      ] },
      { name: 'Pallof Press', scheme: '2×12 each side', rest: '60 sec', tag: 'core', cues: ['Press, pause, resist the twist'], note: 'Deep core — strength from the inside out.', alts: [
        { name: 'Band Anti-Rotation Hold', scheme: '2×20 sec each', tag: '💗', note: 'Same anti-rotation job, just held still.' },
        { name: 'BOSU + Med-Ball Hold', scheme: '2×30 sec', tag: '🔄', note: 'Kneel on the half-BOSU holding a ball at the chest. Fun balance challenge — trains the core a little differently.' },
        { name: 'Suitcase Carry', scheme: '1×30 m each', tag: '💗', note: 'Hold a weight in one hand and walk tall — your core resists the lean.' },
        { name: 'Hand-Over-Hand Cable Pull', scheme: '2×10 each side', tag: '🔄', note: 'Half-kneeling, side-on to a cable: pull the rope in hand over hand while your hips stay square. Your core resists the twist — light weight is plenty.' },
      ] },
      { name: 'Glute Bridge', scheme: '2×15', rest: '60 sec', cues: ['Hips high, ribs down', 'Hard glute squeeze at the top', '1-sec pause', RISE_SLOW], note: 'Glute-focused and spine-friendly — all the work, none of the lower-back load.', alts: [
        { name: 'Single-Leg Glute Bridge', scheme: '2×12 each leg', tag: '🔄', note: 'Harder — one leg, 1-sec pause at the top.' },
        { name: 'Cable Kickback', scheme: '2×15 each leg', tag: '💗', note: 'Standing, slow, squeeze the glute.' },
      ] },
    ],
    cardio: 'Incline walk · 20–25 min · 8% incline · 5 km/h — strong heart, happy legs',
  },

  2: {
    // [INTERNAL] The highest-priority day for form: a strong upper back (lats/traps/
    // rhomboids) keeps the spine stacked on every other lift — it protects the lower back.
    warmup: [
      'Band pull-aparts · 2 × 15',
      'Scapular retractions · 2 × 10',
      'Light lat pulldown feel set · 1 × 12 · ≈half your working weight',
    ],
    ex: [
      { name: 'Lat Pulldown', scheme: '3×10', rest: '90 sec', ramp: true, cues: ['Flat back, proud chest', '“Drive elbows into your pockets”', 'No yanking — control the way back up'], note: 'Vertical pull — the road to your first pull-up.', alts: [
        { name: 'Assisted Pull-Up', scheme: '3×8', tag: '💗', note: 'Machine or band assisted. Same vertical pull — and a milestone goal lift. 🌟' },
        { name: 'Single-Arm Lat Pulldown', scheme: '2×10 each', tag: '🔄', note: 'One side at a time — evens out left and right.' },
        { name: 'Straight-Arm Pulldown', scheme: '3×12', tag: '🔄', note: 'More lat isolation, less biceps.' },
      ] },
      { name: 'Seated Cable Row', scheme: '3×10', rest: '90 sec', cues: ['Flat back, proud chest', 'Pull to the lower ribs', 'Squeeze the shoulder blades', 'Slow return'], note: 'Horizontal pull — mid-back thickness and posture.', alts: [
        { name: 'Chest-Supported Row', scheme: '3×10', tag: '💗', note: 'Chest on the pad — zero lower-back load, perfect for you.' },
        { name: 'Inverted Row', scheme: '3×8–12', tag: '🔄', note: 'Bodyweight horizontal pull — change the angle for difficulty.' },
      ] },
      { name: 'Single-Arm Cable Row', scheme: '2×10 each', rest: '90 sec', cues: ['Tall chest, brace your middle', 'Pull the handle to your hip', 'No torso twisting'], note: 'Evens out left and right, with the cable guiding the path.', alts: [
        { name: 'Chest-Supported Row', scheme: '2×10', tag: '💗', note: 'Chest on an incline bench — zero lower-back load.' },
      ] },
      { name: 'Face Pull', scheme: '2×15', rest: '60 sec', cues: ['Pull toward the eyes', 'Elbows high, nice and slow'], note: 'Posture gold.', alts: [
        { name: 'Band Pull-Apart', scheme: '2×20', tag: '💗', note: 'Same rear-delt job, zero equipment.' },
        { name: 'Reverse Pec Deck', scheme: '2×15', tag: '💗', note: 'Already in your program — same area.' },
      ] },
      { name: 'Reverse Pec Deck', scheme: '2×15', rest: '60 sec', cues: ['1-sec squeeze at the peak'], alts: [
        { name: 'Bent-Over Rear Delt Raise', scheme: '2×15', tag: '💗', note: 'Chest on an incline bench to protect your back. Same muscle.' },
        { name: 'Face Pull', scheme: '2×15', tag: '💗', note: 'Interchangeable rear-delt work.' },
        { name: 'Incline DB Ski Raise', scheme: '2×15', tag: '💗', note: 'Chest on an incline bench, very light dumbbells, straight arms sweep back past your hips like poling on skis. Upper back + rear shoulders, zero lower-back load.' },
      ] },
      { name: 'Dumbbell Lateral Raise', scheme: '3×12', rest: '60 sec', cues: ['Lead with the elbows', 'No swinging'], note: 'Strong, capable shoulders — they carry everything.', alts: [
        { name: 'Cable Lateral Raise', scheme: '2×12 each', tag: '💗', note: 'Constant tension — many find it even better.' },
        { name: 'Machine Lateral Raise', scheme: '3×12', tag: '💗', note: 'Guided path if your gym has one.' },
        { name: 'Chest-Supported Lateral Raise', scheme: '3×12', tag: '💗', note: 'Chest on an incline bench — strict reps, nothing to swing, easy on your back.' },
        { name: 'Leaning Lateral Raise', scheme: '2×12 each', tag: '🔄', note: 'Lean away from a support for a bigger range.' },
      ] },
      { name: 'Knee Tucks', scheme: '2×12', rest: '60 sec', tag: 'core', cues: ['Slow', 'Exhale as knees pull in', 'Curl your hips up a touch at the top', 'Keep the lower back relaxed on the bench'], note: 'Direct ab work — strength from the inside out.', alts: [
        { name: 'Reverse Crunch', scheme: '2×12', tag: '💗', note: 'Knees to chest, lift the hips a touch. Lower-ab focus.' },
        { name: 'Hanging Knee Raise', scheme: '2×10', tag: '🔄', note: 'A progression once your grip allows — more challenging.' },
      ] },
      { name: 'Dead Hang', scheme: '2×15–20 sec', rest: '60 sec', tag: 'core', cues: ['Relaxed shoulders — let the lats pull your shoulder blades down', 'Easy breath', 'Soft knees, no swinging', 'Step down onto a box — no dropping'], note: 'Grip + shoulder opener — a lovely full-body stretch.', alts: [
        { name: 'Band-Assisted Dead Hang', scheme: '2×20 sec', tag: '💗', note: 'Loop a band from the bar for a little lift.' },
        { name: 'DB Hold', scheme: '2×30 sec each hand', tag: '💗', note: 'Heavy dumbbell held tall — same grip benefit at home.' },
      ] },
      { name: 'Dead Bug', scheme: '2×10 each side', rest: '60 sec', tag: 'core', cues: ['Lower back gently pressed down', 'Slow opposite arm + leg', RISE_SLOW], note: 'Floor work last — get down once, take your time getting up.', alts: [
        { name: 'Bird Dog', scheme: '2×10 each side', tag: '💗', note: 'Same anti-extension core, on all fours.' },
        { name: 'Hollow Body Hold', scheme: '2×20 sec', tag: '🔄', note: 'Isometric version — bend the knees to make it easier.' },
      ] },
    ],
    cardio: 'Bike · 20–25 min · steady, chatty pace — heart & stamina',
  },

  3: {
    warmup: [
      'Treadmill walk · 5 min',
      '90/90 breathing · 5 slow breaths',
      'Bodyweight squats · 2 × 10',
      'Glute bridges · 2 × 15',
      'Hip abduction machine · 1 × 15–20 · very light & slow',
    ],
    ex: [
      { name: 'Hip Thrust Machine', scheme: { 1: '2×10', 2: '3×8', 3: '3×8 heavier', 4: '3×8' }, rest: '90 sec', ramp: true, cues: ['Same beautiful form as Day 1', 'Exhale as you lift', RISE_SLOW], note: 'Heaviest hip thrust day of the week.', alts: [
        { name: 'Glute Bridge', scheme: '3×12', tag: '💗', note: 'Floor version — shorter range, very back-friendly.' },
        { name: 'Single-Leg Hip Thrust', scheme: '2×10 each', tag: '🔄', note: 'Bodyweight or light — extra glute focus, evens out the sides.' },
        { name: 'Cable Pull-Through', scheme: '3×12', tag: '🔄', note: 'Rope between the legs, hinge and squeeze to stand. Keep it light.' },
      ] },
      { name: 'Bulgarian Split Squat', scheme: '2×8 each leg', rest: '90 sec', cues: ['Long stride, slight forward lean', 'Front heel planted', 'Exhale on the way up', 'One hand on a rack or bench — steadier, so you can go heavier'], avoid: 'Never grind to failure on these.', note: 'The great evener — both legs get strong.', alts: [
        { name: 'Reverse Lunge', scheme: '2×8 each', tag: '💗', note: 'Same unilateral pattern — easier on the knees.' },
        { name: 'Step-Up', scheme: '2×10 each', tag: '💗', note: 'Onto a bench, drive through the heel. Great for glutes and balance.' },
        { name: 'Split Squat', scheme: '2×10 each', tag: '💗', note: 'Both feet on the floor — easier if the elevated foot bugs you, still excellent.' },
      ] },
      { name: 'Leg Press', scheme: '2×12', rest: '90 sec', ramp: true, cues: ['Feet high and shoulder-width', 'Drive through the heels', 'Exhale on the push', RISE_SLOW], alts: [
        { name: 'Goblet Squat', scheme: '2×12', tag: '💗', note: 'Hold a dumbbell at the chest, upright torso — very back-friendly.' },
        { name: 'Hack Squat Machine', scheme: '2×12', tag: '💗', note: 'Similar to the leg press, a touch more quad.' },
        { name: 'Heel-Elevated DB Squat', scheme: '2×12', tag: '🔄', note: 'Heels on a small plate — more quad emphasis.' },
      ] },
      { name: 'Cable Kickback', scheme: '2×15 each leg', rest: '60 sec', cues: ['Slow — no momentum'], alts: [
        { name: 'Banded Kickback', scheme: '2×15 each leg', tag: '💗', note: 'Band low or around ankles, same cues.' },
        { name: 'Single-Leg Glute Bridge', scheme: '2×12 each leg', tag: '💗', note: '1-sec pause at the top.' },
        { name: 'Quadruped Hip Extension', scheme: '2×15 each leg', tag: '🔄', note: 'On all fours, drive the heel to the ceiling, flat back. Bodyweight anywhere.' },
      ] },
      { name: 'Leg Extension', scheme: '2×15', rest: '60 sec', cues: ['1-sec pause at the top'], note: 'Pump finisher — enjoy this one.', alts: [
        { name: 'Goblet Squat', scheme: '2×15', tag: '💗', note: 'Compound quad option, no machine needed.' },
        { name: 'Wall Sit', scheme: '2×30–45 sec', tag: '🔄', note: 'Isometric quad work, zero equipment.' },
        { name: 'Sissy Squat', scheme: '2×12', tag: '🔄', note: 'Quad work with no weights — hold a support for balance.' },
      ] },
      { name: 'Knee Tucks', scheme: '2×12', rest: '60 sec', tag: 'core', cues: ['Slow', 'Exhale as knees pull in', 'Curl your hips up a touch at the top', 'Keep the lower back relaxed on the bench'], note: 'Second round of the week — this is how your core gets strong.', alts: [
        { name: 'Reverse Crunch', scheme: '2×12', tag: '💗', note: 'Knees to chest, lift the hips a touch. Lower-ab focus.' },
        { name: 'Hanging Knee Raise', scheme: '2×10', tag: '🔄', note: 'A progression once your grip allows — more challenging.' },
      ] },
      { name: 'Glute Bridge Hold', scheme: '2×30 sec', rest: '60 sec', cues: ['Hips locked out', 'Ribs down', 'Hard glute squeeze the whole time'], note: 'Glute endurance, spine-friendly — quiet strength for a tall, proud posture.', alts: [
        { name: 'Single-Leg Glute Bridge Hold', scheme: '2×20 sec each', tag: '🔄', note: 'Harder — one leg at a time.' },
        { name: 'Frog Pump', scheme: '2×15', tag: '💗', note: 'On the floor, back flat on the mat — a big glute squeeze with zero equipment.' },
      ] },
      { name: 'Bird Dog', scheme: '2×10 each side', rest: '60 sec', tag: 'core', cues: ['Slow and balanced', 'Hips stay level', RISE_SLOW], alts: [
        { name: 'Dead Bug', scheme: '2×10 each side', tag: '💗', note: 'Interchangeable anti-extension core.' },
        { name: 'Plank Shoulder Taps', scheme: '2×10 each side', tag: '🔄', note: 'Anti-rotation in a plank position.' },
      ] },
    ],
    // Optional finisher — shown weeks 2 & 3 only (skip on gentle weeks)
    burnout: {
      title: 'Banded bonus round · optional',
      note: 'One round, all on a bench or mat with a mini band — perfect when machines are busy or you want a little extra.',
      items: ['Seated banded abductions · 1 × 20', 'Banded glute bridge · 1 × 15 + 10 pulses at the top', 'Banded clamshells · 1 × 15 each side'],
    },
    cardio: 'Incline walk · 20–25 min · steady — strong-heart finisher',
  },

  4: {
    warmup: [
      'Arm circles · 10 each direction',
      'Band pull-aparts · 2 × 15',
      'Scapular wall slides · 1 × 10',
      'Light chest press feel set · 1 × 10 · ≈half your working weight',
    ],
    ex: [
      { name: 'Machine Chest Press', scheme: '2×10', rest: '90 sec', cues: ['Shoulder blades back and down into the pad', 'Elbows about 45°', 'Full stretch at the bottom, no locked elbows', 'Breathe out as you press'], note: 'Pushing strength — pairs beautifully with the posture work.', alts: [
        { name: 'Dumbbell Bench Press', scheme: '2×10', tag: '💗', note: 'Flat bench, controlled lowering.' },
        { name: 'Push-Up Progression', scheme: '2×8–12', tag: '💗', note: 'Incline → knees → full. Log your variation in notes.' },
        { name: 'Cable Chest Press', scheme: '2×12', tag: '🔄', note: 'Standing, braced core, constant tension.' },
      ] },
      { name: 'Incline Dumbbell Press', scheme: '2×10', rest: '90 sec', cues: ['Bench at about 30°', 'Elbows about 45°', 'Slow lowering'], note: 'Pressing up and out — strong for lifting things overhead.', alts: [
        { name: 'Incline Machine Press', scheme: '2×10', tag: '💗', note: 'Same upper-chest angle, machine-guided.' },
        { name: 'Incline Push-Up', scheme: '2×10', tag: '💗', note: 'Hands elevated — bodyweight upper-chest.' },
        { name: 'Low-to-High Cable Fly', scheme: '2×12', tag: '🔄', note: 'Upper-chest fly pattern.' },
      ] },
      { name: 'Dumbbell Chest Fly', scheme: '2×12', rest: '60 sec', cues: ['Soft elbow bend, held the whole time', 'Lower wide for a big stretch', 'Squeeze back together like hugging a tree'], note: 'Stretch-and-squeeze — strength through the whole range.', alts: [
        { name: 'Pec Deck Machine', scheme: '2×12', tag: '💗', note: 'Same stretch-and-squeeze, guided path.' },
        { name: 'Cable Fly', scheme: '2×12', tag: '💗', note: 'Constant-tension version.' },
        { name: 'Floor DB Fly', scheme: '2×12', tag: '🔄', note: 'On the floor — easy on the shoulders.' },
      ] },
      { name: 'Dumbbell Shoulder Press', scheme: '2×10', rest: '90 sec', cues: ['Sit tall on a bench with back support', 'Press up smoothly — breathe out as you press', 'Stop just short of locked elbows', 'Lower with control'], alts: [
        { name: 'Shoulder Press Machine', scheme: '2×10', tag: '💗', note: 'Guided path, back supported.' },
        { name: 'Arnold Press', scheme: '2×10', tag: '🔄', note: 'Rotational press — more front-delt.' },
        { name: 'Landmine Press', scheme: '2×10 each', tag: '🔄', note: 'A shoulder-friendly angle if shoulders feel cranky.' },
      ] },
      { name: 'Dumbbell Lateral Raise', scheme: '3×12', rest: '60 sec', cues: ['Slight lean forward', 'Lead with the elbows', 'No swinging'], alts: [
        { name: 'Cable Lateral Raise', scheme: '2×12 each', tag: '💗', note: 'Constant tension — many find it even better.' },
        { name: 'Machine Lateral Raise', scheme: '3×12', tag: '💗', note: 'Guided path if your gym has one.' },
        { name: 'Chest-Supported Lateral Raise', scheme: '3×12', tag: '💗', note: 'Chest on an incline bench — strict reps, nothing to swing, easy on your back.' },
        { name: 'Leaning Lateral Raise', scheme: '2×12 each', tag: '🔄', note: 'Lean away from a support for a bigger range.' },
      ] },
      // [INTERNAL] Physio-style balance for a pressing day: light, high-rep upper-back endurance.
      { name: 'Incline DB Ski Raise', scheme: '2×15', rest: '45 sec', cues: ['Chest on a 30–45° incline bench', 'Very light dumbbells, arms straight', 'Sweep back past your hips like poling on skis', '1-sec squeeze, slow return'], note: 'Balances all the pressing — strong upper back, proud posture. It should burn gently, never strain.', alts: [
        { name: 'Reverse Pec Deck', scheme: '2×15', tag: '💗', note: 'Same upper-back job, guided path.' },
        { name: 'Band Pull-Apart', scheme: '2×20', tag: '💗', note: 'No bench free? Same squeeze with a band.' },
      ] },
      { name: 'Overhead Rope Extension', scheme: '2×12', rest: '60 sec', cues: ['Full stretch at the bottom', 'Elbows close to the head'], note: 'Pump exercise — enjoy.', alts: [
        { name: 'Rope Pushdown', scheme: '2×12', tag: '💗', note: 'Other end of the same cable — triceps.' },
        { name: 'Overhead Dumbbell Extension', scheme: '2×12', tag: '💗', note: 'Single or both hands — long-head focus.' },
        { name: 'Bench Dip', scheme: '2×10', tag: '🔄', note: 'Bodyweight triceps — feet out to scale.' },
      ] },
      { name: 'Dumbbell Curl', scheme: '2×12', rest: '60 sec', cues: ['No swinging, full range'], alts: [
        { name: 'Cable Curl', scheme: '2×12', tag: '💗', note: 'Constant-tension biceps.' },
        { name: 'Hammer Curl', scheme: '2×12', tag: '🔄', note: 'Neutral grip — forearms + biceps.' },
        { name: 'Incline Dumbbell Curl', scheme: '2×10', tag: '🔄', note: 'A bigger stretch on the biceps.' },
        { name: 'Curl Ladder', scheme: '2×12', tag: '🔄', note: '3 reps each grip without putting the dumbbells down: wide → hammer → palms down → standard. Light weights — a fun pump.' },
      ] },
      { name: 'Farmer\'s Carry', scheme: '2×30–40 m', rest: '90 sec', dist: true, cues: ['Flat back, proud chest', 'Heaviest dumbbells you can hold tall', 'Shoulders back, controlled steps'], note: 'Grip, core, carrying strength — a quiet confidence-builder. Variation: Suitcase Carry — weight in ONE hand, alternate sides; your core resists the lean, a lovely safe back-toughener. Log kg per hand and metres.', alts: [
        { name: 'Suitcase Carry', scheme: '1×30–40 m each', tag: '💗', note: 'Weight in ONE hand — your core resists the lean. A lovely safe back-toughener.' },
        { name: 'Dumbbell Hold', scheme: '2×45–60 sec', tag: '💗', note: 'Tight on space? Just hold heavy, tall and proud.' },
        { name: 'Trap-Bar Carry', scheme: '2×40 m', tag: '🔄', note: 'If a trap bar is around — easy to load heavy.' },
      ] },
      { name: 'Dead Hang', scheme: '2×15–20 sec', rest: '60 sec', tag: 'core', cues: ['Relaxed shoulders — let the lats pull your shoulder blades down', 'Easy breath', 'Soft knees, no swinging', 'Step down onto a box — no dropping'], note: 'Grip + shoulder opener — a lovely reset after all that pressing.', alts: [
        { name: 'Band-Assisted Dead Hang', scheme: '2×20 sec', tag: '💗', note: 'Loop a band from the bar for a little lift.' },
        { name: 'DB Hold', scheme: '2×30 sec each hand', tag: '💗', note: 'Heavy dumbbell held tall — same grip benefit at home.' },
      ] },
      { name: 'Front Plank', scheme: '2×20–30 sec', rest: '60 sec', tag: 'core', cues: ['Squeeze glutes, ribs down', 'Breathe'], note: 'Floor work last — get down once, take your time getting up.', alts: [
        { name: 'Dead Bug', scheme: '2×10 each side', tag: '💗', note: 'Anti-extension option if wrists or shoulders complain.' },
        { name: 'Stability Ball Plank', scheme: '2×20 sec', tag: '🔄', note: 'Forearms on a ball — harder.' },
      ] },
      { name: 'Side Plank', scheme: '2×20 sec each side', rest: '60 sec', tag: 'core', cues: ['Long line, hips lifted', 'Alternate sides — left, right, left, right', RISE_SLOW], note: 'Two holds a side — alternate left and right.', alts: [
        { name: 'BOSU Side Plank', scheme: '2×20 sec each side', tag: '🔄', note: 'Add instability when you\'re ready. Alternate sides.' },
      ] },
    ],
    cardio: 'StairMaster · 12–15 min · steady pace — heart & stamina',
  },
};
// Phase-1 volume bump (evolution engine): re-add when unlocked
const PHASE1_EXTRA_D4 = [
  { name: 'Hammer Curl', scheme: '2×12', rest: '60 sec', cues: ['Neutral grip, no swinging'] },
  { name: 'Rope Tricep Pushdown', scheme: '2×12', rest: '60 sec', cues: ['Elbows pinned', 'Full extension and squeeze'] },
];

function resolveScheme(scheme, week) {
  return typeof scheme === 'object' ? (scheme[week] || scheme[2]) : scheme;
}

// Exercises with no external load — the app hides the kg field for these and
// just logs reps/seconds. Matches by name so swapped-in alternatives count too.
const BODYWEIGHT = new Set([
  'Dead Bug', 'Bird Dog', 'Front Plank', 'Side Plank', 'Knee Tucks', 'Dead Hang', 'Band-Assisted Dead Hang',
  'Glute Bridge', 'Glute Bridge Hold', 'Single-Leg Glute Bridge', 'Single-Leg Glute Bridge Hold',
  'Superman + Glute Squeeze', 'Superman Hold', 'Frog Pump', 'Clamshells', 'Banded Clamshells',
  'Standing Hip Abduction', 'Side-Lying Adduction Raise', 'Push-Up Progression', 'Single-Leg Balance',
  'Reverse Crunch', 'Hanging Knee Raise', 'Hollow Body Hold',
]);
function isBodyweight(name) { return BODYWEIGHT.has(name); }

/* ---- Gentle sessions (period week / rough days) — spec §7 ---- */
const GENTLE = {
  A: {
    title: 'Gentle Session A',
    ex: [
      { name: 'Hip Thrust Machine', scheme: '2×12', rest: '90 sec', cues: ['Light and smooth'] },
      { name: 'Lat Pulldown', scheme: '2×12', rest: '90 sec', cues: ['Easy weight, lovely form'] },
      { name: 'Pallof Press', scheme: '2×12 each side', rest: '60 sec', tag: 'core', cues: ['Gentle and controlled'] },
    ],
    cardio: 'Walk · 15 min · easy',
  },
  B: {
    title: 'Gentle Session B',
    ex: [
      { name: 'Leg Press', scheme: '2×12', rest: '90 sec', cues: ['Light and smooth'] },
      { name: 'Seated Cable Row', scheme: '2×12', rest: '90 sec', cues: ['Easy weight, tall chest'] },
      { name: 'Glute Bridge', scheme: '2×15', rest: '60 sec', cues: ['Hips high, ribs down', 'Slow, glutes doing the work', RISE_SLOW] },
    ],
    cardio: 'Walk · 15 min · easy',
  },
};

/* ---- Cramp-Relief Stretch (8–10 min, home, no equipment) — spec §7 ---- */
const CRAMP_RELIEF = {
  title: 'Cramp-Relief Stretch · 8–10 min',
  tip: 'Pairs beautifully with a heat pad before or after. 💗',
  items: [
    { name: 'Child\'s Pose', scheme: '60 sec', hint: 'knees wide, slow belly breaths' },
    { name: 'Cat–Cow', scheme: '× 10', hint: 'slow reps' },
    { name: 'Knees-to-Chest', scheme: '60 sec', hint: 'gentle rocking is lovely' },
    { name: 'Supine Twist', scheme: '30 sec', hint: 'each side' },
    { name: 'Happy Baby', scheme: '30–45 sec', hint: '' },
    { name: 'Reclined Butterfly', scheme: '60 sec', hint: 'hand on belly, soft breaths' },
    { name: 'Slow Belly Breathing', scheme: '× 10', hint: 'in 4 sec, out 6 sec — then roll to your side and sit a moment before you get up' },
  ],
};

/* ---- Rest / recovery days (Wed, Fri, Sun) ---- */
const REST_DAY = {
  title: 'Recovery & Mobility',
  items: ['A walk you actually enjoy — steps add up', 'Gentle stretching or the Posture Reset below', 'Protein, water, and a proper night\'s sleep'],
};

/* ---- Daily mini-routines ----
   [INTERNAL] Hip routine = glute-medius/hip-stability work; Posture Reset =
   upper-back/neck postural work. UI copy: what it BUILDS only. */
const HIP_ROUTINE = {
  title: 'Hip & Stability · 5 min',
  sub: 'Strong, steady hips — a confident stride',
  gymNote: 'On gym days the warm-up already covers the machine work ✓ — this is the home top-up.',
  items: [
    { name: 'Clamshells', scheme: '2 × 15', hint: 'each side · slow' },
    { name: 'Standing Hip Abduction', scheme: '2 × 15', hint: 'each side · slow — no band needed' },
    { name: 'Single-Leg Balance', scheme: '30 sec', hint: 'each leg' },
  ],
};
/* Quick mobility + deep-strength minutes — lovely after a desk day,
   and it makes the leg days feel smoother too. */
const SQUAT_RESET = {
  title: 'Deep Squat Reset · 4 min',
  sub: 'Sink low, breathe, stand taller — 3× a week',
  safety: 'Balance feeling shy? Hold a doorframe or pole — totally allowed, forever.',
  items: [
    { name: 'Deep Squat Hold', scheme: '2 × 30 sec', hint: 'heels down, chest proud, elbows gently nudge the knees out · just sit in it and breathe' },
    { name: 'Glute Bridge Hold', scheme: '1 × 30 sec', hint: 'ribs down, hard squeeze at the top' },
    { name: '90/90 Breathing', scheme: '× 5 breaths', hint: 'slow exhales, feel everything soften' },
    { name: 'Low Lunge Stretch', scheme: '30 sec each side', hint: 'back knee on a cushion, tuck your tail and squeeze that glute, then ease forward — the front of the hip opens up after a day of sitting' },
  ],
};

const POSTURE_RESET = {
  title: 'Posture Reset · 4 min',
  sub: 'Undo the desk day — stand tall',
  safety: 'If you ever feel neck pain, numbness or tingling into the arms, see a physio — don\'t push through.',
  items: [
    { name: 'Chin Tucks', scheme: '2 × 10', hint: 'glide straight back · 2-sec hold' },
    { name: 'Wall Angels', scheme: '2 × 10', hint: 'back and head on the wall' },
    { name: 'Thoracic Extension', scheme: '× 10', hint: 'slow · over a chair back or roller' },
    { name: 'Doorway Chest Stretch', scheme: '2 × 30 sec', hint: '' },
    { name: 'Prone Y-Raises', scheme: '2 × 10', hint: 'thumbs up, lift with love' },
    { name: 'Prone W-Raises', scheme: '2 × 10', hint: 'elbows bent, squeeze the shoulder blades together · 2-sec hold' },
  ],
};

/* ---- Wind-down (evening chill time, made restful) ----
   [INTERNAL] High work stress + a consistent ~midnight–7am schedule (~7 h). Evening
   decompression time is NEEDED (after dinners/work) — so the goal is NOT to nag
   toward an earlier bedtime. It's to make that me-time the restful kind (dim,
   offline, slow exhales) so sleep comes faster and mornings feel more rested —
   same hours, better sleep. The circadian levers that cost no evening time:
   consistency (already there) + morning daylight. Pairs with the evening teas. */
const WIND_DOWN = {
  title: 'Wind-down · 5 min',
  sub: 'Your chill time — made restful, so you drop off easier',
  safety: 'This is YOUR time, not a chore — whenever you get it, after dinner or work, however late. Kept dim and offline, it doubles as what helps you fall asleep faster. Lovely with your chamomile & magnesium. 🫖🌙',
  items: [
    { name: 'Slow breaths', scheme: '× 10', hint: 'in through the nose 4 sec, out slow 6 sec — the long exhale is the magic' },
    { name: 'Shoulder & neck melt', scheme: '× 5 slow rolls', hint: 'roll the shoulders back and down, let the desk day slide off' },
    { name: 'Legs up the wall', scheme: '2 min', hint: 'lie down, legs resting up the wall, slow breaths — calms the whole system. Roll to your side and sit a moment before you get up' },
    { name: 'Calf stretch', scheme: '30 sec each leg', hint: 'hands on the wall, back heel down — legs feel settled for bed' },
    { name: 'Screens down, lights low', scheme: 'last stretch of the night', hint: 'phone face-down, dim the lights, cosy pillow check 🛏️' },
  ],
};
/* [INTERNAL] Morning daylight is the highest-leverage circadian lever and costs
   zero evening time — anchors the body clock, lifts daytime energy, and helps
   natural sleepiness arrive without touching the late me-time. Shown only in the
   morning window; a tick turns it into a small win. */
const MORNING_LIGHT = {
  title: 'Catch some light 🌤️',
  body: 'A few minutes by a window or a short step outside right now sets your body clock and lifts your energy for the whole day.',
  cta: 'Caught some light ☀️',
  done: 'Light caught ☀️ — lovely. Your body clock says thank you 💛',
};
// [INTERNAL] Post-dinner walk relocated to SLEEP_TIPS as a one-line practice
// on the Plan tab — no longer a daily proactive nudge, per user feedback.
const SLEEP_TIPS = {
  title: 'Sleep, gently 🌙',
  lines: [
    'Your evening wind-down time is <b>yours</b> — keep it. The win isn’t a stricter bedtime, it’s making that time the <b>restful</b> kind, so you fall asleep faster and wake up actually rested.',
    'Your steady midnight-to-7 rhythm already helps — a <b>consistent</b> sleep and wake time matters more for how you feel than the exact hours.',
    'Catch a little <b>daylight when you wake</b> — a few minutes by a window lifts your energy and gently anchors your body clock (this is the lever that really shifts the rhythm — no lost evening needed).',
    'An <b>after-dinner wander</b> — 10 easy minutes outside or around the house after your main meal — settles digestion and sets up calmer sleep. 🌙',
    'Keep the last stretch calm: <b>caffeine-free</b> (your spearmint & chamomile are perfect), lights low, screens down. On a free night, starting the wind-down a touch earlier is a lovely option — never a rule. 💛',
  ],
};

/* ---- Daily habit chips (spec §2) ----
   vacuum hidden on period days (belly compression can aggravate cramps). */
const TARGETS = [
  { icon: '🍳', label: 'Protein', detail: '110–120 g · ~25–30 g × 4 meals' },
  { icon: '🫐', label: 'Fibre', detail: '~25 g' },
  { icon: '💧', label: 'Water', detail: '2.5–3 L' },
  { icon: '👟', label: 'Steps', detail: '8,000–10,000' },
  { icon: '😴', label: 'Sleep', detail: '7–8 h · a calm wind-down helps' },
  { icon: '🌬️', label: 'Deep core breathing', detail: '3 × 10 slow breaths', skipOnPeriod: true },
  { icon: '🛏️', label: 'Pillow check', detail: 'A lower, flatter pillow — kinder to your neck 💤' },
];

/* ---- Daily care: supplements & pills (the doctor's plan) ----
   [INTERNAL] Timing is evidence-based for absorption + interactions:
   • Iron (bisglycinate) on an empty stomach with vitamin C; kept away from
     tea/coffee/dairy/calcium AND magnesium (chelated form is gentler, but
     spacing ≥2 h still helps). Iron is TEMPORARY — removable in Settings.
   • Vitamin D3 + Omega-3 are fat-soluble → same fatty meal.
   • Magnesium bisglycinate at night (sleep), hours after iron.
   • B12 is water-soluble → fine in the morning with the iron.
   • Evening tablet at ~5:45 pm — the doctor's timing.
   The app TRACKS the plan — it never prescribes doses. */
const CARE_SLOTS = [
  { key: 'morning', icon: '⏰', label: 'Wake up · empty tummy',
    tip: 'Iron soaks in best on an empty tummy with a splash of vitamin C (orange or lemon). Hold off tea, milk & yogurt for ~90 min after — a chai with breakfast is lovely once that window has passed.' },
  { key: 'meal', icon: '🍽️', label: 'With your biggest meal',
    tip: 'These two soak in best with a meal that has a little oil or ghee — eggs, fish, nuts, a proper curry. They buddy up nicely.' },
  { key: 'tablet', icon: '🕠', label: '5:45 pm · same time daily',
    tip: 'A daily 5:45 alarm makes this one automatic. 💛' },
  { key: 'evening', icon: '🌙', label: '~90 min before bed',
    tip: 'Taking it a little before you actually wind down lets it sink in for deeper sleep. Keep it hours after your morning iron.' },
  { key: 'sips', icon: '🫖', label: 'Cosy sips · your rituals',
    tip: 'Spearmint in the afternoon (a lovely one for cycle balance), chamomile in the evening to wind down. Keep them a little away from your morning iron and you’re golden.' },
];
// [INTERNAL] Teas are rituals, not meds — both are caffeine-free and
// afternoon/evening, so they don't clash with morning iron. Framed only as cosy rituals.
const SUPPLEMENTS = [
  { key: 'iron', slot: 'morning', emoji: '⚡', name: 'Iron + vitamin C', why: 'builds your iron back up — steadier energy, calmer legs, happier hair' },
  { key: 'b12', slot: 'morning', emoji: '🔆', name: 'Vitamin B12', why: 'energy & bright mornings' },
  { key: 'vitd', slot: 'meal', emoji: '☀️', name: 'Vitamin D3', why: 'energy, strong muscles & bones' },
  { key: 'omega3', slot: 'meal', emoji: '🐟', name: 'Omega-3', why: 'a happy heart and all-over glow' },
  { key: 'magnesium', slot: 'evening', emoji: '🌙', name: 'Magnesium', why: 'deeper, cosier sleep' },
  /* [INTERNAL] Evening tablet, taken ~5:45 pm (doctor's timing). On by default;
     switchable in Settings.
     • Sessions after the tablet get a steadier setup (afterEveningTablet()).
     • No timing clash with the other items or the teas. Magnesium doesn't promise
       "calmer legs": if legs get restless, that should reach the doctor. */
  { key: 'evetab', slot: 'tablet', emoji: '🤍', name: 'Evening tablet', why: 'your doctor’s plan for calmer head days' },
  { key: 'spearmint', slot: 'sips', emoji: '🫖', name: 'Spearmint tea', why: 'afternoon · lovely for cycle balance' },
  { key: 'chamomile', slot: 'sips', emoji: '🌼', name: 'Chamomile tea', why: 'evening · winds you down for sleep' },
];
const CARE_NOTE = 'Iron’s a “for now” fix — your doctor will recheck your levels in a couple of months, so check in before you restock. 💛';
// [time, what, supplement key] — a row shows only while that item is switched on
const CARE_ALARMS = [
  ['≈ 7:30 am', 'Wake-up pills — before your morning tea', ['iron', 'b12']],
  ['lunch / dinner', 'Vitamin D3 + Omega-3 — with a meal that has a little oil or ghee', ['vitd', 'omega3']],
  ['5:45 pm', 'Evening tablet — same time every day', 'evetab'],
  ['≈ 10:00 pm', 'Magnesium — winding down for bed', 'magnesium'],
];

/* ---- Cardio (heart & energy) ----
   [INTERNAL] More easy cardio + steps is the kindest, most sustainable support
   for heart health and everyday energy. Surfaced only as heart, mood,
   energy & stamina. */
const CARDIO_BONUS = {
  title: 'Bonus movement 💗',
  sub: 'Totally optional — a little extra love for your heart, mood & energy',
  note: 'Anything easy you enjoy: an outdoor walk, a dance in your room, the bike, or incline stairs. 15–25 min at a pace you could still chat through. Your heart (and your head) will thank you.',
};
/* [INTERNAL] Target set above the generic 150 min/wk: ~240 min/wk, roughly an
   extra 10–15 min/day. The 4 cardio finishers (~90 min) + daily steps already
   carry most of it. */
const HEART_CARDIO = {
  title: 'Cardio for a strong heart 💗',
  lines: [
    'Build toward about <b>4 hours of easy movement a week</b> (~240 min) — it sounds like a lot until you count it: your session finishers and everyday walking add up faster than you think.',
    'The simplest way there: <b>an extra 10–15 minutes of walking a day</b> — a stop earlier on the MRT, a lunchtime loop, an evening stroll.',
    'An <b>easy, chatty pace</b> beats going flat-out — it’s kinder on you and you’ll actually keep it up.',
    'A daily walk is the quiet hero: mood, energy and steps all in one. 🚶‍♀️',
    'Outdoors, pick the cooler, shadier ends of the day — water in hand, sunscreen on. ☀️💧',
  ],
};

// Check-in options
const MOODS = ['😣', '😕', '🙂', '😊', '🤩'];
const MOOD_LABELS = ['Rough', 'Meh', 'Okay', 'Good', 'Amazing'];
// a warm line back for each mood (Rough and Meh also open today's poem)
const MOOD_REPLY = [
  'Rough days count too, Jaan. Checking in was brave — there\'s a little poem for you just below. 🤍',
  'Meh is allowed. Go gentle — half-speed still counts. A poem is waiting just below 💗',
  'Okay is a lovely place to start. 🌸',
  'Love that for you. Let\'s make it a good one 💪',
  'Look at you shining ✨ Ride it — but still leave 2–3 in the tank 😉',
];
const SYMPTOMS = ['Cramps', 'Headache', 'Bloating', 'Low energy', 'Stressed', 'Energized', 'Slept well', 'Slept badly', 'Restless legs'];
// Symptoms that surface the "want today lighter?" offer.
// [INTERNAL] 'Restless legs' is log-only on purpose — movement helps; it's simply
// recorded for the doctor.
const ROUGH_SYMPTOMS = ['Cramps', 'Headache', 'Bloating', 'Low energy', 'Stressed', 'Slept badly'];

/* [INTERNAL] Council v4 (Nov 2026) — evening tablet at ~5:45 pm:
   • Sessions after the tablet: bike finisher (seated, no step-off wobble), no
     personal-best nudges, and lower-body days (RDL, split squats, heaviest hip
     thrust) are saved for daytime unless legs haven't come up in 5 days.
   • The softer "leave 3–4 in the tank" cue only covers the first settling-in
     weeks after the tablet starts — after that evenings go back to normal
     effort, so nobody is quietly demoted for good.
   • Headache patterns only learn from HEADACHE_PATTERN_SINCE onward. */
const EVENING_CARDIO = 'Bike · 12–15 min · steady, chatty pace';
/* [INTERNAL] Lunch express (Nov 2026): training happens in the weekday lunch hour when
   work allows, ~18 h after the tablet (its quietest window — good for lifting), but
   only ~40 min once changed. So weekday 11am–1pm sessions are served trimmed
   by default, with a one-tap switch to the full session: the main lifts + grip/carry work stay, the
   accessories and floor moves wait for full sessions, and the finisher is a short
   easy bike so nobody is drenched going back to the office. Names match DAYS. */
const EXPRESS = {
  1: ['Hip Thrust Machine', 'Romanian Deadlift', 'Seated Hamstring Curl', 'Hip Abduction Machine', 'Pallof Press'],
  2: ['Lat Pulldown', 'Seated Cable Row', 'Face Pull', 'Dumbbell Lateral Raise', 'Knee Tucks'],
  3: ['Hip Thrust Machine', 'Bulgarian Split Squat', 'Leg Press', 'Cable Kickback', 'Knee Tucks'],
  4: ['Machine Chest Press', 'Dumbbell Shoulder Press', 'Dumbbell Lateral Raise', 'Farmer\'s Carry', 'Dead Hang'],
};
const EXPRESS_CARDIO = 'Bike · 8 min · easy, chatty pace';
const TABLET_SETTLE_DAYS = 21;
const TABLET_SINCE_FALLBACK = '2026-11-23';
const LEG_DAY_GAP = 5;
const HEADACHE_PATTERN_SINCE = '2026-11-23';

/* ---- Headache diary (Nov 2026) ----
   [INTERNAL] A plain record for the doctor. Opens only when "Headache" is ticked;
   every field optional. Fields mirror a standard headache diary (strength,
   duration, location, character, associated features, triggers, meds + response).
   No trend verdicts in UI; summaries are plain counts "for your doctor". */
const HEADACHE_FORM = {
  sev: { label: 'How strong', opts: [['1', 'Mild · could carry on'], ['2', 'Medium · slowed me down'], ['3', 'Strong · had to stop']] },
  dur: { label: 'How long', opts: ['Under 1 h', '1–4 h', '4–12 h', 'Most of the day', 'Still going'] },
  with: { label: 'Along with it', multi: true, opts: ['Nausea', 'Vomited', 'Shaky / trembling', 'Dizzy', 'Light hurt', 'Noise hurt', 'Zigzags or spots in vision', 'Tingling or numbness', 'Stiff neck', 'Worse when moving'] },
  meds: { label: 'Took something', multi: true, opts: ['Nothing', 'Paracetamol', 'Ibuprofen', 'Something else'] },
  helped: { label: 'Did it help?', opts: ['Yes', 'A bit', 'Not really'] },
  start: { label: 'When it started', opts: ['Woke up with it', 'Morning', 'Afternoon', 'Evening', 'Night'] },
  where: { label: 'Where', multi: true, opts: ['One side', 'Both sides', 'Forehead', 'Behind the eyes', 'Back of head / neck'] },
  feel: { label: 'Felt like', multi: true, opts: ['Throbbing', 'Tight / pressing', 'Stabbing'] },
  trig: { label: 'Might have set it off', multi: true, opts: ['Short sleep', 'Skipped a meal', 'Low on water', 'Long screen day', 'Stress', 'Heat / sun', 'Tablet late or missed', 'After training'] },
};
const HEADACHE_MAIN = ['sev', 'dur', 'with', 'meds'];
const HEADACHE_MORE = ['start', 'where', 'feel', 'trig'];
const HEADACHE_SEV = { 1: 'Mild', 2: 'Medium', 3: 'Strong' };
// [INTERNAL] Only these two prompt one calm "call your doctor if it's new" line —
// sudden new numbness or a stiff neck can need same-day care. No warning lists.
const HEADACHE_CHECK_IN = ['Tingling or numbness', 'Stiff neck'];

// Training split (what the month is made of)
const SPLIT = [
  ['Glutes & lower body', 40],
  ['Back, chest & shoulders', 30],
  ['Core & posture', 15],
  ['Cardio & recovery', 15],
];

/* ---- Progression & evolution (spec §3 & §9) ---- */
const PROGRESSION_RULE = 'When all sets feel comfortable at the top of the rep range → next time add 1–2 reps OR 2.5 kg. One or the other, never both.';
const RIR_HINT = 'Leave 2–3 in the tank 💪 — finish every set knowing you had a couple more.';
// [INTERNAL] Shown in the gentle windows (see gentleMode) — the app eases effort
// and doesn't push PRs. The UI never says why; it just reads as "steady, comfy reps".
const RIR_HINT_GENTLE = 'Leave 3–4 in the tank 💛 — smooth, comfy reps win. No need to chase heavy today.';

// Unified names so history/PBs track across days (old logs are aliased on read)
const ALIASES = {
  'Hip Thrust': 'Hip Thrust Machine',
  'Lateral Raise': 'Dumbbell Lateral Raise',
  'Shoulder Press': 'Shoulder Press Machine',
  'Seated Row': 'Seated Cable Row',
  'Bicep Curl': 'Dumbbell Curl',
  'Hamstring Curl': 'Seated Hamstring Curl',
  'Hip Abduction': 'Hip Abduction Machine',
};

const KEY_LIFTS = ['Hip Thrust Machine', 'Romanian Deadlift', 'Lat Pulldown', 'Dumbbell Lateral Raise', 'Bulgarian Split Squat', 'Seated Cable Row', 'Leg Press'];

// Long-term strength milestones (spec §9) — progress measured against YOUR OWN numbers only
const MILESTONES = [
  { name: 'Hip Thrust Machine', target: 60, reps: 10, label: '60 kg club', story: '60 kg × 10 — a serious lift. Unlocks pause reps & single-leg variations.' },
  { name: 'Hip Thrust Machine', target: 80, reps: 8, label: '80 kg club', story: 'The big one. Strong is an understatement.' },
  { name: 'Lat Pulldown', target: 40, reps: 10, label: 'Pull-up path', story: '40 kg × 10 — the door to your first full pull-up opens here.' },
  { name: 'Romanian Deadlift', target: 45, reps: 10, label: 'Hinge queen', story: '45 kg × 10 — barbell RDLs become an option.' },
  { name: 'Bulgarian Split Squat', target: 8, reps: 8, label: 'Steady & strong', story: '8 kg dumbbells each hand — front-foot-elevated version unlocks.' },
];

// Core milestones — best single set, in reps or seconds
const CORE_MILESTONES = [
  { name: 'Knee Tucks', target: 15, unit: 'reps', label: 'Core in control', story: '15 slow knee tucks — hanging knee raises are ready when you are.' },
  { name: 'Front Plank', target: 45, unit: 'sec', label: 'Steady as a rock', story: '45 seconds, still and strong. That takes real focus.' },
  { name: 'Hanging Knee Raise', target: 10, unit: 'reps', label: 'Hanging strong', story: '10 hanging knee raises — grip, core and nerve, all at once.' },
];

/* ---- Nutrition (spec §2 — South Indian + halal + SG) ----
   [INTERNAL] coaching rationale stays out of UI. */
const NUTRITION = {
  calories: {
    title: 'Eat like you train',
    lines: [
      'Enough food to lift strong, every day — <b>never less</b>. Hungry tomorrow means a weaker session tomorrow.',
      'This isn\'t a diet. It\'s giving your muscles what they\'ve earned.',
      'The honest measure is in here: your lifts rising and your energy steady. 💛',
      'Don\'t lift on empty — a small bite 60–90 min before (yogurt + banana, toast + eggs) makes sessions feel better.',
      'Lunch-hour session? A mid-morning bite (banana, yogurt, a boiled egg) and a glass of water, then your proper lunch straight after.',
    ],
  },
  principles: {
    title: 'Plate rules of thumb',
    lines: [
      '<b>Protein first</b> — start the plate with chicken, fish, eggs, paneer, or dal + curd together.',
      '<b>Half the plate veg</b> — poriyal, sambar veg, salad, greens. Protein + fibre keeps energy smooth all day.',
      '<b>Your usual rice portion, every time</b> — rice stays, just with company. On training days, have it around your session.',
      '<b>Regular meals, no skipping</b> — steady fuel is kinder to your head and your lifts.',
      '<b>Sweet drinks are treats</b> 🍹 — teh, sirap and sodas for the fun moments, water for the rest.',
      'During and just after period week, favour iron-rich plates: chicken thigh, red meat sometimes, spinach with a squeeze of lemon. 🍋',
    ],
  },
  meals: {
    title: 'Meal ideas that taste like home',
    lines: [
      'Idli or dosa + eggs or chicken on the side',
      'Dal / sambar / rasam + rice + curd + a protein',
      'Chicken or fish curry + veg + steady rice portion',
      'Greek yogurt or curd bowls, paneer anything',
      'Whey shake on the rushed days — it counts',
    ],
  },
  heart: {
    title: 'Heart-loving plates 🫶',
    lines: [
      'Soluble fibre is the quiet hero: <b>oats, barley, dal, chickpeas, beans, apples, pears, citrus</b> — a little at most meals.',
      'Cook more often with <b>olive oil</b>, and reach for <b>nuts, avocado and oily fish</b> (salmon, sardines) — keep ghee, butter and cream for the special plates.',
      'Lean on plant proteins a few times a week — <b>lentils, chickpeas, tofu, tempeh</b> — alongside fish and skinless chicken.',
      'A daily bowl of oats or a dal-and-veg plate does more for your heart than any single “superfood”. 🥣',
    ],
  },
};

// Expected timeline (motivation screens — process-framed)
const TIMELINE = [
  ['Months 1–2', 'Standing taller, feeling stronger, habits clicking'],
  ['Months 3–4', 'Weights climbing, stairs feel easy'],
  ['Months 5–6', 'Pulling stronger, carrying more, core waking up'],
  ['Months 8–12', 'Strength that feels like yours for good'],
];

// His note — shown on the Plan tab 💌
const LOVE_NOTE = 'Hi jaan, workout well, have fun stay safe. I love you';

const COACH_NOTES = "This is athletic, functional strength — built around your month, your energy, and your real life. Two sessions in a busy week is a win, not a compromise.\n\nFive things matter most over the first year: hip thrust progression, Romanian deadlift progression, lat pulldown progression, lateral raise progression, and daily walking. Progress those, and everything else follows.";
