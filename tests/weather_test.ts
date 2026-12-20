import { assertEquals } from "@std/assert";
import { forecastDays } from "../src/weather.ts";

Deno.test("the forecast is turned into one rounded row per day, gaps kept as missing", () => {
  const days = forecastDays({
    daily: {
      time: ["2026-12-20", "2026-12-21"],
      temperature_2m_min: [9.5, 8.8],
      temperature_2m_max: [13.6, 14.7],
      precipitation_sum: [6.6, 0],
      precipitation_hours: [8, 0],
      precipitation_probability_max: [100, null],
      wind_speed_10m_max: [22.2, 14.6],
      wind_gusts_10m_max: [63.4, 41.8],
    },
  });
  assertEquals(days, [
    {
      date: "2026-12-20",
      tempMinC: 10,
      tempMaxC: 14,
      rainMm: 7,
      rainHours: 8,
      rainChancePercent: 100,
      windKmh: 22,
      gustKmh: 63,
    },
    {
      date: "2026-12-21",
      tempMinC: 9,
      tempMaxC: 15,
      rainMm: 0,
      rainHours: 0,
      rainChancePercent: undefined,
      windKmh: 15,
      gustKmh: 42,
    },
  ]);
});
