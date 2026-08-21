export type Region = "Africa" | "Americas" | "Asia" | "Europe" | "Oceania" | "Antarctic";

export const REGIONS = [
  "Africa",
  "Americas",
  "Asia",
  "Europe",
  "Oceania",
  "Antarctic",
] as const satisfies readonly Region[];

export function isRegion(value: unknown): value is Region {
  return typeof value === "string" && (REGIONS as readonly string[]).includes(value);
}

export type SortField = "name" | "population" | "area";
export type SortOrder = "asc" | "desc";
export type DataSource = "restcountries-v5" | "local-dataset";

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

export interface CountryQuery {
  readonly search?: string;
  readonly region?: Region;
  readonly sort?: SortField;
  readonly order?: SortOrder;
}

export interface RestCountriesV5Country {
  names?: {
    common?: string;
    official?: string;
    alternates?: readonly string[];
    translations?: Record<string, { common?: string; official?: string } | undefined>;
  };
  region?: string;
  subregion?: string;
  capitals?: ReadonlyArray<{ name?: string }>;
  population?: number;
  area?: { kilometers?: number; miles?: number };
  languages?: ReadonlyArray<{ name?: string }>;
  currencies?: ReadonlyArray<{ name?: string; symbol?: string }>;
  borders?: readonly string[];
  codes?: { alpha_2?: string; alpha_3?: string };
  flag?: { emoji?: string; url_png?: string; url_svg?: string };
}

export interface RestCountriesV5Envelope {
  data?: {
    objects?: readonly RestCountriesV5Country[];
    meta?: { more?: boolean };
  };
  errors?: ReadonlyArray<{ message?: string; code?: string }>;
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
