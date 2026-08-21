import { ApiError, CountryApiClient, type ListParams } from "./CountryApiClient.js";
import {
  REGION_LABELS,
  isRegion,
  type Country,
  type SortField,
  type SortOrder,
  type ViewState,
} from "./types.js";

function requireEl<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Elemento obrigatório não encontrado: ${selector}`);
  return el;
}

const number = new Intl.NumberFormat("pt-BR");

function fact(term: string, value: string): [HTMLElement, HTMLElement] {
  const dt = document.createElement("dt");
  dt.textContent = term;
  const dd = document.createElement("dd");
  dd.textContent = value;
  return [dt, dd];
}

function card(country: Country): HTMLElement {
  const { code, name, namePt, region, capital, population, flagPng } = country;

  const link = document.createElement("a");
  link.className = "card";
  link.href = `./pais.html?code=${encodeURIComponent(code)}`;

  const flag = document.createElement("img");
  flag.className = "card__flag";
  flag.src = flagPng;
  flag.alt = `Bandeira de ${namePt}`;
  flag.loading = "lazy";
  flag.decoding = "async";

  const title = document.createElement("h2");
  title.className = "card__name";
  title.textContent = namePt;

  if (name !== namePt) {
    const original = document.createElement("span");
    original.className = "card__alt";
    original.textContent = name;
    title.append(original);
  }

  const facts = document.createElement("dl");
  facts.className = "card__facts";
  facts.append(
    ...fact("Região", REGION_LABELS[region]),
    ...fact("Capital", capital[0] ?? "—"),
    ...fact("População", population > 0 ? number.format(population) : "—")
  );

  const body = document.createElement("div");
  body.className = "card__body";
  body.append(title, facts);

  link.append(flag, body);
  return link;
}

export class CountryListView {
  readonly #grid: HTMLElement;
  readonly #status: HTMLElement;

  constructor(grid: HTMLElement, status: HTMLElement) {
    this.#grid = grid;
    this.#status = status;
  }

  render(state: ViewState<readonly Country[]>): void {
    this.#grid.setAttribute("aria-busy", String(state.status === "loading"));

    if (state.status === "loading") {
      this.#show("Carregando países...", "info");
      return;
    }

    if (state.status === "error") {
      this.#show(state.message, "error");
      this.#grid.replaceChildren();
      return;
    }

    if (state.data.length === 0) {
      this.#show("Nenhum país encontrado para esses filtros.", "warn");
      this.#grid.replaceChildren();
      return;
    }

    const source = state.meta.source === "restcountries-v5" ? "REST Countries v5" : "dataset local";
    this.#show(`${number.format(state.data.length)} país(es) — fonte: ${source}`, "info");
    this.#grid.replaceChildren(...state.data.map(card));
  }

  #show(message: string, tone: "info" | "warn" | "error"): void {
    this.#status.textContent = message;
    this.#status.dataset["tone"] = tone;
  }
}

export class CountryListPage {
  readonly #api = new CountryApiClient();
  readonly #view: CountryListView;
  readonly #search = requireEl<HTMLInputElement>("#busca");
  readonly #region = requireEl<HTMLSelectElement>("#regiao");
  readonly #sort = requireEl<HTMLSelectElement>("#ordem");
  readonly #clear = requireEl<HTMLButtonElement>("#limpar");
  #debounce: number | undefined;

  constructor() {
    this.#view = new CountryListView(requireEl("#grid"), requireEl("#status"));
  }

  async init(): Promise<void> {
    this.#search.value = new URLSearchParams(window.location.search).get("search") ?? "";
    await this.#loadRegions();

    this.#search.addEventListener("input", () => {
      window.clearTimeout(this.#debounce);
      this.#debounce = window.setTimeout(() => void this.#load(), 300);
    });

    this.#region.addEventListener("change", () => void this.#load());
    this.#sort.addEventListener("change", () => void this.#load());

    this.#clear.addEventListener("click", () => {
      this.#search.value = "";
      this.#region.value = "all";
      this.#sort.value = "name:asc";
      void this.#load();
    });

    await this.#load();
  }

  async #loadRegions(): Promise<void> {
    try {
      const { data } = await this.#api.regions();

      for (const { region, count } of data) {
        const option = document.createElement("option");
        option.value = region;
        option.textContent = `${REGION_LABELS[region]} (${count})`;
        this.#region.append(option);
      }

      const fromUrl = new URLSearchParams(window.location.search).get("region");
      if (isRegion(fromUrl)) this.#region.value = fromUrl;
    } catch {}
  }

  #currentSort(): { sort: SortField; order: SortOrder } {
    const [field, direction] = this.#sort.value.split(":");
    return {
      sort: field === "population" || field === "area" ? field : "name",
      order: direction === "desc" ? "desc" : "asc",
    };
  }

  #syncUrl({ search, region }: ListParams): void {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (region && region !== "all") params.set("region", region);

    const query = params.toString();
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }

  async #load(): Promise<void> {
    const region = this.#region.value;
    const params: ListParams = {
      search: this.#search.value.trim(),
      region: isRegion(region) ? region : "all",
      ...this.#currentSort(),
    };

    this.#view.render({ status: "loading" });
    this.#syncUrl(params);

    try {
      const { data, meta } = await this.#api.list(params);
      this.#view.render({ status: "ready", data, meta });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;

      this.#view.render({
        status: "error",
        message: error instanceof ApiError ? error.message : "Erro inesperado ao carregar países.",
      });
    }
  }
}

void new CountryListPage().init();
