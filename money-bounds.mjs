// Match only explicit comparators next to a recognized amount. A missing or
// ambiguous comparator is not proof that the model changed a bound.
const prefixBounds = [
  [">=", /(?:[>＞][=＝]|≥|至少(?:是|为|為|支付|付)?|最低(?:是|为|為)?|(?:不(?:能|得|可|应|應|要|会|會)?|切勿)[低小少][于於]|\b(?:at least|no less than|(?:not|never|cannot|[a-z]+n['’]t)(?: be)? (?:below|under|less than|lower than)|greater than or equal to|a minimum of))$/iu],
  ["<=", /(?:[<＜][=＝]|≤|(?:至多|最多)(?:是|为|為|支付|付)?|最高(?:是|为|為)?|(?:不(?:能|得|可|应|應|要|会|會)?|切勿)(?:超[过過]|[多高][于於])|\b(?:at most|up to|no more than|(?:not|never|cannot|[a-z]+n['’]t)(?: be)? (?:over|above|exceed|more than|greater than)|less than or equal to|a maximum of))$/iu],
  [">", /(?:(?<![=＝<>＜＞])[>＞]|(?:超[过過]|超出)(?:了)?|[高大多][于於]|\b(?:over|above|more than|greater than|exceeds?))$/iu],
  ["<", /(?:(?<![=＝<>＜＞])[<＜]|不足|未[满滿]|[低小少][于於]|\b(?:under|below|less than|lower than))$/iu],
  ["=", /(?:(?<![=＝<>＜＞])[=＝]|(?:恰好|正好)(?:是|为|為)?|\bexactly)$/iu]
];

function comparator(text, amount) {
  const before = text.slice(Math.max(0, amount.start - 56), amount.start).trimEnd();
  const after = text.slice(amount.end, amount.end + 20).trimStart();
  const suffix = /^(?:及以上|或以上|\bor more\b)/iu.test(after) ? ">="
    : /^(?:及以下|或以下|\bor less\b)/iu.test(after) ? "<="
      : /^(?:以上|\+(?![ \t]*[\d\p{L}$¥€£₦]))/u.test(after) ? "lower"
        : /^(?:以下|以[内內])/u.test(after) ? "upper" : "";
  const shorthand = /[+＋][ \t]*(?:[A-Za-z]+|[\p{Script=Han}]+)$/u.test(text.slice(amount.start, amount.end)) ? "lower" : "";
  let prefix;
  for (const [operator, pattern] of prefixBounds) {
    const match = pattern.exec(before);
    if (!match) continue;
    const previous = before.slice(0, match.index).trimEnd();
    // An extra negation outside the matched comparator can reverse it. Leave
    // constructions such as "isn't necessarily above" unclassified.
    if (/(?:\b(?:not|never|no|[a-z]+n['’]t)(?: (?:necessarily|always|only|even|be)){0,2}|不一定|不是|并非|並非|尚未|没有|沒有|不)$/iu.test(previous)) return "";
    // "Carried over $100" can name an exact carry-over value. The adjacent
    // "over" alone cannot prove a numeric comparison in a phrasal verb.
    if (/^over$/iu.test(match[0]) && /\b(?:left|carried|carry|rolled|roll|handed|hand|sent|send|passed|pass|brought|bring|taking|take|took)$/iu.test(previous)) return "";
    prefix = operator;
    break;
  }
  const found = [prefix, suffix, shorthand].filter(Boolean);
  if (found.some(operator => found.some(other => contradicts(operator, other)))) return "";
  return found[0] || "";
}

function direction(operator) {
  if (operator.startsWith(">") || operator === "lower") return "lower";
  if (operator.startsWith("<") || operator === "upper") return "upper";
  return "exact";
}

function contradicts(left, right) {
  const dimension = direction(left);
  // "560+" and colloquial "560 以上" establish direction. Alone they do not
  // reliably say whether equality is included.
  return dimension !== direction(right)
    || (left !== right && left !== dimension && right !== dimension);
}

export function uniqueMoneyBounds(text, amounts) {
  if (!amounts.length) return [];
  const counts = new Map();
  for (const amount of amounts) counts.set(amount.value, (counts.get(amount.value) ?? 0) + 1);
  return amounts.flatMap(amount => {
    if (counts.get(amount.value) !== 1) return [];
    const operator = comparator(text, amount);
    return operator ? [{ value: amount.value, operator }] : [];
  });
}

export function hasChangedMoneyBound(source, target) {
  const targetByAmount = new Map(target.map(bound => [bound.value, bound.operator]));
  return source.some(bound => {
    const operator = targetByAmount.get(bound.value);
    return operator && contradicts(bound.operator, operator);
  });
}
