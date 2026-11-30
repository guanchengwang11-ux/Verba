import { decimal } from './email-facts.mjs';
import { glossaryOccurrences } from './glossary.mjs';
import { URL_PATTERN } from './url-pattern.mjs';
import { hasChangedMoneyBound, uniqueMoneyBounds } from './money-bounds.mjs';
const chineseDigits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const chineseUnits = { 十: 10, 百: 100, 千: 1000, 万: 10000, 亿: 100000000 };
const monthNumbers = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const currencyAliases = {
  "$": "USD", usd: "USD", 美元: "USD", 'US dollars': 'USD', 'US dollar': 'USD',
  cad: 'CAD', 加元: 'CAD', 'Canadian dollars': 'CAD', 'Canadian dollar': 'CAD',
  "¥": "CNY", "￥": "CNY", cny: "CNY", rmb: "CNY", 人民币: "CNY",
  "€": "EUR", eur: "EUR", 欧元: "EUR",
  "£": "GBP", gbp: "GBP", 英镑: "GBP",
  "₦": "NGN", ngn: "NGN", 奈拉: "NGN", naira: 'NGN',
  usdt: "USDT", 泰达币: "USDT", btc: "BTC", 比特币: "BTC", eth: "ETH", 以太坊: "ETH"
};
const normalizedCurrencyAliases=Object.fromEntries(Object.entries(currencyAliases).map(([key,value])=>[key.toLowerCase(),value]));
const urlOrEmailPattern = new RegExp(URL_PATTERN.source + String.raw`|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}`, 'giu');
const englishNumberValues = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const optionalSign = String.raw`[+\-−负負]?`;
const arabicNumber = String.raw`${optionalSign}(?:\d[\d,]*(?:\.\d+)?|\.\d+)`;
const chineseNumber = String.raw`${optionalSign}[零〇一二两三四五六七八九十百千万亿点]+`;
const scaledNumber = String.raw`${optionalSign}(?:\d[\d,]*(?:\.\d+)?[十百千万亿])+(?:\d+)?`;
const englishNumberWord = String.raw`(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|point|and)`;
const englishNumber = `${englishNumberWord}(?:[\\s-]+${englishNumberWord})*`;
const wordSign = String.raw`(?:minus|negative|plus|positive)[ \t]+`;
const englishMoneyWords = `${englishNumber}(?:[ \t]+(?:tenths|hundredths|thousandths))?`;
const anyNumber = `(?:${wordSign})?(?:${scaledNumber}|${arabicNumber}|${chineseNumber}|${englishMoneyWords})`;
const currencyToken = Object.keys(currencyAliases).filter(key=>!/^[\p{Sc}]$/u.test(key)).sort((a,b)=>b.length-a.length).map(key=>key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
const amountGap = '[ \\t\\u00a0\\u202f]*';
const amountQualifier = '(?:(?:多|余)(?:个|枚)?|个|枚|[+＋])?';
const currencyPatterns = [
  new RegExp(`(${optionalSign})([$€£¥￥₦])${amountGap}(${anyNumber})`, 'giu'),
  new RegExp(`(${currencyToken})${amountGap}(${anyNumber})`, 'giu'),
  new RegExp(`(${anyNumber})${amountGap}${amountQualifier}${amountGap}(${currencyToken})`, 'giu')
];
const arabicQuantityPattern = new RegExp(arabicNumber, "gu");
const englishQuantityPattern = new RegExp(`\\b(${englishNumber})\\b`, "giu");
const monthName = Object.keys(monthNumbers).join("|");
const dayOfMonth = String.raw`(\d{1,2})(?:st|nd|rd|th)?`;
const englishDate = new RegExp(String.raw`\b(${monthName})\s+${dayOfMonth},?\s+(\d{4})\b`, "giu");
const englishDateRange = new RegExp(String.raw`\b(${monthName})[ \t]+${dayOfMonth}(?:[ \t]*[-–—][ \t]*|[ \t]+(?:to|through)[ \t]+)(?:(${monthName})[ \t]+)?${dayOfMonth},?[ \t]+(\d{4})\b`, "giu");
const rateGap = String.raw`[ \t\u00a0\u202f]*`;
const rateHint = /[%％‰]|百分之|千分之|百分[点點]|\b(?:percent|percentage|permille|per[ \t]+(?:cent|mille))\b/iu;
const smallRateNumber = String.raw`(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- \t]+(?:one|two|three|four|five|six|seven|eight|nine))?)`;
const englishRateNumber = String.raw`(?:one[ \t]+hundred(?:(?:[ \t]+and)?[ \t]+${smallRateNumber})?|${smallRateNumber})(?:[ \t]+point(?:[ \t]+(?:zero|one|two|three|four|five|six|seven|eight|nine))+)?`;
const rateNumber = String.raw`(?:${wordSign})?(?:${optionalSign}(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)|${chineseNumber}|${englishRateNumber})`;
const rateUnit = String.raw`(?:[%％‰]|(?:个|個)?百分[点點]|percentage[- \t]+points?|per[ \t]+mille|permille|per[ \t]+cent|percent)`;
const ratePrefixPattern = new RegExp(String.raw`(${optionalSign})(百分之|千分之)${rateGap}(${rateNumber})`, "giu");
const rateSuffixPattern = new RegExp(String.raw`(${rateNumber})(?:${rateGap}|-)(${rateUnit})`, "giu");
const rateRangeJoiner = String.raw`(?:${rateGap}[-–—~～至到]${rateGap}|[ \t]+(?:to|through)[ \t]+)`;
const rateRangeBefore = new RegExp(String.raw`(?<![A-Za-z0-9_])(?:${rateNumber})${rateRangeJoiner}$`, "iu");
const explicitRateRangeBefore = new RegExp(String.raw`(?:百分之|千分之)${rateGap}(?:${rateNumber})${rateRangeJoiner}$`, "iu");
const rateRangeAfter = new RegExp(String.raw`^${rateRangeJoiner}(?!百分之|千分之)(?:${rateNumber})(?![A-Za-z0-9_])`, "iu");
const immediateRateUnit = new RegExp(String.raw`^${rateGap}${rateUnit}`, "iu");

// Fold only numeric characters, one code unit at a time, so match offsets still
// refer to the original text. A Chinese comma is not automatically a grouping mark.
function normalizeNumericWidth(text) {
  return String(text ?? "").replace(/[０-９．＋－／]/gu, character => String.fromCharCode(character.charCodeAt(0) - 0xfee0));
}

function canonicalNumber(value) {
  const text = String(value || "").trim().replace(/,/g, "");
  const magnitude = canonicalMagnitude(text.replace(/^(?:[+\-−负負]|(?:minus|negative|plus|positive)[ \t]+)/iu, ""));
  const negative = /^(?:[-−负負]|(?:minus|negative)[ \t]+)/iu.test(text);
  return magnitude && magnitude !== "0" && negative ? `-${magnitude}` : magnitude;
}

function canonicalMagnitude(text) {
  if (/^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(text)) return decimal(text.replace(/^\./u, "0."));
  // Written mixed coefficients such as 2万5千 and 2.5万 are one amount.
  // Parse the coefficients and unit hierarchy, not their last digit fragment.
  if (/^(?:\d+(?:\.\d+)?[十百千万亿])+(?:\d+)?$/u.test(text)) {
    const tokens = text.match(/\d+(?:\.\d+)?|[十百千万亿]/gu);
    const precision = Math.max(...tokens.map(token => token.split(".")[1]?.length || 0));
    let total = 0n;
    let section = 0n;
    let coefficient = 0n;
    for (const token of tokens) {
      if (!(token in chineseUnits)) {
        const [whole, fraction = ""] = token.split(".");
        coefficient = BigInt(whole + fraction.padEnd(precision, "0"));
        continue;
      }
      const unit = BigInt(chineseUnits[token]);
      if (unit >= 10000n) {
        total += (section + coefficient) * unit;
        section = 0n;
      } else section += coefficient * unit;
      coefficient = 0n;
    }
    const digits = String(total + section + coefficient).padStart(precision + 1, "0");
    return decimal(precision ? `${digits.slice(0, -precision)}.${digits.slice(-precision)}` : digits);
  }
  const fractionWords = text.match(/^([a-z \t-]+)[ \t]+and[ \t]+([a-z \t-]+)[ \t]+(tenths|hundredths|thousandths)$/iu);
  if (fractionWords) {
    const whole = canonicalMagnitude(fractionWords[1]);
    const numerator = canonicalMagnitude(fractionWords[2]);
    const places = { tenths: 1, hundredths: 2, thousandths: 3 }[fractionWords[3].toLowerCase()];
    if (!/^\d+$/u.test(whole) || !/^\d+$/u.test(numerator) || numerator.length > places) return "";
    return decimal(`${whole}.${numerator.padStart(places, "0")}`);
  }
  if (/^[a-z\s-]+$/iu.test(text)) {
    const tokens = text.toLowerCase().split(/[\s-]+/u).filter((token) => token && token !== "and");
    if (!tokens.some(token => token in englishNumberValues || ["hundred", "thousand", "million", "billion"].includes(token))) return "";
    let total = 0n;
    let current = 0n;
    let decimal = "";
    let decimalMode = false;
    for (const token of tokens) {
      if (token === "point") { decimalMode = true; continue; }
      if (decimalMode) {
        if (!(token in englishNumberValues) || englishNumberValues[token] > 9) return "";
        decimal += englishNumberValues[token];
      } else if (token in englishNumberValues) current += BigInt(englishNumberValues[token]);
      else if (token === "hundred") current = (current || 1n) * 100n;
      else if (["thousand", "million", "billion"].includes(token)) {
        const scale = { thousand: 1000, million: 1000000, billion: 1000000000 }[token];
        total += (current || 1n) * BigInt(scale);
        current = 0n;
      } else return "";
    }
    const whole=String(total+current),fraction=decimal.replace(/0+$/u,'');
    return whole+(fraction?'.'+fraction:'');
  }
  if (!/^[零〇一二两三四五六七八九十百千万亿]+(?:点[零〇一二两三四五六七八九]+)?$/u.test(text)) return "";
  const [integerText, decimalText = ""] = text.split("点");
  const integer=/^[零〇一二两三四五六七八九]+$/u.test(integerText)
    ? decimal([...integerText].map(character=>chineseDigits[character]).join('')) : decimal(integerText);
  if(integer===null)return '';
  return decimal(`${integer}${decimalText?'.'+[...decimalText].map(character=>chineseDigits[character]).join(''):''}`);
}

function addMatches(text, regex, converter, output) {
  for (const match of text.matchAll(regex)) {
    const converted = converter(match);
    if (converted) output.push({ ...converted, start: match.index, end: match.index + match[0].length });
  }
}

export function extractDates(text) {
  const normalized = normalizeNumericWidth(text);
  const output = [];
  const sharedYearRanges = [];
  for (const match of normalized.matchAll(englishDateRange)) {
    const [, firstMonth, firstDay, secondMonth = firstMonth, secondDay, year] = match;
    const fromMonth = monthNumbers[firstMonth.toLowerCase()];
    const toMonth = monthNumbers[secondMonth.toLowerCase()];
    const fromDay = Number(firstDay), toDay = Number(secondDay);
    // A trailing year does not identify the first year of a range crossing New Year.
    if (fromDay < 1 || fromDay > 31 || toDay < 1 || toDay > 31) continue;
    if (fromMonth > toMonth || (fromMonth === toMonth && fromDay > toDay)) continue;
    const span = { start: match.index, end: match.index + match[0].length };
    sharedYearRanges.push({ ...span, value: `${year}-${fromMonth}-${fromDay}` }, { ...span, value: `${year}-${toMonth}-${toDay}` });
  }
  addMatches(normalized, /(?<![A-Za-z0-9_])(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/gu, (match) => ({ value: `${match[1]}-${Number(match[2])}-${Number(match[3])}` }), output);
  addMatches(normalized, /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/gu, (match) => {
    const first = Number(match[1]), second = Number(match[2]);
    // Switch the existing month-first order only where the first cannot be a month.
    const [month, day] = first > 12 && second <= 12 ? [second, first] : [first, second];
    return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { value: `${match[3]}-${month}-${day}` } : null;
  }, output);
  addMatches(normalized, englishDate, (match) => ({ value: `${match[3]}-${monthNumbers[match[1].toLowerCase()]}-${Number(match[2])}` }), output);
  // Only inherit year/month within an explicit local date range.
  addMatches(normalized, /(\d{4})年(\d{1,2})月(\d{1,2})日?[ \t]*(?:至|到|[-~–—])[ \t]*(?:(\d{1,2})月)?(\d{1,2})日/gu, m=>({value:`${m[1]}-${Number(m[4]||m[2])}-${Number(m[5])}`}),output);
  const dates = output.filter(item => !overlapsRange(item.start, item.end, sharedYearRanges)).concat(sharedYearRanges);
  return [...new Map(dates.map(item=>[item.value+':'+item.start,item])).values()];
}

function extractFractions(text) {
  const output=[];
  const normalize=(numerator,denominator)=>{
    if(!/^\d+$/u.test(numerator)||!/^\d+$/u.test(denominator)||BigInt(denominator)===0n)return '';
    let a=BigInt(numerator),b=BigInt(denominator);while(b){const remainder=a%b;a=b;b=remainder;}
    return `${BigInt(numerator)/a}/${BigInt(denominator)/a}`;
  };
  addMatches(text,/(?<![\d/])(\d+)[ \t]*\/[ \t]*(\d+)(?![\d/])/gu,m=>({value:normalize(m[1],m[2])}),output);
  addMatches(text,/([零〇一二两三四五六七八九十百千万亿]+)分之([零〇一二两三四五六七八九十百千万亿]+)/gu,m=>({value:normalize(canonicalNumber(m[2]),canonicalNumber(m[1]))}),output);
  addMatches(text,/\bone[- ](half|third|quarter|tenth)\b/giu,m=>({value:`1/${{half:2,third:3,quarter:4,tenth:10}[m[1].toLowerCase()]}`}),output);
  return output.filter(item=>item.value);
}

export function extractCurrencies(text) {
  const output = [];
  const literalRanges=[...String(text).matchAll(urlOrEmailPattern)].map(m=>({start:m.index,end:m.index+m[0].length}));
  const normalized = normalizeNumericWidth(text);
  currencyPatterns.forEach((pattern,index)=>{for(const match of normalized.matchAll(pattern)){
    const start=match.index,end=start+match[0].length,before=normalized[start-1]||'',after=normalized[end]||'';
    // Do not match a currency/number fragment inside an identifier or a word.
    if(/[A-Za-z0-9_]/u.test(before)||/[A-Za-z0-9_]/u.test(after)||literalRanges.some(r=>start<r.end&&r.start<end))continue;
    const unit=index===0?match[2]:index===1?match[1]:match[2],raw=index===0?match[1]+match[3]:index===1?match[2]:match[1];
    const number=canonicalNumber(raw);if(!number)continue;
    output.push({value:`${normalizedCurrencyAliases[unit.toLowerCase()]}:${number}`,start,end});
  }});
  // Prefix and suffix scans can see the same amount, e.g. USD 100 USDT. A span
  // is parsed once; a suffix currency cannot claim the next line's list number.
  const accepted=[];for(const item of output.sort((a,b)=>a.start-b.start||b.end-a.end))if(!accepted.some(r=>item.start<r.end&&r.start<item.end))accepted.push(item);
  return accepted;
}

function overlapsRange(start, end, ranges) {
  return ranges.some((range) => start < range.end && range.start < end);
}

function canonicalRate(value, unit) {
  const kind = /百分[点點]|percentage[- \t]+points?/iu.test(unit) ? "point" : "ratio";
  if (kind === "point") return `point:${value}`;
  const places = /‰|千分之|mille/iu.test(unit) ? 3 : 2;
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  const digits = (whole + fraction).padStart(places + fraction.length + 1, "0");
  const point = digits.length - places - fraction.length;
  const ratio = decimal(`${digits.slice(0, point)}.${digits.slice(point)}`);
  return `ratio:${negative ? "-" : ""}${ratio}`;
}

function extractRates(text, entityRanges) {
  if (!rateHint.test(text)) return [];
  const normalized = normalizeNumericWidth(text);
  const literalRanges = [...text.matchAll(urlOrEmailPattern)].map(match => ({
    start: match.index, end: match.index + match[0].length
  }));
  const rates = [];
  for (const [pattern, prefix] of [[ratePrefixPattern, true], [rateSuffixPattern, false]]) {
    for (const match of normalized.matchAll(pattern)) {
      const start = match.index;
      const end = start + match[0].length;
      const before = normalized.slice(Math.max(0, start - 60), start);
      const after = normalized.slice(end, end + 60);
      if (/[A-Za-z0-9_]$/u.test(before) || /^[A-Za-z0-9_]/u.test(after)) continue;
      // Skip ambiguous decimal spellings and ranges with a unit on one end.
      if (/\d[.,/]$/u.test(before) || (rateRangeBefore.test(before) && !explicitRateRangeBefore.test(before))) continue;
      const otherEnd = after.match(rateRangeAfter);
      if (otherEnd && !immediateRateUnit.test(after.slice(otherEnd[0].length))) continue;
      if (overlapsRange(start, end, literalRanges) || entityRanges.some(span => span.start <= start && end <= span.end)) continue;
      if (overlapsRange(start, end, rates)) continue;
      const value = canonicalNumber(prefix ? match[1] + match[3] : match[1]);
      if (value) rates.push({ value: canonicalRate(value, match[2]), start, end });
    }
  }
  return rates;
}

function extractNumbers(text, excludedRanges) {
  const output = [];
  const normalized = normalizeNumericWidth(text);
  for (const match of normalized.matchAll(arabicQuantityPattern)) {
    if (!overlapsRange(match.index, match.index + match[0].length, excludedRanges)) output.push(canonicalNumber(match[0]));
  }
  const chinesePattern = /[+\-−负負]?(?:[零〇一二两三四五六七八九]*[十百千万亿][零〇一二两三四五六七八九十百千万亿点]*|[零〇一二两三四五六七八九]+(?=[个笔份项次名位人台封页天小时分钟%％]))/gu;
  for (const match of normalized.matchAll(chinesePattern)) {
    if (!overlapsRange(match.index, match.index + match[0].length, excludedRanges)) output.push(canonicalNumber(match[0]));
  }
  for (const match of text.matchAll(englishQuantityPattern)) {
    if (/^(?:and|point)$/iu.test(match[1])) continue;
    if (!overlapsRange(match.index, match.index + match[0].length, excludedRanges)) output.push(canonicalNumber(match[1]));
  }
  return output.filter(Boolean).sort();
}

function values(items) {
  return items.map((item) => item.value).sort();
}

function sameValues(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function analyzeFactualConstraints(text, {entityMap=[], checkMoneyBounds=false, checkRates=false}={}) {
  const source = String(text || "");
  const dates = extractDates(source);
  const entityRanges=entityMap.flatMap(entity=>glossaryOccurrences(source,entity.original,{ignoreCase:false}));
  const rates = checkRates ? extractRates(source, entityRanges) : [];
  const currencies = extractCurrencies(source).filter(amount => !entityRanges.some(span => amount.start >= span.start && amount.end <= span.end)
    && !overlapsRange(amount.start, amount.end, rates));
  const fractions = extractFractions(source).filter(fraction => !overlapsRange(fraction.start, fraction.end, dates)
    && !overlapsRange(fraction.start, fraction.end, rates));
  const listMarkers=[...source.matchAll(/^[ \t]*\d{1,3}[.)、．）](?=[ \t]|[\p{Script=Han}])/gmu)].map(m=>({start:m.index,end:m.index+m[0].length}));
  const excludedRanges = [...dates, ...currencies,...entityRanges,...fractions,...listMarkers,...rates];
  const numbers = extractNumbers(source, excludedRanges);
  return {
    dates: values(dates),
    currencies: values(currencies),
    ...(checkMoneyBounds ? { moneyBounds: uniqueMoneyBounds(source, currencies) } : {}),
    ...(checkRates ? { rates: values(rates) } : {}),
    numbers,
    fractions:values(fractions),
    entityMap,
    hasFacts: Boolean(dates.length || currencies.length || numbers.length || fractions.length || rates.length)
  };
}

export function evaluateFactualConstraints(text, constraints) {
  if (!constraints?.hasFacts) return [];
  const target = analyzeFactualConstraints(text, {
    entityMap: constraints.entityMap,
    checkMoneyBounds: Boolean(constraints.moneyBounds?.length),
    checkRates: Boolean(constraints.rates?.length)
  });
  const findings = [];
  if (constraints.dates.length && !sameValues(constraints.dates, target.dates)) {
    const changed=target.dates.some(value=>!constraints.dates.includes(value));
    findings.push({ code:changed?"date_value_changed":"date_expression_unverified",ruleId:changed?"FACT-DATE-001":"FACT-DATE-002",severity:changed?"block":"warning" });
  }
  if (constraints.currencies.length && !sameValues(constraints.currencies, target.currencies)) {
    const expected=[...new Set(constraints.currencies)],actual=[...new Set(target.currencies)];
    const missing=expected.filter(value=>!actual.includes(value)),added=actual.filter(value=>!expected.includes(value));
    const sourceUnits=new Set(expected.map(value=>value.split(':')[0])),targetUnits=new Set(actual.map(value=>value.split(':')[0]));
    // A repeated unit may be omitted locally when one unambiguous currency
    // remains. Record limited verification; never claim role/count equivalence.
    const omittedUnit=missing.length&&sourceUnits.size===1&&targetUnits.size===1&&[...sourceUnits][0]===[...targetUnits][0]&&missing.every(value=>target.numbers.includes(value.split(':')[1]));
    if(added.length||missing.length&&!omittedUnit)findings.push({code:"currency_or_amount_changed",ruleId:"FACT-CURRENCY-001",severity:"block"});
    else findings.push({code:omittedUnit?'currency_unit_unverified':'currency_repetition_unverified',ruleId:'FACT-CURRENCY-002',severity:'warning'});
  }
  if (constraints.moneyBounds?.length && hasChangedMoneyBound(constraints.moneyBounds, target.moneyBounds)) {
    findings.push({ code: "currency_bound_changed", ruleId: "FACT-MONEY-BOUND-001", severity: "block" });
  }
  if (constraints.rates?.length && !sameValues(constraints.rates, target.rates)) {
    const comparable = constraints.rates.length === target.rates.length;
    findings.push(comparable
      ? { code: "rate_value_or_unit_changed", ruleId: "FACT-RATE-001", severity: "block" }
      : { code: "rate_expression_unverified", ruleId: "FACT-RATE-002", severity: "warning" });
  }
  if(constraints.fractions?.length&&!sameValues(constraints.fractions,target.fractions))findings.push({code:target.fractions.length?'fraction_value_changed':'fraction_expression_unverified',ruleId:target.fractions.length?'FACT-FRACTION-001':'FACT-FRACTION-002',severity:target.fractions.length?'block':'warning'});
  if (constraints.numbers.length && !sameValues(constraints.numbers, target.numbers)) {
    // This extractor is not a parser for every numeral idiom/classifier. A
    // different extraction count is uncertain coverage, not proof of a changed
    // value. Currency/amount pairs retain their independent blocking check.
    const unverifiedRate = constraints.rates?.length > (target.rates?.length ?? 0);
    const comparable = constraints.numbers.length === target.numbers.length && !unverifiedRate;
    findings.push({ code: comparable ? "numeric_value_changed" : "numeric_expression_unverified", ruleId: comparable ? "FACT-NUMBER-001" : "FACT-NUMBER-002", severity: comparable ? "block" : "warning" });
  }
  return findings;
}
