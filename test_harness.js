const fs = require('fs');
const path = require('path');
const Engine = require('./pacha_en_engine.js');

const rulesPath = path.join(__dirname, 'pacha_en_rules.xml');
const goldPath = path.join(__dirname, 'gold_set.json');
const lexPath = path.join(__dirname, '..', 'intermediate', 'db_lexicon.json');

const xmlText = fs.readFileSync(rulesPath, 'utf8');
Engine.parseEnRulesXml(xmlText);

const rawLex = JSON.parse(fs.readFileSync(lexPath, 'utf8'));
const lexicon = rawLex.map(e => ({
  ...e,
  tgtIso: (e.tgt || []).map(t => Engine.mlToIso(Engine.normalizeMalayalam(t))),
  pastIso: e.past ? Engine.mlToIso(Engine.normalizeMalayalam(e.past)) : ''
}));

const gold = JSON.parse(fs.readFileSync(goldPath, 'utf8'));
const byCat = {};
let passed = 0;
const failures = [];

for (const item of gold) {
  const got = Engine.translateToString(item.en, { lexicon });
  let ok = false;
  if (item.mode === 'contains') {
    ok = got.includes(item.expected);
  } else {
    ok = got === item.expected;
  }
  byCat[item.category] = byCat[item.category] || { total: 0, pass: 0 };
  byCat[item.category].total++;
  if (ok) {
    passed++;
    byCat[item.category].pass++;
  } else {
    failures.push({ id: item.id, cat: item.category, en: item.en, expected: item.expected, got, mode: item.mode });
  }
}

console.log(`=== PACHA EN->ML GOLD SET REPORT (${passed}/${gold.length} = ${((passed/gold.length)*100).toFixed(1)}%) ===`);
for (const [cat, st] of Object.entries(byCat)) {
  console.log(`  ${cat.padEnd(22)} ${st.pass}/${st.total} (${((st.pass/st.total)*100).toFixed(0)}%)`);
}
if (failures.length) {
  console.log(`\nSample Failures (${failures.length} total, showing first 25):`);
  for (const f of failures.slice(0, 25)) {
    console.log(`  [${f.id} ${f.cat}] "${f.en}"\n    EXP (${f.mode}): ${f.expected}\n    GOT:          ${f.got}`);
  }
}