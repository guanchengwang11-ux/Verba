import assert from "node:assert/strict";
import test from "node:test";
import { protectEntities } from "../entity-protection.mjs";
import { analyzeSemanticConstraints } from "../semantic-role-protection.mjs";
import { executeTranslationPolicy } from "../translation-policy.mjs";

async function runPolicy(source, candidates, mode, direction = "enToZh") {
  const input = protectEntities(source);
  const semanticConstraints = analyzeSemanticConstraints({
    originalText: source, protectedText: input.text, direction, entityMap: input.entityMap
  });
  const instructions = [];
  const result = await executeTranslationPolicy({
    sourceText: source, mode, entityMap: input.entityMap, semanticConstraints,
    generate: async ({ attempt, correctionInstruction }) => {
      instructions.push(correctionInstruction);
      return { translation: candidates[attempt], englishMeaning: source };
    }
  });
  return { translation: result.translation, instructions };
}

test("English-to-Chinese passes faithful alternatives once and repairs only explicit contradictions", async () => {
  const pairs = [
    ["More than 560 USDT is required.", "所需金额超过560 USDT", "所需金额不足560 USDT", "currency_bound_changed"],
    ["The service fee is 10%.", "服务费率为100‰", "服务费率为10‰", "rate_value_or_unit_changed"],
    ["The rate increased by 0.5 percentage points.", "费率提高了0.5个百分点", "费率提高了0.5%", "rate_value_or_unit_changed"],
    ["I paid you 70 USD.", "我向您支付了70美元", "您向我支付了70美元", "money_flow_reversed"],
    ["I don't owe you any money.", "我不欠你钱", "你不欠我钱", "money_flow_reversed"],
    ["We transferred 80 USDT from account VA-17 to account VB-31.",
      "我们从账户VA-17转了80 USDT到账户VB-31", "我们从账户VB-31转了80 USDT到账户VA-17", "money_flow_reversed"],
    ["The principal is 580 USD; the interest is 25 USD.", "本金为580美元，利息为25美元",
      "本金为25美元，利息为580美元", "principal_interest_swapped"],
    ["Please remind Marco to submit the application.", "请提醒 Marco 别忘了提交申请",
      "请提醒 Marco 不要提交申请", "negation_added"]
  ];
  for (const [source, faithful, wrong, code] of pairs) {
    for (const mode of ["chat", "email", "neutral"]) {
      const first = await runPolicy(source, [faithful], mode);
      assert.equal(first.translation, faithful, source);
      assert.deepEqual(first.instructions, [""], source);
      const corrected = await runPolicy(source, [wrong, faithful], mode);
      assert.equal(corrected.translation, faithful, source);
      assert.equal(corrected.instructions.length, 2, source);
      assert.ok(corrected.instructions[1].includes(code), source);
    }
  }
});

test("unclear phrasing and equivalent scope avoid the critical retry", async () => {
  for (const [source, target] of [
    ["I asked Alice to keep the case open.", "我请 Alice 暂时不要结案"],
    ["We require more than 560 USDT.", "我们要求560 USDT以上"],
    ["A payment of 70 USD was sent by me to you.", "我向您支付了70美元"],
    ["I do not owe you any money.", "我不需要付款"],
    ["The new rate is 10%.", "新费率是一成"]
  ]) {
    assert.deepEqual((await runPolicy(source, [target], "neutral")).instructions, [""], source);
  }
});
