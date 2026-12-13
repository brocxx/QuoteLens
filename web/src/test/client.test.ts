import { afterEach, describe, expect, it, vi } from "vitest";
import {
  analyze,
  ApiClientError,
  draft,
  explain,
  extract,
  parseReply,
  shouldUseMocks,
} from "../api/client";
import requestV1Json from "../api/fixtures/analyze.request.v1.json";
import type { AnalyzeRequest } from "../api/types";

const reqV1 = requestV1Json as AnalyzeRequest;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("API client mock/real switch and error mapping", () => {
  it("defaults to mock mode when VITE_USE_MOCKS is unset or true", () => {
    expect(shouldUseMocks()).toBe(true);
    vi.stubEnv("VITE_USE_MOCKS", "false");
    expect(shouldUseMocks()).toBe(false);
  });

  it("returns golden v1, v2, tie, and B-win variants in mock mode", async () => {
    const res1 = await analyze(reqV1);
    expect(res1.interim_pick?.quote_id).toBe("C");
    expect(res1.stable).toBe(false);

    const req12 = structuredClone(reqV1);
    req12.quotes[1].freight!.value.lo = 12;
    req12.quotes[1].freight!.value.hi = 12;
    const res12 = await analyze(req12);
    expect(res12.stable).toBe(true);
    expect(res12.interim_pick?.max_regret).toBe(0);

    const req9 = structuredClone(reqV1);
    req9.quotes[1].freight!.value.lo = 9;
    req9.quotes[1].freight!.value.hi = 9;
    const res9 = await analyze(req9);
    expect(res9.ties).toHaveLength(1);
    expect(res9.interim_pick?.tie_note).toBeTruthy();

    const req8 = structuredClone(reqV1);
    req8.quotes[1].freight!.value.lo = 8;
    req8.quotes[1].freight!.value.hi = 8;
    const res8 = await analyze(req8);
    expect(res8.interim_pick?.quote_id).toBe("B");
  });

  it("supports mock extract, parseReply, draft, and explain", async () => {
    const batch = await extract([], "test");
    expect(batch.quotes).toHaveLength(3);

    const parsed = await parseReply({
      reply_text: "freight 12 per kg",
      pending: { quote_id: "B", field: "freight" },
    });
    expect(parsed.updates[0]?.lo).toBe(12);

    const drafted = await draft({
      clarification: (await analyze(reqV1)).clarifications[0],
      supplier: { name: "Supplier B", preferred_language: "hi" },
      owner_name: "Ekansh",
      material_label: "PP granules",
      supplier_quoted_figures: [{ label: "price_per_kg", value: 56 }],
    });
    expect(drafted.language).toBe("hi");
    expect(drafted.needs_owner_approval).toBe(true);

    const exp = await explain({ result: await analyze(reqV1), language: "en" });
    expect(exp.bullets).toHaveLength(4);
  });

  it("calls real fetch and maps ApiError when VITE_USE_MOCKS=false", async () => {
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.stubEnv("VITE_API_BASE", "http://localhost:8000");

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "invalid_request", message: "Empty quotes", details: [] },
        }),
        { status: 422, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(analyze(reqV1)).rejects.toMatchObject({
      name: "ApiClientError",
      code: "invalid_request",
      status: 422,
      message: "Empty quotes",
    } satisfies Partial<ApiClientError>);

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/analyze",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
