/**
 * CLI argue command tests: the report of catdoc-argue as text for people.
 */
import { describe, expect, it } from "bun:test";
import { join } from "path";
import { argueFile, argueSchemes, formatArgueReport, formatSchemes } from "../../../src/application/cli/argue";
import { runArgue } from "../../../src/infrastructure/argue/runArgue";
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
  "どこにも使われない主張",
  "すべての経路が通る主張",
  "提案を使う別の経路",
];

function documentClaim(id: string, role: string) {
  return { id, text: id, role, side: "proponent", origin: { kind: "document", location: "§1" } };
}

/** 帰謬法で、仮定 `a` の解消を書き忘れた論証(結論 `notA` に届かず、道をふさいでいる主張もない)。 */
const forgotDischarge = {
  claims: [
    documentClaim("p", "premise"),
    documentClaim("a", "supposition"),
    documentClaim("bot", "intermediate"),
    documentClaim("notA", "conclusion"),
  ],
  supports: [
    { id: "s1", premises: ["a", "p"], conclusion: "bot", origin: { kind: "document", location: "§1" } },
    { id: "s2", premises: ["bot"], conclusion: "notA", origin: { kind: "document", location: "§1" } },
  ],
};

describe("argueFile", () => {
  it("ファイルの論証を catdoc-argue にかけた報告を返す", async () => {
    const report = await argueFile(join(seededGaps, "input.json"));
    const expected = (await Bun.file(join(seededGaps, "expected.json")).json()) as ArgueReport;

    expect(report).toEqual(expected);
  });
});

describe("formatArgueReport", () => {
  it("経路の節は根拠のない主張より前に出て、結論ごとに届くかを書く", async () => {
    const text = formatArgueReport(await readReport("route-single"));

    expect(text.indexOf("経路")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("  c: 届く")).toBeGreaterThan(text.indexOf("経路"));
    expect(text.indexOf("  c: 届く")).toBeLessThan(text.indexOf("根拠のない主張"));
  });

  it("route-single の報告は、経路が1本なら中間の主張を並べずに1行で書く", async () => {
    const text = formatArgueReport(await readReport("route-single"));

    expect(text).toContain("c: 経路は1本(中間の主張 2 個をすべて通る)");
    expect(text).not.toContain("m1(結論 c)");
    expect(text).not.toContain("m2(結論 c)");
  });

  it("route-blocked の報告は、道をふさいでいる主張を書く", async () => {
    expect(formatArgueReport(await readReport("route-blocked"))).toContain("c: 届かない(道をふさいでいる主張: m1)");
  });

  it("仮定の解消を書き忘れた論証は、道をふさいでいる主張はないと書く", async () => {
    const text = formatArgueReport(await runArgue(forgotDischarge));

    expect(text).toContain("notA: 届かない(道をふさいでいる主張はない。仮定の解消か循環を確かめる)");
  });

  it("unused-claims の報告は、どこにも使われない主張の節にその主張を書く", async () => {
    const text = formatArgueReport(await readReport("unused-claims"));

    expect(text).toContain("  どこにも使われない主張: q, z");
  });

  it("8つの見出しがこの順で出て、空の項目は (なし)", async () => {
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
