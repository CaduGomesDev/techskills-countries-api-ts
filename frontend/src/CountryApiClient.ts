import {
  isCountry,
  type ApiResponse,
  type ApiSuccess,
  type Country,
  type Region,
  type RegionSummary,
  type SortField,
  type SortOrder,
} from "./types.js";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ListParams {
  readonly search?: string;
  readonly region?: Region | "all";
  readonly sort?: SortField;
  readonly order?: SortOrder;
}

export class CountryApiClient {
  readonly #baseUrl: string;
  #pending: AbortController | null = null;

  constructor(baseUrl = "/api") {
    this.#baseUrl = baseUrl;
  }

  async list({ search, region, sort, order }: ListParams = {}): Promise<ApiSuccess<Country[]>> {
    this.#pending?.abort();
    this.#pending = new AbortController();

    const url = this.#url("/countries");
    if (search) url.searchParams.set("search", search);
    if (region && region !== "all") url.searchParams.set("region", region);
    if (sort) url.searchParams.set("sort", sort);
    if (order) url.searchParams.set("order", order);

    const payload = await this.#request<Country[]>(url, this.#pending.signal);

    if (!Array.isArray(payload.data) || !payload.data.every(isCountry)) {
      throw new ApiError("A API devolveu uma lista de países em formato inesperado.");
    }
    return payload;
  }

  async byCode(code: string): Promise<ApiSuccess<Country>> {
    const payload = await this.#request<Country>(this.#url(`/countries/${encodeURIComponent(code)}`));

    if (!isCountry(payload.data)) {
      throw new ApiError("A API devolveu um país em formato inesperado.");
    }
    return payload;
  }

  regions(): Promise<ApiSuccess<RegionSummary[]>> {
    return this.#request<RegionSummary[]>(this.#url("/regions"));
  }

  #url(path: string): URL {
    return new URL(this.#baseUrl + path, window.location.origin);
  }

  async #request<T>(url: URL, signal?: AbortSignal): Promise<ApiSuccess<T>> {
    let response: Response;

    try {
      response = await fetch(url, {
        headers: { Accept: "application/json" },
        ...(signal ? { signal } : {}),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ApiError("Não foi possível falar com o servidor. Ele está rodando?");
    }

    let body: ApiResponse<T>;
    try {
      body = (await response.json()) as ApiResponse<T>;
    } catch {
      throw new ApiError(`Resposta inválida do servidor (HTTP ${response.status}).`, response.status);
    }

    if (!body.ok) throw new ApiError(body.error, response.status);
    return body;
  }
}
