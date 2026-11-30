import { extractCurrencies } from "./factual-constraint-protection.mjs";

const latinWord = String.raw`[\p{Script=Latin}\p{M}]+(?:['’-][\p{Script=Latin}\p{M}]+)*`;
const latinActor = String.raw`${latinWord}(?:[ \t]+${latinWord}){0,2}`;
const chineseActor = String.raw`(?:我们|我|你们|您们|你|您|他|她|${latinActor})`;
const accountId = "[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*";
const englishVerb = "(?:pay|paid|send|sent|transfer(?:red)?|refund(?:ed)?|return(?:ed)?|owe[ds]?)";
const chineseVerb = "(?:支付|付款|付|转账|转款|转|汇款|汇|打款|退还|退款|退|欠)";
const englishAspect = "(?:(?:already|have|has|had|will)[ \\t]+)*";
const chineseAspect = "(?:(?:已经|已|将|会)\\s*)*";
const amountSlot = "\x01";
const englishFlow = [
  // Explicit account-to-account direction, with or without a stated operator.
  new RegExp(String.raw`^(?:Please[ \t]+|(?:${latinActor})[ \t]+)?${englishAspect}(?<action>transfer(?:red)?|send|sent)[ \t]+${amountSlot}[ \t]+from[ \t]+(?:the[ \t]+)?account[ \t]+(?<from>${accountId})[ \t]+to[ \t]+(?:the[ \t]+)?account[ \t]+(?<to>${accountId})$`, "iu"),
  new RegExp(String.raw`^(?<from>${latinActor})[ \t]+${englishAspect}(?<action>${englishVerb})[ \t]+${amountSlot}[ \t]+to[ \t]+(?<to>${latinActor})$`, "iu"),
  new RegExp(String.raw`^(?<from>${latinActor})[ \t]+${englishAspect}(?<action>${englishVerb})[ \t]+(?<to>${latinActor})[ \t]+${amountSlot}$`, "iu")
];
const chineseFlow = [
  new RegExp(String.raw`^(?:请\s*|(?:${chineseActor})\s*)?${chineseAspect}(?:从|由)\s*(?:账户|账号)\s*(?<from>${accountId})\s*(?:往|向|给|到|至)\s*(?:账户|账号)\s*(?<to>${accountId})\s*(?<action>转账|转款|划转|转入|转|汇入|汇)(?:了)?\s*${amountSlot}$`, "u"),
  new RegExp(String.raw`^(?:请\s*|(?:${chineseActor})\s*)?${chineseAspect}(?:从|由)\s*(?:账户|账号)\s*(?<from>${accountId})\s*(?<action>转账|转款|划转|转出|转|汇出|汇)(?:了)?\s*${amountSlot}\s*(?:给|到|至)\s*(?:账户|账号)\s*(?<to>${accountId})$`, "u"),
  new RegExp(String.raw`^(?<from>${chineseActor})\s*${chineseAspect}(?:向|给)\s*(?<to>${chineseActor})\s*(?<action>${chineseVerb})(?:了)?\s*${amountSlot}$`, "u"),
  new RegExp(String.raw`^(?<from>${chineseActor})\s*${chineseAspect}(?<action>${chineseVerb})(?:了)?\s*${amountSlot}\s*(?:给|向)\s*(?<to>${chineseActor})$`, "u"),
  new RegExp(String.raw`^(?<from>${chineseActor})\s*${chineseAspect}(?<action>${chineseVerb})给(?:了)?\s*(?<to>${chineseActor})\s*${amountSlot}$`, "u"),
  new RegExp(String.raw`^(?<from>${chineseActor})\s*${chineseAspect}(?:把|将)\s*${amountSlot}\s*(?<action>${chineseVerb})给了?\s*(?<to>${chineseActor})$`, "u"),
  new RegExp(String.raw`^(?<from>${chineseActor})\s*(?:还|仍)?\s*(?<action>欠)\s*(?<to>${chineseActor})\s*${amountSlot}$`, "u")
];
const englishAmountRole = /^(?:the[ \t]+)?(?<role>principal|interest)[ \t]+(?:is|was|amounts?[ \t]+to)[ \t]+\x01$/iu;
const chineseAmountRole = /^(?<role>本金|利息)(?:金额)?(?:为|是|有)\s*\x01$/u;
const englishNoDebt = new RegExp(String.raw`^(?<from>${latinActor})[ \t]+(?:don['’]t|doesn['’]t|didn['’]t|(?:do|does|did)[ \t]+not)[ \t]+owe[ \t]+(?<to>${latinActor}?)[ \t]+(?:(?:any[ \t]+)?money|${amountSlot})$`, "iu");
const chineseNoDebt = new RegExp(String.raw`^(?<from>${chineseActor})\s*(?:并)?(?:不|没有|没)欠\s*(?<to>${chineseActor})\s*(?:(?:任何)?(?:钱|款项)|${amountSlot})?$`, "u");
const englishActors = new Map([
  ["i", "speaker"], ["me", "speaker"], ["we", "speaker-group"], ["us", "speaker-group"], ["you", "listener"],
  ["he", "male"], ["him", "male"], ["she", "female"], ["her", "female"]
]);
const chineseActors = new Map([
  ["我", "speaker"], ["我们", "speaker-group"], ["你", "listener"], ["您", "listener"], ["你们", "listener"], ["您们", "listener"],
  ["他", "male"], ["她", "female"]
]);

function person(value, english) {
  const normalized = value.trim().replace(/[ \t]+/gu, " ");
  const pronoun = (english ? englishActors : chineseActors).get(normalized.toLowerCase());
  if (pronoun) return pronoun;
  if (!/^\p{Lu}/u.test(normalized) || /^(?:They|Them|It|This|That|Someone|Somebody)\b/iu.test(normalized)) return "";
  return "name:" + normalized;
}

function actionKind(verb) {
  if (/^(?:owe|欠)/iu.test(verb)) return "debt";
  if (/^(?:refund|return|退)/iu.test(verb)) return "refund";
  return "payment";
}

function clauses(text, english) {
  // Preserve decimal points and grouping commas. Quote attribution and
  // conditionals need clause alignment this checker does not attempt.
  if (/[“”"「」『』«»\u0060]/u.test(text)) return [];
  if ((english ? /\b(?:if|unless|whether)\b/iu : /如果|若|除非|是否/u).test(text)) return [];
  const connector = english ? /^(?:and|but|then)[ \t]+/iu : /^(?:随后|然后|而且|另外)\s*/u;
  return text.split(/(?<!\d)[.,]|[.,](?!\d)|[;；。！？!?，\r\n]/u)
    .map(clause => clause.trim().replace(connector, ""));
}

function parseFlow(clause, amount, english) {
  const patterns = english ? englishFlow : chineseFlow;
  for (let index = 0; index < patterns.length; index += 1) {
    const fields = clause.match(patterns[index])?.groups;
    if (!fields) continue;
    const accounts = index === 0 || (!english && index === 1);
    const from = accounts ? "account:" + fields.from : person(fields.from, english);
    const to = accounts ? "account:" + fields.to : person(fields.to, english);
    if (from && to && from !== to) return { key: actionKind(fields.action) + ":" + amount, from, to };
  }
  return null;
}

function parseNoDebt(clause, amount, english) {
  const fields = clause.match(english ? englishNoDebt : chineseNoDebt)?.groups;
  if (!fields) return null;
  const from = person(fields.from, english);
  const to = person(fields.to, english);
  return from && to && from !== to ? { key: "negated-debt:" + amount, from, to } : null;
}

function parse(text, english) {
  const flows = [];
  const roles = [];
  for (const clause of clauses(text, english)) {
    const amounts = extractCurrencies(clause);
    if (amounts.length > 1 || clause.includes(amountSlot)) continue;
    if (!amounts.length) {
      const noDebt = parseNoDebt(clause, "", english);
      if (noDebt) flows.push(noDebt);
      continue;
    }
    const { start, end, value } = amounts[0];
    // With one known amount in the clause, spelling and whitespace variations
    // cannot affect which text is parsed as the payer or recipient.
    const frame = clause.slice(0, start) + amountSlot + clause.slice(end);
    const role = frame.match(english ? englishAmountRole : chineseAmountRole)?.groups?.role;
    if (role) {
      roles.push({ role: /^(?:principal|本金)$/iu.test(role) ? "principal" : "interest", amount: value });
      continue;
    }
    if (/:-?0$/u.test(value)) continue;
    const flow = parseNoDebt(frame, value, english) || parseFlow(frame, value, english);
    if (flow) flows.push(flow);
  }
  return { flows, roles };
}

export function analyzeMoneyFlow(source) {
  const text = String(source ?? "");
  if (!/\b(?:pay|paid|send|sent|transfer(?:red)?|refund(?:ed)?|return(?:ed)?|owe[ds]?|principal|interest)\b/iu.test(text)) return null;
  const parsed = parse(text, true);
  return parsed.flows.length || parsed.roles.length ? parsed : null;
}

function unique(items, property, value) {
  const matches = items.filter(item => item[property] === value);
  return matches.length === 1 ? matches[0] : null;
}

export function evaluateMoneyFlow(translation, source) {
  if (!source) return [];
  const target = parse(String(translation ?? ""), false);
  for (const flow of source.flows) {
    if (!unique(source.flows, "key", flow.key)) continue;
    const paired = unique(target.flows, "key", flow.key);
    if (paired?.from === flow.to && paired.to === flow.from) {
      return [{ code: "money_flow_reversed", ruleId: "FACT-FLOW-001", severity: "block" }];
    }
  }
  const sourcePrincipal = unique(source.roles, "role", "principal");
  const sourceInterest = unique(source.roles, "role", "interest");
  const targetPrincipal = unique(target.roles, "role", "principal");
  const targetInterest = unique(target.roles, "role", "interest");
  if (sourcePrincipal && sourceInterest && sourcePrincipal.amount !== sourceInterest.amount &&
      targetPrincipal?.amount === sourceInterest.amount && targetInterest?.amount === sourcePrincipal.amount) {
    return [{ code: "principal_interest_swapped", ruleId: "FACT-FLOW-002", severity: "block" }];
  }
  return [];
}
