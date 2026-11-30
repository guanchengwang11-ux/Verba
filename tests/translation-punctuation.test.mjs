import test from 'node:test';import assert from 'node:assert/strict';
import {formatTranslationPunctuation as format,PUNCTUATION_STYLE} from '../translation-punctuation.mjs';
import {protectEntities} from '../entity-protection.mjs';
import {activeGlossary} from '../glossary.mjs';
import {extractCurrencies} from '../factual-constraint-protection.mjs';
import {analyzeSemanticConstraints} from '../semantic-role-protection.mjs';
import {executeTranslationPolicy} from '../translation-policy.mjs';

test('all prose sentence punctuation becomes commas, with no punctuation at each line end',()=>{
  const cases=[
    ['老师请问，这个代理充错了。还能找回吗？谢谢！','老师请问，这个代理充错了，还能找回吗，谢谢','enToZh'],
    ['Done. Please check! Can you help?','Done, Please check, Can you help','zhToEn'],
    ['说明：需要检查；不要重试……确认、完成。','说明，需要检查，不要重试，确认，完成','enToZh'],
    ['“请核实”（尚未到账）。','请核实，尚未到账','enToZh'],
    ['  Hello.\r\n\r\n\tPlease check!  \r\n','  Hello\r\n\r\n\tPlease check  \r\n','zhToEn'],
    ['Hello!! ,,  Next...?','Hello, Next','zhToEn'],
    ['', '', 'enToZh']
  ];
  for(const [input,expected,direction] of cases){const result=format(input,{direction});assert.equal(result,expected,input);assert.equal(format(result,{direction}),result,'idempotence');}
});

test('decimals, signed funds, percentages, fractions, dates, times and versions remain exact',()=>{
  const input='Paid -$1,440.60; return +.5%, compare 1/10 and 1:2, (50.00 USD). Date 2026-10-20, time 14:09:25, version v1.2.0.';
  assert.equal(format(input,{direction:'zhToEn'}),'Paid -$1,440.60, return +.5%, compare 1/10 and 1:2, (50.00 USD), Date 2026-10-20, time 14:09:25, version v1.2.0');
  assert.equal(format('比例为１ ： ２，份额为１ ／ １０。范围为 5.5–9.25。',{direction:'enToZh'}),
    '比例为１ ： ２，份额为１ ／ １０，范围为 5.5–9.25');
});

test('written negative amounts keep their minus while ordinary prose dashes are formatted', () => {
  assert.equal(format('-一百美元。净额为：－一百美元。提示 -一项还需核实！',{direction:'enToZh'}),
    '-一百美元，净额为，－一百美元，提示，一项还需核实');
});

test('URLs, addresses, files and labelled dotted accounts preserve technical punctuation',()=>{
  const input='Visit https://example.com/a?q=1&x=2#item. Email user+tag@example.com; account a.b, file report.csv!';
  assert.equal(format(input,{direction:'zhToEn'}),'Visit https://example.com/a?q=1&x=2#item, Email user+tag@example.com, account a.b, file report.csv');
  assert.equal(format('请看https://example.com/a?q=1。随后联系我！',{direction:'enToZh'}),'请看https://example.com/a?q=1，随后联系我');
  assert.equal(format('Check account a.b.',{direction:'zhToEn'}),'Check account a.b');
});

test('Chinese prose beside a URL remains translatable and keeps its glossary and amount checks', async () => {
  const glossary = [{ source: '待处理订单', target: 'pending order' }];
  const cases = [
    ['https://portal.example.test/a,b?note=%E4%B8%AD&price=100%20USDT#task-2', '。'],
    ['www.portal.example.test/中文路径?q=10%2C20#detail', '，'],
    ['https://portal.example.test/faq?mode=check', '）']
  ];
  for (const [url, separator] of cases) {
    const source = `请先访问${separator === '）' ? '（' : ''}${url}${separator}再核实待处理订单，费用为300 USDT。`;
    const protectedInput = protectEntities(source, glossary);
    const link = protectedInput.entityMap.find(entity => entity.type === 'url');
    assert.equal(link.original, url);
    assert.ok(protectedInput.text.includes('再核实待处理订单'));
    assert.equal(activeGlossary(source, glossary)[0].target, 'pending order');
    assert.deepEqual(extractCurrencies(source).map(item => item.value), ['USDT:300']);

    const semanticConstraints = analyzeSemanticConstraints({
      originalText: source, protectedText: protectedInput.text, direction: 'zhToEn', entityMap: protectedInput.entityMap
    });
    let calls = 0;
    const result = await executeTranslationPolicy({
      sourceText: source, mode: 'neutral', entityMap: protectedInput.entityMap, semanticConstraints,
      generate: async () => {
        calls++;
        return { translation: `Visit ${link.token}. Then verify the pending order. The fee is 300 USDT.`, englishMeaning: 'Please check the pending order.' };
      }
    });
    assert.equal(calls, 1);
    assert.equal(format(result.translation, {direction:'zhToEn', sourceText:source, glossary, entityMap:protectedInput.entityMap}),
      `Visit ${url}, Then verify the pending order, The fee is 300 USDT`);
  }
});

test('lexical apostrophes, personal names and exact literals are not sentence punctuation',()=>{
  const source='I don\'t know O’Neill or J. Smith. Keep the literal "key!" unchanged';
  const p=protectEntities(source);
  assert.equal(format('I don\'t know O’Neill or J. Smith. Keep key!.',{sourceText:source,entityMap:p.entityMap,direction:'zhToEn'}),'I don\'t know O’Neill or J. Smith, Keep key!');
});

test('mandatory glossary wording is an exact data exception, including punctuation at the end',()=>{
  const sourceText='Please check ACME.',glossary=[{source:'acme',target:'ACME Inc.'}];
  assert.equal(format('Please check ACME Inc..',{sourceText,glossary,direction:'zhToEn'}),'Please check ACME Inc.');
  assert.equal(format('Please check ACME Inc.',{sourceText,glossary,direction:'zhToEn'}),'Please check ACME Inc.');
});

test('source list prefixes, whitespace and empty paragraphs survive prose formatting',()=>{
  const input='1. Check. Continue!\n\n  - Wait?\n2) Finish.\n';
  assert.equal(format(input,{direction:'zhToEn'}),'1. Check, Continue\n\n  - Wait\n2) Finish\n');
  assert.equal(PUNCTUATION_STYLE,'comma-only/v1');
});

test('Chinese account labels without spaces and full-width numeric punctuation stay exact',()=>{
  assert.equal(format('请检查账户a.b。',{sourceText:'Account a.b',direction:'enToZh'}),'请检查账户a.b');
  assert.equal(format('账号甲.乙。',{direction:'enToZh'}),'账号甲.乙');
  assert.equal(format('金额为１，２３４．５０ USDT。亏损为（５０．００ USD）！',{direction:'enToZh'}),'金额为１，２３４．５０ USDT，亏损为（５０．００ USD）');
  assert.equal(format('－０．５％。请核实！',{direction:'enToZh'}),'－０．５％，请核实');
});
