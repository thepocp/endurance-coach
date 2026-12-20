import { z } from "zod";
import { WEEKDAYS } from "./dates.ts";
import { ZONES } from "./plan.ts";

const zone = z.number().int().min(1).max(ZONES);

export const Config = z.strictObject({
  language: z.string().min(1),
  city: z.string().min(1).optional(),
  plan: z.strictObject({
    maxWeeklyHours: z.number().positive(),
    minEasyShare: z.number().min(0).max(1),
    maxLoadRatio: z.number().positive(),
    deloadLoadRatio: z.number().positive(),
    maxHardWorkouts: z.number().int().min(0),
    hardWorkoutFromMinutes: z.number().positive(),
    maxLongRunShare: z.number().min(0).max(1),
    longRunFromMinutes: z.number().positive(),
    loadingWeeksBeforeDeload: z.number().int().positive(),
    maxZoneBySport: z.strictObject({
      run: zone.optional(),
      ride: zone.optional(),
    }).optional(),
    strengthDays: z.array(z.enum(WEEKDAYS)).optional(),
    minRestDays: z.number().int().min(0).max(7).optional(),
    zonesMaxAgeDays: z.number().int().positive().optional(),
    minWeeksBetweenARaces: z.number().positive().optional(),
  }),
  readiness: z.strictObject({
    baselineDays: z.number().int().positive(),
    deviationSd: z.number().positive(),
    shortSleepHours: z.number().positive(),
    poorFeelFrom: z.number().int().min(1).max(5),
    highEasyRpeFrom: z.number().int().min(1).max(10),
    deepFatigueFormRatio: z.number().negative(),
    fastWeightLossShare: z.number().positive(),
  }),
  goals: z.strictObject({
    vo2max: z.number().positive().optional(),
    weightKg: z.number().positive().optional(),
  }).optional(),
});

export type Config = z.infer<typeof Config>;
export type PlanRules = z.infer<typeof Config>["plan"];
export type ReadinessRules = z.infer<typeof Config>["readiness"];
export type Goals = NonNullable<z.infer<typeof Config>["goals"]>;

export async function loadConfig(projectDir: string) {
  return Config.parse(
    JSON.parse(await Deno.readTextFile(`${projectDir}/config.json`)),
  );
}
