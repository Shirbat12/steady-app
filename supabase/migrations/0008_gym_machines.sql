-- 0008: beginner-friendly machine exercises for the automatic gym builder (owner decision
-- 2026-12-14: pick upper or lower body, Steady builds the workout; full gym; ~45 min).
-- Three short cues each, like the rest of the library.

insert into public.exercises (id, name, pattern, muscle_groups, equipment, level, increment_kg, cues, is_timed) values
('leg_press',              'Leg press',              'squat', '{quads,glutes}',            '{machine}', 'beginner', 5,   '{Feet hip-width on the plate,Lower until knees reach 90 degrees,Do not lock your knees}', false),
('leg_curl',               'Seated leg curl',        'hinge', '{hamstrings}',              '{machine}', 'beginner', 2.5, '{Knees line up with the pivot,Curl all the way,Slow on the way back}', false),
('leg_extension',          'Leg extension',          'squat', '{quads}',                   '{machine}', 'beginner', 2.5, '{Knees line up with the pivot,Pause at the top,Slow on the way down}', false),
('chest_press_machine',    'Machine chest press',    'push',  '{chest,triceps,shoulders}', '{machine}', 'beginner', 2.5, '{Handles at chest height,Shoulder blades back,Press without locking elbows}', false),
('machine_shoulder_press', 'Machine shoulder press', 'push',  '{shoulders,triceps}',       '{machine}', 'beginner', 2.5, '{Handles at shoulder height,Back against the pad,Press up smoothly}', false),
('seated_cable_row',       'Seated cable row',       'pull',  '{back,biceps}',             '{cable}',   'beginner', 2.5, '{Sit tall,Pull to your belly,Squeeze shoulder blades}', false),
('face_pull',              'Cable face pull',        'pull',  '{upper_back,shoulders}',    '{cable}',   'beginner', 2.5, '{Rope at face height,Pull toward your eyes,Elbows high}', false)
on conflict (id) do nothing;
