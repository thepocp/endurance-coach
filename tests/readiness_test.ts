import { assertEquals } from "@std/assert";
import { Config } from "../src/config.ts";
import { addDays } from "../src/dates.ts";
import type { Activity, Wellness } from "../src/intervals.ts";
import { assessReadiness } from "../src/readiness.ts";
import template from "../template/config.json" with { type: "json" };

const rules = Config.parse(template).readiness;

const TODAY = "2026-11-13";

function history(todayRow: Partial<Wellness> | undefined): Wellness[] {
  const past = Array.from({ length: 30 }, (_, i) => ({
    id: addDays(TODAY, i - 30),
    hrv: i % 2 ? 58 : 62,
    restingHR: i % 2 ? 51 : 53,
  }));
  return todayRow ? [...past, { id: TODAY, ...todayRow }] : past;
}

Deno.test("normal night is green", () => {
  const r = assessReadiness(
    history({
      hrv: 60,
      restingHR: 52,
      sleepSecs: 8 * 3600,
      ctl: 30,
      atl: 32,
    }),
    [],
    TODAY,
    rules,
  );
  assertEquals(r, { status: "green", flags: [], missing: [] });
});

Deno.test("one deviation is yellow", () => {
  const r = assessReadiness(
    history({ hrv: 60, restingHR: 52, sleepSecs: 5 * 3600, ctl: 30, atl: 32 }),
    [],
    TODAY,
    rules,
  );
  assertEquals(r.status, "yellow");
  assertEquals(r.flags, ["sleep_short"]);
});

Deno.test("suppressed HRV with elevated resting HR is red", () => {
  const r = assessReadiness(
    history({ hrv: 40, restingHR: 60, sleepSecs: 8 * 3600, ctl: 30, atl: 32 }),
    [],
    TODAY,
    rules,
  );
  assertEquals(r.status, "red");
  assertEquals(r.flags, ["hrv_low", "resting_hr_high"]);
});

Deno.test("deep fatigue by form alone is not flagged", () => {
  const r = assessReadiness(
    history({ hrv: 60, restingHR: 52, sleepSecs: 8 * 3600, ctl: 30, atl: 45 }),
    [],
    TODAY,
    rules,
  );
  assertEquals(r.flags, []);
});

Deno.test("deep fatigue by form confirms a short night", () => {
  const r = assessReadiness(
    history({ hrv: 60, restingHR: 52, sleepSecs: 5 * 3600, ctl: 30, atl: 45 }),
    [],
    TODAY,
    rules,
  );
  assertEquals(r.flags, ["sleep_short", "form_deep_fatigue"]);
});

const goodNight = {
  hrv: 60,
  restingHR: 52,
  sleepSecs: 8 * 3600,
  ctl: 30,
  atl: 32,
};

const session = (
  date: string,
  rated: Partial<Activity>,
  hardSecs = 0,
): Activity => ({
  start_date_local: `${date}T08:00:00`,
  type: "Run",
  icu_hr_zone_times: [600, 2400, 0, hardSecs],
  ...rated,
});

Deno.test("a poor feel on the last session raises a flag, an older one does not", () => {
  const r = assessReadiness(
    history(goodNight),
    [
      session(addDays(TODAY, -3), { feel: 5 }),
      session(addDays(TODAY, -2), { feel: 4 }),
      session(addDays(TODAY, -1), { feel: 2 }),
    ],
    TODAY,
    rules,
  );
  assertEquals(r.flags, []);
  const poor = assessReadiness(
    history(goodNight),
    [
      session(addDays(TODAY, -2), { feel: 2 }),
      session(addDays(TODAY, -1), { feel: 4 }),
    ],
    TODAY,
    rules,
  );
  assertEquals(poor.flags, ["last_session_feel_poor"]);
});

Deno.test("a high effort rating raises a flag on an easy session, not on a hard one", () => {
  const easy = assessReadiness(
    history(goodNight),
    [
      session(addDays(TODAY, -1), { icu_rpe: 6 }),
    ],
    TODAY,
    rules,
  );
  assertEquals(easy.flags, ["last_easy_session_rpe_high"]);
  const hard = assessReadiness(
    history(goodNight),
    [
      session(addDays(TODAY, -1), { icu_rpe: 8 }, 900),
    ],
    TODAY,
    rules,
  );
  assertEquals(hard.flags, []);
});

Deno.test("no overnight data is unknown, not green", () => {
  const r = assessReadiness(history(undefined), [], TODAY, rules);
  assertEquals(r.status, "unknown");
});
