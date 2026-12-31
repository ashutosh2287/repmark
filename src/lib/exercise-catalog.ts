// Original catalog of standard exercise names. References: ACE Exercise Library,
// ACE's Benefits of Unilateral Training, and Muscle & Strength exercise guides.
import type { WorkoutExercise } from "./workout-log";

type ExerciseMode = WorkoutExercise["mode"];
type CatalogEntry = { name: string; mode: ExerciseMode; category: ExerciseCategory; perSide: boolean };

export const exerciseCategories = ["Neck", "Chest", "Back", "Shoulders", "Biceps", "Triceps", "Forearms", "Legs", "Glutes", "Core", "Full body", "Cardio"] as const;
export type ExerciseCategory = typeof exerciseCategories[number];
type ExerciseGroup = { category: ExerciseCategory; mode: ExerciseMode; names: string[]; perSide?: boolean };

const groups: ExerciseGroup[] = [
  {category:"Neck",mode:"weighted",names:["Neck curl","Neck extension"]},
  {category:"Chest",mode:"weighted",names:["Bench press","Incline barbell bench press","Decline barbell bench press","Close-grip bench press","Dumbbell bench press","Incline dumbbell press","Decline dumbbell press","Dumbbell floor press","Dumbbell fly","Incline dumbbell fly","Cable chest fly","Low-to-high cable fly","High-to-low cable fly","Pec deck fly","Machine chest press","Incline machine chest press","Smith machine bench press","Smith machine incline press","Weighted push-up","Weighted dip"]},
  {category:"Chest",mode:"weighted",perSide:true,names:["Single-arm dumbbell bench press","Single-arm dumbbell incline press","Single-arm dumbbell floor press","Single-arm cable chest press","Single-arm cable chest fly","Single-arm machine chest press"]},
  {category:"Chest",mode:"bodyweight",names:["Push-up","Incline push-up","Decline push-up","Knee push-up","Diamond push-up","Wide-grip push-up","Dip","Chest dip"]},
  {category:"Chest",mode:"bodyweight",perSide:true,names:["Single-arm push-up","Archer push-up"]},
  {category:"Back",mode:"weighted",names:["Deadlift","Sumo deadlift","Trap bar deadlift","Dumbbell row","Barbell bent-over row","Pendlay row","T-bar row","Chest-supported T-bar row","Chest-supported dumbbell row","Seated cable row","Wide-grip cable row","Close-grip cable row","Machine row","Lat pulldown","Close-grip lat pulldown","Wide-grip lat pulldown","Reverse-grip lat pulldown","Straight-arm pulldown","Dumbbell pullover","Cable pullover","Weighted pull-up","Weighted chin-up","Barbell shrug","Dumbbell shrug","Weighted inverted row","Seated Good Morning"]},
  {category:"Back",mode:"weighted",perSide:true,names:["Single-arm dumbbell row","Single-arm cable row","Single-arm machine row","Single-arm lat pulldown","Single-arm straight-arm pulldown","Meadows row","Single-arm landmine row"]},
  {category:"Back",mode:"bodyweight",names:["Pull-up","Chin-up","Neutral-grip pull-up","Wide-grip pull-up","Inverted row","Scapular pull-up","Negative pull-up"]},
  {category:"Back",mode:"bodyweight",perSide:true,names:["Archer pull-up","Single-arm inverted row"]},
  {category:"Shoulders",mode:"weighted",names:["Overhead press","Standing barbell shoulder press","Seated barbell shoulder press","Dumbbell shoulder press","Seated dumbbell shoulder press","Arnold press","Machine shoulder press","Smith machine shoulder press","Push press","Dumbbell lateral raise","Cable lateral raise","Machine lateral raise","Dumbbell front raise","Barbell front raise","Dumbbell reverse fly","Reverse pec deck","Cable reverse fly","Face pull","Barbell upright row"]},
  {category:"Shoulders",mode:"weighted",perSide:true,names:["Single-arm dumbbell shoulder press","Single-arm Arnold press","Single-arm cable shoulder press","Single-arm landmine press","Single-arm cable lateral raise","Single-arm dumbbell lateral raise","Single-arm dumbbell front raise","Single-arm cable rear delt fly"]},
  {category:"Shoulders",mode:"bodyweight",names:["Pike push-up","Handstand push-up","Wall slide"]},
  {category:"Biceps",mode:"weighted",names:["Biceps curl","Barbell biceps curl","EZ-bar biceps curl","Two-arm dumbbell biceps curl","Seated dumbbell curl","Incline dumbbell curl","Two-arm hammer curl","Cable biceps curl","EZ-bar cable curl","Reverse Cable Curl","Straight Bar Cable Reverse Curl","E-Z Bar Cable Reverse Curl","Reverse barbell curl","Reverse EZ-bar curl","Zottman curl","EZ-bar preacher curl","Barbell preacher curl","Two-arm dumbbell preacher curl","Machine preacher curl","Two-arm cable preacher curl","Spider curl","Drag curl"]},
  {category:"Biceps",mode:"weighted",perSide:true,names:["Single-arm dumbbell biceps curl","Alternating dumbbell curl","Single-arm incline dumbbell curl","Single-arm hammer curl","Cross-body hammer curl","Concentration curl","Single-arm dumbbell preacher curl","Single-arm cable preacher curl","Single-arm machine preacher curl","Single-arm cable curl","Bayesian cable curl","Single-arm spider curl","Single-arm reverse cable curl","Single-arm Zottman curl"]},
  {category:"Triceps",mode:"weighted",names:["Cable triceps pushdown","Rope triceps pushdown","Straight-bar triceps pushdown","Reverse-grip triceps pushdown","EZ-bar skull crusher","Dumbbell skull crusher","Lying barbell triceps extension","Overhead dumbbell triceps extension","Overhead cable triceps extension","Machine triceps extension","Weighted triceps dip"]},
  {category:"Triceps",mode:"weighted",perSide:true,names:["Single-arm cable triceps pushdown","Single-arm reverse-grip pushdown","Single-arm overhead cable triceps extension","Single-arm overhead dumbbell triceps extension","Single-arm dumbbell triceps kickback","Single-arm cable triceps kickback","Single-arm dumbbell skull crusher"]},
  {category:"Triceps",mode:"bodyweight",names:["Bench dip","Triceps dip","Close-grip push-up","Bodyweight triceps extension"]},
  {category:"Forearms",mode:"weighted",names:["Barbell wrist curl","Reverse barbell wrist curl","Dumbbell wrist curl","Reverse dumbbell wrist curl","Wrist roller"]},
  {category:"Forearms",mode:"weighted",perSide:true,names:["Single-arm dumbbell wrist curl","Single-arm reverse wrist curl","Dumbbell wrist pronation","Dumbbell wrist supination"]},
  {category:"Forearms",mode:"timed",names:["Dead hang"]},
  {category:"Forearms",mode:"timed",perSide:true,names:["Single-arm dead hang"]},
  {category:"Forearms",mode:"weighted_timed",names:["Plate pinch","Farmer's carry hold"]},
  {category:"Forearms",mode:"weighted_timed",perSide:true,names:["Single-arm grip hold"]},
  {category:"Legs",mode:"weighted",names:["Squat","Front squat","Back squat","Goblet squat","Hack squat","Smith machine squat","Leg press","45-degree leg press","Belt squat","Leg extension","Seated leg curl","Lying leg curl","Standing leg curl","Romanian deadlift","Dumbbell Romanian deadlift","Stiff-leg deadlift","Good morning","Standing calf raise","Seated calf raise","Leg press calf raise"]},
  {category:"Legs",mode:"weighted",perSide:true,names:["Single-leg leg press","Single-leg leg extension","Single-leg seated leg curl","Single-leg lying leg curl","Single-leg Romanian deadlift","Weighted Bulgarian split squat","Dumbbell split squat","Dumbbell reverse lunge","Dumbbell forward lunge","Dumbbell lateral lunge","Dumbbell walking lunge","Weighted step-up","Single-leg weighted calf raise"]},
  {category:"Legs",mode:"bodyweight",names:["Bodyweight squat","Jump squat","Nordic hamstring curl","Bodyweight calf raise","Reverse Nordic curl"]},
  {category:"Legs",mode:"bodyweight",perSide:true,names:["Bodyweight lunge","Bodyweight reverse lunge","Bodyweight lateral lunge","Bodyweight Bulgarian split squat","Bodyweight step-up","Single-leg squat","Pistol squat","Single-leg bodyweight calf raise"]},
  {category:"Legs",mode:"timed",names:["Wall sit"]},
  {category:"Glutes",mode:"weighted",names:["Barbell hip thrust","Dumbbell hip thrust","Machine hip thrust","Weighted glute bridge","Cable pull-through","Hip abduction machine","Hip adduction machine"]},
  {category:"Glutes",mode:"weighted",perSide:true,names:["Single-leg weighted hip thrust","Single-leg weighted glute bridge","Single-leg cable kickback","Single-leg cable hip abduction","Single-leg cable hip adduction"]},
  {category:"Glutes",mode:"bodyweight",names:["Glute bridge","Frog pump"]},
  {category:"Glutes",mode:"bodyweight",perSide:true,names:["Single-leg glute bridge","Single-leg hip thrust","Donkey kick","Fire hydrant","Clamshell","Side-lying leg raise"]},
  {category:"Core",mode:"bodyweight",names:["Crunch","Sit-up","Reverse crunch","Leg raise","Hanging leg raise","Hanging knee raise","Captain's chair knee raise","Mountain climber","Flutter kick","V-up","Toe touch","Ab wheel rollout","Bicycle crunch","Russian twist"]},
  {category:"Core",mode:"bodyweight",perSide:true,names:["Bird dog","Dead bug","Side crunch","Side plank hip dip"]},
  {category:"Core",mode:"weighted",names:["Cable crunch","Weighted crunch","Weighted sit-up","Weighted Russian twist","Machine abdominal crunch","Weighted hanging knee raise"]},
  {category:"Core",mode:"weighted",perSide:true,names:["Single-arm cable wood chop","Cable Pallof press","Dumbbell side bend","Single-arm cable rotation"]},
  {category:"Core",mode:"timed",names:["Plank","High plank","Hollow body hold","L-sit","Superman hold"]},
  {category:"Core",mode:"timed",perSide:true,names:["Side plank","Single-leg plank","Side plank hold with leg lift"]},
  {category:"Full body",mode:"weighted",names:["Kettlebell swing","Dumbbell thruster","Barbell thruster","Power clean","Hang clean","Clean and press","Barbell snatch"]},
  {category:"Full body",mode:"weighted",perSide:true,names:["Single-arm kettlebell swing","Single-arm kettlebell clean","Single-arm dumbbell snatch","Single-arm dumbbell clean and press","Turkish get-up"]},
  {category:"Full body",mode:"bodyweight",names:["Burpee","Jumping jack","Box jump","Broad jump","Bear crawl repetitions"]},
  {category:"Full body",mode:"timed",names:["Bear crawl","Battle ropes"]},
  {category:"Full body",mode:"weighted_timed",names:["Farmer's carry","Sled push","Sled pull"]},
  {category:"Full body",mode:"weighted_timed",perSide:true,names:["Suitcase carry","Single-arm overhead carry"]},
  {category:"Cardio",mode:"timed",names:["Running","Cycling","Jump rope","Walking","Treadmill walking","Treadmill running","Incline treadmill walking","Outdoor running","Stationary bike","Air bike","Elliptical","Rowing machine","Stair climber","Swimming","Ski erg"]},
];

export const exerciseCatalog: CatalogEntry[] = groups.flatMap(({category, mode, names, perSide = false}) =>
  names.map(name => ({name, mode, category, perSide})),
).sort((a,b) => a.name.localeCompare(b.name));

export function exerciseNameKey(name: string) {
  return name.toLowerCase().replace(/neck curt/g, "neck curl").replace(/[^a-z0-9]/g, "").replace(/s$/, "");
}

function searchName(text: string) {
  return text.toLowerCase().replace(/neck curt/g, "neck curl").replace(/calf raises/g, "calf raise").replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/\be z\b/g, "ez").replace(/\b(?:one|1) arm\b/g, "single arm").replace(/\b(?:double|2) arm\b/g, "two arm")
    .replace(/\b(push|pull|chin)ups?\b/g, "$1 up").replace(/\bpull ?downs?\b/g, "pull down")
    .replace(/\b(ups|dips|rows|curls|presses)\b/g, word => word === "presses" ? "press" : word.slice(0, -1));
}

export function exerciseSearchRank(name: string, query: string) {
  const target = searchName(name);
  const search = searchName(query);
  if (!search) return 0;
  if (target === search) return 100;
  if (target.startsWith(search)) return 80;
  if (` ${target}`.includes(` ${search}`)) return 60;
  if (search.split(" ").every(word => target.split(" ").some(part => part.startsWith(word)))) return 40;
  return -1;
}
