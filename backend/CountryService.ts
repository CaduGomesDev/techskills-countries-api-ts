import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  isRegion,
  type ApiMeta,
  type Country,
  type CountryQuery,
  type DataSource,
  type Region,
  type RestCountriesV5Country,
  type RestCountriesV5Envelope,
  type SortField,
  type SortOrder,
} from "./types.ts";

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
}

function matches(country: Country, term: string): boolean {
  const { name, namePt, officialName, code, code2, capital, aliases } = country;
  return [name, namePt, officialName, code, code2, ...capital, ...aliases].some((field) =>
    normalize(field).includes(term)
  );
}

function compareBy(field: SortField, order: SortOrder) {
  const direction = order === "desc" ? -1 : 1;

  return (a: Country, b: Country): number => {
    const result =
      field === "name"
        ? a.namePt.localeCompare(b.namePt, "pt-BR")
        : (a[field] as number) - (b[field] as number);
    return result * direction;
  };
}

interface CountryServiceOptions {
  readonly apiKey?: string | undefined;
  readonly baseUrl?: string;
  readonly cacheTtlMs?: number;
}

interface CacheEntry {
  readonly countries: readonly Country[];
  readonly source: DataSource;
  readonly fetchedAt: Date;
}

export type RegionCount = { region: Region; count: number };

function metaOf(entry: CacheEntry, total: number): ApiMeta {
  return { total, source: entry.source, fetchedAt: entry.fetchedAt.toISOString() };
}

const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const SIX_HOURS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT = 30_000;

const RESPONSE_FIELDS = [
  "names.common",
  "names.official",
  "names.alternates",
  "names.translations.por",
  "names.translations.spa",
  "codes.alpha_2",
  "codes.alpha_3",
  "capitals.name",
  "flag.emoji",
  "flag.url_png",
  "flag.url_svg",
  "region",
  "subregion",
  "area",
  "population",
  "borders",
  "languages.name",
  "currencies.name",
].join(",");

export class CountryService {
  readonly #apiKey: string | undefined;
  readonly #baseUrl: string;
  readonly #cacheTtlMs: number;
  #cache: CacheEntry | null = null;
  #inFlight: Promise<CacheEntry> | null = null;

  constructor({ apiKey, baseUrl, cacheTtlMs }: CountryServiceOptions = {}) {
    this.#apiKey = apiKey?.trim() || undefined;
    this.#baseUrl = baseUrl ?? "https://api.restcountries.com/countries/v5";
    this.#cacheTtlMs = cacheTtlMs ?? SIX_HOURS;
  }

  get usesOfficialApi(): boolean {
    return this.#apiKey !== undefined;
  }

  async query({ search, region, sort = "name", order = "asc" }: CountryQuery = {}): Promise<{
    countries: Country[];
    meta: ApiMeta;
  }> {
    const entry = await this.#load();
    const term = normalize(search ?? "");

    const countries = entry.countries
      .filter((c) => (region ? c.region === region : true))
      .filter((c) => (term ? matches(c, term) : true))
      .sort(compareBy(sort, order));

    return { countries, meta: metaOf(entry, countries.length) };
  }

  async findByCode(code: string): Promise<{ country: Country; meta: ApiMeta }> {
    const entry = await this.#load();
    const target = code.trim().toUpperCase();
    const country = entry.countries.find((c) => c.code === target || c.code2 === target);

    if (!country) throw new HttpError(404, `País com código "${code}" não encontrado.`);
    return { country, meta: metaOf(entry, 1) };
  }

  async regions(): Promise<{ regions: RegionCount[]; meta: ApiMeta }> {
    const entry = await this.#load();
    const counts = new Map<Region, number>();

    for (const { region } of entry.countries) {
      counts.set(region, (counts.get(region) ?? 0) + 1);
    }

    const regions = [...counts]
      .map(([region, count]) => ({ region, count }))
      .sort((a, b) => a.region.localeCompare(b.region));

    return { regions, meta: metaOf(entry, regions.length) };
  }

  async #load(): Promise<CacheEntry> {
    const fresh = this.#cache && Date.now() - this.#cache.fetchedAt.getTime() < this.#cacheTtlMs;
    if (this.#cache && fresh) return this.#cache;

    this.#inFlight ??= this.#loadFresh().finally(() => {
      this.#inFlight = null;
    });

    this.#cache = await this.#inFlight;
    return this.#cache;
  }

  async #loadFresh(): Promise<CacheEntry> {
    if (this.#apiKey) {
      try {
        const countries = await this.#fetchFromApi(this.#apiKey);
        console.log(`[CountryService] ${countries.length} países da REST Countries v5.`);
        return { countries, source: "restcountries-v5", fetchedAt: new Date() };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(`[CountryService] API indisponível (${reason}). Usando dataset local.`);
      }
    }

    return { countries: await this.#loadLocal(), source: "local-dataset", fetchedAt: new Date() };
  }

  async #fetchFromApi(apiKey: string): Promise<Country[]> {
    const countries: Country[] = [];

    for (let page = 0; page < MAX_PAGES; page++) {
      const url = new URL(this.#baseUrl);
      url.searchParams.set("limit", String(PAGE_SIZE));
      url.searchParams.set("offset", String(page * PAGE_SIZE));
      url.searchParams.set("response_fields", RESPONSE_FIELDS);

      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      });

      if (!response.ok) {
        throw new HttpError(response.status, `REST Countries respondeu HTTP ${response.status}`);
      }

      const { data, errors } = (await response.json()) as RestCountriesV5Envelope;
      if (errors?.length) {
        throw new HttpError(502, errors[0]?.message ?? "Erro na REST Countries");
      }

      const objects = data?.objects ?? [];
      for (const raw of objects) {
        const country = toCountry(raw);
        if (country) countries.push(country);
      }

      if (!data?.meta?.more || objects.length === 0) break;
    }

    if (countries.length === 0) throw new HttpError(502, "REST Countries retornou lista vazia.");
    return countries;
  }

  async #loadLocal(): Promise<Country[]> {
    const path = join(dirname(fileURLToPath(import.meta.url)), "data", "countries.json");

    try {
      return JSON.parse(await readFile(path, "utf8")) as Country[];
    } catch (error) {
      throw new HttpError(
        500,
        `Não foi possível ler ${path}. Rode \`npm run dataset\` para gerá-lo. ` +
          `(${error instanceof Error ? error.message : String(error)})`
      );
    }
  }
}

function toCountry(raw: RestCountriesV5Country): Country | null {
  const code = raw.codes?.alpha_3;
  const code2 = raw.codes?.alpha_2;
  const name = raw.names?.common;

  if (!code || !code2 || !name || !isRegion(raw.region)) return null;

  const pt = raw.names?.translations?.["por"];
  const namePt = pt?.common?.trim() || name;
  const fallbackFlag = code2.toLowerCase();

  const aliases = [
    ...(raw.names?.alternates ?? []),
    namePt,
    pt?.official,
    raw.names?.translations?.["spa"]?.common,
  ]
    .map((alias) => alias?.trim())
    .filter((alias): alias is string => !!alias);

  return {
    code,
    code2,
    name,
    officialName: raw.names?.official ?? name,
    namePt,
    aliases: [...new Set(aliases)],
    region: raw.region,
    subregion: raw.subregion ?? "",
    capital: (raw.capitals ?? []).map((c) => c.name).filter((n): n is string => !!n),
    population: raw.population ?? 0,
    populationYear: null,
    area: raw.area?.kilometers ?? 0,
    languages: (raw.languages ?? []).map((l) => l.name).filter((n): n is string => !!n),
    currencies: (raw.currencies ?? []).map((c) => c.name).filter((n): n is string => !!n),
    borders: raw.borders ?? [],
    flagEmoji: raw.flag?.emoji ?? "",
    flagPng: raw.flag?.url_png ?? `https://flagcdn.com/w320/${fallbackFlag}.png`,
    flagSvg: raw.flag?.url_svg ?? `https://flagcdn.com/${fallbackFlag}.svg`,
  };
}
