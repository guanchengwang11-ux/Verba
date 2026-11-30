import assert from "node:assert/strict";
import test from "node:test";
import { analyzeFactualConstraints, evaluateFactualConstraints } from "../factual-constraint-protection.mjs";

const evaluate = (source, target) => evaluateFactualConstraints(target, analyzeFactualConstraints(source, { checkRates: true }));
const blocks = findings => findings.some(({ severity }) => severity === "block");

test("exact ratios accept equivalent percent, per-mille, and written units", () => {
  const equivalents = [
    ["The rate is 10%.", "费率为100‰"],
    ["The rate is 10 percent.", "费率为百分之十"],
    ["The rate is one per cent.", "费率为百分之一"],
    ["The rate is twenty-five per mille.", "费率为２．５％"],
    ["The rate was minus two point five percent.", "费率为负百分之二点五"],
    ["The rate is a 10-percent charge.", "费率为千分之一百"],
    ["The spread fell by five percentage points.", "利差下降了五个百分点"],
    ["The rate ranges from 10% to 20%.", "费率为百分之十至百分之二十"]
  ];
  for (const [source, target] of equivalents) assert.deepEqual(evaluate(source, target), [], `${source} → ${target}`);
});

test("changed rate values, signs and percentage point kinds block without changing money comparisons", () => {
  const changes = [
    ["The fee is 10%.", "费用为10‰"],
    ["The fee is 10‰.", "费用为10%"],
    ["The fee rose five percentage points.", "费用上涨了5%"],
    ["The fee rate is 5%.", "费率为五个百分点"],
    ["The rate was minus two point five percent.", "费率为百分之二点五"],
    ["The rate ranges from 10% to 20%.", "费率为百分之十至百分之三十"]
  ];
  for (const [source, target] of changes) {
    assert.ok(evaluate(source, target).some(f => f.ruleId === "FACT-RATE-001" && f.severity === "block"), `${source} → ${target}`);
  }
  assert.deepEqual(evaluate("USDT 10% APR", "USDT年化利率为10%"), []);
  assert.ok(evaluate("Deposit: 10 USDT. Fee rate: 10%.", "入金10 USD，费率为10%")
    .some(f => f.ruleId === "FACT-CURRENCY-001" && f.severity === "block"));
});

test("rate validation is opt-in and leaves ambiguous wording and unrelated numeric facts distinct", () => {
  const source = "The fee is 10%.";
  const rounded = "费率为一成";
  assert.deepEqual(evaluate(source, rounded), [{ code: "rate_expression_unverified", ruleId: "FACT-RATE-002", severity: "warning" }]);
  assert.equal(blocks(evaluate("The annual rate is 10–20%.", "年费率介于百分之十至二十")), false);
  assert.equal(blocks(evaluateFactualConstraints("费率为10‰", analyzeFactualConstraints(source))), false);
  assert.deepEqual(analyzeFactualConstraints("See https://example.test/r?ratio=10%25 for details.", { checkRates: true }).rates, []);
  assert.ok(evaluate("The fee is 10%; please review 2 cases.", "费率为百分之十，请核查3个案例")
    .some(f => f.ruleId === "FACT-NUMBER-001" && f.severity === "block"));
});
