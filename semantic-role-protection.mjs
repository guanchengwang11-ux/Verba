import { analyzeFactualConstraints, evaluateFactualConstraints } from "./factual-constraint-protection.mjs";
import { analyzeMoneyFlow, evaluateMoneyFlow } from "./money-flow-protection.mjs";

const entityToken = String.raw`\[\[VERBA_ENTITY_\d+\]\]`;
const actorToken = String.raw`(?:I|We|You|${entityToken})`;
const englishNegation = /\b(?:[a-z]+n['’]t|cannot|never|not|none|nobody|no\s+one)\b/iu;
const englishPossibility = /\b(?:may|might)\s+(?:not\s+)?(?:be|have|need|join|send|come|go|help|work|take|arrive|change|reply|check|want|use|ask|receive|pay)\b/iu;
const englishObligation = /\bmust\b/iu;
const chineseDuration = String.raw`(?:\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千万几半]+)\s*(?:个(?:半)?\s*)?(?:秒钟?|分钟|小时|钟头|天|日|周|星期|月|年)\s*`;

const relationNames = {
  ask: ["ask", "asked"],
  tell: ["tell", "told"],
  remind: ["remind", "reminded"],
  let: ["let"],
  have: ["have", "has", "had"],
  want: ["want", "wants", "wanted"],
  need: ["need", "needs", "needed"]
};

const timeRules = [
  { id: "tomorrow", source: /\btomorrow\b/iu, chinese: /明天/u, english: /\btomorrow\b/iu },
  { id: "today", source: /\btoday\b/iu, chinese: /今天/u, english: /\btoday\b/iu },
  { id: "yesterday", source: /\byesterday\b/iu, chinese: /昨天/u, english: /\byesterday\b/iu },
  { id: "later", source: /\blater\b/iu, chinese: new RegExp(`稍后|晚点|晚些时候|稍晚|过会儿|随后|之后|${chineseDuration}后`, "u"), english: /\b(?:later|later\s+on|afterward|subsequently)\b/iu },
  { id: "now", source: /\bnow\b/iu, chinese: /现在|当前/u, english: /\bnow\b/iu },
  { id: "already", source: /\balready\b/iu, chinese: /已经|已/u, english: /\balready\b|\bpreviously\b|\b(?:has|have|had)\b.*\bcompleted\b/iu }
];

function cleanAction(action) {
  return String(action || "").trim().replace(/[.?!。？！]+$/u, "");
}

function normalizeRelation(value) {
  const lower = value.toLowerCase();
  return Object.entries(relationNames).find(([, forms]) => forms.includes(lower))?.[0] || lower;
}

function entityForToken(token, entityMap) {
  return entityMap.find((entity) => entity.token === token) || null;
}

function actorDescriptor(actor, entityMap) {
  if (/^I$/iu.test(actor)) return { kind: "speaker", token: "", original: "I" };
  if (/^(We|You)$/iu.test(actor)) return { kind: /^You$/iu.test(actor) ? "listener" : "speakerGroup", token: "", original: actor };
  const entity = entityForToken(actor, entityMap);
  return { kind: "entity", token: actor, original: entity?.original || actor };
}

function parseRelationFrame(mainClause, entityMap) {
  const listenerRequest = mainClause.match(new RegExp(`^(could|can|would|will)\\s+you\\s+(?:please\\s+)?(ask|tell|remind)\\s+(${entityToken})\\s+to\\s+(.+)$`, "iu"));
  if (listenerRequest) {
    return {
      outerActor: { kind: "listener", token: "", original: "you" },
      explicitListener: true,
      relation: normalizeRelation(listenerRequest[2]),
      tense: "request",
      target: entityForToken(listenerRequest[3], entityMap),
      action: cleanAction(listenerRequest[4]),
      negative: false
    };
  }

  const imperative = mainClause.match(new RegExp(`^(?:please\\s+)?(?:(don['’]t|do\\s+not)\\s+)?(ask|tell|remind)\\s+(${entityToken})\\s+to\\s+(.+)$`, "iu"));
  if (imperative) {
    return {
      outerActor: { kind: "listener", token: "", original: "you" },
      explicitListener: false,
      relation: normalizeRelation(imperative[2]),
      tense: "imperative",
      target: entityForToken(imperative[3], entityMap),
      action: cleanAction(imperative[4]),
      negative: Boolean(imperative[1])
    };
  }

  const subjectTo = mainClause.match(new RegExp(`^(${actorToken})\\s+(ask(?:ed)?|tell|told|remind(?:ed)?|want(?:s|ed)?|need(?:s|ed)?)\\s+(${entityToken})\\s+to\\s+(.+)$`, "iu"));
  if (subjectTo) {
    return {
      outerActor: actorDescriptor(subjectTo[1], entityMap),
      explicitListener: false,
      relation: normalizeRelation(subjectTo[2]),
      tense: /ed$|told$/iu.test(subjectTo[2]) ? "past" : "present",
      target: entityForToken(subjectTo[3], entityMap),
      action: cleanAction(subjectTo[4]),
      negative: false
    };
  }

  const subjectBare = mainClause.match(new RegExp(`^(${actorToken})\\s+(let|have|has|had)\\s+(${entityToken})\\s+(.+)$`, "iu"));
  if (subjectBare) {
    return {
      outerActor: actorDescriptor(subjectBare[1], entityMap),
      explicitListener: false,
      relation: normalizeRelation(subjectBare[2]),
      tense: /had$/iu.test(subjectBare[2]) ? "past" : "present",
      target: entityForToken(subjectBare[3], entityMap),
      action: cleanAction(subjectBare[4]),
      negative: false
    };
  }

  return null;
}

export function analyzeSemanticConstraints({ originalText, protectedText, direction, entityMap }) {
  const source = String(originalText ?? "").trim();
  const protectedSource = String(protectedText ?? "").trim();
  let mainClause = protectedSource;
  let condition = "";
  const conditionMatch = mainClause.match(/^if\s+(.+?),\s*(.+)$/iu);
  if (conditionMatch) {
    condition = conditionMatch[1];
    mainClause = conditionMatch[2];
  }

  const relationFrame = direction === "enToZh" ? parseRelationFrame(mainClause, entityMap) : null;
  const timeMarkers = timeRules.filter((rule) => rule.source.test(source)).map((rule) => rule.id);
  const modality = englishPossibility.test(mainClause) ? "possibility"
    : englishObligation.test(source) ? "obligation"
      : /\bshould\b/iu.test(source) ? "recommendation" : "";
  const negative = Boolean(relationFrame?.negative || englishNegation.test(source));
  const mixedModality = (modality === "possibility" && modalitiesInSeparateClauses(protectedSource, englishPossibility, /\b(?:must|definitely)\b/iu)) ||
    (modality === "obligation" && modalitiesInSeparateClauses(protectedSource, englishObligation, /\b(?:possibly|perhaps|maybe|could\s+(?:be|take|need|require))\b/iu));
  const completed = /\b(?:has|have|had)\s+(?:already\s+)?[a-z]+(?:ed|en)\b/iu.test(source) || /\balready\b/iu.test(source);
  // A global perfect-aspect match cannot establish which clause a request
  // belongs to. Only block this reversal for one affirmative source statement.
  const singleCompletedStatement = completed && !negative && !/\b(?:no|neither|without)\b/iu.test(source)
    && !/[\r\n;!?]|\.(?!\d)(?=\s*\S)/u.test(source)
    && !/\b(?:please|could\s+you|can\s+you|would\s+you|will\s+you)\b/iu.test(source);
  const factualConstraints = analyzeFactualConstraints(source, {
    entityMap,
    checkMoneyBounds: direction === "enToZh",
    checkRates: direction === "enToZh"
  });
  const moneyFlow = direction === "enToZh" ? analyzeMoneyFlow(source) : null;
  // Narrow, explicit singular-person introduction followed by a report. Do not
  // guess coreference when the first clause introduces other possible actors.
  const singularReport = /(?:^|[.!?]\s+)(?:Someone|Somebody|A\s+(?:person|colleague|coworker|customer|representative))\s+(?:from\s+[^,.!?]+?\s+)?(?:called|phoned|contacted|messaged|emailed|texted)\s+(?:me|us|you)\.\s+They\s+said\b/iu.test(source);
  return {
    direction,
    relationFrame,
    condition,
    negative,
    timeMarkers,
    modality,
    mixedModality,
    completed,
    singleCompletedStatement,
    factualConstraints,
    moneyFlow,
    singularReport,
    hasConstraints: Boolean(relationFrame || condition || negative || timeMarkers.length || modality || completed || factualConstraints.hasFacts || moneyFlow || singularReport)
  };
}

function relationInstruction(frame) {
  if (!frame) return "";
  const target = frame.target?.token || "the named person";
  const action = frame.action || "the stated action";
  if (frame.outerActor.kind === "listener" && frame.explicitListener) {
    return `The speaker is asking the listener to ${frame.relation} ${target} to perform this action: ${action}. This is an indirect request. Do not turn it into a direct request addressed to ${target}. In Chinese, keep an explicit intermediary structure before the target, such as “麻烦你让${target}…” or “可以请${target}…吗”.`;
  }
  if (frame.outerActor.kind === "listener") {
    const polarity = frame.negative ? `not to ${frame.relation}` : `to ${frame.relation}`;
    const chinesePattern = frame.negative ? `“不要让${target}…”` : frame.relation === "tell" ? `“告诉${target}…”` : frame.relation === "remind" ? `“提醒${target}…”` : `“让${target}…”`;
    return `The speaker is instructing the listener ${polarity} ${target} to perform this action: ${action}. Do not address the instruction directly to ${target}. In Chinese, preserve the relationship before the target, for example ${chinesePattern}.`;
  }
  const actor = frame.outerActor.token || frame.outerActor.original;
  const presentVerb = { ask: "asks", tell: "tells", remind: "reminds", let: "lets", have: "has", want: "wants", need: "needs" }[frame.relation] || frame.relation;
  const pastVerb = { ask: "asked", tell: "told", remind: "reminded", let: "let", have: "had", want: "wanted", need: "needed" }[frame.relation] || frame.relation;
  const relationVerb = frame.tense === "past" ? pastVerb : presentVerb;
  return `${actor} ${relationVerb} ${target} to perform this action: ${action}. Preserve that actor-to-target relationship and do not convert it into a new direct request.`;
}

export function buildSemanticConstraintInstruction(constraints) {
  if (!constraints?.hasConstraints) return "";
  const rules = [relationInstruction(constraints.relationFrame)];
  if (constraints.singularReport) rules.push("Source-specific reference: the caller/messenger introduced as one person is also the speaker of the following report. They is singular here, and no gender is specified. 中文第二句承接这一个人，省略重复主语，不要写‘他们/她们’或添加性别。");
  if (constraints.condition) rules.push(`Preserve the IF condition before the main instruction: ${constraints.condition}.`);
  if (constraints.negative) rules.push("Preserve the negative meaning. Never turn a prohibition or negated statement into a positive instruction.");
  if (constraints.timeMarkers.length) rules.push(`Preserve these time or aspect markers: ${constraints.timeMarkers.join(", ")}.`);
  if (constraints.modality === "possibility") rules.push("Preserve uncertainty such as may/might; do not strengthen it into must.");
  if (constraints.modality === "obligation") rules.push("Preserve the obligation expressed by must.");
  if (constraints.modality === "recommendation") rules.push("Preserve the recommendation expressed by should.");
  if (constraints.completed) rules.push("Preserve perfect/completed aspect within its original clause and negation scope. A negated completed event does not mean it happened. Do not turn a stated completed event into a new request.");
  if (constraints.factualConstraints?.hasFacts) rules.push("Preserve all amounts, currencies, quantities, and dates exactly in value; locale-appropriate equivalent formatting is allowed.");
  return `SEMANTIC ROLE CONSTRAINTS — accuracy has higher priority than naturalness:\n${rules.filter(Boolean).map((rule) => `- ${rule}`).join("\n")}\nThe englishMeaning field must independently restate the original source meaning and these roles. Do not derive englishMeaning from a potentially simplified translation.`;
}

function chineseRelationMarkers(relation) {
  if (relation === "tell") return /告诉|转告|让|叫/u;
  if (relation === "remind") return /提醒/u;
  if (relation === "let") return /让|允许/u;
  if (relation === "have") return /让|叫|安排/u;
  if (relation === "want") return /想让|希望/u;
  if (relation === "need") return /需要|要让|让/u;
  return /让|请|叫|要求|拜托|麻烦/u;
}

function englishRelationMarkers(relation) {
  if (relation === "tell") return /\b(?:tell|told|instruct|instructed|notify|notified)\b/iu;
  if (relation === "remind") return /\b(?:remind|reminded|prompt|prompted)\b/iu;
  if (relation === "let") return /\b(?:let|allow|allowed|permit|permitted)\b/iu;
  if (relation === "have") return /\b(?:have|has|had|arrange|arranged|get|got)\b/iu;
  if (relation === "want") return /\b(?:want|wants|wanted|would\s+like)\b/iu;
  if (relation === "need") return /\b(?:need|needs|needed|require|requires|required)\b/iu;
  return /\b(?:ask|asked|request|requested|instruct|instructed|get|got|have|had)\b/iu;
}

function validateRelationInChinese(output, frame) {
  if (!frame?.target?.original) return [];
  const compact = output.replace(/\s+/gu, "");
  const target = frame.target.original.replace(/\s+/gu, "");
  const targetIndex = compact.indexOf(target);
  const issues = [];
  if (targetIndex < 0) return ["target_person_missing"];
  if (new RegExp(`^${escapeRegExp(target)}[，,]`, "u").test(compact)) issues.push("target_became_direct_addressee");
  const prefix = compact.slice(0, targetIndex);
  if (!chineseRelationMarkers(frame.relation).test(prefix)) issues.push("delegation_relation_missing");
  if (frame.outerActor.kind === "speaker" && !prefix.includes("我")) issues.push("speaker_role_missing");
  if (frame.outerActor.kind === "speakerGroup" && !prefix.includes("我们")) issues.push("speaker_group_role_missing");
  if (frame.outerActor.kind === "entity") {
    const actor = frame.outerActor.original.replace(/\s+/gu, "");
    const actorIndex = compact.indexOf(actor);
    if (actorIndex < 0) issues.push("actor_role_unverified");
    else if (actorIndex >= targetIndex) {
      const between = compact.slice(targetIndex + target.length, actorIndex);
      issues.push(chineseRelationMarkers(frame.relation).test(between) ? "actor_target_reversed" : "actor_target_order_unverified");
    } else if (!chineseRelationMarkers(frame.relation).test(compact.slice(actorIndex + actor.length, targetIndex))) issues.push("actor_target_relation_unverified");
  }
  return issues;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeChinesePolarity(text, frame) {
  let wording = text;
  const action = frame?.action || "";
  if (/\b(?:if|whether)\b/iu.test(action) && !englishNegation.test(action)) {
    // A-not-A questions offer both choices without asserting either one.
    wording = wording.replace(/([能可会是有要该敢愿想肯])(?:不|没)\1/gu, "");
  }
  if (frame?.relation === "remind" && !/\bforget\b/iu.test(action) && !englishNegation.test(action)) {
    // A reminder to do something can be phrased as "don't forget to do it".
    wording = wording.replace(/(?:不要|别)忘(?:记|了)?/gu, "");
  }
  return wording;
}

const chineseNegation = /不|别|不要|无需|不能|禁止|避免|没有|没|未/u;
const delegationVerbAtEnd = /(?:让|请|叫|要求|拜托|提醒|叫上|告诉|转告|通知|安排|吩咐|指示|交代|委托|麻烦)$/u;
const beforeDelegationNegation = /(?:不要|别|不用|不必|不应该|无需|不能|禁止|没有|没|未曾|未|不)(?:再|去|继续|直接|先)?$/u;
const actionNegation = /^(?:(?:暂时|先|也|千万|务必|绝对|一定|再))*?(?:不要|别|不能|不可|禁止|不应|不准|不得|无需|不用|没有|不)(?:再|继续|去|直接|先)?/u;
const pairedActions = [
  [/^(?:submit|file)\b/iu, /^(?:提交|递交|上交|报送)/u],
  [/^(?:send|forward|share)\b/iu, /^(?:发(?:送|给|出)?|寄(?:出|送)?|转发|共享|分享)/u],
  [/^(?:check|verify|confirm|review)\b/iu, /^(?:查(?:看|验)?|核(?:对|实|查)?|审核|复核|检查|确认)/u],
  [/^(?:pay|transfer)\b/iu, /^(?:付(?:款|给)?|支付|转账|转款|转给)/u]
];

function scopedDelegationPolarity(wording, frame) {
  const name = frame?.target?.original?.replace(/\s+/gu, "");
  if (!name) return null;
  const sourceAction = frame.action || "";
  const innerNegative = /^(?:not|never)\s+(?!forget\b)/iu.test(sourceAction);
  const targetVerb = pairedActions.find(([pattern]) => pattern.test(sourceAction.replace(/^(?:not|never)\s+/iu, "")))?.[1];
  const clauses = wording.split(/[，。；！？\r\n]|[.,;!?](?!\d)/u);
  for (const raw of clauses) {
    const clause = raw.replace(/\s+/gu, "");
    const index = clause.indexOf(name);
    if (index < 0) continue;
    const prefix = clause.slice(0, index);
    const marker = prefix.match(delegationVerbAtEnd);
    if (!marker) continue;
    const beforeVerb = prefix.slice(0, marker.index);
    const action = clause.slice(index + name.length);
    const negatedAction = action.match(actionNegation);
    const outerNegative = beforeDelegationNegation.test(beforeVerb);
    if (frame.negative) {
      if (!outerNegative && !chineseNegation.test(beforeVerb)) return "negation_reversed";
    } else if (outerNegative) {
      return "negation_added";
    } else if (innerNegative) {
      if (targetVerb?.test(action) && !chineseNegation.test(action)) return "negation_reversed";
    } else if (targetVerb && negatedAction && targetVerb.test(action.slice(negatedAction[0].length))) {
      return "negation_added";
    }
  }
  return null;
}

function modalitiesInSeparateClauses(text, expected, alternative) {
  let expectedOnly = false;
  let alternativeOnly = false;
  for (const clause of text.split(/[，;；。!?！？\r\n]|[.,](?!\d)|\b(?:but|although|whereas|while)\b/iu)) {
    const hasExpected = expected.test(clause);
    const hasAlternative = alternative.test(clause);
    if (hasExpected && hasAlternative) return false;
    expectedOnly ||= hasExpected;
    alternativeOnly ||= hasAlternative;
  }
  return expectedOnly && alternativeOnly;
}

function validateCommonFeatures(text, constraints, language, prefix = "") {
  const issues = [];
  const output = String(text ?? "");
  const isChinese = language === "zh";
  const frame = constraints.relationFrame;
  const wording = isChinese ? normalizeChinesePolarity(output, frame) : output;
  const hasNegative = isChinese ? chineseNegation.test(wording) : englishNegation.test(output) || /\bavoid\b/iu.test(output);
  if (constraints.negative && !hasNegative) issues.push(`${prefix}negation_missing`);
  if (!prefix && isChinese && frame) {
    const polarity = scopedDelegationPolarity(wording, frame);
    if (polarity) issues.push(polarity);
    else if (!constraints.negative && hasNegative) issues.push("delegated_action_polarity_unverified");
  }
  if (constraints.condition && !(isChinese ? /如果|若|只要|除非/u : /\bif\b/iu).test(output)) issues.push(`${prefix}condition_missing`);
  for (const marker of constraints.timeMarkers) {
    const rule = timeRules.find((item) => item.id === marker);
    if (rule && !(isChinese ? rule.chinese : rule.english).test(output)) issues.push(`${prefix}time_${marker}_missing`);
  }
  const oppositeTime = constraints.timeMarkers.some((marker) => {
    // Coexisting times are not contradictions. Without clause alignment, only
    // a single missing source marker and an incompatible replacement can block.
    const rule = timeRules.find(item => item.id === marker);
    if (constraints.timeMarkers.length !== 1 || (isChinese ? rule.chinese : rule.english).test(output)) return false;
    if (marker === "later") return (isChinese ? /之前|此前|先前|刚才|早些时候/u : /\b(?:before|earlier|previously)\b/iu).test(output);
    if (marker === "tomorrow") return (isChinese ? /昨天|今天/u : /\b(?:yesterday|today)\b/iu).test(output);
    if (marker === "yesterday") return (isChinese ? /明天|今天/u : /\b(?:tomorrow|today)\b/iu).test(output);
    if (marker === "today") return (isChinese ? /昨天|明天/u : /\b(?:yesterday|tomorrow)\b/iu).test(output);
    if (marker === "already") return (isChinese ? /尚未|还没|以后|稍后/u : /\b(?:not yet|later|will)\b/iu).test(output);
    return false;
  });
  if (!prefix && oppositeTime) issues.push("time_direction_reversed");
  if (constraints.modality === "possibility") {
    const possible = isChinese ? /可能|也许|或许|未必/u : /\b(?:may|might|possibly|perhaps)\b/iu;
    const stronger = isChinese ? /必须|务必|肯定/u : /\b(?:must|definitely)\b/iu;
    if (!possible.test(output)) issues.push(`${prefix}possibility_missing`);
    if (stronger.test(output) && !(constraints.mixedModality && modalitiesInSeparateClauses(output, possible, stronger))) issues.push(`${prefix}possibility_strengthened`);
  }
  if (constraints.modality === "obligation") {
    const required = isChinese ? /必须|务必/u : /\b(?:must|have\s+to)\b/iu;
    const weaker = isChinese ? /可能|也许|可以考虑/u : /\b(?:may|might|perhaps)\b/iu;
    if (!(required.test(output) || (isChinese && /需要/u.test(output)))) issues.push(`${prefix}obligation_missing`);
    if (!prefix && weaker.test(output) && !(constraints.mixedModality && modalitiesInSeparateClauses(output, required, weaker))) issues.push("obligation_weakened");
  }
  if (constraints.modality === "recommendation" && !(isChinese ? /应该|最好|建议/u : /\bshould|ought\s+to\b/iu).test(output)) issues.push(`${prefix}recommendation_missing`);
  if (constraints.completed && !(isChinese ? /已经|已|过|了/u : /\b(?:already|has|have|had)\b/iu).test(output)) issues.push(`${prefix}completion_missing`);
  if (!prefix && constraints.singleCompletedStatement && (isChinese ? /(?:^|[，。；])\s*(?:请(?!求)|让|麻烦)/u : /^(?:please|ask|tell)\b/iu).test(output) && !(isChinese ? /已经|已|过|了/u : /\b(?:already|has|have|had)\b/iu).test(output)) issues.push("completion_reversed_to_request");
  return issues;
}

function validateEnglishMeaning(meaning, constraints) {
  if (!constraints.relationFrame) return validateCommonFeatures(meaning, constraints, "en", "meaning_");
  const output = String(meaning ?? "");
  const frame = constraints.relationFrame;
  const issues = validateCommonFeatures(output, constraints, "en", "meaning_");
  if (!output.includes(frame.target?.original || "")) issues.push("meaning_target_person_missing");
  if (!englishRelationMarkers(frame.relation).test(output)) issues.push("meaning_relation_missing");
  if (frame.outerActor.kind === "listener" && frame.explicitListener && !/\b(?:you|listener)\b/iu.test(output)) issues.push("meaning_listener_role_missing");
  if (frame.outerActor.kind === "speaker" && !/\b(?:I|speaker)\b/u.test(output)) issues.push("meaning_speaker_role_missing");
  if (frame.outerActor.kind === "entity" && !output.includes(frame.outerActor.original)) issues.push("meaning_actor_missing");
  if (new RegExp(`^${escapeRegExp(frame.target.original)}\\s*[,，]`, "u").test(output.trim())) issues.push("meaning_target_became_direct_addressee");
  return [...new Set(issues)];
}

const criticalSemanticRules = new Map([
  ["target_became_direct_addressee", "SEM-ROLE-001"],
  ["actor_target_reversed", "SEM-ROLE-002"],
  ["negation_reversed", "SEM-POLARITY-001"],
  ["negation_added", "SEM-POLARITY-002"],
  ["time_direction_reversed", "SEM-TIME-001"],
  ["possibility_strengthened", "SEM-MODALITY-001"],
  ["obligation_weakened", "SEM-MODALITY-002"],
  ["completion_reversed_to_request", "SEM-ASPECT-001"]
]);

function findingForIssue(code) {
  const criticalRule = !code.startsWith("meaning_") && criticalSemanticRules.get(code);
  return {
    code,
    ruleId: criticalRule || `SEM-UNCERTAIN-${code.replace(/[^a-z0-9]+/giu, "-").toUpperCase()}`,
    severity: criticalRule ? "block" : "warning"
  };
}

export function evaluateSemanticRoles({ translation, englishMeaning, constraints }) {
  if (!constraints?.hasConstraints) return { outcome: "pass", findings: [], blocking: [], warnings: [] };
  const targetLanguage = constraints.direction === "enToZh" ? "zh" : "en";
  const relationIssues = evaluateDelegationRelations(translation, constraints);
  const issueCodes = [...new Set([
    ...relationIssues,
    ...validateCommonFeatures(translation, constraints, targetLanguage),
    ...validateEnglishMeaning(englishMeaning, constraints)
  ])];
  const findings = [
    ...issueCodes.map(findingForIssue),
    ...evaluateFactualConstraints(translation, constraints.factualConstraints),
    ...evaluateMoneyFlow(translation, constraints.moneyFlow)
  ];
  const blocking = findings.filter((finding) => finding.severity === "block");
  const warnings = findings.filter((finding) => finding.severity === "warning");
  return { outcome: blocking.length ? "block" : warnings.length ? "warning" : "pass", findings, blocking, warnings };
}

export function evaluateDelegationRelations(translation, constraints) {
  return constraints?.direction === "enToZh"
    ? validateRelationInChinese(String(translation ?? ""), constraints.relationFrame)
    : [];
}

export function validateSemanticRoles(input) {
  return evaluateSemanticRoles(input).findings.map((finding) => finding.code);
}
