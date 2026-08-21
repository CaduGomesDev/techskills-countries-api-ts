export type Region = "Africa" | "Americas" | "Asia" | "Europe" | "Oceania" | "Antarctic";

export const REGION_LABELS: Record<Region, string> = {
  Africa: "África",
  Americas: "Américas",
  Asia: "Ásia",
  Europe: "Europa",
  Oceania: "Oceania",
  Antarctic: "Antártida",
};

export type DataSource = "restcountries-v5" | "local-dataset";
export type SortField = "name" | "population" | "area";
export type SortOrder = "asc" | "desc";

export interface Country {
  readonly code: string;
  readonly code2: string;
  readonly name: string;
  readonly officialName: string;
  readonly namePt: string;
  readonly aliases: readonly string[];
  readonly region: Region;
  readonly subregion: string;
  readonly capital: readonly string[];
  readonly population: number;
  readonly populationYear: number | null;
  readonly area: number;
  readonly languages: readonly string[];
  readonly currencies: readonly string[];
  readonly borders: readonly string[];
  readonly flagEmoji: string;
  readonly flagPng: string;
  readonly flagSvg: string;
}

export interface ApiMeta {
  readonly total: number;
  readonly source: DataSource;
  readonly fetchedAt: string;
}

export interface ApiSuccess<T> {
  readonly ok: true;
  readonly data: T;
  readonly meta: ApiMeta;
}

export interface ApiFailure {
  readonly ok: false;
  readonly error: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface RegionSummary {
  readonly region: Region;
  readonly count: number;
}

export type ViewState<T> =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "ready"; readonly data: T; readonly meta: ApiMeta };

const REGIONS: readonly string[] = Object.keys(REGION_LABELS);

export function isRegion(value: unknown): value is Region {
  return typeof value === "string" && REGIONS.includes(value);
}

export function isCountry(value: unknown): value is Country {
  if (typeof value !== "object" || value === null) return false;

  const { code, name, population, region, capital } = value as Record<string, unknown>;
  return (
    typeof code === "string" &&
    typeof name === "string" &&
    typeof population === "number" &&
    isRegion(region) &&
    Array.isArray(capital)
  );
}
