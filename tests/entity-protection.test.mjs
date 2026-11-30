import assert from "node:assert/strict";
import test from "node:test";
import {
  buildEntityProtectionInstruction,
  detectEntities,
  findEntityRestorationIssues,
  isPreserveExactlyGlossaryEntry,
  protectEntities,
  restoreEntities
} from "../entity-protection.mjs";

test("replaces every entity in the reported failing sentence with program-level placeholders", () => {
  const protectedInput = protectEntities("Nana asked David to check the Bybit UID.");
  assert.equal(protectedInput.text, "[[VERBA_ENTITY_0]] asked [[VERBA_ENTITY_1]] to check the [[VERBA_ENTITY_2]] [[VERBA_ENTITY_3]].");
  assert.deepEqual(protectedInput.entityMap.map(({ original, type }) => ({ original, type })), [
    { original: "Nana", type: "possibleName" },
    { original: "David", type: "possibleName" },
    { original: "Bybit", type: "brand" },
    { original: "UID", type: "acronym" }
  ]);
});

test("detects names, multi-word names, brands, acronyms, accounts, and identifiers", () => {
  const text = "Muyiwa told Lin Zhang to contact Wang Guancheng to check Bybit Binance OKX KCEX OpenAI Google DeepSeek Ajuba UID KYC KYB AML API P&L VIP SOP FAQ @David @nana123 user@example.com https://example.com CASE-20260907 987654";
  const entities = detectEntities(text).map((entity) => entity.value);
  for (const value of ["Muyiwa", "Lin Zhang", "Wang Guancheng", "Bybit", "Binance", "OKX", "KCEX", "OpenAI", "Google", "DeepSeek", "Ajuba", "UID", "KYC", "KYB", "AML", "API", "P&L", "VIP", "SOP", "FAQ", "@David", "@nana123", "user@example.com", "https://example.com", "CASE-20260907", "987654"]) {
    assert.ok(entities.includes(value), `expected ${value} to be protected`);
  }
});

test("excludes common sentence starters, weekdays, and language names", () => {
  const entities = detectEntities("Please check the report. Hello David. English is used on Monday. Send the file. Review and Confirm it.").map((entity) => entity.value);
  assert.ok(entities.includes("David"));
  for (const value of ["Please", "Hello", "English", "Monday", "Send", "Review", "Confirm"]) assert.ok(!entities.includes(value), `did not expect ${value}`);
});

test("restores exact and mildly altered placeholder formats", () => {
  const { entityMap } = protectEntities("Nana asked David to check Bybit UID");
  const output = "**[[VERBA_ENTITY_0]]**让 VERBA\\_ENTITY\\_1 检查 __VERBA_ENTITY_2__ 的 `VERBA ENTITY 3`";
  assert.equal(restoreEntities(output, entityMap), "Nana让 David 检查 Bybit 的 UID");
});

test("protects complete Latin names with accents, combining marks and apostrophes", () => {
  for (const name of ["José", "Élodie", "Ame\u0301lie", "O’Connor", "José García"]) {
    const source = "Please contact " + name + ".";
    const protectedInput = protectEntities(source);
    assert.deepEqual(protectedInput.entityMap.map(entity => entity.original), [name], source);
    assert.equal(restoreEntities(protectedInput.text, protectedInput.entityMap), source);
    assert.deepEqual(findEntityRestorationIssues("请联系" + name + "确认", protectedInput.entityMap), []);
    assert.ok(findEntityRestorationIssues("请联系X" + name, protectedInput.entityMap).length);
  }
  assert.equal(protectEntities("Café opens at noon.").text, "Café opens at noon.");
});

test("validates explicitly labelled short IDs and dotted usernames as whole values", () => {
  const source = "UID: 007\nOrder ID: A-7\nUsername: jane.doe";
  const { entityMap } = protectEntities(source);
  const correct = "UID：007，订单ID：A-7，用户名：jane.doe";
  assert.deepEqual(findEntityRestorationIssues(correct, entityMap), []);
  for (const [value, changed] of [["007", "008"], ["A-7", "A-8"], ["jane.doe", "jane_do"]]) {
    assert.ok(findEntityRestorationIssues(correct.replace(value, changed), entityMap)
      .some(issue => issue.original === value));
  }
  assert.ok(!protectEntities("UID: unknown").entityMap.some(entity => entity.original === "unknown"));
});

test("detects missing, duplicated, and leaked placeholders", () => {
  const { entityMap } = protectEntities("Nana asked David");
  assert.deepEqual(findEntityRestorationIssues("Nana询问David", entityMap), []);
  assert.equal(findEntityRestorationIssues("娜娜询问David", entityMap)[0].original, "Nana");
  assert.equal(findEntityRestorationIssues("Nana询问David和David", entityMap)[0].original, "David");
  assert.ok(findEntityRestorationIssues("Nana询问[[VERBA_ENTITY_1]]", entityMap).some((issue) => issue.placeholderLeak));
});

test("allows a protected name to recur in its source possessive context", () => {
  const source = "We sent the funds to Rapira. They failed Rapira’s AML screening.";
  const { entityMap } = protectEntities(source);
  const repeated = "我们把资金转给了 Rapira，资金没有通过 Rapira 的 AML 审查";
  const referenced = "我们把资金转给了 Rapira，资金没有通过该平台的 AML 审查";
  assert.deepEqual(findEntityRestorationIssues(repeated, entityMap), []);
  assert.deepEqual(findEntityRestorationIssues(referenced, entityMap), []);
  assert.ok(findEntityRestorationIssues(referenced.replace("Rapira", "该平台"), entityMap)
    .some((issue) => issue.original === "Rapira"));
  assert.ok(findEntityRestorationIssues(repeated + "，请联系 Rapira", entityMap)
    .some((issue) => issue.original === "Rapira"));

  const explicit = protectEntities(source, [{ source: "Rapira", preserveExactly: true }]).entityMap;
  assert.ok(findEntityRestorationIssues(referenced, explicit).some((issue) => issue.original === "Rapira"));

  const homograph = protectEntities("Call Apple. Eat an Apple.").entityMap;
  assert.deepEqual(findEntityRestorationIssues("给 Apple 打电话，吃个苹果", homograph), []);
  assert.ok(findEntityRestorationIssues("给 Apple 打电话，吃个 Apple", homograph)
    .some((issue) => issue.original === "Apple"));
});

test("does not count money units towards a standalone protected currency acronym", () => {
  const source = "The settlement currency is USDT. We sent 12.50 USDT and 8 USDT.";
  const { entityMap } = protectEntities(source);
  const faithful = "结算币种为 USDT，我们转出了 12.50 USDT 和 8 USDT";
  assert.deepEqual(findEntityRestorationIssues(faithful, entityMap), []);
  assert.ok(findEntityRestorationIssues("结算币种已确认，我们转出了 12.50 USDT 和 8 USDT", entityMap)
    .some((issue) => issue.original === "USDT" && issue.actualCount === 0));
  assert.ok(findEntityRestorationIssues(faithful + "，币种是 USDT", entityMap)
    .some((issue) => issue.original === "USDT" && issue.actualCount === 2));
});

test("does not count a date's year as an independent identifier", () => {
  const { entityMap } = protectEntities("UID: 2026. Pay by 2026-08-12.");
  const faithful = "UID：2026，请在2026年8月12日之前付款";
  assert.deepEqual(findEntityRestorationIssues(faithful, entityMap), []);
  assert.ok(findEntityRestorationIssues(faithful.replace("UID：2026", "UID：2027"), entityMap)
    .some((issue) => issue.original === "2026" && issue.actualCount === 0));
});

test("gives glossary preserve entries highest priority", () => {
  const glossary = [
    { source: "nana-internal", target: "Do not translate" },
    { source: "David", target: "不翻译" },
    { source: "Bybit", preserveExactly: true },
    { source: "transaction", target: "交易" }
  ];
  const protectedInput = protectEntities("nana-internal asked David to check Bybit transaction", glossary);
  assert.deepEqual(protectedInput.entityMap.map((entity) => entity.original), ["nana-internal", "David", "Bybit"]);
  assert.ok(isPreserveExactlyGlossaryEntry(glossary[0]));
  assert.ok(!isPreserveExactlyGlossaryEntry(glossary[3]));
});

test("preserves tokens while exposing typed original entity context", () => {
  const { entityMap } = protectEntities("Nana checks UID");
  const instruction = buildEntityProtectionInstruction(entityMap);
  assert.match(instruction, /\[\[VERBA_ENTITY_0\]\]/);
  assert.match(instruction, /\[\[VERBA_ENTITY_1\]\]/);
  const dictionary = JSON.parse(instruction.split("\n").at(-1));
  assert.deepEqual(dictionary.map(e => e.original), ["Nana", "UID"]);
  assert.equal(dictionary[0].type, "possibleName");
  assert.equal(restoreEntities(entityMap.map(e => e.token).join(" "), entityMap), "Nana UID");
});
