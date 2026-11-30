import assert from "node:assert/strict";
import test from "node:test";
import { protectEntities } from "../entity-protection.mjs";
import {
  analyzeSemanticConstraints,
  buildSemanticConstraintInstruction,
  evaluateSemanticRoles,
  validateSemanticRoles
} from "../semantic-role-protection.mjs";

function analyze(source, direction = "enToZh") {
  const protectedInput = protectEntities(source);
  const constraints = analyzeSemanticConstraints({ originalText: source, protectedText: protectedInput.text, direction, entityMap: protectedInput.entityMap });
  return { protectedInput, constraints };
}

test("extracts the listener-to-David delegation frame", () => {
  const { constraints } = analyze("Could you please ask David to check this?");
  assert.equal(constraints.relationFrame.outerActor.kind, "listener");
  assert.equal(constraints.relationFrame.explicitListener, true);
  assert.equal(constraints.relationFrame.relation, "ask");
  assert.equal(constraints.relationFrame.target.original, "David");
  assert.equal(constraints.relationFrame.action, "check this");
});

test("extracts ask, tell, remind, let, have, want, and need relationships", () => {
  const cases = [
    ["Please tell Nana to contact David", "tell", "Nana"],
    ["Remind David to send the file", "remind", "David"],
    ["I asked David to contact Nana", "ask", "David"],
    ["I let David check this", "let", "David"],
    ["We have David review this", "have", "David"],
    ["I want David to review this", "want", "David"],
    ["I need David to review this", "need", "David"]
  ];
  for (const [source, relation, target] of cases) {
    const frame = analyze(source).constraints.relationFrame;
    assert.equal(frame?.relation, relation, source);
    assert.equal(frame?.target?.original, target, source);
  }
});

test("rejects turning an indirect request into direct address", () => {
  const { constraints } = analyze("Could you please ask David to check this?");
  const issues = validateSemanticRoles({
    translation: "David，麻烦帮忙看下这个",
    englishMeaning: "David, could you please help look at this",
    constraints
  });
  assert.ok(issues.includes("target_became_direct_addressee"));
  assert.ok(issues.includes("delegation_relation_missing"));
  assert.ok(issues.includes("meaning_target_became_direct_addressee"));
});

test("accepts the correct listener-to-David relationship and English meaning", () => {
  const { constraints } = analyze("Could you please ask David to check this?");
  assert.deepEqual(validateSemanticRoles({
    translation: "麻烦你让David看一下这个",
    englishMeaning: "You are politely asking the listener to ask David to check something.",
    constraints
  }), []);
});

test("protects negation, time, condition, modality, and completion", () => {
  const negative = analyze("Don't ask David to check this").constraints;
  assert.ok(validateSemanticRoles({ translation: "让David检查这个", englishMeaning: "Ask David to check this", constraints: negative }).includes("negation_missing"));

  const tomorrow = analyze("Ask David to check this tomorrow").constraints;
  assert.ok(validateSemanticRoles({ translation: "让David检查这个", englishMeaning: "Ask David to check this", constraints: tomorrow }).includes("time_tomorrow_missing"));

  const conditional = analyze("If Nana agrees, ask David to proceed").constraints;
  assert.ok(validateSemanticRoles({ translation: "让David继续处理", englishMeaning: "Ask David to proceed", constraints: conditional }).includes("condition_missing"));

  const possibility = analyze("David may need to check this").constraints;
  const modalityIssues = validateSemanticRoles({ translation: "David必须检查这个", englishMeaning: "David must check this", constraints: possibility });
  assert.ok(modalityIssues.includes("possibility_missing"));
  assert.ok(modalityIssues.includes("possibility_strengthened"));

  const completed = analyze("David has already checked this").constraints;
  assert.ok(validateSemanticRoles({ translation: "让David检查这个", englishMeaning: "Ask David to check this", constraints: completed }).includes("time_already_missing"));
});

test("builds a high-priority semantic instruction with hidden entity tokens", () => {
  const { constraints } = analyze("Could you please ask David to check this?");
  const instruction = buildSemanticConstraintInstruction(constraints);
  assert.match(instruction, /accuracy has higher priority than naturalness/i);
  assert.match(instruction, /asking the listener to ask \[\[VERBA_ENTITY_0\]\]/i);
  assert.match(instruction, /Do not turn it into a direct request/i);
  assert.match(instruction, /englishMeaning field must independently restate/i);
});

test("treats missing lexical evidence as uncertain warnings", () => {
  const later = analyze("I would be traveling later today").constraints;
  const laterResult = evaluateSemanticRoles({ translation: "我今天晚一点出发", englishMeaning: "I would travel later today", constraints: later });
  assert.equal(laterResult.outcome, "warning");
  assert.ok(laterResult.warnings.some((item) => item.code === "time_later_missing"));

  const omittedSubject = analyze("I asked David to contact Nana").constraints;
  const subjectResult = evaluateSemanticRoles({ translation: "让David联系Nana", englishMeaning: "I asked David to contact Nana", constraints: omittedSubject });
  assert.equal(subjectResult.outcome, "warning");
  assert.ok(subjectResult.warnings.some((item) => item.code === "speaker_role_missing"));
});

test("allows natural order and polite paraphrases when roles remain intact", () => {
  const { constraints } = analyze("Could you please ask David to check this?");
  for (const translation of ["麻烦你请David看下这个", "方便的话，请David帮忙确认一下这个"]) {
    const result = evaluateSemanticRoles({ translation, englishMeaning: "You are asking the listener to ask David to check this", constraints });
    assert.notEqual(result.outcome, "block", translation);
  }
});

test("blocks explicit polarity, time-direction, modality, completion, and role reversals", () => {
  const negative = analyze("Don't ask David to check this").constraints;
  assert.ok(evaluateSemanticRoles({ translation: "让David检查这个", englishMeaning: "Ask David to check this", constraints: negative }).blocking.some((item) => item.code === "negation_reversed"));

  const later = analyze("Ask David to check this later").constraints;
  assert.ok(evaluateSemanticRoles({ translation: "让David之前检查这个", englishMeaning: "Ask David to check this before", constraints: later }).blocking.some((item) => item.code === "time_direction_reversed"));

  const relation = analyze("Nana asked David to check this").constraints;
  assert.ok(evaluateSemanticRoles({ translation: "David让Nana检查这个", englishMeaning: "David asked Nana to check this", constraints: relation }).blocking.some((item) => item.code === "actor_target_reversed"));

  const possibility = analyze("David may need to check this").constraints;
  assert.ok(evaluateSemanticRoles({ translation: "David必须检查这个", englishMeaning: "David must check this", constraints: possibility }).blocking.some((item) => item.code === "possibility_strengthened"));

  const completed = analyze("David has already checked this").constraints;
  assert.ok(evaluateSemanticRoles({ translation: "让David检查这个", englishMeaning: "Ask David to check this", constraints: completed }).blocking.some((item) => item.code === "completion_reversed_to_request"));
});

test("keeps Mandarin questions and positive reminders distinct from negated actions", () => {
  const evaluate = (source, translation) => evaluateSemanticRoles({ translation, englishMeaning: source, constraints: analyze(source).constraints });
  const cases = [
    ["I asked Alice to confirm whether your card is active.", "我请 Alice 确认你的卡能不能用"],
    ["I asked Alice to double-check the account wasn’t blocked.", "我请 Alice 再确认账户未被封锁"],
    ["I asked Alice to confirm the case can't be closed until Monday.", "我请 Alice 确认这件事最早周一才可结案"],
    ["Please remind Alice to submit the file.", "请提醒 Alice 别忘了提交文件"]
  ];
  for (const [source, translation] of cases) assert.deepEqual(evaluate(source, translation).blocking, [], source);
  assert.ok(evaluate("Please remind Alice to submit the file.", "请提醒 Alice 不要提交文件").blocking.some(item => item.code === "negation_added"));
  assert.ok(evaluate("Don’t remind Alice to submit the file.", "提醒 Alice 别忘了提交文件").blocking.some(item => item.code === "negation_reversed"));
  assert.ok(evaluate("I told Alice to not submit the file.", "我请 Alice 提交文件").blocking.some(item => item.code === "negation_reversed"));
});

test("delegation polarity needs evidence in the named participant's action clause", () => {
  const evaluate = (source, translation) => evaluateSemanticRoles({
    translation,
    englishMeaning: source,
    constraints: analyze(source).constraints
  });
  const cases = [
    ["I asked Alice to keep the case open.", "我请 Alice 暂时不要结案"],
    ["Please tell Alicia to keep the PIN unchanged.", "请告诉 Alicia PIN 码保持不变"],
    ["I asked José García to submit the report. The amount remains the same.", "我请 José García 提交报告，金额不变"],
    ["Please remind Alice to submit the report.", "请提醒 Alice 别忘了提交报告"]
  ];
  for (const [source, translation] of cases) assert.deepEqual(evaluate(source, translation).blocking, [], source);
  const reversals = [
    ["I asked Alice to check the receipt.", "我没请 Alice 核对收据", "negation_added"],
    ["Please remind Alice to submit the report.", "请提醒 Alice 暂时不要提交报告", "negation_added"],
    ["Don't tell José García to submit it. The link hasn't arrived yet.", "请告诉 José García 提交，链接还没到", "negation_reversed"],
    ["I asked Alice to not send the receipt.", "我请 Alice 发出收据", "negation_reversed"]
  ];
  for (const [source, translation, code] of reversals) assert.ok(
    evaluate(source, translation).blocking.some(finding => finding.code === code), source
  );
});

test("keeps obligation and possibility distinct across translation clauses", () => {
  const evaluate = (source, translation) => evaluateSemanticRoles({ translation, englishMeaning: source, constraints: analyze(source).constraints });
  assert.deepEqual(evaluate("You must send the receipt, but the review may take two days.", "你必须发来收据，审核可能需要两天").blocking, []);
  assert.deepEqual(evaluate("You must submit the form. The review could take a while.", "你必须提交表格，审核可能需要一段时间").blocking, []);
  assert.deepEqual(evaluate("She may not pay the fee. He definitely will.", "她可能不会付这笔费用，他肯定会付").blocking, []);
  assert.ok(evaluate("You must submit the form.", "你可能需要提交表格").blocking.some(item => item.code === "obligation_weakened"));
  assert.ok(evaluate("The review may take two days.", "审核肯定要两天").blocking.some(item => item.code === "possibility_strengthened"));
  assert.ok(evaluate("You must send the receipt, but the review may take two days.", "你必须发来收据，审核必须花两天").blocking.some(item => item.code === "possibility_strengthened"));
  assert.ok(evaluate("You may send the file, but the deadline is Friday.", "你必须发送文件，截止日期可能是周五").blocking.some(item => item.code === "possibility_strengthened"));
  assert.ok(evaluate("You may have to send the file. The deadline is Friday.", "你必须发送文件，截止日期可能是周五").blocking.some(item => item.code === "possibility_strengthened"));
});

test("recognizes later expressed as a duration followed by 后", () => {
  const source = "I can reply two hours later after the earlier payment clears.";
  const constraints = analyze(source).constraints;
  const result = evaluateSemanticRoles({ translation: "之前的付款一旦到账，我可以两小时后回复", englishMeaning: source, constraints });
  assert.deepEqual(result.blocking, []);
  assert.ok(!result.warnings.some(item => item.code === "time_later_missing"));
});
