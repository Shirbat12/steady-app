-- Starter exercise library. The coach may only program exercises that exist here.
-- Extend freely; keep exactly three short cues per exercise.

insert into public.exercises (id, name, pattern, muscle_groups, equipment, level, increment_kg, cues, is_timed) values
('warmup_flow',        'Warm-up flow',            'mobility', '{full_body}',              '{}',                 'beginner',     0,   '{Breathe slowly,Move through full range,Stay easy}', true),
('goblet_squat',       'Goblet squat',            'squat',    '{quads,glutes}',           '{dumbbell}',         'beginner',     2,   '{Elbows inside knees,Chest tall,Sit between heels}', false),
('back_squat',         'Barbell back squat',      'squat',    '{quads,glutes}',           '{barbell,rack}',     'intermediate', 2.5, '{Brace before descending,Knees track toes,Drive the floor away}', false),
('split_squat',        'Bulgarian split squat',   'lunge',    '{quads,glutes}',           '{dumbbell,bench}',   'beginner',     2,   '{Front shin stays upright,Tall chest,3 s down}', false),
('reverse_lunge',      'Reverse lunge',           'lunge',    '{quads,glutes}',           '{}',                 'beginner',     2,   '{Step back long,Front knee steady,Push through front heel}', false),
('rdl_db',             'Romanian deadlift (DB)',  'hinge',    '{hamstrings,glutes}',      '{dumbbell}',         'beginner',     2,   '{Soft knees,Push hips back,Dumbbells close to legs}', false),
('deadlift',           'Barbell deadlift',        'hinge',    '{hamstrings,glutes,back}', '{barbell}',          'intermediate', 2.5, '{Bar over midfoot,Lats tight,Stand up tall}', false),
('hip_thrust',         'Hip thrust',              'hinge',    '{glutes}',                 '{barbell,bench}',    'beginner',     2.5, '{Chin tucked,Ribs down,Squeeze at the top}', false),
('db_bench',           'Dumbbell bench press',    'push',     '{chest,triceps,shoulders}','{dumbbell,bench}',   'beginner',     2,   '{Shoulder blades back,Wrists stacked,Lower with control}', false),
('pushup',             'Push-up',                 'push',     '{chest,triceps,shoulders}','{}',                 'beginner',     0,   '{Body in one line,Elbows at 45 degrees,Chest to fist height}', false),
('db_shoulder_press',  'Seated DB shoulder press','push',     '{shoulders,triceps}',      '{dumbbell,bench}',   'beginner',     2,   '{Ribs down,Press slightly back,Full lockout}', false),
('one_arm_row',        'One-arm dumbbell row',    'pull',     '{back,biceps}',            '{dumbbell,bench}',   'beginner',     2,   '{Flat back,Pull to hip,Pause at the top}', false),
('lat_pulldown',       'Lat pulldown',            'pull',     '{back,biceps}',            '{cable}',            'beginner',     2.5, '{Chest up,Elbows to ribs,Slow return}', false),
('band_pull_apart',    'Band pull-apart',         'pull',     '{upper_back,shoulders}',   '{band}',             'beginner',     0,   '{Arms straight,Squeeze shoulder blades,Control back}', false),
('farmer_carry',       'Farmer carry',            'carry',    '{grip,core,traps}',        '{dumbbell}',         'beginner',     2,   '{Tall posture,Short quick steps,Shoulders down}', true),
('plank',              'Plank',                   'core',     '{core}',                   '{}',                 'beginner',     0,   '{Squeeze glutes,Ribs down,Breathe steadily}', true),
('side_plank',         'Side plank',              'core',     '{core,obliques}',          '{}',                 'beginner',     0,   '{Hips high,Stack shoulders,Head neutral}', true),
('dead_bug',           'Dead bug',                'core',     '{core}',                   '{}',                 'beginner',     0,   '{Low back down,Move slowly,Exhale as you reach}', false),
('bike_intervals',     'Bike intervals',          'cardio',   '{conditioning}',           '{bike}',             'beginner',     0,   '{Hard but controlled,Easy spin between,Stop if dizzy}', true),
('incline_walk',       'Incline walk',            'cardio',   '{conditioning}',           '{treadmill}',        'beginner',     0,   '{Hands off the rails,Steady pace,Nose breathing}', true)
on conflict (id) do nothing;
