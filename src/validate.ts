import type { PlanRules } from "./config.ts";
import { addDays, weekday } from "./dates.ts";
import type { Activity } from "./intervals.ts";
import {
  EASY_ZONES,
  HARD_ZONE,
  isHardActivity,
  type Plan,
  type Workout,
  workoutSteps,
  workoutTotals,
} from "./plan.ts";
import { sportOf } from "./summary.ts";

const MIN_RUNS_FOR_LONG_RUN_SHARE = 3;
// Lets an athlete with little or no recent history start from something.
const FLOOR_WEEK_LOAD = 100;
const FLOOR_RUN_MINUTES = 60;
// Weekly equivalent of the 42-day time constant behind CTL.
const CHRONIC_WEEKLY_ALPHA = 1 - Math.exp(-7 / 42);

export type WeekTotals = {
  minutes: number;
  easyMinutes: number;
  load: number;
  runMinutes: number;
  longestRunMinutes: number;
  runs: number;
  hardWorkouts: number;
};

export type PlanContext = {
  rules: PlanRules;
  today: string;
  // What the athlete already did in the plan week, today included.
  done: WeekTotals;
  sportsDoneToday: string[];
  // Days of the plan week, today included, that already have an activity.
  activeDaysDone: string[];
  easyLoadPerHour: Record<Workout["sport"], number>;
  ctl: number;
  runMinutesByWeek: number[];
  runPaceZonesSet: boolean;
  // Weeks with a saved plan right before the plan week, oldest first.
  previousWeeks: { deload: boolean; load: number; runMinutes: number }[];
  timeOff: { category: string; start: string; end: string }[];
};

// A week that stayed within a deload's share of fitness, such as a first week
// back after illness, rested the athlete whatever its plan said.
function loadingStreak(ctx: PlanContext, weeks = ctx.previousWeeks) {
  const isLoading = (w: PlanContext["previousWeeks"][number]) =>
    !w.deload && w.load > ctx.ctl * 7 * ctx.rules.deloadLoadRatio;
  return weeks.slice(weeks.findLastIndex((w) => !isLoading(w)) + 1);
}

// What the athlete's own easy sessions cost per hour, per sport.
export function easyLoadPerHour(
  activities: Activity[],
): PlanContext["easyLoadPerHour"] {
  const rate = (sport: Workout["sport"]) => {
    const easy = activities.filter((a) =>
      sportOf(a.type) === sport && !isHardActivity(a)
    );
    const hours = easy.reduce((x, a) => x + (a.moving_time || 0), 0) / 3600;
    const load = easy.reduce((x, a) => x + (a.icu_training_load || 0), 0);
    return hours ? Math.round(load / hours) : 0;
  };
  return { run: rate("run"), ride: rate("ride") };
}

export function planLimits(ctx: PlanContext, deload: boolean) {
  const runChronic = ctx.runMinutesByWeek.reduce(
    (chronic, week) => chronic + (week - chronic) * CHRONIC_WEEKLY_ALPHA,
    ctx.runMinutesByWeek[0] || 0,
  );
  const streak = loadingStreak(ctx).slice(-ctx.rules.loadingWeeksBeforeDeload);
  const mean = (pick: (w: typeof streak[number]) => number) =>
    streak.reduce((a, w) => a + pick(w), 0) / streak.length;
  // A deload eases off the weeks it follows. Fitness lags them, and after a
  // break it is too low to measure a deload against.
  const [load, runMinutes, ratio] = deload && streak.length
    ? [
      mean((w) => w.load),
      mean((w) => w.runMinutes),
      ctx.rules.deloadLoadRatio,
    ]
    : [
      ctx.ctl * 7,
      runChronic,
      deload ? ctx.rules.deloadLoadRatio : ctx.rules.maxLoadRatio,
    ];
  // A planned deload pulls the run history down. The week after it may still
  // return to the last loading week before it.
  const beforeDeload = !deload && ctx.previousWeeks.at(-1)?.deload
    ? loadingStreak(ctx, ctx.previousWeeks.slice(0, -1)).at(-1)
    : undefined;
  return {
    maxLoad: Math.round(Math.max(load * ratio, FLOOR_WEEK_LOAD)),
    maxRunMinutes: Math.round(
      Math.max(
        runMinutes * ratio,
        beforeDeload?.runMinutes || 0,
        FLOOR_RUN_MINUTES,
      ),
    ),
    maxMinutes: ctx.rules.maxWeeklyHours * 60,
  };
}

export function completedTotals(activities: Activity[]): WeekTotals {
  const totals: WeekTotals = {
    minutes: 0,
    easyMinutes: 0,
    load: 0,
    runMinutes: 0,
    longestRunMinutes: 0,
    runs: 0,
    hardWorkouts: 0,
  };
  for (const a of activities) {
    const minutes = (a.moving_time || 0) / 60;
    const zoneSecs = a.icu_hr_zone_times || [];
    const secsIn = (zones: number[]) => zones.reduce((x, y) => x + y, 0);
    totals.minutes += minutes;
    totals.easyMinutes += Math.min(
      minutes,
      secsIn(zoneSecs.slice(0, EASY_ZONES)) / 60,
    );
    totals.load += a.icu_training_load || 0;
    if (isHardActivity(a)) {
      totals.hardWorkouts += 1;
    }
    if (sportOf(a.type) === "run") {
      totals.runs += 1;
      totals.runMinutes += minutes;
      totals.longestRunMinutes = Math.max(totals.longestRunMinutes, minutes);
    }
  }
  return totals;
}

// Past days count as done and later days as planned. Today's workout counts
// as planned until an activity in that sport shows up.
function isAhead(w: Plan["workouts"][number], ctx: PlanContext): boolean {
  return w.date > ctx.today ||
    (w.date === ctx.today && !ctx.sportsDoneToday.includes(w.sport));
}

function isHard(w: Plan["workouts"][number], rules: PlanRules): boolean {
  return workoutTotals(w).hardMinutes >= rules.hardWorkoutFromMinutes;
}

export function planTotals(plan: Plan, ctx: PlanContext): WeekTotals {
  const { done } = ctx;
  const ahead = plan.workouts.filter((w) => isAhead(w, ctx));
  const totals = ahead.map((w) =>
    workoutTotals(w, ctx.easyLoadPerHour[w.sport])
  );
  const sum = (pick: (t: typeof totals[number]) => number) =>
    totals.reduce((a, t) => a + pick(t), 0);
  const runs = totals.filter((_, i) => ahead[i].sport === "run");
  return {
    minutes: Math.round(done.minutes + sum((t) => t.minutes)),
    easyMinutes: Math.round(done.easyMinutes + sum((t) => t.easyMinutes)),
    load: Math.round(done.load + sum((t) => t.load)),
    runMinutes: Math.round(
      done.runMinutes + runs.reduce((a, t) => a + t.minutes, 0),
    ),
    longestRunMinutes: Math.round(
      Math.max(done.longestRunMinutes, ...runs.map((t) => t.minutes)),
    ),
    runs: done.runs + runs.length,
    hardWorkouts: done.hardWorkouts +
      ahead.filter((w) => isHard(w, ctx.rules)).length,
  };
}

export function validatePlan(plan: Plan, ctx: PlanContext): string[] {
  const { rules } = ctx;
  const violations: string[] = [];
  const totals = planTotals(plan, ctx);
  const limits = planLimits(ctx, plan.deload);

  for (const w of plan.workouts) {
    if (w.date < plan.week || w.date > addDays(plan.week, 6)) {
      violations.push(`${w.date} "${w.name}" is outside the plan week`);
    }
    const off = ctx.timeOff.find((o) => w.date >= o.start && w.date <= o.end);
    if (off) {
      violations.push(
        `${w.date} "${w.name}" falls on ${off.category} time off in the calendar`,
      );
    }
    const maxZone = rules.maxZoneBySport?.[w.sport];
    const topZone = Math.max(...workoutSteps(w).map((s) => s.zone));
    if (maxZone && isAhead(w, ctx) && topZone > maxZone) {
      violations.push(
        `${w.date} "${w.name}": Z${topZone} is above the Z${maxZone} cap for ${w.sport} workouts`,
      );
    }
    if (workoutSteps(w).some((s) => s.by === "pace" && s.terrain)) {
      violations.push(
        `${w.date} "${w.name}": pace targets do not work on a slope, use feel or hr`,
      );
    }
    const hrRecovery = w.steps.some((b) =>
      "repeat" in b && b.steps.some((s) => s.zone >= HARD_ZONE) &&
      b.steps.some((s) => s.zone <= EASY_ZONES && s.by === "hr")
    );
    if (hrRecovery && isAhead(w, ctx)) {
      violations.push(
        `${w.date} "${w.name}": recoveries between hard efforts are by feel, heart rate does not drop in time`,
      );
    }
    if (
      rules.strengthDays?.includes(weekday(w.date)) && isAhead(w, ctx) &&
      isHard(w, rules)
    ) {
      violations.push(
        `${w.date} "${w.name}": hard workout on a strength day`,
      );
    }
    const paced = workoutSteps(w).some((s) => s.by === "pace");
    if (paced && w.sport !== "run") {
      violations.push(`${w.date} "${w.name}": pace targets are for runs only`);
    } else if (paced && !ctx.runPaceZonesSet) {
      violations.push(
        `${w.date} "${w.name}": pace targets need a run threshold pace set in intervals.icu`,
      );
    }
  }
  if (totals.minutes > limits.maxMinutes) {
    violations.push(
      `total ${totals.minutes} min exceeds the athlete's cap of ${limits.maxMinutes} min`,
    );
  }
  if (totals.load > limits.maxLoad) {
    violations.push(
      `estimated load ${totals.load} exceeds ${limits.maxLoad} allowed at CTL ${
        Math.round(ctx.ctl)
      }`,
    );
  }
  if (totals.runMinutes > limits.maxRunMinutes) {
    violations.push(
      `run volume ${totals.runMinutes} min exceeds ${limits.maxRunMinutes} min allowed by recent run history`,
    );
  }
  if (
    totals.minutes && totals.easyMinutes / totals.minutes < rules.minEasyShare
  ) {
    violations.push(
      `only ${
        Math.round(totals.easyMinutes / totals.minutes * 100)
      }% of time is in Z1-Z2, need at least ${rules.minEasyShare * 100}%`,
    );
  }
  if (totals.hardWorkouts > rules.maxHardWorkouts) {
    violations.push(
      `${totals.hardWorkouts} hard workouts, at most ${rules.maxHardWorkouts} per week`,
    );
  }
  const hard = plan.workouts.filter((w) => isAhead(w, ctx) && isHard(w, rules));
  for (const a of hard) {
    if (
      hard.some((b) => b.sport === a.sport && b.date === addDays(a.date, 1))
    ) {
      violations.push(
        `hard ${a.sport} workouts on consecutive days from ${a.date}`,
      );
    }
  }
  if (
    totals.runs >= MIN_RUNS_FOR_LONG_RUN_SHARE &&
    totals.longestRunMinutes >= rules.longRunFromMinutes &&
    totals.longestRunMinutes / totals.runMinutes > rules.maxLongRunShare
  ) {
    violations.push(
      `longest run is ${
        Math.round(totals.longestRunMinutes / totals.runMinutes * 100)
      }% of weekly run time, at most ${rules.maxLongRunShare * 100}%`,
    );
  }
  const restDays = Array.from({ length: 7 }, (_, i) => addDays(plan.week, i))
    .filter((d) =>
      !rules.strengthDays?.includes(weekday(d)) &&
      !ctx.activeDaysDone.includes(d) &&
      !plan.workouts.some((w) => w.date === d && isAhead(w, ctx))
    ).length;
  if (rules.minRestDays && restDays < rules.minRestDays) {
    violations.push(
      `${restDays} rest days, need at least ${rules.minRestDays}; strength days are not rest`,
    );
  }
  if (
    !plan.deload &&
    loadingStreak(ctx).length >= rules.loadingWeeksBeforeDeload
  ) {
    violations.push(
      `${rules.loadingWeeksBeforeDeload} loading weeks in a row, this week must be a deload`,
    );
  }
  return violations;
}
