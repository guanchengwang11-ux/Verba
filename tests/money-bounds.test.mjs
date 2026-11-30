import assert from "node:assert/strict";
import test from "node:test";
import { analyzeFactualConstraints, evaluateFactualConstraints } from "../factual-constraint-protection.mjs";

function changedBound(source, target, options = { checkMoneyBounds: true }) {
  return evaluateFactualConstraints(target, analyzeFactualConstraints(source, options))
    .some(finding => finding.ruleId === "FACT-MONEY-BOUND-001" && finding.severity === "block");
}

test("preserves equivalent currency bounds across English and Chinese wording and symbols", () => {
  const cases = [
    ["The balance is over 560 USDT.", "余额超过了560泰达币", ">", ">"],
    ["The balance is over 560 USDT.", "余额为560+ USDT", ">", "lower"],
    ["Pay at least $10.50.", "支付金额为１０．５０美元及以上", ">=", ">="],
    ["Pay exactly 1,250 USD.", "支付金额正好为1250美元", "=", "="],
    ["It cannot exceed CAD 250.", "不得超过250加元", "<=", "<="],
    ["It must not be below CAD 250.", "不得低于250加元", ">=", ">="],
    ["Please remit less than 90 USDT.", "请汇款＜90 USDT", "<", "<"],
    ["The fee should be at most 55 US dollars.", "手续费至多为55美元", "<=", "<="],
    ["Withdrawal is available for USD 250 or more.", "提款金额最低为250美元", ">=", ">="],
    ["The balance is below -100 USD.", "余额低于负一百美元", "<", "<"],
    ["Fee: ≥ 100 USDT.", "费用至少为100 USDT", ">=", ">="]
  ];
  for (const [source, translation, expectedSource, expectedTarget] of cases) {
    assert.equal(analyzeFactualConstraints(source, { checkMoneyBounds: true }).moneyBounds[0]?.operator, expectedSource, source);
    assert.equal(analyzeFactualConstraints(translation, { checkMoneyBounds: true }).moneyBounds[0]?.operator, expectedTarget, translation);
    assert.equal(changedBound(source, translation), false, translation);
  }
});

test("blocks changed direction and explicit inclusivity for the same money amount", () => {
  const cases = [
    ["The balance is over 560 USDT.", "余额不足560 USDT"],
    ["Send at least 10.50 USD.", "请发送不多于10.50美元"],
    ["Withdraw under $250.", "提款应至少为250美元"],
    ["It will cost no more than 85 US dollars.", "价格超过85美元"],
    ["Required amount: ≥ 120 USDT.", "要求金额＞120 USDT"],
    ["The credit is less than 90 USDT.", "入账额度为≤90 USDT"],
    ["Pay exactly 100 USDT.", "至少支付100 USDT"],
    ["The balance is below -100 USD.", "余额高于负一百美元"],
    ["Fee: 560+ USDT.", "费用低于560 USDT"],
    ["Fee: 560 USDT or more.", "费用低于560 USDT"],
    ["The first fee is less than 5 USD. The second fee is more than 8 USD.", "第一笔费用超过5美元，第二笔费用不足8美元"]
  ];
  for (const [source, translation] of cases) {
    assert.ok(changedBound(source, translation), translation);
  }
});

test("does not treat unrecognized scope or repeated equal amounts as proven reversals", () => {
  const cases = [
    ["A transfer over 100 USDT has a verification limit below 100 USDT.", "请核实100 USDT以上的转账，限额低于100 USDT"],
    ["The transfer was more than 100 USDT.", "这笔转账高于100 USDT，另有100 USDT的历史记录"],
    ["It may not necessarily be above 100 USDT.", "金额不一定低于100 USDT"],
    ["Send under 100 USDT.", "请发送100 USDT以内的金额"],
    ["We carried over 100 USD.", "我们结转的金额正好是100美元"],
    ["Balance: https://example.test/q?amount=>100USD", "余额查询链接：https://example.test/q?amount=>100USD"],
    ["The balance is below 560 USDT.", "余额是所给上限560 USDT以下"]
  ];
  for (const [source, translation] of cases) {
    assert.equal(changedBound(source, translation), false, translation);
  }
  assert.equal(changedBound("Pay above 90 USD.", "支付低于90美元", {}), false);
});
