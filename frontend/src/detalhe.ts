import { ApiError, CountryApiClient } from "./CountryApiClient.js";
import { REGION_LABELS, type Country, type ViewState } from "./types.js";

function requireEl<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Elemento obrigatório não encontrado: ${selector}`);
  return el;
}

const number = new Intl.NumberFormat("pt-BR");

function facts(country: Country): Array<[string, string]> {
  const { code, code2, region, subregion, capital, population, populationYear } = country;
  const { area, languages, currencies } = country;

  return [
    ["Código ISO", `${code2} / ${code}`],
    ["Região", REGION_LABELS[region]],
    ["Sub-região", subregion || "—"],
    ["Capital", capital.join(", ") || "—"],
    [
      "População",
      population > 0
        ? `${number.format(population)}${populationYear ? ` (${populationYear})` : ""}`
        : "não informada",
    ],
    ["Área", area > 0 ? `${number.format(area)} km²` : "—"],
    ["Idiomas", languages.join(", ") || "—"],
    ["Moedas", currencies.join(", ") || "—"],
  ];
}

export class CountryDetailPage {
  readonly #api = new CountryApiClient();
  readonly #status = requireEl<HTMLElement>("#status");
  readonly #article = requireEl<HTMLElement>("#pais");

  async init(): Promise<void> {
    const code = new URLSearchParams(window.location.search).get("code");

    if (!code) {
      this.#render({ status: "error", message: "Nenhum país informado na URL (?code=BRA)." });
      return;
    }

    this.#render({ status: "loading" });

    try {
      const { data, meta } = await this.#api.byCode(code);
      this.#render({ status: "ready", data, meta });
    } catch (error) {
      this.#render({
        status: "error",
        message: error instanceof ApiError ? error.message : "Erro inesperado ao carregar o país.",
      });
    }
  }

  #render(state: ViewState<Country>): void {
    if (state.status !== "ready") {
      this.#status.textContent = state.status === "loading" ? "Carregando..." : state.message;
      this.#status.dataset["tone"] = state.status === "loading" ? "info" : "error";
      this.#article.hidden = true;
      return;
    }

    const country = state.data;
    const { name, namePt, officialName, flagEmoji, flagSvg, borders } = country;

    this.#status.textContent = "";
    this.#article.hidden = false;
    document.title = `${namePt} — Pesquisa de Países`;

    const flag = requireEl<HTMLImageElement>("#bandeira");
    flag.src = flagSvg;
    flag.alt = `Bandeira de ${namePt}`;

    requireEl("#nome").textContent = `${flagEmoji} ${namePt}`.trim();
    requireEl("#nome-oficial").textContent =
      name === namePt ? officialName : `${officialName} · ${name}`;

    requireEl("#fatos").replaceChildren(
      ...facts(country).flatMap(([term, value]) => {
        const dt = document.createElement("dt");
        dt.textContent = term;
        const dd = document.createElement("dd");
        dd.textContent = value;
        return [dt, dd];
      })
    );

    requireEl("#fronteiras").replaceChildren(...this.#borders(borders));
  }

  #borders(codes: readonly string[]): HTMLElement[] {
    if (codes.length === 0) {
      const empty = document.createElement("p");
      empty.className = "vazio";
      empty.textContent = "Não faz fronteira terrestre com nenhum país.";
      return [empty];
    }

    return codes.map((code) => {
      const chip = document.createElement("a");
      chip.className = "chip";
      chip.href = `./pais.html?code=${encodeURIComponent(code)}`;
      chip.textContent = code;
      return chip;
    });
  }
}

void new CountryDetailPage().init();
