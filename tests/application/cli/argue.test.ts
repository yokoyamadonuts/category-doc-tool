/**
 * CLI argue command tests: the report of catdoc-argue as text for people.
 */
import { describe, expect, it } from "bun:test";
import { join } from "path";
import { argueFile, formatArgueReport } from "../../../src/application/cli/argue";
import type { ArgueReport } from "../../../src/infrastructure/argue/types";

const seededGaps = join(import.meta.dir, "..", "..", "..", "vendor", "catdoc-argue", "cases", "seeded-gaps");

const HEADINGS = [
  "根拠のない主張",
  "論点先取",
  "応答のない反論",
  "結論だけを攻める応答",
  "要らない前提",
  "すべての経路が通る主張",
  "提案を使う別の経路",
];

describe("argueFile", () => {
  it("ファイルの論証を catdoc-argue にかけた報告を返す", async () => {
    const report = await argueFile(join(seededGaps, "input.json"));
    const expected = (await Bun.file(join(seededGaps, "expected.json")).json()) as ArgueReport;

    expect(report).toEqual(expected);
  });
});

describe("formatArgueReport", () => {
  it("7つの見出しがこの順で出て、空の項目は (なし)", async () => {
    const report = (await Bun.file(join(seededGaps, "expected.json")).json()) as ArgueReport;

    const text = formatArgueReport(report);
    const positions = HEADINGS.map((heading) => text.indexOf(heading));

    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((x, y) => x - y)).toEqual(positions);
    expect(text).toContain("u");
    expect(text).toContain("k1");
    expect(text).toContain("o1");
    expect(text).toContain("p3");
    expect(text).toContain("(なし)");
  });

  it("errors のある報告は誤りを1行ずつ書き、ほかの見出しを出さない", () => {
    const report: ArgueReport = {
      errors: ["Claim 'c1' is defined more than once", "Support 's1' has no premises"],
      document: null,
      withProposals: null,
    };

    const text = formatArgueReport(report);

    expect(text).toContain("Claim 'c1' is defined more than once\n");
    expect(text).toContain("Support 's1' has no premises");
    for (const heading of HEADINGS) expect(text).not.toContain(heading);
  });
});
