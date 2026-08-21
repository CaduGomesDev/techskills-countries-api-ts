import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { isRegion, type Country, type Region } from "../backend/types.ts";

const COUNTRIES_URL = "https://raw.githubusercontent.com/mledoze/countries/master/countries.json";
const POPULATION_URL =
  "https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&mrnev=1&per_page=400";

interface UpstreamCountry {
  name?: { common?: string; official?: string };
  cca2?: string;
  cca3?: string;
  region?: string;
  subregion?: string;
  capital?: string[];
  area?: number;
  languages?: Record<string, string>;
  currencies?: Record<string, { name?: string; symbol?: string }>;
  borders?: string[];
  flag?: string;
  altSpellings?: string[];
  translations?: Record<string, { common?: string; official?: string } | undefined>;
}

interface WorldBankRow {
  countryiso3code?: string;
  date?: string;
  value?: number | null;
}

type Population = { value: number; year: number | null };

async function fetchPopulations(): Promise<Map<string, Population>> {
  const byCode = new Map<string, Population>();

  try {
    const response = await fetch(POPULATION_URL, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const [, rows] = (await response.json()) as [unknown, WorldBankRow[] | null];

    for (const { countryiso3code, date, value } of rows ?? []) {
      if (!countryiso3code || typeof value !== "number") continue;
      const year = Number(date);
      byCode.set(countryiso3code, { value, year: Number.isFinite(year) ? year : null });
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`População indisponível (${reason}); os países ficarão com population = 0.`);
  }

  return byCode;
}

function buildAliases(raw: UpstreamCountry, namePt: string): string[] {
  const all = [
    ...(raw.altSpellings ?? []),
    namePt,
    raw.translations?.["por"]?.official,
    raw.translations?.["spa"]?.common,
    raw.name?.official,
  ]
    .map((alias) => alias?.trim())
    .filter((alias): alias is string => !!alias);

  return [...new Map(all.map((alias) => [alias.toLowerCase(), alias])).values()];
}

function toCountry(raw: UpstreamCountry, populations: Map<string, Population>): Country | null {
  const code = raw.cca3;
  const code2 = raw.cca2;
  const name = raw.name?.common;

  if (!code || !code2 || !name || !isRegion(raw.region)) return null;

  const namePt = raw.translations?.["por"]?.common?.trim() || name;
  const flagCode = code2.toLowerCase();
  const population = populations.get(code);

  return {
    code,
    code2,
    name,
    officialName: raw.name?.official ?? name,
    namePt,
    aliases: buildAliases(raw, namePt),
    region: raw.region,
    subregion: raw.subregion ?? "",
    capital: raw.capital ?? [],
    population: population?.value ?? 0,
    populationYear: population?.year ?? null,
    area: raw.area ?? 0,
    languages: Object.values(raw.languages ?? {}),
    currencies: Object.values(raw.currencies ?? {})
      .map((currency) => currency.name)
      .filter((name): name is string => !!name),
    borders: raw.borders ?? [],
    flagEmoji: raw.flag ?? "",
    flagPng: `https://flagcdn.com/w320/${flagCode}.png`,
    flagSvg: `https://flagcdn.com/${flagCode}.svg`,
  };
}

const populations = await fetchPopulations();
console.log(`${populations.size} países com população.`);

const response = await fetch(COUNTRIES_URL, { signal: AbortSignal.timeout(60_000) });
if (!response.ok) throw new Error(`Falha ao baixar ${COUNTRIES_URL}: HTTP ${response.status}`);

const countries = ((await response.json()) as UpstreamCountry[])
  .map((raw) => toCountry(raw, populations))
  .filter((country): country is Country => country !== null)
  .sort((a, b) => a.name.localeCompare(b.name));

const target = join(dirname(fileURLToPath(import.meta.url)), "..", "backend", "data", "countries.json");
await writeFile(target, `${JSON.stringify(countries, null, 2)}\n`, "utf8");

const byRegion = new Map<Region, number>();
for (const { region } of countries) byRegion.set(region, (byRegion.get(region) ?? 0) + 1);

console.log(`\n${countries.length} países gravados em ${target}`);
for (const [region, count] of [...byRegion].sort()) console.log(`  ${region.padEnd(10)} ${count}`);
console.log(`\nSem população: ${countries.filter((c) => c.population === 0).length}`);
