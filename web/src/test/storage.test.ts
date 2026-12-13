import { beforeEach, describe, expect, it } from "vitest";
import { loadCases, loadTheme, saveCases, saveTheme } from "../state/storage";

beforeEach(() => {
  window.localStorage.clear();
});

describe("storage wrapper", () => {
  it("survives corrupt localStorage data", () => {
    window.localStorage.setItem("quotelens.cases.v1", "{not valid json");
    expect(loadCases()).toEqual([]);

    window.localStorage.setItem("quotelens.cases.v1", JSON.stringify({ version: 99, cases: [1] }));
    expect(loadCases()).toEqual([]);
  });

  it("persists and loads cases and theme", () => {
    saveTheme("dark");
    expect(loadTheme()).toBe("dark");

    saveCases([{ id: "c1" }]);
    expect(loadCases<{ id: string }>()).toEqual([{ id: "c1" }]);
  });
});
