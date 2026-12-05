/**
 * CLI argue command tests: the report of catdoc-argue as text for people.
 */
import { describe, expect, it } from "bun:test";
import { join } from "path";
import { argueFile, argueSchemes, formatArgueReport, formatSchemes } from "../../../src/application/cli/argue";
import type { ArgueReport, Scheme } from "../../../src/infrastructure/argue/types";

const casesDir = join(import.meta.dir, "..", "..", "..", "vendor", "catdoc-argue", "cases");
const seededGaps = join(casesDir, "seeded-gaps");

async function readReport(name: string): Promise<ArgueReport> {
  return (await Bun.file(join(casesDir, name, "expected.json")).json()) as ArgueReport;
}

async function readSchemes(): Promise<Scheme[]> {
  return ((await Bun.file(join(casesDir, "schemes-catalog", "expected.json")).json()) as { schemes: Scheme[] }).schemes;
}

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
      schemeMatches: null,
      derivations: null,
    };

    const text = formatArgueReport(report);

    expect(text).toContain("Claim 'c1' is defined more than once\n");
    expect(text).toContain("Support 's1' has no premises");
    for (const heading of HEADINGS) expect(text).not.toContain(heading);
    expect(text).not.toContain("論証の型との照らし合わせ");
  });

  it("型との対応がなければ、照らし合わせの節を出さない", async () => {
    expect(formatArgueReport(await readReport("seeded-gaps"))).not.toContain("論証の型との照らし合わせ");
  });

  it("reductio-implicit-assumption の報告は、最後の照らし合わせの節に欠けている役割と射を書く", async () => {
    const text = formatArgueReport(await readReport("reductio-implicit-assumption"), await readSchemes());
    const start = text.indexOf("論証の型との照らし合わせ");
    const section = text.slice(start);

    expect(start).toBeGreaterThan(text.indexOf("提案を使う別の経路"));
    expect(section).toContain("帰謬法");
    expect(section).toContain("assumption");
    expect(section).toContain("derive");
  });

  it("型の一覧を渡さなければ、型を ID で書く", async () => {
    const text = formatArgueReport(await readReport("reductio-implicit-assumption"));

    expect(text).toContain("m1: reductio");
  });

  it("argueSchemes が catdoc-argue の型の一覧を返す", async () => {
    expect(await argueSchemes()).toEqual(await readSchemes());
  });

  it("modal-plantinga-s4 の報告は、最後の導出の検査の節に通らなかった支えと sym の段を書く", async () => {
    const text = formatArgueReport(await readReport("modal-plantinga-s4"));
    const start = text.indexOf("導出の検査");
    const section = text.slice(start);

    expect(start).toBeGreaterThan(text.indexOf("提案を使う別の経路"));
    expect(section).toContain("s1: 通らなかった");
    expect(section).toContain("Step 0.1.1 (sym): rule 'sym' is not available in S4");
  });

  it("modal-plantinga-s5 の報告は、支えを検査済みと書く", async () => {
    expect(formatArgueReport(await readReport("modal-plantinga-s5"))).toContain("s1: 検査済み");
  });

  it("modal-missing-premise の報告は、書かれていない前提の候補を書く", async () => {
    expect(formatArgueReport(await readReport("modal-missing-premise"))).toContain(
      "書かれていない前提の候補: (imp G H)",
    );
  });

  it("modal-bad-formula の報告は、導出のない支えを数だけ書く", async () => {
    const text = formatArgueReport(await readReport("modal-bad-formula"));

    expect(text).toContain("s2: 検査済み");
    expect(text).toContain("導出のない支え: 1");
    expect(text).not.toContain("s3:");
  });

  it("導出がどの支えにもなければ、導出の検査の節を出さない", async () => {
    expect(formatArgueReport(await readReport("seeded-gaps"))).not.toContain("導出の検査");
  });

  it("照らし合わせの誤りを書く", async () => {
    const text = formatArgueReport(await readReport("scheme-wrong-root"));

    expect(text).toContain("Arrow 'derive' of match 'm1' ends at 'bot', expected 'notA'");
  });
});

describe("formatSchemes", () => {
  it("7つの型の名前と、役割と射の ID を書く", async () => {
    const text = formatSchemes(await readSchemes());

    for (const name of ["帰謬法", "場合分け", "反例による反駁", "因果の主張", "最善の説明への推論", "類推", "比較による選択"]) {
      expect(text).toContain(name);
    }
    expect(text).toContain("assumption");
    expect(text).toContain("conclude");
  });
});
