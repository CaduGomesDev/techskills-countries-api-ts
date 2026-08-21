import express, { type NextFunction, type Request, type Response } from "express";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { CountryService, HttpError, type RegionCount } from "./CountryService.ts";
import {
  isRegion,
  type ApiResponse,
  type Country,
  type CountryQuery,
  type SortField,
  type SortOrder,
} from "./types.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

try {
  process.loadEnvFile(join(root, ".env"));
} catch {}

const port = Number(process.env["PORT"] ?? 3000);
const service = new CountryService({ apiKey: process.env["COUNTRIES_API_KEY"] });

const app = express();
app.use(express.json());
app.use(express.static(join(root, "frontend", "public")));

interface ListQuery {
  search?: string;
  region?: string;
  sort?: string;
  order?: string;
}

type CodeParam = { code: string };

const SORT_FIELDS = ["name", "population", "area"] as const satisfies readonly SortField[];
const SORT_ORDERS = ["asc", "desc"] as const satisfies readonly SortOrder[];

function isSortField(value: unknown): value is SortField {
  return typeof value === "string" && (SORT_FIELDS as readonly string[]).includes(value);
}

function isSortOrder(value: unknown): value is SortOrder {
  return typeof value === "string" && (SORT_ORDERS as readonly string[]).includes(value);
}

function parseQuery({ search, region, sort, order }: ListQuery): CountryQuery {
  if (region !== undefined && region !== "" && region !== "all" && !isRegion(region)) {
    throw new HttpError(400, `Região inválida: "${region}".`);
  }
  if (sort !== undefined && !isSortField(sort)) {
    throw new HttpError(400, `Campo de ordenação inválido: "${sort}".`);
  }
  if (order !== undefined && !isSortOrder(order)) {
    throw new HttpError(400, `Ordem inválida: "${order}".`);
  }

  return {
    ...(search?.trim() ? { search } : {}),
    ...(isRegion(region) ? { region } : {}),
    ...(sort ? { sort } : {}),
    ...(order ? { order } : {}),
  };
}

function route<P, ResBody, ReqBody, ReqQuery>(
  handler: (req: Request<P, ResBody, ReqBody, ReqQuery>, res: Response<ResBody>) => Promise<void>
) {
  return (
    req: Request<P, ResBody, ReqBody, ReqQuery>,
    res: Response<ResBody>,
    next: NextFunction
  ): void => {
    handler(req, res).catch(next);
  };
}

app.get(
  "/api/countries",
  route<unknown, ApiResponse<Country[]>, unknown, ListQuery>(async (req, res) => {
    const { countries, meta } = await service.query(parseQuery(req.query));
    res.json({ ok: true, data: countries, meta });
  })
);

app.get(
  "/api/countries/:code",
  route<CodeParam, ApiResponse<Country>, unknown, unknown>(async (req, res) => {
    const { country, meta } = await service.findByCode(req.params.code);
    res.json({ ok: true, data: country, meta });
  })
);

app.get(
  "/api/regions",
  route<unknown, ApiResponse<RegionCount[]>, unknown, unknown>(async (_req, res) => {
    const { regions, meta } = await service.regions();
    res.json({ ok: true, data: regions, meta });
  })
);

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    apiKey: service.usesOfficialApi,
    uptime: Math.round(process.uptime()),
  });
});

app.use("/api", (_req, res: Response<ApiResponse<never>>) => {
  res.status(404).json({ ok: false, error: "Rota de API não encontrada." });
});

app.use((error: unknown, _req: Request, res: Response<ApiResponse<never>>, _next: NextFunction) => {
  const status = error instanceof HttpError ? error.status : 500;
  if (status >= 500) console.error("[server]", error);

  res.status(status).json({
    ok: false,
    error: error instanceof Error ? error.message : "Erro interno.",
  });
});

app.listen(port, () => {
  console.log(`Servidor em http://localhost:${port}`);
  console.log(
    service.usesOfficialApi
      ? "COUNTRIES_API_KEY configurada: tentará a REST Countries v5."
      : "Sem COUNTRIES_API_KEY: usando o dataset local."
  );
});
