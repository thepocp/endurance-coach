import { z } from "zod";

const Places = z.object({
  results: z.array(z.object({
    name: z.string(),
    admin1: z.string().nullish(),
    country: z.string().nullish(),
    latitude: z.number(),
    longitude: z.number(),
  })).optional(),
});

const values = z.array(z.number().nullable());

const Daily = z.object({
  daily: z.object({
    time: z.array(z.string()),
    temperature_2m_min: values,
    temperature_2m_max: values,
    precipitation_sum: values,
    precipitation_hours: values,
    precipitation_probability_max: values,
    wind_speed_10m_max: values,
    wind_gusts_10m_max: values,
  }),
});

export type Daily = z.infer<typeof Daily>;

async function get<T>(
  url: string,
  params: Record<string, string>,
  schema: z.ZodType<T>,
): Promise<T> {
  const res = await fetch(`${url}?${new URLSearchParams(params)}`);
  if (!res.ok) throw new Error(`open-meteo ${url}: HTTP ${res.status}`);
  return schema.parse(await res.json());
}

export function forecastDays({ daily }: Daily) {
  const round = (value: number | null) =>
    value === null ? undefined : Math.round(value);
  return daily.time.map((date, i) => ({
    date,
    tempMinC: round(daily.temperature_2m_min[i]),
    tempMaxC: round(daily.temperature_2m_max[i]),
    rainMm: round(daily.precipitation_sum[i]),
    rainHours: round(daily.precipitation_hours[i]),
    rainChancePercent: round(daily.precipitation_probability_max[i]),
    windKmh: round(daily.wind_speed_10m_max[i]),
    gustKmh: round(daily.wind_gusts_10m_max[i]),
  }));
}

export async function fetchForecast(city: string) {
  const { results } = await get(
    "https://geocoding-api.open-meteo.com/v1/search",
    { name: city, count: "1", language: "en", format: "json" },
    Places,
  );
  const place = results?.[0];
  if (!place) throw new Error(`open-meteo knows no place named "${city}"`);
  const forecast = await get("https://api.open-meteo.com/v1/forecast", {
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    daily: Object.keys(Daily.shape.daily.shape).filter((k) => k !== "time")
      .join(","),
    timezone: "auto",
    forecast_days: "16",
  }, Daily);
  return {
    place: [place.name, place.admin1, place.country].filter(Boolean).join(", "),
    days: forecastDays(forecast),
  };
}
