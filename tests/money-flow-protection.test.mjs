import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMoneyFlow, evaluateMoneyFlow } from "../money-flow-protection.mjs";

function evaluate(source, target) {
  return evaluateMoneyFlow(target, analyzeMoneyFlow(source));
}

test("detects exact reversals of separately stated payers, creditors and originating accounts", () => {
  const cases = [
    ["I paid you 50 USD.", "我给您付了50美元", "您给我付了50美元"],
    ["I paid you 50 USD.", "我付给了你50美元", "你把50美元付给了我"],
    ["I paid Alice Brown one hundred US dollars.", "我给Alice Brown付了一百美元", "Alice Brown给我付了一百美元"],
    ["I transferred 84.50 USDT to you.", "我转了84.50 USDT给你", "你转了84.50 USDT给我"],
    ["Alice refunded Malik 25 USD.", "Alice给Malik退还了25美元", "Malik给Alice退还了25美元"],
    ["She owes me 40 USDT.", "她欠我40 USDT", "我欠她40 USDT"],
    ["Please transfer 75 USDT from account ACCT-17 to account ACCT-29.",
      "请从账户ACCT-17转75 USDT到账户ACCT-29", "请从账户ACCT-29转75 USDT到账户ACCT-17"]
  ];
  for (const [source, correct, reversed] of cases) {
    assert.deepEqual(evaluate(source, correct), [], source);
    assert.deepEqual(evaluate(source, reversed), [
      { code: "money_flow_reversed", ruleId: "FACT-FLOW-001", severity: "block" }
    ], source);
  }
});

test("blocks reversed roles in an explicit no-debt statement while allowing omitted or indirect wording", () => {
  const source = "I don't owe you any money.";
  for (const faithful of ["我不欠你钱", "我没有欠您", "我不用付钱"]) {
    assert.deepEqual(evaluate(source, faithful), [], faithful);
  }
  assert.equal(evaluate(source, "你不欠我钱")[0]?.ruleId, "FACT-FLOW-001");
  assert.deepEqual(evaluate(source, "你要给我钱"), []);
  assert.equal(evaluate("I do not owe you 50 USD.", "你没有欠我50美元")[0]?.ruleId, "FACT-FLOW-001");
});

test("matches unique payments across reordering and separates refunds of the same value", () => {
  const source = "I paid you 50 USD, and you paid me 30 USD.";
  assert.deepEqual(evaluate(source, "你给我付了30美元，我给你付了50美元"), []);
  assert.equal(evaluate(source, "我给你付了30美元，你给我付了50美元")[0]?.ruleId, "FACT-FLOW-001");
  assert.deepEqual(evaluate("I paid you 50 USD; you refunded me 50 USD.", "你退还了50美元给我，我付了50美元给你"), []);
});

test("detects exchanged principal and interest without comparing similar amounts loosely", () => {
  const source = "The principal is 500 USD, and the interest is 20 USD.";
  assert.deepEqual(evaluate(source, "利息为20美元，本金为500美元"), []);
  assert.deepEqual(evaluate(source, "本金为20美元，利息为500美元"), [
    { code: "principal_interest_swapped", ruleId: "FACT-FLOW-002", severity: "block" }
  ]);
  assert.deepEqual(evaluate(source, "本金和利息分别为500美元、20美元"), []);
  assert.deepEqual(evaluate("The principal is 20 USD; the interest is 20 USD.", "利息为20美元，本金为20美元"), []);
});

test("abstains on unpaired roles, unstated actors, conditional or negative examples and ambiguous duplicates", () => {
  const cases = [
    ["I paid you 50 USD.", "这50美元已由我支付给您"],
    ["I paid you 50 USD.", "已支付50美元给您"],
    ["I don't owe you 50 USD.", "我不欠你这50美元，不需要付款"],
    ["If I paid you 50 USD, you paid me 50 USD right away.", "如果我付了50美元给你，你就立刻付给我50美元"],
    ["I paid you 50 USD. You paid me 50 USD.", "你付给我50美元，我付给你50美元"],
    ["She said, “I paid you 50 USD.”", "她说已经付给对方50美元"],
    ["I paid you 50 USD.", "你付给了我50加元"]
  ];
  for (const [source, target] of cases) assert.deepEqual(evaluate(source, target), [], source);
});
