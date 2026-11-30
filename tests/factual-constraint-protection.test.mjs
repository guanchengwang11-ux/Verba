import assert from "node:assert/strict";
import test from "node:test";
import { analyzeFactualConstraints, evaluateFactualConstraints, extractCurrencies, extractDates } from "../factual-constraint-protection.mjs";

function evaluate(source, translation) {
  return evaluateFactualConstraints(translation, analyzeFactualConstraints(source));
}

test("accepts a signed English amount and an exact spelled-out decimal from provider output", () => {
  const source = "上次账户余额是负一百美元，本次收到５０．２５美元。目前仍未结清。";
  const translation = "The previous account balance was negative one hundred US dollars, and fifty and twenty-five hundredths US dollars was received this time. It is still currently unsettled.";
  assert.deepEqual(evaluate(source, translation), []);
  for (const corrupted of [
    translation.replace("negative one hundred", "one hundred"),
    translation.replace("twenty-five hundredths", "twenty-six hundredths"),
    translation.replace("negative one hundred US dollars", "negative one hundred Canadian dollars")
  ]) {
    assert.ok(evaluate(source, corrupted).some(finding => finding.ruleId === "FACT-CURRENCY-001" && finding.severity === "block"), corrupted);
  }
});

test("accepts equivalent amount, quantity, and localized date formatting", () => {
  assert.deepEqual(evaluate("Send 1,000 USDT on 2026-09-10", "请在2026年9月10日发送一千USDT"), []);
  assert.deepEqual(evaluate("Please send 3 files", "请发送三份文件"), []);
  assert.deepEqual(evaluate("请发送一百USDT", "Please send one hundred USDT"), []);
  assert.deepEqual(evaluate("请发送三份文件", "Please send three files"), []);
});

test("blocks changed amounts, currencies, quantities, and explicit dates", () => {
  assert.ok(evaluate("Send 100 USDT", "发送200 USDT").some((item) => item.ruleId === "FACT-CURRENCY-001" && item.severity === "block"));
  assert.ok(evaluate("Send 100 USDT", "发送100 USD").some((item) => item.ruleId === "FACT-CURRENCY-001" && item.severity === "block"));
  assert.ok(evaluate("Please send 3 files", "请发送4份文件").some((item) => item.ruleId === "FACT-NUMBER-001" && item.severity === "block"));
  assert.ok(evaluate("Send it on 2026-09-10", "请在2026年9月11日发送").some((item) => item.ruleId === "FACT-DATE-001" && item.severity === "block"));
});

test("marks an unrecognized date expression as uncertain instead of fabricating certainty", () => {
  const findings = evaluate("Send it on September 10, 2026", "请在下个结算日发送");
  assert.deepEqual(findings, [{ code: "date_expression_unverified", ruleId: "FACT-DATE-002", severity: "warning" }]);
});

test("recognizes spelled-out quantities across nouns and prefix currency codes", () => {
  const source = "Each of the three employees should receive NGN 20,000, making NGN 60,000 in total.";
  assert.deepEqual(evaluate(source, "三名员工每人应领20,000奈拉，总共60,000奈拉"), []);
  assert.deepEqual(evaluate(source, "这三位员工每人应得NGN20,000，总计NGN60,000"), []);
  assert.ok(evaluate(source, "三名员工每人应领20,000奈拉，总共50,000奈拉").some(f => f.severity === "block"));
  assert.deepEqual(evaluate("Four contractors receive USD 1,200", "四名承包商收到1,200美元"), []);
  assert.deepEqual(evaluate("We paid them USD 1,250.50, but they refunded only USD 1,205.50.", "我们付给他们USD1,250.50，但他们只退还USD1,205.50"), []);
});

test("incomplete numeric extraction is uncertain, not a proven value reversal", () => {
  const result = evaluate("Send three files", "把文件发过来");
  assert.deepEqual(result, [{code:"numeric_expression_unverified",ruleId:"FACT-NUMBER-002",severity:"warning"}]);
  assert.ok(evaluate("Send three files", "发四份文件").some(f=>f.severity==="block"));
});

test("mixed coefficients and Chinese scale units preserve currency values", () => {
  for (const amount of ["2万5千", "2.5万", "25千"]) {
    assert.deepEqual(evaluate("I owe you NGN 25,000.", `我欠你${amount}奈拉。`), [], amount);
  }
  assert.deepEqual(evaluate("Each of the three employees should receive NGN 20,000, making NGN 60,000 in total.", "每位员工应获得2万奈拉，三人共6万奈拉。"), []);
  assert.ok(evaluate("I owe you NGN 25,000.", "我欠你2万6千奈拉。").some(f => f.severity === "block"));
  assert.ok(evaluate("I owe you NGN 25,000.", "我欠你2.5万美元。").some(f => f.severity === "block"));
  assert.deepEqual(evaluate("Pay NGN 20100", "付2.01万奈拉"), []);
  assert.deepEqual(evaluate("Pay USD 1250.50", "付1.2505千美元"), []);
});

test("recognizes full-width decimal amounts without changing original source spans", () => {
  const text = "转账金额为１００．５０USDT，仍待处理";
  const [amount] = extractCurrencies(text);
  assert.equal(amount.value, "USDT:100.5");
  assert.equal(text.slice(amount.start, amount.end), "１００．５０USDT");
  assert.deepEqual(evaluate("Pay 100.5 USDT", text), []);
  assert.ok(evaluate("Pay 100.5 USDT", text.replace("５０", "５１")).some(f => f.ruleId === "FACT-CURRENCY-001"));
});

test("negative Chinese amounts remain negative when digits or number words are translated", () => {
  assert.deepEqual(evaluate("The net result was -100 USD", "净结果为负一百美元"), []);
  assert.deepEqual(evaluate("净结果是負１００美元", "The net result is -100 USD"), []);
  assert.deepEqual(evaluate("损失为负2万5千奈拉", "The loss is -25,000 Naira"), []);
  assert.ok(evaluate("净结果是负一百美元", "The net result is 100 USD").some(f => f.ruleId === "FACT-CURRENCY-001"));
});

test("recognizes day-first numeric dates when month-first is impossible", () => {
  assert.deepEqual(evaluate("Pay before 28/11/2026", "请在2026年11月28日之前支付"), []);
  assert.deepEqual(evaluate("请在2026年11月28日之前付款", "Please pay before 11/28/2026"), []);
  assert.ok(evaluate("Pay before 28/11/2026", "请在2026年11月29日之前支付").some(f => f.ruleId === "FACT-DATE-001"));
});

test("shared-year English ranges preserve both dates, including a second month", () => {
  assert.deepEqual(evaluate("Please submit November 28 to 30, 2026", "请于2026年11月28日至30日提交"), []);
  assert.deepEqual(evaluate("Process November 30–December 2, 2026", "于2026年11月30日至12月2日期间处理"), []);
  assert.ok(evaluate("Please submit November 28 to 30, 2026", "请于2026年11月29日至30日提交").some(f => f.ruleId === "FACT-DATE-001"));
  assert.deepEqual(extractDates("December 30 to January 2, 2026").map(date => date.value), ["2026-1-2"]);
});
