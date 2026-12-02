/**
 * Pacha Translate Shared Linguistic Engine (Browser + Node.js)
 * Single source of rules: pacha_en_rules.xml
 * Pipeline: XML Rules -> Morph/Lemmatizer -> POS Disambiguator -> NP/PP Chunker -> Clause IR -> Malayalam Realizer
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PachaEnEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ==================== 1. ISO-15919 <-> MALAYALAM & SANDHI ====================
  const ML_INDEP_VOWELS = { 'അ':'a','ആ':'ā','ഇ':'i','ഈ':'ī','ഉ':'u','ഊ':'ū','ഋ':'r̥','എ':'e','ഏ':'ē','ഐ':'ai','ഒ':'o','ഓ':'ō','ഔ':'au' };
  const ML_DEP_VOWELS = { 'ാ':'ā','ി':'i','ീ':'ī','ു':'u','ൂ':'ū','ൃ':'r̥','െ':'e','േ':'ē','ൈ':'ai','ൊ':'o','ോ':'ō','ൗ':'au' };
  const ML_CONSONANTS = {
    'ക':'k','ഖ':'kh','ഗ':'g','ഘ':'gh','ങ':'ṅ','ച':'c','ഛ':'ch','ജ':'j','ഝ':'jh','ഞ':'ñ',
    'ട':'ṭ','ഠ':'ṭh','ഡ':'ḍ','ഢ':'ḍh','ണ':'ṇ','ത':'t','ഥ':'th','ദ':'d','ധ':'dh','ന':'n',
    'പ':'p','ഫ':'ph','ബ':'b','ഭ':'bh','മ':'m','യ':'y','ര':'r','ല':'l','വ':'v','ശ':'ś',
    'ഷ':'ṣ','സ':'s','ഹ':'h','ള':'ḷ','ഴ':'ḻ','റ':'ṟ','ഩ':'ṉ'
  };
  const ML_CHILLU = { 'ൺ':'ṇ','ൻ':'n','ർ':'r','ൽ':'l','ൾ':'ḷ','ൿ':'k' };
  const ISO_INDEP_VOWEL_MAP = { 'a':'അ','ā':'ആ','i':'ഇ','ī':'ഈ','u':'ഉ','ū':'ഊ','r̥':'ഋ','e':'എ','ē':'ഏ','ai':'ഐ','o':'ഒ','ō':'ഓ','au':'ഔ' };
  const ISO_DEP_VOWEL_MAP = { 'a':'','ā':'ാ','i':'ി','ī':'ീ','u':'ു','ū':'ൂ','r̥':'ൃ','e':'െ','ē':'േ','ai':'ൈ','o':'ൊ','ō':'ോ','au':'ൗ' };
  const ISO_CONS_MAP = {
    'k':'ക','kh':'ഖ','g':'ഗ','gh':'ഘ','ṅ':'ങ','c':'ച','ch':'ഛ','j':'ജ','jh':'ഝ','ñ':'ഞ',
    'ṭ':'ട','ṭh':'ഠ','ḍ':'ഡ','ḍh':'ഢ','ṇ':'ണ','t':'ത','th':'ഥ','d':'ദ','dh':'ധ','n':'ന',
    'p':'പ','ph':'ഫ','b':'ബ','bh':'ഭ','m':'മ','y':'യ','r':'ര','l':'ല','v':'വ','ś':'ശ',
    'ṣ':'ഷ','s':'സ','h':'ഹ','ḷ':'ള','ḻ':'ഴ','ṟ':'റ','ṉ':'ഩ','ṯ':'റ'
  };
  const ISO_CHILLU_END_MAP = { 'ṇ':'ൺ','n':'ൻ','r':'ർ','l':'ൽ','ḷ':'ൾ' };
  const ISO_VOWELS_LIST = ['ai','au','r̥','ā','ī','ū','ē','ō','a','i','u','e','o'];
  const ISO_CONSONANTS_LIST = Object.keys(ISO_CONS_MAP).sort((a, b) => b.length - a.length);

  function normalizeMalayalam(str) {
    return String(str || '').normalize('NFC')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u0D7A/g, 'ൺ').replace(/\u0D7B/g, 'ൻ').replace(/\u0D7C/g, 'ർ').replace(/\u0D7D/g, 'ൽ').replace(/\u0D7E/g, 'ൾ');
  }

  function mlToIso(str) {
    const s = normalizeMalayalam(str);
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ML_INDEP_VOWELS[ch]) { out += ML_INDEP_VOWELS[ch]; continue; }
      if (ML_CHILLU[ch]) { out += ML_CHILLU[ch]; continue; }
      if (ch === 'ം') { out += 'ṁ'; continue; }
      if (ch === 'ഃ') { out += 'ḥ'; continue; }
      if (ML_CONSONANTS[ch]) {
        const next = s[i + 1];
        if (next === '്') {
          if (s[i + 2] && (ML_CONSONANTS[s[i + 2]] || ML_DEP_VOWELS[s[i + 2]])) {
            out += (ch === 'ന' && s[i + 2] === 'റ') ? 'n' : ML_CONSONANTS[ch];
            i += 1;
          } else {
            out += ML_CONSONANTS[ch] + 'ŭ';
            i += 1;
          }
        } else if (next && ML_DEP_VOWELS[next]) {
          out += ML_CONSONANTS[ch] + ML_DEP_VOWELS[next];
          i += 1;
        } else {
          out += ML_CONSONANTS[ch] + 'a';
        }
        continue;
      }
      out += ch;
    }
    return out;
  }

  function isoToMlWord(word) {
    let out = '';
    let i = 0;
    const matchFrom = (list, idx) => { for (const item of list) if (word.startsWith(item, idx)) return item; return null; };
    while (i < word.length) {
      if (word[i] === 'ṁ' || word[i] === 'ṃ') { out += 'ം'; i++; continue; }
      if (word[i] === 'ḥ') { out += 'ഃ'; i++; continue; }
      const cons = matchFrom(ISO_CONSONANTS_LIST, i);
      if (cons) {
        i += cons.length;
        if (word[i] === 'ŭ') { out += ISO_CONS_MAP[cons] + '്'; i++; continue; }
        const vow = matchFrom(ISO_VOWELS_LIST, i);
        if (vow) { out += ISO_CONS_MAP[cons] + ISO_DEP_VOWEL_MAP[vow]; i += vow.length; continue; }
        if (i >= word.length) {
          out += ISO_CHILLU_END_MAP[cons] || (ISO_CONS_MAP[cons] + '്');
        } else if (ISO_CHILLU_END_MAP[cons]) {
          const nextCons = matchFrom(ISO_CONSONANTS_LIST, i);
          const isConj = (nextCons && nextCons === cons) ||
            (cons === 'ṇ' && nextCons === 'ṭ') ||
            (cons === 'n' && ['t','ṯ','ṟ','d','m','r','ś','s','y','v'].includes(nextCons)) ||
            (['ḷ','l','r'].includes(cons) && nextCons === 'y');
          out += isConj ? (ISO_CONS_MAP[cons] + '്') : ISO_CHILLU_END_MAP[cons];
        } else {
          out += ISO_CONS_MAP[cons] + '്';
        }
        continue;
      }
      const vow = matchFrom(ISO_VOWELS_LIST, i);
      if (vow) { out += ISO_INDEP_VOWEL_MAP[vow]; i += vow.length; continue; }
      out += word[i]; i++;
    }
    return out;
  }

  function isoToMl(isoText) {
    return String(isoText || '').split(/(\s+|[.,!?;:"'()—–\-]+)/).map(tok => (!tok || /^\s+$/.test(tok) || /^[.,!?;:"'()—–\-]+$/.test(tok)) ? tok : isoToMlWord(tok)).join('');
  }

  function isShortVowelBefore(s) {
    const idx = s.length - 2;
    return idx >= 0 && ['a','i','u','e','o'].includes(s[idx]);
  }
  function isLongVowelBefore(s) {
    const idx = s.length - 2;
    return idx >= 0 && ['ā','ī','ū','ē','ō'].includes(s[idx]);
  }

  const PRONOUN_OBLIQUES_ISO = {
    'ñān':    { acc:'enne', dat:'enikkŭ', gen:'enṯe', loc:'ennil', soc:'ennōṭŭ', ins:'ennāl', allative:'ennilēkkŭ', abl:'ennilninnŭ' },
    'nī':     { acc:'ninne', dat:'ninakkŭ', gen:'ninṯe', loc:'ninnil', soc:'ninnōṭŭ', ins:'ninnāl', allative:'ninnilēkkŭ', abl:'ninnilninnŭ' },
    'nāṁ':    { acc:'namme', dat:'namukkŭ', gen:'nammuṭe', loc:'nammil', soc:'nammōṭŭ', ins:'nammāl' },
    'nammaḷ': { acc:'namme', dat:'namukkŭ', gen:'nammuṭe', loc:'nammil', soc:'nammōṭŭ', ins:'nammāl' },
    'ñaṅṅaḷ': { acc:'ñaṅṅaḷe', dat:'ñaṅṅaḷkkŭ', gen:'ñaṅṅaḷuṭe', loc:'ñaṅṅaḷil', soc:'ñaṅṅaḷōṭŭ' },
    'niṅṅaḷ': { acc:'niṅṅaḷe', dat:'niṅṅaḷkkŭ', gen:'niṅṅaḷuṭe', loc:'niṅṅaḷil', soc:'niṅṅaḷōṭŭ' },
    'tāṅkaḷ': { acc:'tāṅkaḷe', dat:'tāṅkaḷkkŭ', gen:'tāṅkaḷuṭe', loc:'tāṅkaḷil', soc:'tāṅkaḷōṭŭ' },
    'avan':   { acc:'avane', dat:'avanŭ', gen:'avanṯe', loc:'avanil', soc:'avanōṭŭ', ins:'avanāl' },
    'avaḷ':   { acc:'avaḷe', dat:'avaḷkkŭ', gen:'avaḷuṭe', loc:'avaḷil', soc:'avaḷōṭŭ', ins:'avaḷāl' },
    'avar':   { acc:'avare', dat:'avarkkŭ', gen:'avaruṭe', loc:'avaril', soc:'avarōṭŭ', ins:'avarāl' },
    'atŭ':    { acc:'atine', dat:'atinŭ', gen:'atinṯe', loc:'atil', soc:'atinōṭŭ', ins:'atināl' },
    'itŭ':    { acc:'itine', dat:'itinŭ', gen:'itinṯe', loc:'itil', soc:'itinōṭŭ', ins:'itināl' }
  };

  // ==================== 2. SINGLE-SOURCE XML RULE STORE ====================
  const RULES = {
    irregulars: {
      am:{lemma:'be',tag:'verb_pres'}, is:{lemma:'be',tag:'verb_pres'}, are:{lemma:'be',tag:'verb_pres'},
      was:{lemma:'be',tag:'verb_past'}, were:{lemma:'be',tag:'verb_past'}, been:{lemma:'be',tag:'verb_past'}, being:{lemma:'be',tag:'verb_pres'},
      have:{lemma:'have',tag:'verb_pres'}, has:{lemma:'have',tag:'verb_pres'}, had:{lemma:'have',tag:'verb_past'},
      do:{lemma:'do',tag:'verb_pres'}, does:{lemma:'do',tag:'verb_pres'}, did:{lemma:'do',tag:'verb_past'}, done:{lemma:'do',tag:'verb_past'},
      goes:{lemma:'go',tag:'verb_pres'}, went:{lemma:'go',tag:'verb_past'}, gone:{lemma:'go',tag:'verb_past'},
      came:{lemma:'come',tag:'verb_past'}, saw:{lemma:'see',tag:'verb_past'}, seen:{lemma:'see',tag:'verb_past'},
      ate:{lemma:'eat',tag:'verb_past'}, eaten:{lemma:'eat',tag:'verb_past'}, drank:{lemma:'drink',tag:'verb_past'},
      spoke:{lemma:'speak',tag:'verb_past'}, said:{lemma:'say',tag:'verb_past'}, told:{lemma:'tell',tag:'verb_past'},
      wrote:{lemma:'write',tag:'verb_past'}, took:{lemma:'take',tag:'verb_past'}, gave:{lemma:'give',tag:'verb_past'},
      made:{lemma:'make',tag:'verb_past'}, knew:{lemma:'know',tag:'verb_past'}, thought:{lemma:'think',tag:'verb_past'},
      ran:{lemma:'run',tag:'verb_past'}, slept:{lemma:'sleep',tag:'verb_past'}, began:{lemma:'begin',tag:'verb_past'},
      shone:{lemma:'shine',tag:'verb_past'},
      children:{lemma:'child',tag:'pl'}, men:{lemma:'man',tag:'pl'}, women:{lemma:'woman',tag:'pl'}, people:{lemma:'person',tag:'pl'},
      eyes:{lemma:'eye',tag:'pl'}, trees:{lemma:'tree',tag:'pl'}, leaves:{lemma:'leaf',tag:'pl'}, lives:{lemma:'life',tag:'pl'},
      better:{lemma:'good',tag:''}, best:{lemma:'good',tag:''}, worse:{lemma:'bad',tag:''}, worst:{lemma:'bad',tag:''},
      me:{lemma:'i',tag:'obj_pron'}, him:{lemma:'he',tag:'obj_pron'}, her:{lemma:'she',tag:'obj_pron'},
      us:{lemma:'we',tag:'obj_pron'}, them:{lemma:'they',tag:'obj_pron'},
      my:{lemma:'i',tag:'gen'}, our:{lemma:'we',tag:'gen'}, your:{lemma:'you',tag:'gen'},
      his:{lemma:'he',tag:'gen'}, their:{lemma:'they',tag:'gen'}, its:{lemma:'it',tag:'gen'}
    },
    dropArticles: new Set(['the']),
    indefiniteArticles: new Set(['a', 'an']),
    indefiniteForm: 'ഒരു',
    prepositions: {
      'in':'loc', 'inside':'loc', 'at':'loc', 'on':'loc', 'of':'gen',
      'to':'allative', 'into':'allative', 'towards':'allative',
      'for':'for_āyi', 'from':'abl', 'with':'with', 'by':'ins',
      'through':'loc_ūṭe', 'about':'acc_kuṟiccŭ', 'against':'dat_etire',
      'among':'dat_iṭayil', 'between':'dat_iṭayil', 'near':'dat_aṭuttŭ',
      'under':'loc_aṭiyil', 'behind':'dat_piṟakil', 'without':'illāte',
      'like':'c_pōle', 'until':'ōḷaṁ', 'every':'dist_tōṟuṁ', 'each':'dist_tōṟuṁ'
    },
    modals: {
      'will':'verb_fut', 'shall':'verb_fut', 'can':'verb_āṁ', 'may':'verb_āṁ',
      'could':'verb_āṁ', 'would':'verb_fut', 'must':'verb_aṇaṁ', 'should':'verb_aṇaṁ',
      "don't":'verb_illa', "doesn't":'verb_illa', "didn't":'verb_illa',
      'cannot':'verb_illa', "can't":'verb_illa', "won't":'verb_illa',
      "shan't":'verb_illa', "mustn't":'verb_arutŭ', "shouldn't":'verb_arutŭ'
    },
    affixes: [
      { affix: "'s", tag: 'gen' },
      { affix: '-lessly', tag: 'illāte' },
      { affix: '-less', tag: 'illāte' },
      { affix: '-ly', tag: 'for_āyi' },
      { affix: '-ful', tag: 'mod_uḷḷa' },
      { affix: '-ied', tag: 'verb_past' },
      { affix: '-ed', tag: 'verb_past' },
      { affix: '-ing', tag: 'verb_pres' },
      { affix: '-ies', tag: 'pl' },
      { affix: '-ves', tag: 'pl' },
      { affix: '-es', tag: 'pl' },
      { affix: '-s', tag: 'pl' }
    ],
    clauseSplitters: new Set(['and', 'but', 'or']),
    obliqueGemination: { suffixes: ['ṭŭ', 'ṟŭ'], precedingVowels: ['ā', 'ī', 'ū', 'ē', 'ō'], cases: ['loc','gen','dat','acc','ins','allative','abl'] },
    spellingFilter: {
      aspirates: ['ഖ','ഘ','ഛ','ഝ','ഠ','ഢ','ഥ','ധ','ഫ','ഭ'],
      sibilants: ['ശ','ഷ','ഹ'],
      strictS: ['സ'],
      other: ['ഋ','ഃ'],
      conjuncts: ['ക്ഷ','ജ്ഞ']
    },
    subordinators: {
      'if':'verb_āl', 'when':'verb_umpōḷ', 'while':'verb_umpōḷ',
      'although':'verb_iṭṭuṁ', 'though':'verb_iṭṭuṁ', 'because':'verb_atināl'
    },
    relatives: new Set(['who', 'which', 'that']),
    whWords: {
      'what':'എന്ത്', 'who':'ആര്', 'whom':'ആരെ', 'whose':'ആരുടെ',
      'where':'എവിടെ', 'when':'എപ്പോൾ', 'why':'എന്തുകൊണ്ട്', 'how':'എങ്ങനെ', 'which':'ഏത്'
    },
    verbFrames: {
      'like': { type: 'dative_subj', pres: 'ഇഷ്ടമാണ്', past: 'ഇഷ്ടമായിരുന്നു', neg: 'ഇഷ്ടമല്ല' },
      'want': { type: 'dative_subj', pres: 'വേണം', past: 'വേണമായിരുന്നു', neg: 'വേണ്ട' },
      'need': { type: 'dative_subj', pres: 'വേണം', past: 'വേണമായിരുന്നു', neg: 'വേണ്ട' },
      'have': { type: 'dative_subj', pres: 'ഉണ്ട്', past: 'ഉണ്ടായിരുന്നു', neg: 'ഇല്ല' },
      'know': { type: 'dative_subj', pres: 'അറിയാം', past: 'അറിയാമായിരുന്നു', neg: 'അറിയില്ല' },
      'look': { prepCases: { at: 'acc' } },
      'smile': { prepCases: { at: 'acc' } },
      'laugh': { prepCases: { at: 'acc' } },
      'aim': { prepCases: { at: 'acc' } },
      'give': { type: 'ditransitive', recipientCase: 'dat' },
      'tell': { type: 'ditransitive', recipientCase: 'dat' },
      'send': { type: 'ditransitive', recipientCase: 'dat' },
      'show': { type: 'ditransitive', recipientCase: 'dat' },
      'teach': { type: 'ditransitive', recipientCase: 'dat' },
      'say': { type: 'quotative' },
      'think': { type: 'quotative' },
      'rain': { type: 'weather', mlVerb: 'പെയ്യുക', pastMl: 'പെയ്തു', subjNoun: 'മഴ' }
    }
  };

  // Lightweight XML helper that works in both Browser DOMParser and Node.js
  function extractXmlTags(xmlText, tagName) {
    const results = [];
    const re = new RegExp(`<${tagName}\\b([^>]*)\\/?>`, 'gi');
    let m;
    while ((m = re.exec(xmlText)) !== null) {
      const attrs = {};
      const attrRe = /([a-zA-Z0-9_:-]+)\s*=\s*"([^"]*)"/g;
      let am;
      while ((am = attrRe.exec(m[1])) !== null) {
        attrs[am[1]] = am[2];
      }
      results.push(attrs);
    }
    return results;
  }

  function extractXmlSection(xmlText, parentTag, childTag) {
    const secRe = new RegExp(`<${parentTag}[^>]*>([\\s\\S]*?)<\\/${parentTag}>`, 'i');
    const sm = secRe.exec(xmlText);
    if (!sm) return [];
    return extractXmlTags(sm[1], childTag);
  }

  function parseEnRulesXml(xmlText) {
    if (!xmlText || typeof xmlText !== 'string') return false;
    if (typeof DOMParser !== 'undefined') {
      try {
        const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
        if (doc.querySelector('parsererror')) return false;
      } catch (e) { return false; }
    } else if (!/<pachaEnRules\b/i.test(xmlText)) {
      return false;
    }

    // 1. Irregulars (store as { lemma, tag } objects, merging cleanly)
    const irrNodes = extractXmlSection(xmlText, 'irregulars', 'm');
    if (irrNodes.length) {
      irrNodes.forEach(a => {
        const form = (a.form || '').toLowerCase();
        const lemma = (a.lemma || '').toLowerCase();
        const tag = a.tag || '';
        if (form && lemma) RULES.irregulars[form] = { lemma, tag };
      });
    }

    // 2. Articles (read drop, indefinite, indefiniteForm — and support legacy items)
    const artNodes = extractXmlTags(xmlText, 'articles');
    if (artNodes.length) {
      const a = artNodes[0];
      const dropStr = a.drop || a.items || '';
      if (dropStr) {
        RULES.dropArticles = new Set(dropStr.split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
      }
      if (a.indefinite) {
        RULES.indefiniteArticles = new Set(a.indefinite.split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
      }
      if (a.indefiniteForm) RULES.indefiniteForm = a.indefiniteForm.trim();
    }

    // 3. Prepositions
    const prepNodes = extractXmlSection(xmlText, 'prepositions', 'p');
    if (prepNodes.length) {
      prepNodes.forEach(a => {
        const w = (a.word || '').toLowerCase();
        if (w && a.tag) RULES.prepositions[w] = a.tag;
      });
    }

    // 4. Modals
    const modNodes = extractXmlSection(xmlText, 'modals', 'm');
    if (modNodes.length) {
      modNodes.forEach(a => {
        const w = (a.word || '').toLowerCase();
        if (w && a.tag) RULES.modals[w] = a.tag;
      });
    }

    // 5. Affixes (now actually parsed!)
    const affNodes = extractXmlSection(xmlText, 'affixes', 'a');
    if (affNodes.length) {
      const parsed = affNodes.map(a => ({ affix: (a.affix || '').toLowerCase(), tag: a.tag || '' })).filter(x => x.affix && x.tag);
      if (parsed.length) RULES.affixes = parsed;
    }

    // 6. Syntax & Oblique Gemination
    const synNodes = extractXmlTags(xmlText, 'syntax');
    if (synNodes.length && synNodes[0].clauseSplitters) {
      RULES.clauseSplitters = new Set(synNodes[0].clauseSplitters.split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
    }
    const gemNodes = extractXmlTags(xmlText, 'obliqueGemination');
    if (gemNodes.length) {
      const g = gemNodes[0];
      RULES.obliqueGemination = {
        suffixes: (g.suffixes || 'ṭŭ,ṟŭ').split(',').map(s => s.trim()).filter(Boolean),
        precedingVowels: (g.precedingVowels || 'ā,ī,ū,ē,ō').split(',').map(s => s.trim()).filter(Boolean),
        cases: (g.cases || 'loc,gen,dat,acc,ins,allative,abl').split(',').map(s => s.trim()).filter(Boolean)
      };
    }

    // 7. Spelling Filter (now actually parsed!)
    const sfNodes = extractXmlTags(xmlText, 'spellingFilter');
    if (sfNodes.length) {
      const sf = sfNodes[0];
      const splitList = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
      RULES.spellingFilter = {
        aspirates: splitList(sf.aspirates),
        sibilants: splitList(sf.sibilants),
        strictS: splitList(sf.strictS),
        other: splitList(sf.other),
        conjuncts: splitList(sf.conjuncts)
      };
    }

    // 8. Subordinators & Relatives (now actually parsed!)
    const subNodes = extractXmlSection(xmlText, 'subordinators', 's');
    if (subNodes.length) {
      subNodes.forEach(a => {
        const w = (a.word || '').toLowerCase();
        if (w && a.verbTag) RULES.subordinators[w] = a.verbTag;
      });
    }
    const relNodes = extractXmlTags(xmlText, 'relatives');
    if (relNodes.length && relNodes[0].items) {
      RULES.relatives = new Set(relNodes[0].items.split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
    }

    // 9. Wh-Words
    const whNodes = extractXmlSection(xmlText, 'whWords', 'w');
    if (whNodes.length) {
      whNodes.forEach(a => {
        const w = (a.word || '').toLowerCase();
        if (w && a.ml) RULES.whWords[w] = a.ml;
      });
    }

    // 10. Verb Frames
    const frameNodes = extractXmlSection(xmlText, 'verbFrames', 'frame');
    if (frameNodes.length) {
      frameNodes.forEach(a => {
        const v = (a.verb || '').toLowerCase();
        if (!v) return;
        if (a.prep && a.case) {
          RULES.verbFrames[v] = RULES.verbFrames[v] || {};
          RULES.verbFrames[v].prepCases = RULES.verbFrames[v].prepCases || {};
          RULES.verbFrames[v].prepCases[a.prep.toLowerCase()] = a.case;
        } else {
          RULES.verbFrames[v] = { ...(RULES.verbFrames[v] || {}), ...a };
        }
      });
    }

    return true;
  }

  // ==================== 3. PURITY CHECKER (LEMMA + GRAPHEME) ====================
  function checkPachaPurity(mlText, strict = false, entryMetaList = []) {
    const markers = [];
    const sf = RULES.spellingFilter;
    const singleChars = [...sf.aspirates, ...sf.sibilants, ...sf.other, ...(strict ? sf.strictS : [])];
    const conjList = sf.conjuncts || [];
    const words = String(mlText || '').split(/\s+/).filter(Boolean);

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const hits = [];
      for (const ch of singleChars) {
        if (ch && w.includes(ch)) hits.push(ch);
      }
      for (const cj of conjList) {
        if (cj && w.includes(cj)) hits.push(cj);
      }
      if (hits.length) {
        markers.push({ word: w, chars: Array.from(new Set(hits)), reason: 'grapheme' });
      }
    }

    // Lemma-level etymology/root purity check
    for (const meta of (entryMetaList || [])) {
      if (!meta) continue;
      const etym = String(meta.etym || meta.etymTag || '').toLowerCase();
      const root = String(meta.root || meta.rootTag || '').toLowerCase();
      if (/(sanskrit|tatsama|loan|prakrit|arabic|persian|portuguese|english)/.test(etym) || /(sanskrit|loan)/.test(root)) {
        markers.push({ word: meta.word || meta.en || '', chars: [etym || root], reason: 'etymology' });
      }
    }

    return { isPure: markers.length === 0, flagged: markers };
  }

  // ==================== 4. CASE & VERB SANDHI SYNTHESIZER ====================
  function applyCaseSandhiIso(stemIso, caseType, entryMeta = {}) {
    if (!caseType || caseType === 'nom') return stemIso;
    if (PRONOUN_OBLIQUES_ISO[stemIso] && PRONOUN_OBLIQUES_ISO[stemIso][caseType]) {
      return PRONOUN_OBLIQUES_ISO[stemIso][caseType];
    }
    const isGendered = Boolean(entryMeta.isGendered);
    const rSandhi = entryMeta.rSandhi || 'ril';
    const endsAm = stemIso.endsWith('am') || stemIso.endsWith('aṁ');

    const obliqueStem = (s) => {
      const gem = RULES.obliqueGemination;
      if (gem.suffixes.some(sf => s.endsWith(sf)) && gem.precedingVowels.some(v => s.slice(0, -2).endsWith(v))) {
        const c = s[s.length - 2];
        return s.slice(0, -2) + c + c + 'ŭ';
      }
      return s;
    };

    const joinVowelSuffix = (s, suf) => {
      if (s.endsWith('m') || s.endsWith('ṁ')) return s.slice(0, -1) + 'm' + suf;
      if (s.endsWith('ŭ')) return s.slice(0, -1) + suf;
      if (/[aāiīeē]$/.test(s) || s.endsWith('ai')) return s + 'y' + suf;
      if (s.endsWith('vu')) return s.slice(0, -1) + suf;
      if (/[uūoō]$/.test(s) || s.endsWith('au')) return s + 'v' + suf;
      if (s.endsWith('ṇ') && isShortVowelBefore(s)) return s + 'ṇ' + suf;
      if (s.endsWith('r')) return rSandhi === 'ṟil' ? s.slice(0, -1) + 'ṟ' + suf : s + suf;
      return s + suf;
    };

    if (caseType === 'pl') {
      if (isGendered) {
        if (endsAm) return stemIso.slice(0, -2) + 'anmār';
        if (stemIso.endsWith('ḷ')) return stemIso + 'umār';
        if (stemIso.endsWith('ŭ')) return stemIso.slice(0, -1) + 'umār';
        return stemIso + 'mār';
      }
      if (endsAm) return stemIso.slice(0, -2) + 'aṅṅaḷ';
      if (stemIso.endsWith('ā') || stemIso.endsWith('u') || stemIso.endsWith('ū')) return stemIso + 'kkaḷ';
      if (stemIso.endsWith('ŭ')) return stemIso.slice(0, -1) + 'ukaḷ';
      if (/[rlṇnḷ]$/.test(stemIso)) return stemIso + 'ukaḷ';
      return stemIso + 'kaḷ';
    }
    if (caseType === 'loc') {
      if (endsAm) return stemIso.slice(0, -2) + 'attil';
      return joinVowelSuffix(obliqueStem(stemIso), 'il');
    }
    if (caseType === 'gen') {
      if (endsAm) return stemIso.slice(0, -2) + 'attinṯe';
      if (stemIso.endsWith('a') || stemIso.endsWith('i')) return stemIso + 'yuṭe';
      if (stemIso.endsWith('n')) return isLongVowelBefore(stemIso) ? stemIso + 'inṯe' : stemIso + 'ṯe';
      if (stemIso.endsWith('ṅṅaḷ') || stemIso.endsWith('ukaḷ') || stemIso.endsWith('mār') || stemIso.endsWith('var') || (stemIso.endsWith('kaḷ') && entryMeta.isPlural)) return stemIso + 'uṭe';
      return joinVowelSuffix(obliqueStem(stemIso), 'inṯe');
    }
    if (caseType === 'dat') {
      if (endsAm) return stemIso.slice(0, -2) + 'attinŭ';
      if (stemIso.endsWith('a') || stemIso.endsWith('ā')) return stemIso + 'ykkŭ';
      if (stemIso.endsWith('i') || stemIso.endsWith('ī') || stemIso.endsWith('ai')) return stemIso + 'kkŭ';
      const obl = obliqueStem(stemIso);
      if (obl.endsWith('ŭ')) return obl.slice(0, -1) + 'inŭ';
      return joinVowelSuffix(obl, 'inŭ');
    }
    if (caseType === 'acc') {
      if (endsAm) return stemIso.slice(0, -2) + 'atte';
      return joinVowelSuffix(obliqueStem(stemIso), 'e');
    }
    if (caseType === 'ins') {
      if (endsAm) return stemIso.slice(0, -2) + 'attāl';
      return joinVowelSuffix(obliqueStem(stemIso), 'āl');
    }
    if (caseType === 'allative') {
      if (endsAm) return stemIso.slice(0, -2) + 'attilēkkŭ';
      return joinVowelSuffix(obliqueStem(stemIso), 'ilēkkŭ');
    }
    if (caseType === 'abl') {
      return applyCaseSandhiIso(stemIso, 'loc', entryMeta) + 'ninnŭ';
    }
    if (caseType === 'loc_ūṭe') {
      return applyCaseSandhiIso(stemIso, 'loc', entryMeta) + 'ūṭe';
    }
    if (caseType === 'acc_kuṟiccŭ') {
      return applyCaseSandhiIso(stemIso, 'acc', entryMeta) + 'kkuṟiccŭ';
    }
    if (caseType === 'dat_etire') {
      const dat = applyCaseSandhiIso(stemIso, 'dat', entryMeta);
      return (dat.endsWith('ŭ') ? dat.slice(0, -1) : dat) + 'etire';
    }
    if (caseType === 'dat_iṭayil') {
      const dat = applyCaseSandhiIso(stemIso, 'dat', entryMeta);
      return (dat.endsWith('ŭ') ? dat.slice(0, -1) : dat) + 'iṭayil';
    }
    if (caseType === 'dat_aṭuttŭ') {
      const dat = applyCaseSandhiIso(stemIso, 'dat', entryMeta);
      return (dat.endsWith('ŭ') ? dat.slice(0, -1) : dat) + 'aṭuttŭ';
    }
    if (caseType === 'loc_aṭiyil') {
      const loc = applyCaseSandhiIso(stemIso, 'loc', entryMeta);
      return loc.slice(0, -2) + 'inaṭiyil';
    }
    if (caseType === 'dat_piṟakil') {
      const dat = applyCaseSandhiIso(stemIso, 'dat', entryMeta);
      return (dat.endsWith('ŭ') ? dat.slice(0, -1) : dat) + 'piṟakil';
    }
    if (caseType === 'with') {
      if (endsAm) return stemIso.slice(0, -2) + 'avumāyi';
      return joinVowelSuffix(stemIso, 'umāyi');
    }
    if (caseType === 'for_āyi') return joinVowelSuffix(stemIso, 'āyi');
    if (caseType === 'soc') {
      if (endsAm) return stemIso.slice(0, -2) + 'attōṭŭ';
      return joinVowelSuffix(obliqueStem(stemIso), 'ōṭŭ');
    }
    if (caseType === 'conj') {
      if (endsAm) return stemIso.slice(0, -2) + 'avuṁ';
      if (stemIso.endsWith('m') || stemIso.endsWith('ṁ')) return stemIso.slice(0, -1) + 'vuṁ';
      if (stemIso.endsWith('ŭ')) return stemIso.slice(0, -1) + 'uṁ';
      if (stemIso.endsWith('r')) return (rSandhi === 'ṟil' ? stemIso.slice(0, -1) + 'ṟ' : stemIso) + 'uṁ';
      if (/[lḷnṇ]$/.test(stemIso)) return stemIso + 'uṁ';
      if (/[aāiīeē]$/.test(stemIso) || stemIso.endsWith('ai')) return stemIso + 'yuṁ';
      if (/[uūoō]$/.test(stemIso) || stemIso.endsWith('au')) return stemIso + 'vuṁ';
      return joinVowelSuffix(stemIso, 'uṁ');
    }
    if (caseType === 'cop') {
      if (endsAm) return stemIso.slice(0, -2) + 'amāṇŭ';
      return joinVowelSuffix(stemIso, 'āṇŭ');
    }
    if (caseType === 'exist_uṇṭŭ') {
      return joinVowelSuffix(stemIso, 'uṇṭŭ');
    }
    if (caseType === 'pred_adj') {
      const gender = entryMeta.subjGender || 'm'; // m | f | n | pl
      if (stemIso.endsWith('uḷḷa')) {
        if (gender === 'f') return stemIso + 'vaḷāṇŭ';
        if (gender === 'pl') return stemIso + 'varāṇŭ';
        if (gender === 'n') return stemIso + 'tāṇŭ';
        return stemIso + 'vanāṇŭ';
      }
      if (stemIso.endsWith('a')) {
        if (gender === 'f') return stemIso + 'vaḷāṇŭ';
        if (gender === 'pl') return stemIso + 'varāṇŭ';
        if (gender === 'n') return stemIso + 'tāṇŭ';
        return stemIso + 'vanāṇŭ';
      }
      return joinVowelSuffix(stemIso, 'āṇŭ');
    }
    if (caseType === 'pred_adj_neg') {
      const gender = entryMeta.subjGender || 'm';
      if (stemIso.endsWith('uḷḷa') || stemIso.endsWith('a')) {
        if (gender === 'f') return stemIso + 'vaḷalla';
        if (gender === 'pl') return stemIso + 'varalla';
        if (gender === 'n') return stemIso + 'talla';
        return stemIso + 'vanalla';
      }
      return joinVowelSuffix(stemIso, 'alla');
    }
    if (caseType === 'clitic_ō') {
      if (stemIso.endsWith('u') || stemIso.endsWith('ŭ')) return stemIso.slice(0, -1) + 'ō';
      if (stemIso.endsWith('yi')) return stemIso.slice(0, -1) + 'ō';
      if (stemIso.endsWith('i')) return stemIso.slice(0, -1) + 'yō';
      if (stemIso.endsWith('ṁ') || stemIso.endsWith('m')) return stemIso.slice(0, -1) + 'mō';
      return joinVowelSuffix(stemIso, 'ō');
    }
    if (caseType === 'clitic_ē') return joinVowelSuffix(stemIso, 'ē');
    if (caseType === 'neg_alla') return joinVowelSuffix(stemIso, 'alla');
    if (caseType === 'illāte') return joinVowelSuffix(stemIso, 'illāte');
    if (caseType === 'c_pōle') return (stemIso.endsWith('ŭ') ? stemIso.slice(0, -1) + 'u' : stemIso) + 'pōle';
    if (caseType === 'ōḷaṁ') return joinVowelSuffix(stemIso, 'ōḷaṁ');
    if (caseType === 'ōṭe') return joinVowelSuffix(stemIso, 'ōṭe');
    if (caseType.startsWith('dist_')) {
      if (endsAm) return stemIso.slice(0, -1) + 'n' + caseType.slice(5);
      if (stemIso.endsWith('ŭ')) return stemIso.slice(0, -1) + 'u' + caseType.slice(5);
      return stemIso + caseType.slice(5);
    }
    if (caseType === 'mod_āya') return joinVowelSuffix(stemIso, 'āya');
    if (caseType === 'mod_uḷḷa') return joinVowelSuffix(stemIso, 'uḷḷa');

    // Verb paradigms
    const verbBase = (s) => s.replace(/(kkuka|ykkuka|uka|ŭ|u)$/, '');
    const needsKk = (s) => /[lr]$/.test(s) || s.endsWith('kkuka');

    if (caseType === 'verb_fut') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkuṁ' : 'uṁ');
    }
    if (caseType === 'verb_pres') {
      if (stemIso === 'ākuka') return 'āṇŭ';
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkunnu' : 'unnu');
    }
    if (caseType === 'verb_imp') {
      if (stemIso === 'varuka') return 'varū';
      if (stemIso === 'pōkuka') return 'pōkū';
      if (stemIso === 'taruka') return 'tarū';
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkū' : 'ū');
    }
    if (caseType === 'verb_imp_neg' || caseType === 'verb_arutŭ') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkarutŭ' : 'arutŭ');
    }
    if (caseType === 'verb_aṇaṁ') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkaṇaṁ' : 'aṇaṁ');
    }
    if (caseType === 'verb_illa') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkilla' : 'illa');
    }
    if (caseType === 'verb_past_illa') {
      const past = applyCaseSandhiIso(stemIso, 'verb_past', entryMeta);
      if (past.endsWith('u') || past.endsWith('ŭ')) return past.slice(0, -1) + 'illa';
      if (past.endsWith('i')) return past + 'yilla';
      return past + 'illa';
    }
    if (caseType === 'verb_inf') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkān' : 'ān');
    }
    if (caseType === 'verb_past') {
      if (entryMeta.pastIso) return entryMeta.pastIso;
      if (stemIso.endsWith('kkuka')) return stemIso.slice(0, -5) + 'ccu';
      if (stemIso.endsWith('uka')) return stemIso.slice(0, -3) + 'i';
      return stemIso;
    }
    if (caseType === 'verb_umpōḷ') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkumpōḷ' : 'umpōḷ');
    }
    if (caseType === 'verb_past_umpōḷ') {
      const past = applyCaseSandhiIso(stemIso, 'verb_past', entryMeta);
      return past.replace(/[uŭ]$/, '') + 'appōḷ';
    }
    if (caseType === 'verb_āl') {
      const past = applyCaseSandhiIso(stemIso, 'verb_past', entryMeta);
      if (past.endsWith('y')) return past + 'tāl';
      if (past.endsWith('yi')) return past.slice(0, -1) + 'āl';
      if (past.endsWith('i')) return past + 'yāl';
      return past.replace(/[uŭ]$/, '') + 'āl';
    }
    if (caseType === 'verb_āṁ') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkāṁ' : 'āṁ');
    }
    if (caseType === 'verb_vēṇṭa') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkēṇṭa' : 'ēṇṭa');
    }
    if (caseType === 'verb_ātta') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkātta' : 'ātta');
    }
    if (caseType === 'verb_iṭṭuṁ') {
      const past = applyCaseSandhiIso(stemIso, 'verb_past', entryMeta);
      return past.replace(/[uŭi]$/, '') + 'iṭṭuṁ';
    }
    if (caseType === 'verb_atināl') {
      const past = applyCaseSandhiIso(stemIso, 'verb_past', entryMeta);
      return past.replace(/[uŭ]$/, '') + 'atināl';
    }
    if (caseType === 'verb_part_past') {
      const past = applyCaseSandhiIso(stemIso, 'verb_past', entryMeta);
      if (past.endsWith('yi')) return past.slice(0, -1) + 'a';
      return past.endsWith('i') ? past + 'ya' : past.replace(/[uŭ]$/, '') + 'a';
    }
    if (caseType === 'verb_part_pres') {
      return verbBase(stemIso) + (needsKk(stemIso) ? 'kkunna' : 'unna');
    }
    return stemIso;
  }

  function applyCaseSandhiChainIso(stemIso, chain, meta = {}) {
    let cur = stemIso;
    const m = { ...meta, isPlural: (chain || []).includes('pl') };
    for (const ct of (chain || [])) cur = applyCaseSandhiIso(cur, ct, m);
    return cur;
  }

  // ==================== 5. ENGLISH LEMMATIZER & NUMBER PARSER ====================
  function lookupAffixTag(affixStr) {
    const hit = RULES.affixes.find(a => a.affix === affixStr);
    return hit ? hit.tag : null;
  }

  function lemmatizeEn(wordRaw, knownLexSet = null) {
    const rawLow = String(wordRaw || '').toLowerCase().trim();
    const w = rawLow.replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
    if (!w) return { lemma: '', tag: null, affix: null };

    // Irregulars from XML (stored as { lemma, tag })
    if (RULES.irregulars[w]) {
      const irr = RULES.irregulars[w];
      return {
        lemma: irr.lemma,
        tag: irr.tag || null,
        affix: irr.tag ? `irreg_${irr.tag}` : null
      };
    }

    if (knownLexSet && knownLexSet.has(w)) return { lemma: w, tag: null, affix: null };

    // Possessive 's
    if (w.endsWith("'s") && w.length > 3) return { lemma: w.slice(0, -2), tag: lookupAffixTag("'s") || 'gen', affix: "'s" };

    // Suffix rules (using XML <affixes> tags!)
    if (w.endsWith('ies') && w.length > 4) return { lemma: w.slice(0, -3) + 'y', tag: lookupAffixTag('-ies') || 'pl', affix: '-ies' };
    if (w.endsWith('ves') && w.length > 4) {
      const f1 = w.slice(0, -3) + 'f', f2 = w.slice(0, -3) + 'fe';
      return { lemma: (knownLexSet && knownLexSet.has(f2)) ? f2 : f1, tag: lookupAffixTag('-ves') || 'pl', affix: '-ves' };
    }
    if (/(ss|sh|ch|x|z)es$/.test(w) && w.length > 4) return { lemma: w.slice(0, -2), tag: lookupAffixTag('-es') || 'pl', affix: '-es' };
    if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is') && w.length > 3) {
      return { lemma: w.slice(0, -1), tag: lookupAffixTag('-s') || 'pl', affix: '-s' };
    }
    if (w.endsWith('ied') && w.length > 4) return { lemma: w.slice(0, -3) + 'y', tag: lookupAffixTag('-ied') || 'verb_past', affix: '-ied' };
    if (w.endsWith('ed') && w.length > 4) {
      let base = w.slice(0, -2);
      if (/([bcdfghjklmnpqrstvwxyz])\1$/.test(base) && !/(ss|ll|ff|zz)$/.test(base)) base = base.slice(0, -1);
      else if (knownLexSet && knownLexSet.has(base + 'e')) base = base + 'e';
      return { lemma: base, tag: lookupAffixTag('-ed') || 'verb_past', affix: '-ed' };
    }
    if (w.endsWith('ing') && w.length > 5) {
      let base = w.slice(0, -3);
      if (/([bcdfghjklmnpqrstvwxyz])\1$/.test(base)) base = base.slice(0, -1);
      else if (knownLexSet && knownLexSet.has(base + 'e')) base = base + 'e';
      return { lemma: base, tag: lookupAffixTag('-ing') || 'verb_pres', affix: '-ing' };
    }
    if (w.endsWith('lessly') && w.length > 8) return { lemma: w.slice(0, -6), tag: lookupAffixTag('-lessly') || 'illāte', affix: '-lessly' };
    if (w.endsWith('less') && w.length > 6) return { lemma: w.slice(0, -4), tag: lookupAffixTag('-less') || 'illāte', affix: '-less' };
    if (w.endsWith('ly') && w.length > 4) return { lemma: w.slice(0, -2), tag: lookupAffixTag('-ly') || 'for_āyi', affix: '-ly' };
    if (w.endsWith('ful') && w.length > 5) return { lemma: w.slice(0, -3), tag: lookupAffixTag('-ful') || 'mod_uḷḷa', affix: '-ful' };
    return { lemma: w, tag: null, affix: null };
  }

  // Number parser
  const EN_NUM_UNITS = { zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19 };
  const EN_NUM_ORDINALS = { first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10,eleventh:11,twelfth:12,thirteenth:13,fourteenth:14,fifteenth:15,sixteenth:16,seventeenth:17,eighteenth:18,nineteenth:19,twentieth:20,thirtieth:30,fortieth:40,fiftieth:50,sixtieth:60,seventieth:70,eightieth:80,ninetieth:90,hundredth:100,thousandth:1000 };
  const EN_NUM_TENS = { twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90 };
  const EN_NUM_SCALES = { hundred:100,thousand:1000,lakh:100000,lac:100000,lakhs:100000,crore:10000000,crores:10000000 };

  function isEnNumberWord(w) {
    const lw = String(w || '').toLowerCase();
    return (lw in EN_NUM_UNITS) || (lw in EN_NUM_TENS) || (lw in EN_NUM_SCALES) || (lw in EN_NUM_ORDINALS);
  }

  function parseEnglishNumberSpan(tokens, startIdx) {
    const firstLow = String(tokens[startIdx] || '').toLowerCase();
    if (firstLow === 'a') {
      let j = startIdx + 1;
      while (j < tokens.length && /^\s+$/.test(tokens[j])) j++;
      if (!(j < tokens.length && (tokens[j].toLowerCase() in EN_NUM_SCALES))) return null;
    } else if (!isEnNumberWord(firstLow)) {
      return null;
    }
    const numParts = [];
    let cur = startIdx, lastWordIdx = startIdx, isOrdinal = false;
    while (cur < tokens.length) {
      const raw = tokens[cur], low = raw.toLowerCase();
      if (/^(\s+|-)$/.test(raw)) { cur++; continue; }
      if (low === 'a' && numParts.length === 0) { numParts.push('one'); lastWordIdx = cur; cur++; continue; }
      if (low === 'and' && numParts.length > 0) {
        let look = cur + 1;
        while (look < tokens.length && /^(\s+|-)$/.test(tokens[look])) look++;
        if (look < tokens.length && isEnNumberWord(tokens[look])) { cur++; continue; }
        break;
      }
      if (!isEnNumberWord(low)) break;
      if ((low in EN_NUM_ORDINALS) || /^\d+(st|nd|rd|th)$/.test(low)) isOrdinal = true;
      numParts.push(low); lastWordIdx = cur; cur++;
    }
    if (!numParts.length) return null;
    let total = 0, current = 0;
    for (const p of numParts) {
      if (/^\d+(st|nd|rd|th)?$/.test(p)) current += parseInt(p, 10);
      else if (p in EN_NUM_UNITS) current += EN_NUM_UNITS[p];
      else if (p in EN_NUM_TENS) current += EN_NUM_TENS[p];
      else if (p in EN_NUM_SCALES) {
        const sc = EN_NUM_SCALES[p];
        if (sc === 100) current = (current === 0 ? 1 : current) * 100;
        else { total += (current === 0 ? 1 : current) * sc; current = 0; }
      } else if (p in EN_NUM_ORDINALS) {
        const ov = EN_NUM_ORDINALS[p];
        if (ov === 100) current = (current === 0 ? 1 : current) * 100;
        else if (ov >= 1000) { total += (current === 0 ? 1 : current) * ov; current = 0; }
        else current += ov;
      }
    }
    return { value: total + current, isOrdinal, endIdx: lastWordIdx, raw: tokens.slice(startIdx, lastWordIdx + 1).join('') };
  }

  function numberToMalayalam(n, isOrdinal = false, beforeNoun = false) {
    if (n === 0) return isOrdinal ? 'പൂജ്യാം' : 'പൂജ്യം';
    if (n === 1 && !isOrdinal && beforeNoun) return 'ഒരു';
    const units = ['','ഒന്ന്','രണ്ട്','മൂന്ന്','നാല്','അഞ്ച്','ആറ്','ഏഴ്','എട്ട്','ഒമ്പത്'];
    const teens = ['പത്ത്','പതിനൊന്ന്','പന്ത്രണ്ട്','പതിമൂന്ന്','പതിനാല്','പതിനഞ്ച്','പതിനാറ്','പതിനേഴ്','പതിനെട്ട്','പത്തൊമ്പത്'];
    const tensFull = ['','','ഇരുപത്','മുപ്പത്','നാൽപ്പത്','അമ്പത്','അറുപത്','എഴുപത്','എൺപത്','തൊണ്ണൂറ്'];
    const tensPref = ['','','ഇരുപത്തി','മുപ്പത്തി','നാൽപ്പത്തി','അമ്പത്തി','അറുപത്തി','എഴുപത്തി','എൺപത്തി','തൊണ്ണൂറ്റി'];
    const hundFull = ['','നൂറ്','ഇരുന്നൂറ്','മുന്നൂറ്','നാന്നൂറ്','അഞ്ഞൂറ്','അറുന്നൂറ്','എഴുന്നൂറ്','എണ്ണൂറ്','തൊള്ളായിരം'];
    const hundPref = ['','നൂറ്റി','ഇരുന്നൂറ്റി','മുന്നൂറ്റി','നാന്നൂറ്റി','അഞ്ഞൂറ്റി','അറുന്നൂറ്റി','എഴുന്നൂറ്റി','എണ്ണൂറ്റി','തൊള്ളായിരത്തി'];
    const VOWEL_TO_MATRA = { 'അ':'', 'ആ':'ാ', 'ഇ':'ി', 'ഈ':'ീ', 'ഉ':'ു', 'ഊ':'ൂ', 'എ':'െ', 'ഏ':'േ', 'ഐ':'ൈ', 'ഒ':'ൊ', 'ഓ':'ോ', 'ഔ':'ൗ' };
    const joinVowelMl = (a, b) => (a.endsWith('ി') && b && (b[0] in VOWEL_TO_MATRA)) ? a + 'യ' + VOWEL_TO_MATRA[b[0]] + b.slice(1) : a + b;
    const sub1000 = (num) => {
      if (num === 0) return '';
      if (num < 10) return units[num];
      if (num < 20) return teens[num - 10];
      if (num < 100) {
        const t = Math.floor(num / 10), r = num % 10;
        return r === 0 ? tensFull[t] : joinVowelMl(tensPref[t], units[r]);
      }
      const h = Math.floor(num / 100), r = num % 100;
      return r === 0 ? hundFull[h] : joinVowelMl(hundPref[h], sub1000(r));
    };
    const buildCardinal = (num) => {
      if (num < 1000) return sub1000(num);
      const parts = [];
      let rem = num;
      if (rem >= 10000000) { const cr = Math.floor(rem / 10000000); rem %= 10000000; parts.push((cr === 1 ? 'ഒരു ' : buildCardinal(cr) + ' ') + 'കോടി'); }
      if (rem >= 100000) { const lk = Math.floor(rem / 100000); rem %= 100000; parts.push((lk === 1 ? 'ഒരു ' : buildCardinal(lk) + ' ') + 'ലക്ഷം'); }
      if (rem >= 1000) {
        const th = Math.floor(rem / 1000); rem %= 1000;
        const suf = rem > 0 ? 'ആയിരത്തി' : 'ആയിരം';
        if (th === 1) parts.push(suf);
        else if (th === 2) parts.push('രണ്ട' + suf.replace(/^ആ/, 'ാ'));
        else if (th === 3) parts.push('മൂവ' + suf.replace(/^ആ/, 'ാ'));
        else if (th === 4) parts.push('നാല' + suf.replace(/^ആ/, 'ാ'));
        else if (th === 5) parts.push('അയ്യ' + suf.replace(/^ആ/, 'ാ'));
        else if (th === 6) parts.push('ആറ' + suf.replace(/^ആ/, 'ാ'));
        else if (th === 7) parts.push('ഏഴ' + suf.replace(/^ആ/, 'ാ'));
        else if (th === 8) parts.push('എട്ട' + suf.replace(/^ആ/, 'ാ'));
        else if (th === 9) parts.push('ഒമ്പതിന' + suf.replace(/^ആ/, 'ാ'));
        else if (th === 10) parts.push('പതിന' + suf.replace(/^ആ/, 'ാ'));
        else {
          const base = sub1000(th);
          if (th % 10 === 0 && th >= 20 && th <= 80 && base.endsWith('ത്')) parts.push(base.slice(0, -2) + 'തിന' + suf.replace(/^ആ/, 'ാ'));
          else parts.push((base + suf).replace(/്ആ/g, 'ാ'));
        }
      }
      if (rem > 0) parts.push(sub1000(rem));
      return parts.join(' ').replace(/ആയിരത്തി\s+/g, 'ആയിരത്തി');
    };
    let ml = buildCardinal(n);
    if (isOrdinal) {
      if (ml.endsWith('്') || ml.endsWith('ം')) ml = ml.slice(0, -1) + 'ാം';
      else ml = ml + 'ാം';
    }
    return ml;
  }

  // ==================== 6. TINYLM v2 (FRAMES, CASES, SENSES, AFFIXES) ====================
  function createTinyLM() {
    return {
      counts: {}, // U|, L|, R|, T|, B|, M|, S|, A|, F|<verb>|<role>|<caseTag>
      bump(k, delta = 1) { if (k) this.counts[k] = (this.counts[k] || 0) + delta; },
      learnContext(prevEn, nextEn, tgtIso, topicEns = []) {
        if (!tgtIso) return;
        this.bump(`U|${tgtIso}`, 1);
        if (prevEn) this.bump(`L|${prevEn}|${tgtIso}`, 1);
        if (nextEn) this.bump(`R|${tgtIso}|${nextEn}`, 1);
        if (prevEn && nextEn) this.bump(`T|${prevEn}|${nextEn}|${tgtIso}`, 1);
        for (const tw of topicEns) if (tw && tw.length >= 3) this.bump(`B|${tw}|${tgtIso}`, 1);
      },
      learnFrameCase(verbLemma, role, caseTag) {
        if (!verbLemma || !role || !caseTag) return;
        this.bump(`F|${verbLemma}|${role}|${caseTag}`, 1);
      },
      lookupFrameCase(verbLemma, role) {
        if (!verbLemma || !role) return null;
        const prefix = `F|${verbLemma}|${role}|`;
        let bestTag = null, bestC = 0;
        for (const [k, c] of Object.entries(this.counts)) {
          if (k.startsWith(prefix) && c > bestC) { bestC = c; bestTag = k.slice(prefix.length); }
        }
        return bestTag;
      },
      scoreAlt(prevEn, nextEn, tgtIso, topicEns = []) {
        if (!tgtIso) return 0;
        const u = this.counts[`U|${tgtIso}`] || 0;
        const l = prevEn ? (this.counts[`L|${prevEn}|${tgtIso}`] || 0) : 0;
        const r = nextEn ? (this.counts[`R|${tgtIso}|${nextEn}`] || 0) : 0;
        const t = (prevEn && nextEn) ? (this.counts[`T|${prevEn}|${nextEn}|${tgtIso}`] || 0) : 0;
        let b = 0;
        for (const tw of topicEns) if (tw) b += (this.counts[`B|${tw}|${tgtIso}`] || 0);
        return u + (l * 3) + (r * 3) + (t * 6) + (b * 2);
      },
      bestAltIdx(prevEn, nextEn, entry, topicEns = []) {
        if (!entry || !entry.tgtIso || entry.tgtIso.length <= 1) return 0;
        let bestIdx = 0, bestScore = -1;
        for (let i = 0; i < entry.tgtIso.length; i++) {
          const s = this.scoreAlt(prevEn, nextEn, entry.tgtIso[i], topicEns);
          if (s > bestScore) { bestScore = s; bestIdx = i; }
        }
        return bestScore > 0 ? bestIdx : 0;
      },
      learnEnAffix(enAffix, pachaTag) {
        if (!enAffix || !pachaTag) return;
        this.bump(`A|${enAffix}|${pachaTag}`, 1);
      },
      lookupEnAffixTag(enAffix) {
        if (!enAffix) return null;
        const prefix = `A|${enAffix}|`;
        let bestTag = null, bestC = 0;
        for (const [k, c] of Object.entries(this.counts)) {
          if (k.startsWith(prefix) && c > bestC) { bestC = c; bestTag = k.slice(prefix.length); }
        }
        return bestTag;
      },
      lookupMemory(enPhrase) {
        if (!enPhrase) return null;
        const prefix = `M|${enPhrase}|`;
        let bestTgt = null, bestC = 0;
        for (const [k, c] of Object.entries(this.counts)) {
          if (k.startsWith(prefix) && c > bestC) { bestC = c; bestTgt = k.slice(prefix.length); }
        }
        return bestTgt;
      },
      lookupStemMemory(enLemma) {
        if (!enLemma) return null;
        const prefix = `S|${enLemma}|`;
        let bestStem = null, bestC = 0;
        for (const [k, c] of Object.entries(this.counts)) {
          if (k.startsWith(prefix) && c > bestC) { bestC = c; bestStem = k.slice(prefix.length); }
        }
        return bestStem;
      }
    };
  }

  // ==================== 7. TOKENIZER, LEXICON LOOKUP & POS DISAMBIGUATOR ====================
  function buildKnownEnSet(lexicon) {
    const set = new Set();
    for (const e of (lexicon || [])) {
      if (e.en) set.add(e.en);
      if (Array.isArray(e.aliases)) e.aliases.forEach(a => a && set.add(a));
    }
    return set;
  }

  function isoEditDist(a, b, maxD = 2) {
    if (Math.abs(a.length - b.length) > maxD) return maxD + 1;
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = 0; i <= n; i++) dp[i][0] = i;
    for (let j = 0; j <= m; j++) dp[0][j] = j;
    for (let i = 1; i <= n; i++) {
      let rowMin = maxD + 1;
      for (let j = 1; j <= m; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, dp[i - 2][j - 2] + cost);
        dp[i][j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > maxD) return maxD + 1;
    }
    return dp[n][m];
  }

  function lookupEnEntry(lemma, lexicon, preferPos = null) {
    const matches = (lexicon || []).filter(e => e.en === lemma || (Array.isArray(e.aliases) && e.aliases.includes(lemma)));
    if (matches.length) {
      if (preferPos) {
        const posHit = matches.find(e => e.pos === preferPos);
        if (posHit) return { entry: posHit, isFuzzy: false };
      }
      return { entry: matches[0], isFuzzy: false };
    }
    if (lemma.length >= 5) {
      const maxD = lemma.length >= 8 ? 2 : 1;
      let best = null, bestD = maxD + 1;
      for (const e of (lexicon || [])) {
        const d = isoEditDist(lemma, e.en, maxD);
        if (d > 0 && d < bestD) { bestD = d; best = e; if (d === 1) break; }
      }
      if (best) return { entry: best, isFuzzy: true };
    }
    return null;
  }

  function tokenizeAndTag(enInput, ctx) {
    const { lexicon, overrides, tinyLM } = ctx;
    const rawTokens = String(enInput || '').split(/(\s+|[.,!?;:"()—–\-]+)/).filter(Boolean);
    const knownSet = buildKnownEnSet(lexicon);
    const tokens = [];

    for (let i = 0; i < rawTokens.length; i++) {
      const tok = rawTokens[i];
      if (/^\s+$/.test(tok)) {
        tokens.push({ kind: 'ws', raw: tok, idx: i });
        continue;
      }
      if (/^[.,!?;:"()—–\-]+$/.test(tok)) {
        tokens.push({ kind: 'punct', raw: tok, idx: i });
        continue;
      }
      const low = tok.toLowerCase();

      // Multi-word override / lexicon check (up to 5 words)
      let multiHit = null;
      for (let wLen = 5; wLen >= 2; wLen--) {
        const wIndices = [];
        let cur = i, ok = true;
        while (wIndices.length < wLen && cur < rawTokens.length) {
          const rt = rawTokens[cur];
          if (/^(\s+|-)$/.test(rt)) { cur++; continue; }
          if (/^[.,!?;:"()—–]+$/.test(rt)) { ok = false; break; }
          wIndices.push(cur); cur++;
        }
        if (!ok || wIndices.length < wLen) continue;
        const phraseSpaced = wIndices.map(wi => rawTokens[wi].toLowerCase()).join(' ');
        const phraseRaw = rawTokens.slice(i, wIndices[wLen - 1] + 1).join('');
        const phraseRawLow = phraseRaw.toLowerCase();
        const ovHit = overrides && (overrides[phraseRawLow] || overrides[phraseSpaced]);
        if (ovHit && ovHit.tgt && ovHit.tgt.length) {
          multiHit = { kind: 'ov', endIdx: wIndices[wLen - 1], raw: phraseRaw, ov: ovHit, keyStr: phraseRawLow };
          break;
        }
        const isPrepArt = wLen === 2 && (rawTokens[wIndices[0]].toLowerCase() in RULES.prepositions) && (RULES.dropArticles.has(rawTokens[wIndices[1]].toLowerCase()) || RULES.indefiniteArticles.has(rawTokens[wIndices[1]].toLowerCase()));
        const lexPhrase = isPrepArt ? null : (lexicon || []).find(e => e.en === phraseSpaced || e.en === phraseRawLow || (Array.isArray(e.aliases) && (e.aliases.includes(phraseSpaced) || e.aliases.includes(phraseRawLow))));
        if (lexPhrase) {
          multiHit = { kind: 'lex', endIdx: wIndices[wLen - 1], raw: phraseRaw, entry: lexPhrase };
          break;
        }
      }
      if (multiHit) {
        if (multiHit.kind === 'ov') {
          tokens.push({ kind: 'word', raw: multiHit.raw, low: multiHit.keyStr, lemma: multiHit.keyStr, pos: 'OVERRIDE', ov: multiHit.ov, idx: i });
        } else {
          tokens.push({ kind: 'word', raw: multiHit.raw, low: multiHit.raw.toLowerCase(), lemma: multiHit.entry.en, pos: mapLexPosToTag(multiHit.entry.pos), entry: multiHit.entry, idx: i });
        }
        i = multiHit.endIdx;
        continue;
      }

      // Single-word override
      if (overrides && overrides[low] && overrides[low].tgt && overrides[low].tgt.length) {
        tokens.push({ kind: 'word', raw: tok, low, lemma: low, pos: 'OVERRIDE', ov: overrides[low], idx: i });
        continue;
      }

      // Numbers
      const numSpan = parseEnglishNumberSpan(rawTokens, i);
      if (numSpan) {
        tokens.push({ kind: 'word', raw: numSpan.raw, low: numSpan.raw.toLowerCase(), lemma: String(numSpan.value), pos: 'NUM', numVal: numSpan.value, isOrdinal: numSpan.isOrdinal, idx: i });
        i = numSpan.endIdx;
        continue;
      }

      const lem = lemmatizeEn(tok, knownSet);
      const lexMatch = lookupEnEntry(lem.lemma, lexicon);
      const entry = lexMatch ? lexMatch.entry : null;
      const isFuzzy = lexMatch ? lexMatch.isFuzzy : false;

      tokens.push({
        kind: 'word',
        raw: tok,
        low,
        lemma: lem.lemma,
        lemTag: lem.tag,
        affix: lem.affix,
        entry,
        isFuzzy,
        pos: null, // filled by disambiguator
        idx: i
      });
    }

    // Context-aware POS disambiguation pass
    const wordsOnly = tokens.filter(t => t.kind === 'word');
    for (let wi = 0; wi < wordsOnly.length; wi++) {
      const t = wordsOnly[wi];
      if (t.pos) continue;
      const prev = wi > 0 ? wordsOnly[wi - 1] : null;
      const next = wi + 1 < wordsOnly.length ? wordsOnly[wi + 1] : null;
      const w = t.low;

      // Homograph: 'lives' after subject/REL is verb 'live', not plural of 'life'
      if (w === 'lives' && prev && ['PRON','NOUN','REL','SUBORD','AUX_MOD','NEG'].includes(prev.pos)) {
        t.lemma = 'live';
        t.lemTag = 'verb_pres';
        t.pos = 'VERB';
        const lm = lookupEnEntry('live', lexicon, 'ക്രിയ');
        if (lm) { t.entry = lm.entry; t.isFuzzy = lm.isFuzzy; }
        continue;
      }

      if (RULES.dropArticles.has(w)) { t.pos = 'ART_DROP'; continue; }
      if (RULES.indefiniteArticles.has(w)) { t.pos = 'ART_INDEF'; continue; }
      if (w === 'not') { t.pos = 'NEG'; continue; }
      if (w in RULES.modals || ['do', 'does', 'did'].includes(w)) { t.pos = 'AUX_MOD'; continue; }
      if (t.lemma === 'be') { t.pos = 'COP'; continue; }
      if (w in RULES.whWords) {
        if ((w === 'who' || w === 'which' || w === 'whom') && prev && (prev.pos === 'NOUN' || prev.pos === 'PRON')) { t.pos = 'REL'; continue; }
        if (w === 'when' && !(next && (next.pos === 'COP' || next.pos === 'AUX_MOD' || ['is','am','are','was','were','do','does','did','will','can'].includes(next.low)))) {
          t.pos = 'SUBORD'; continue;
        }
        t.pos = 'WH'; continue;
      }
      if (RULES.relatives.has(w)) {
        if (w === 'that' && prev && (prev.pos === 'VERB' || prev.lemma === 'say' || prev.lemma === 'think' || prev.lemma === 'know')) {
          t.pos = 'QUOT_THAT'; continue;
        }
        if (prev && (prev.pos === 'NOUN' || prev.pos === 'PRON')) { t.pos = 'REL'; continue; }
        if (w === 'that') { t.pos = (next && ['NOUN','ADJ','NUM'].includes(next.pos)) ? 'DET' : 'PRON'; continue; }
        t.pos = 'REL'; continue;
      }
      if (w in RULES.subordinators) { t.pos = 'SUBORD'; continue; }
      if (RULES.clauseSplitters.has(w) || ['and','or','but'].includes(w)) { t.pos = 'CONJ'; continue; }

      // Disambiguate 'like': Verb if after subject (PRON/NOUN/AUX_MOD/NEG) and not preceded by COP/VERB!
      if (w === 'like') {
        const afterSubj = prev && (prev.pos === 'PRON' || prev.pos === 'NOUN' || prev.pos === 'AUX_MOD' || prev.pos === 'NEG');
        const hasPriorMainVerb = wordsOnly.slice(0, wi).some(x => x.pos === 'VERB' || x.pos === 'COP');
        if (afterSubj && !hasPriorMainVerb) { t.pos = 'VERB'; t.lemTag = t.lemTag || 'verb_pres'; continue; }
        t.pos = 'PREP'; continue;
      }

      if (w in RULES.prepositions) { t.pos = 'PREP'; continue; }

      // Pronouns (including irregular object/possessive pronouns)
      if (t.lemTag === 'obj_pron' || (t.entry && t.entry.pos === 'സർവ്വനാമം') || ['i','we','you','he','she','they','it','this','that','me','him','her','us','them'].includes(w)) {
        if (t.lemTag === 'gen' && next && !['COP','VERB','AUX_MOD'].includes(next.pos)) { t.pos = 'POSS'; continue; }
        t.pos = 'PRON'; continue;
      }

      // Weather / verb disambiguation: e.g., "it rains", "she walks", "he lives"
      if ((t.lemma in RULES.verbFrames) && prev && (prev.pos === 'PRON' || prev.pos === 'NOUN' || prev.pos === 'AUX_MOD' || prev.pos === 'NEG' || prev.pos === 'SUBORD')) {
        t.pos = 'VERB';
        if (t.lemTag === 'pl') t.lemTag = 'verb_pres';
        continue;
      }
      if (t.lemTag === 'pl' && prev && (prev.pos === 'PRON' || prev.pos === 'AUX_MOD' || prev.pos === 'NEG') && (t.entry && t.entry.pos === 'ക്രിയ' || RULES.verbFrames[t.lemma])) {
        t.pos = 'VERB';
        t.lemTag = 'verb_pres';
        continue;
      }

      if (t.entry) {
        t.pos = mapLexPosToTag(t.entry.pos);
        if (t.pos === 'VERB' && t.lemTag === 'pl') t.lemTag = 'verb_pres';
        if (t.pos === 'VERB' && ['read','cut','put','hit','set','let','shut'].includes(w) && prev && (['he','she','it'].includes(prev.low) || (prev.pos === 'NOUN' && prev.lemTag !== 'pl'))) {
          t.lemTag = 'verb_past';
        }
        continue;
      }

      if (t.lemTag && t.lemTag.startsWith('verb_')) { t.pos = 'VERB'; continue; }
      if (t.affix === '-ly') { t.pos = 'ADV'; continue; }
      if (t.affix === '-less' || t.affix === '-ful') { t.pos = 'ADJ'; continue; }
      if (prev && (prev.pos === 'PRON' || prev.pos === 'AUX_MOD' || prev.pos === 'NEG')) { t.pos = 'VERB'; continue; }
      t.pos = 'NOUN';
    }

    return tokens;
  }

  function mapLexPosToTag(mlPos) {
    if (mlPos === 'ക്രിയ') return 'VERB';
    if (mlPos === 'സർവ്വനാമം') return 'PRON';
    if (mlPos === 'വിശേഷണം') return 'ADJ';
    if (mlPos === 'അവ്യയം') return 'ADV';
    return 'NOUN';
  }

  // ==================== 8. RULE-BASED CHUNKER (NP & PP) ====================
  function parseNP(words, startIdx) {
    let i = startIdx;
    const dets = [];
    const adjs = [];
    let numVal = null;

    // 1. Determiners / Articles / Possessives / Numerals
    while (i < words.length) {
      const t = words[i];
      if (t.pos === 'ART_DROP') { dets.push(t); i++; continue; }
      if (t.pos === 'ART_INDEF') { dets.push(t); i++; continue; }
      if (t.pos === 'DET' || t.pos === 'POSS' || t.pos === 'NUM') {
        if (t.pos === 'NUM') numVal = t.numVal;
        dets.push(t); i++; continue;
      }
      break;
    }

    // 2. Adjectives & pre-nominal noun modifiers (e.g. "clear blue sky", "night sky")
    while (i < words.length && (
      words[i].pos === 'ADJ' ||
      (words[i].pos === 'NOUN' && i + 1 < words.length && (words[i + 1].pos === 'NOUN' || words[i + 1].pos === 'ADJ'))
    )) {
      adjs.push(words[i]);
      i++;
    }

    // 3. Head Noun or Pronoun
    if (i < words.length && (words[i].pos === 'NOUN' || words[i].pos === 'PRON' || words[i].pos === 'WH' || words[i].pos === 'OVERRIDE')) {
      const head = words[i];
      i++;
      const np = { kind: 'NP', dets, adjs, head, numVal, genitiveOf: null, relClause: null };

      // 4. Recursive "of NP2" genitive attachment: "the mother of the child"
      if (i + 1 < words.length && words[i].pos === 'PREP' && words[i].low === 'of') {
        const sub = parseNP(words, i + 1);
        if (sub) {
          np.genitiveOf = sub.np;
          i = sub.nextIdx;
        }
      }

      // 5. Relative clause attachment: "the man who saw the tree"
      if (i + 1 < words.length && words[i].pos === 'REL') {
        const relStart = i + 1;
        // Scan relative clause up to main verb/copula (if NP is subject) or end of clause
        let rEnd = relStart;
        let seenRelVerb = false;
        while (rEnd < words.length) {
          const wt = words[rEnd];
          if (wt.pos === 'SUBORD' || wt.pos === 'CONJ' || wt.pos === 'QUOT_THAT') break;
          if (wt.pos === 'AUX_MOD' || wt.pos === 'COP') {
            if (!seenRelVerb) {
              // Check if followed by a main VERB (e.g. "who was sitting")
              const nextW = rEnd + 1 < words.length ? words[rEnd + 1] : null;
              if (nextW && (nextW.pos === 'VERB' || nextW.pos === 'NEG')) { rEnd++; continue; }
              seenRelVerb = true; rEnd++; continue;
            } else break;
          }
          if (wt.pos === 'VERB') {
            if (!seenRelVerb) { seenRelVerb = true; rEnd++; continue; }
            else break;
          }
          rEnd++;
        }
        if (seenRelVerb && rEnd > relStart) {
          np.relClause = words.slice(relStart, rEnd);
          i = rEnd;
        }
      }

      return { np, nextIdx: i };
    }

    // Standalone ADJ as predicate ("happy" in "I am happy")
    if (adjs.length && !dets.length) {
      return { np: { kind: 'ADJP', adjs, head: adjs[adjs.length - 1] }, nextIdx: i };
    }

    return null;
  }

  function chunkWords(words) {
    const chunks = [];
    let i = 0;
    while (i < words.length) {
      const t = words[i];

      // Prepositional Phrase: PREP + NP (or "to" + VERB -> infinitive)
      if (t.pos === 'PREP') {
        if (t.low === 'to' && i + 1 < words.length && words[i + 1].pos === 'VERB') {
          chunks.push({ kind: 'INF_VP', verb: words[i + 1] });
          i += 2;
          continue;
        }
        const npRes = parseNP(words, i + 1);
        if (npRes) {
          chunks.push({ kind: 'PP', prep: t, np: npRes.np });
          i = npRes.nextIdx;
          continue;
        }
        chunks.push({ kind: 'WORD', token: t });
        i++;
        continue;
      }

      // Noun Phrase
      if (['ART_DROP','ART_INDEF','DET','POSS','NUM','ADJ','NOUN','PRON','WH','OVERRIDE'].includes(t.pos)) {
        const npRes = parseNP(words, i);
        if (npRes) {
          chunks.push(npRes.np);
          i = npRes.nextIdx;
          continue;
        }
      }

      chunks.push({ kind: 'WORD', token: t });
      i++;
    }
    // Merge coordinated NPs: [NP1] [CONJ(and/or)] [NP2] -> COORD_NP
    const merged = [];
    for (let ci = 0; ci < chunks.length; ci++) {
      const c = chunks[ci];
      if (
        c.kind === 'WORD' && c.token.pos === 'CONJ' && ['and', 'or'].includes(c.token.low) &&
        merged.length > 0 && ci + 1 < chunks.length && chunks[ci + 1].kind === 'NP'
      ) {
        const prev = merged[merged.length - 1];
        const nextNp = chunks[ci + 1];
        if (prev.kind === 'NP' || prev.kind === 'COORD_NP') {
          merged.pop();
          if (prev.kind === 'COORD_NP' && prev.conj === c.token.low) {
            prev.items.push(nextNp);
            merged.push(prev);
          } else {
            merged.push({ kind: 'COORD_NP', conj: c.token.low, items: [prev, nextNp] });
          }
          ci++;
          continue;
        }
        if (prev.kind === 'PP') {
          const inner = prev.np;
          if (inner.kind === 'COORD_NP' && inner.conj === c.token.low) inner.items.push(nextNp);
          else prev.np = { kind: 'COORD_NP', conj: c.token.low, items: [inner, nextNp] };
          ci++;
          continue;
        }
      }
      merged.push(c);
    }
    return merged;
  }

  // ==================== 9. CLAUSE IR & REALIZER ====================
  function splitIntoClauses(tokens) {
    const clauses = [];
    let cur = [];
    let hasQMark = false;

    const flush = (punctTok = null) => {
      if (cur.length) {
        clauses.push({ words: cur, punct: punctTok ? punctTok.raw : '' });
        cur = [];
      } else if (punctTok) {
        clauses.push({ words: [], punct: punctTok.raw });
      }
    };

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.kind === 'ws') continue;
      if (t.kind === 'punct') {
        if (/^[.,!?;:]+$/.test(t.raw)) {
          flush(t);
        }
        continue;
      }
      // Split at mid-sentence subordinator (because, when, while, if, although, before, after) when left side already has a verb
      if (t.pos === 'SUBORD' && cur.some(x => x.pos === 'VERB' || x.pos === 'COP' || x.pos === 'AUX_MOD')) {
        flush(null);
        cur.push(t);
        continue;
      }
      // Split at quotative 'that' or clause-level conjunctions ('and'/'but'/'or' when both sides have verbs)
      if (t.pos === 'QUOT_THAT') {
        flush(null);
        clauses.push({ words: [], isQuotMarker: true });
        continue;
      }
      if (t.pos === 'CONJ' && cur.length) {
        const curHasVerb = cur.some(x => x.pos === 'VERB' || x.pos === 'COP' || x.pos === 'AUX_MOD');
        let hasVerbAhead = false;
        for (let k = i + 1; k < tokens.length; k++) {
          if (tokens[k].kind === 'punct') break;
          if (tokens[k].pos === 'VERB' || tokens[k].pos === 'COP' || tokens[k].pos === 'AUX_MOD' || (tokens[k].entry && tokens[k].entry.pos === 'ക്രിയ')) { hasVerbAhead = true; break; }
        }
        if (curHasVerb && hasVerbAhead) {
          flush(null);
          clauses.push({ words: [t], isConjSep: true });
          continue;
        }
      }
      cur.push(t);
    }
    flush(null);
    return clauses;
  }

  function buildClauseIR(words, punct) {
    const ir = {
      type: 'declarative', // declarative | yn_question | wh_question | imperative
      subordinator: null,  // if | when | while | although | because
      subject: null,
      verb: null,
      copula: null,
      negated: false,
      modal: null,
      tense: 'pres',
      directObj: null,
      indirectObj: null,
      predicate: null,
      pps: [],
      adverbs: [],
      infVps: [],
      punct: punct || ''
    };

    if (!words.length) return ir;
    let wList = [...words];

    // 1. Leading subordinator ("If it rains")
    if (wList[0].pos === 'SUBORD') {
      ir.subordinator = wList[0].low;
      wList = wList.slice(1);
    }

    // 2. Detect Question / Inversion
    const isQuestionPunct = ir.punct.includes('?');
    if (wList.length && wList[0].pos === 'WH') {
      ir.type = 'wh_question';
      // Handle "What is your name?" / "Who saw the tree?" / "Where did he go?"
      const whTok = wList[0];
      if (wList.length >= 2 && (wList[1].pos === 'COP' || wList[1].pos === 'AUX_MOD')) {
        const aux = wList[1];
        if (aux.lemTag === 'verb_past') ir.tense = 'past';
        if (aux.pos === 'AUX_MOD' && (aux.low in RULES.modals)) ir.modal = RULES.modals[aux.low];
        // Undo inversion: [WH] [COP/AUX] [SUBJ] [REST...] -> [SUBJ] [COP/AUX] [WH] [REST...]
        const rest = wList.slice(2);
        const chunks = chunkWords(rest);
        if (chunks.length >= 1) {
          ir.subject = chunks[0];
          if (aux.pos === 'COP') {
            ir.copula = aux;
            ir.predicate = { kind: 'NP', dets: [], adjs: [], head: whTok };
            ir.pps = chunks.slice(1).filter(c => c.kind === 'PP');
          } else {
            // Find main verb in chunks.slice(1)
            const rem = chunks.slice(1);
            const vChunk = rem.find(c => c.kind === 'WORD' && c.token.pos === 'VERB');
            if (vChunk) ir.verb = vChunk.token;
            ir.adverbs.push(whTok);
            for (const c of rem) {
              if (c === vChunk) continue;
              if (c.kind === 'PP') ir.pps.push(c);
              else if (c.kind === 'NP' && !ir.directObj) ir.directObj = c;
            }
          }
          return ir;
        }
      }
    } else if (wList.length >= 3 && wList[0].low === 'do' && wList[1].pos === 'NEG' && (wList[2].pos === 'VERB' || wList[2].pos === 'NOUN') && !isQuestionPunct) {
      wList[2].pos = 'VERB';
      ir.type = 'imperative';
      ir.negated = true;
      wList = wList.slice(2);
    } else if (wList.length >= 2 && (wList[0].pos === 'AUX_MOD' || wList[0].pos === 'COP')) {
      ir.type = 'yn_question';
      const aux = wList[0];
      if (aux.lemTag === 'verb_past') ir.tense = 'past';
      if (aux.low in RULES.modals) ir.modal = RULES.modals[aux.low];
      if (aux.pos === 'COP') ir.copula = aux;
      wList = wList.slice(1);
    } else if (isQuestionPunct) {
      ir.type = 'yn_question';
    }

    // 3. Detect Imperative (starts directly with base VERB)
    if (ir.type === 'declarative' && !ir.subordinator && wList.length && wList[0].pos === 'VERB' && (!wList[0].lemTag || wList[0].lemTag === 'verb_pres')) {
      ir.type = 'imperative';
    }

    // 4. Chunk remaining words into NPs, PPs, ADJPs, INF_VPs, and WORDs
    const chunks = chunkWords(wList);

    // Find main verb or copula position
    let vPos = chunks.findIndex(c => c.kind === 'WORD' && (c.token.pos === 'VERB' || c.token.pos === 'COP'));
    if (vPos === -1 && ir.copula) {
      // Inverted copula already extracted (e.g. "Is he here?")
      if (chunks.length >= 1) ir.subject = chunks[0];
      for (let k = 1; k < chunks.length; k++) {
        const c = chunks[k];
        if (c.kind === 'PP') ir.pps.push(c);
        else if (c.kind === 'WORD' && c.token.pos === 'NEG') ir.negated = true;
        else if (c.kind === 'WORD' && c.token.pos === 'ADV') ir.adverbs.push(c.token);
        else if (!ir.predicate) ir.predicate = c;
      }
      return ir;
    }

    if (vPos >= 0) {
      const pre = chunks.slice(0, vPos);
      // Extract AUX_MOD, NEG, ADV from pre
      for (const c of pre) {
        if (c.kind === 'WORD') {
          if (c.token.pos === 'AUX_MOD') {
            if (c.token.lemTag === 'verb_past') ir.tense = 'past';
            if (c.token.low in RULES.modals) {
              const mTag = RULES.modals[c.token.low];
              if (mTag === 'verb_illa' || mTag === 'verb_arutŭ') ir.negated = true;
              ir.modal = mTag;
            }
          } else if (c.token.pos === 'NEG') {
            ir.negated = true;
          } else if (c.token.pos === 'ADV') {
            ir.adverbs.push(c.token);
          }
        } else if (!ir.subject && (c.kind === 'NP' || c.kind === 'COORD_NP' || c.kind === 'PP')) {
          ir.subject = c;
        }
      }

      const vTok = chunks[vPos].token;
      if (vTok.pos === 'COP') ir.copula = vTok;
      else ir.verb = vTok;
      if (vTok.lemTag === 'verb_past') ir.tense = 'past';

      // Post-verbal elements
      let postStart = vPos + 1;
      // Handle "do not VERB" / "will not VERB" where NEG + main VERB follow AUX
      while (postStart < chunks.length && chunks[postStart].kind === 'WORD' && chunks[postStart].token.pos === 'NEG') {
        ir.negated = true;
        postStart++;
      }
      if (postStart < chunks.length && chunks[postStart].kind === 'WORD' && chunks[postStart].token.pos === 'VERB' && !ir.verb) {
        ir.verb = chunks[postStart].token;
        postStart++;
      }

      const post = chunks.slice(postStart);
      for (const c of post) {
        if (c.kind === 'PP') ir.pps.push(c);
        else if (c.kind === 'INF_VP') ir.infVps.push(c);
        else if (c.kind === 'WORD' && c.token.pos === 'ADV') ir.adverbs.push(c.token);
        else if (c.kind === 'WORD' && c.token.pos === 'NEG') ir.negated = true;
        else if (c.kind === 'NP' || c.kind === 'COORD_NP' || c.kind === 'ADJP') {
          if (ir.copula && !ir.predicate) ir.predicate = c;
          else if (!ir.directObj) ir.directObj = c;
          else if (!ir.indirectObj) {
            // Two NPs after ditransitive verb: "Give me water" -> first is indirectObj, second is directObj!
            ir.indirectObj = ir.directObj;
            ir.directObj = c;
          }
        }
      }
    } else {
      // No verb found (fragment or verbless)
      for (const c of chunks) {
        if (c.kind === 'PP') ir.pps.push(c);
        else if (!ir.subject) ir.subject = c;
        else if (c.kind === 'NP' || c.kind === 'COORD_NP') ir.pps.push({ kind: 'PP', prep: { low: 'nom' }, np: c });
      }
    }

    return ir;
  }

  // ==================== 10. REALIZER (IR -> PACHA MALAYALAM) ====================
  function realizeWordToken(tok, chain, ctx, fallbackOut = null) {
    const { lexicon, tinyLM, coinageQueue, topicLemmas } = ctx;
    if (tok.pos === 'OVERRIDE' && tok.ov) {
      const baseIso = tok.ov.tgtIso[0] || mlToIso(normalizeMalayalam(tok.ov.tgt[0]));
      return {
        type: 'replaced',
        raw: tok.raw,
        lemma: tok.lemma,
        pos: tok.pos,
        chain,
        out: isoToMl(applyCaseSandhiChainIso(baseIso, chain, {})),
        entry: { id: 'ov_' + tok.low, en: tok.low, tgt: tok.ov.tgt, tgtIso: tok.ov.tgtIso, pos: 'Override' },
        confidence: 100
      };
    }
    if (tok.pos === 'NUM') {
      const ml = numberToMalayalam(tok.numVal, tok.isOrdinal, true);
      const out = chain.length ? isoToMl(applyCaseSandhiChainIso(mlToIso(ml), chain, {})) : ml;
      return { type: 'replaced', raw: tok.raw, lemma: tok.lemma, pos: 'NUM', chain, out, confidence: 98 };
    }
    if (tok.pos === 'WH' && (tok.low in RULES.whWords)) {
      const baseMl = RULES.whWords[tok.low];
      const out = chain.length ? isoToMl(applyCaseSandhiChainIso(mlToIso(baseMl), chain, {})) : baseMl;
      return { type: 'replaced', raw: tok.raw, lemma: tok.lemma, pos: 'WH', chain, out, confidence: 100 };
    }
    if (fallbackOut) {
      const out = chain.length ? isoToMl(applyCaseSandhiChainIso(mlToIso(fallbackOut), chain, {})) : fallbackOut;
      return { type: 'replaced', raw: tok.raw, lemma: tok.lemma, pos: tok.pos, chain, out, confidence: 95 };
    }

    const entry = tok.entry;
    if (entry) {
      const chosenIdx = tinyLM ? tinyLM.bestAltIdx('^', '$', entry, topicLemmas || []) : 0;
      const baseIso = entry.tgtIso[chosenIdx] || entry.tgtIso[0];
      const outIso = applyCaseSandhiChainIso(baseIso, chain, {
        isGendered: entry.isGendered,
        pastIso: entry.pastIso,
        rSandhi: entry.rSandhi,
        subjGender: tok.subjGender
      });
      return {
        type: 'replaced',
        raw: tok.raw,
        lemma: tok.lemma,
        pos: tok.pos,
        chain,
        entry,
        chosenIdx,
        out: isoToMl(outIso),
        confidence: tok.isFuzzy ? 82 : 100
      };
    }

    // TinyLM stem/phrase memory fallback
    if (tinyLM) {
      const mem = tinyLM.lookupMemory(tok.low);
      if (mem && !chain.length) {
        return { type: 'replaced', raw: tok.raw, lemma: tok.lemma, pos: tok.pos, chain: ['ai_word'], out: mem, confidence: 90 };
      }
      const stemIso = tinyLM.lookupStemMemory(tok.lemma);
      if (stemIso) {
        return { type: 'replaced', raw: tok.raw, lemma: tok.lemma, pos: tok.pos, chain, out: isoToMl(applyCaseSandhiChainIso(stemIso, chain, {})), confidence: 88 };
      }
    }

    // Flag in Coinage Queue!
    if (coinageQueue && tok.lemma && !coinageQueue.some(x => x.lemma === tok.lemma)) {
      coinageQueue.push({ lemma: tok.lemma, raw: tok.raw, pos: tok.pos || 'NOUN' });
    }
    return { type: 'unknown', raw: tok.raw, lemma: tok.lemma, pos: tok.pos, chain, out: tok.raw, confidence: 0 };
  }

  function realizeNP(np, caseTag, ctx, opts = {}) {
    if (!np) return [];
    if (np.kind === 'WORD' && np.token) return [realizeWordToken(np.token, caseTag ? [caseTag] : [], ctx)];
    if (np.kind === 'PP') return realizePP(np, null, ctx);
    if (np.kind === 'COORD_NP') {
      const suf = np.conj === 'or' ? 'clitic_ō' : 'conj';
      const out = [];
      np.items.forEach((item, idx) => {
        const itemToks = realizeNP(item, caseTag, ctx, opts);
        if (itemToks.length) {
          const last = itemToks[itemToks.length - 1];
          const baseIso = last.entry
            ? (last.entry.tgtIso[last.chosenIdx || 0] || last.entry.tgtIso[0])
            : mlToIso(normalizeMalayalam(last.out));
          const newChain = [...(last.chain || []), suf];
          if (last.entry) {
            last.out = isoToMl(applyCaseSandhiChainIso(baseIso, newChain, { isGendered: last.entry.isGendered, pastIso: last.entry.pastIso, rSandhi: last.entry.rSandhi }));
          } else {
            last.out = isoToMl(applyCaseSandhiIso(mlToIso(normalizeMalayalam(last.out)), suf, {}));
          }
          last.chain = newChain;
        }
        out.push(...itemToks);
      });
      return out;
    }
    if (!np.head && np.kind !== 'ADJP') return [];
    if (np.kind === 'ADJP') {
      const out = [];
      for (let i = 0; i < np.adjs.length; i++) {
        const isLast = i === np.adjs.length - 1;
        const ch = (isLast && caseTag) ? [caseTag] : [];
        const r = realizeWordToken(np.adjs[i], ch, ctx);
        if (opts.subjGender) r.subjGender = opts.subjGender;
        out.push(r);
      }
      return out;
    }

    const out = [];

    // 1. Pre-nominal relative clause ("The man who saw the tree" -> "മരം കണ്ട ആൾ")
    if (np.relClause && np.relClause.length) {
      const relIr = buildClauseIR(np.relClause, '');
      if (relIr.directObj) out.push(...realizeNP(relIr.directObj, isAnimateOrDefiniteObj(relIr.directObj) ? 'acc' : null, ctx));
      for (const pp of relIr.pps) out.push(...realizePP(pp, relIr.verb ? relIr.verb.lemma : null, ctx));
      if (relIr.verb) {
        out.push(realizeWordToken(relIr.verb, ['verb_part_past'], ctx));
      }
    }

    // 2. Genitive "of NP2" comes BEFORE head NP in Malayalam ("mother of the child" -> "കുട്ടിയുടെ അമ്മ")
    if (np.genitiveOf) {
      out.push(...realizeNP(np.genitiveOf, 'gen', ctx));
    }

    // 3. Determiners (drop 'the', realize 'a/an' -> 'ഒരു', possessives, numbers)
    let hasNumGt1 = np.numVal !== null && np.numVal > 1;
    for (const d of (np.dets || [])) {
      if (d.pos === 'ART_DROP') continue;
      if (d.pos === 'ART_INDEF') {
        out.push({ type: 'replaced', raw: d.raw, lemma: d.low, pos: 'DET', chain: [], out: RULES.indefiniteForm, confidence: 100 });
        continue;
      }
      if (d.pos === 'POSS') {
        out.push(realizeWordToken(d, ['gen'], ctx));
        continue;
      }
      out.push(realizeWordToken(d, [], ctx));
    }

    // 4. Adjectives (NEVER attach the PP case tag to adjectives!)
    for (const adj of (np.adjs || [])) {
      out.push(realizeWordToken(adj, [], ctx));
    }

    // 5. Head Noun / Pronoun (receives plural unless after numeral > 1, PLUS the PP/role caseTag!)
    const headChain = [];
    if (np.head.lemTag === 'pl' && !hasNumGt1) headChain.push('pl');
    if (caseTag) headChain.push(caseTag);
    // Prefer 'ആൾ' over 'ആൺ' for 'man' when head of a relative clause to avoid ambiguity
    if (np.relClause && np.head.lemma === 'man' && np.head.entry && np.head.entry.tgt.includes('ആൾ')) {
      const altEntry = { ...np.head.entry, tgt: ['ആൾ'], tgtIso: [mlToIso('ആൾ')] };
      const modHead = { ...np.head, entry: altEntry };
      out.push(realizeWordToken(modHead, headChain, ctx));
    } else {
      out.push(realizeWordToken(np.head, headChain, ctx));
    }

    return out;
  }

  function resolvePrepCase(prepTok, verbLemma, ctx) {
    const pWord = prepTok.low;
    // 1. Check TinyLM learned frame preference
    if (ctx.tinyLM && verbLemma) {
      const learned = ctx.tinyLM.lookupFrameCase(verbLemma, `pp_${pWord}`);
      if (learned) return learned;
    }
    // 2. Check XML <verbFrames>
    if (verbLemma && RULES.verbFrames[verbLemma] && RULES.verbFrames[verbLemma].prepCases && RULES.verbFrames[verbLemma].prepCases[pWord]) {
      return RULES.verbFrames[verbLemma].prepCases[pWord];
    }
    if (pWord === 'to' && verbLemma && RULES.verbFrames[verbLemma] && RULES.verbFrames[verbLemma].type === 'ditransitive') {
      return RULES.verbFrames[verbLemma].recipientCase || 'dat';
    }
    return RULES.prepositions[pWord] || 'loc';
  }

  function realizePP(pp, verbLemma, ctx) {
    const caseTag = resolvePrepCase(pp.prep, verbLemma, ctx);
    return realizeNP(pp.np, caseTag, ctx);
  }

  function inferSubjectGender(subjNp) {
    if (!subjNp || !subjNp.head) return 'm';
    const l = subjNp.head.lemma;
    if (l === 'she' || l === 'woman' || l === 'mother') return 'f';
    const humanNouns = new Set(['person','man','woman','child','friend','king','mother','father']);
    if (l === 'it' || l === 'this' || l === 'that' || (!subjNp.head.entry?.isGendered && !humanNouns.has(l) && subjNp.head.pos !== 'PRON')) return 'n';
    if (l === 'we' || l === 'they' || subjNp.head.lemTag === 'pl') return 'pl';
    return 'm';
  }

  function isAnimateOrDefiniteObj(np) {
    if (!np || !np.head) return false;
    if (np.head.pos === 'PRON') return true;
    if (np.head.entry && np.head.entry.isGendered) return true;
    if (['child', 'man', 'woman', 'person', 'friend', 'king', 'mother', 'cow', 'bird', 'fish'].includes(np.head.lemma)) return true;
    // Definite plural or 'the' + animate
    return false;
  }

  function realizeClause(ir, ctx, isEmbeddedQuot = false) {
    const out = [];
    const vLemma = ir.verb ? ir.verb.lemma : null;
    const frame = vLemma ? RULES.verbFrames[vLemma] : null;
    const addQClitic = (tok) => {
      if (ir.type !== 'yn_question' || isEmbeddedQuot) return tok;
      return { ...tok, out: isoToMl(applyCaseSandhiIso(mlToIso(tok.out), 'clitic_ō', {})) };
    };

    // Case A: Weather Verb ("If it rains" -> "മഴ പെയ്താൽ")
    if (frame && frame.type === 'weather') {
      out.push({ type: 'replaced', raw: 'rain', lemma: 'rain', pos: 'NOUN', chain: [], out: frame.subjNoun, confidence: 100 });
      let vTag = ir.subordinator ? RULES.subordinators[ir.subordinator] : (ir.tense === 'past' ? 'verb_past' : (ir.modal || 'verb_pres'));
      if (ir.negated) vTag = ir.tense === 'past' ? 'verb_past_illa' : 'verb_illa';
      const vIso = applyCaseSandhiIso(mlToIso(frame.mlVerb), vTag, { pastIso: mlToIso(frame.pastMl) });
      let vTok = { type: 'replaced', raw: ir.verb.raw, lemma: vLemma, pos: 'VERB', chain: [vTag], out: isoToMl(vIso), confidence: 100 };
      vTok = addQClitic(vTok);
      out.push(vTok);
      return out;
    }

    // Case B: Dative-Subject Verbs (like, want, need, have, know)
    if (frame && frame.type === 'dative_subj') {
      if (ir.subject) out.push(...realizeNP(ir.subject, 'dat', ctx));
      for (const adv of ir.adverbs) out.push(realizeWordToken(adv, [], ctx));
      for (const pp of ir.pps) out.push(...realizePP(pp, vLemma, ctx));
      if (ir.directObj) out.push(...realizeNP(ir.directObj, null, ctx));
      for (const inf of ir.infVps) out.push(realizeWordToken(inf.verb, ['verb_inf'], ctx));

      let form = ir.negated ? frame.neg : (ir.tense === 'past' ? frame.past : frame.pres);
      if (ir.subordinator === 'if') {
        if (vLemma === 'want' || vLemma === 'need') form = ir.negated ? 'വേണ്ടെങ്കിൽ' : 'വേണമെങ്കിൽ';
        else if (vLemma === 'like') form = ir.negated ? 'ഇഷ്ടമല്ലെങ്കിൽ' : 'ഇഷ്ടമാണെങ്കിൽ';
        else if (vLemma === 'know') form = ir.negated ? 'അറിയില്ലെങ്കിൽ' : 'അറിയാമെങ്കിൽ';
        else form = ir.negated ? 'ഇല്ലെങ്കിൽ' : 'ഉണ്ടെങ്കിൽ';
      }
      let vTok = { type: 'replaced', raw: ir.verb.raw, lemma: vLemma, pos: 'VERB', chain: ['dative_subj'], out: form, confidence: 100 };
      vTok = addQClitic(vTok);
      out.push(vTok);
      return out;
    }

    // Case C: Copula (Equative vs Existential vs Predicative Adjective)
    if (ir.copula) {
      const subjGender = inferSubjectGender(ir.subject);
      if (ir.subject) out.push(...realizeNP(ir.subject, null, ctx));
      for (const adv of ir.adverbs) out.push(realizeWordToken(adv, [], ctx));

      // Existential / Locative: "He is in the house" -> PP + ഉണ്ട്; "He is here" -> ഇവിടെയാണ്
      if (!ir.predicate && !ir.pps.length && ir.adverbs.length) {
        for (let ai = 0; ai < ir.adverbs.length - 1; ai++) out.push(realizeWordToken(ir.adverbs[ai], [], ctx));
        const lastAdv = ir.adverbs[ir.adverbs.length - 1];
        let aTok = realizeWordToken(lastAdv, [ir.negated ? 'neg_alla' : 'cop'], ctx);
        aTok = addQClitic(aTok);
        out.push(aTok);
        return out;
      }
      if (!ir.predicate && ir.pps.length) {
        for (const pp of ir.pps) out.push(...realizePP(pp, 'be', ctx));
        const existForm = ir.negated ? 'ഇല്ല' : (ir.tense === 'past' ? 'ഉണ്ടായിരുന്നു' : 'ഉണ്ട്');
        let eTok = { type: 'replaced', raw: ir.copula.raw, lemma: 'be', pos: 'COP', chain: ['exist'], out: existForm, confidence: 100 };
        eTok = addQClitic(eTok);
        out.push(eTok);
        return out;
      }

      for (const pp of ir.pps) out.push(...realizePP(pp, 'be', ctx));

      if (ir.predicate) {
        if (ir.predicate.kind === 'ADJP') {
          // Predicative Adjective ("I am happy" -> "ഞാൻ മകിഴ്ചിയുള്ളവനാണ്")
          const adjList = ir.predicate.adjs;
          for (let i = 0; i < adjList.length - 1; i++) out.push(realizeWordToken(adjList[i], [], ctx));
          const lastAdj = adjList[adjList.length - 1];
          const adjTag = ir.negated ? 'pred_adj_neg' : 'pred_adj';
          let aTok = realizeWordToken({ ...lastAdj, subjGender }, [adjTag], ctx);
          aTok = addQClitic(aTok);
          out.push(aTok);
          return out;
        }
        // Equative NP ("He is a king", "What is your name?", "The man is here")
        const predTag = ir.negated ? 'neg_alla' : 'cop';
        const predTokens = realizeNP(ir.predicate, predTag, ctx);
        if (predTokens.length) predTokens[predTokens.length - 1] = addQClitic(predTokens[predTokens.length - 1]);
        out.push(...predTokens);
        return out;
      }
    }

    // Verbless fragment ("he or she", "two houses")
    if (!ir.verb && !ir.copula) {
      if (ir.subject) out.push(...realizeNP(ir.subject, null, ctx));
      for (const adv of ir.adverbs) out.push(realizeWordToken(adv, [], ctx));
      for (const pp of ir.pps) out.push(...(pp.prep && pp.prep.low === 'nom' ? realizeNP(pp.np, null, ctx) : realizePP(pp, null, ctx)));
      return out;
    }

    // Case D: Standard Transitive / Intransitive / Ditransitive / Imperative
    if (ir.type !== 'imperative' && ir.subject) {
      out.push(...realizeNP(ir.subject, null, ctx));
    }
    for (const adv of ir.adverbs) out.push(realizeWordToken(adv, [], ctx));
    if (ir.indirectObj) {
      out.push(...realizeNP(ir.indirectObj, 'dat', ctx));
    }
    for (const pp of ir.pps) {
      out.push(...realizePP(pp, vLemma, ctx));
    }
    if (ir.directObj) {
      const objCase = isAnimateOrDefiniteObj(ir.directObj) ? 'acc' : null;
      out.push(...realizeNP(ir.directObj, objCase, ctx));
    }
    for (const inf of ir.infVps) {
      out.push(realizeWordToken(inf.verb, ['verb_inf'], ctx));
    }

    if (ir.verb) {
      let vTag = 'verb_pres';
      if (ir.type === 'imperative') {
        vTag = ir.negated ? 'verb_imp_neg' : 'verb_imp';
      } else if (ir.subordinator && RULES.subordinators[ir.subordinator]) {
        const baseSub = RULES.subordinators[ir.subordinator];
        vTag = ir.negated ? 'verb_illa' : (baseSub === 'verb_umpōḷ' && ir.tense === 'past' ? 'verb_past_umpōḷ' : baseSub);
      } else if (ir.negated) {
        if (ir.modal === 'verb_aṇaṁ') vTag = 'verb_arutŭ';
        else if (ir.tense === 'past' && !ir.modal) vTag = 'verb_past_illa';
        else vTag = 'verb_illa';
      } else if (ir.modal) {
        vTag = ir.modal;
      } else if (ir.tense === 'past') {
        vTag = 'verb_past';
      }

      let vTok = realizeWordToken(ir.verb, [vTag], ctx);
      vTok = addQClitic(vTok);
      out.push(vTok);
    }

    return out;
  }

  function translateEnglishText(enInput, ctx = {}) {
    const lexicon = ctx.lexicon || [];
    const overrides = ctx.overrides || {};
    const tinyLM = ctx.tinyLM || null;
    const coinageQueue = ctx.coinageQueue || [];

    const taggedTokens = tokenizeAndTag(enInput, { lexicon, overrides, tinyLM });
    const topicLemmas = taggedTokens.filter(t => t.kind === 'word').map(t => t.lemma).filter(Boolean);
    const rCtx = { lexicon, overrides, tinyLM, coinageQueue, topicLemmas };

    const rawClauses = splitIntoClauses(taggedTokens);
    const finalTokens = [];
    let prevClauseIr = null;

    for (let ci = 0; ci < rawClauses.length; ci++) {
      const cl = rawClauses[ci];
      if (cl.isQuotMarker) continue;
      if (cl.isConjSep) {
        const cw = cl.words[0].low;
        const fb = cw === 'or' ? 'അല്ലെങ്കിൽ' : (cw === 'but' ? 'പക്ഷേ' : null);
        const conjTok = realizeWordToken(cl.words[0], [], rCtx, fb);
        if (finalTokens.length) finalTokens.push({ type: 'punct', raw: ' ', out: ' ' });
        finalTokens.push(conjTok);
        continue;
      }
      if (!cl.words.length) {
        if (cl.punct) finalTokens.push({ type: 'punct', raw: cl.punct, out: cl.punct });
        continue;
      }

      // Check if next clause is a quotative complement ("He said" + [QUOT_THAT] + "he knew the truth")
      const nextIsQuot = ci + 2 < rawClauses.length && rawClauses[ci + 1].isQuotMarker;
      if (nextIsQuot) {
        const mainIr = buildClauseIR(cl.words, '');
        const embCl = rawClauses[ci + 2];
        const embIr = buildClauseIR(embCl.words, embCl.punct);

        // Realize: [MainSubject] [EmbeddedClause] എന്ന് [MainVerb]
        if (mainIr.subject) {
          finalTokens.push(...realizeNP(mainIr.subject, null, rCtx));
          finalTokens.push({ type: 'punct', raw: ' ', out: ' ' });
        }
        const embOut = realizeClause(embIr, rCtx, true);
        embOut.forEach((tok, ti) => {
          if (ti > 0) finalTokens.push({ type: 'punct', raw: ' ', out: ' ' });
          finalTokens.push(tok);
        });
        finalTokens.push({ type: 'punct', raw: ' ', out: ' ' });
        finalTokens.push({ type: 'replaced', raw: 'that', lemma: 'that', pos: 'QUOT', chain: [], out: 'എന്ന്', confidence: 100 });
        if (mainIr.verb) {
          finalTokens.push({ type: 'punct', raw: ' ', out: ' ' });
          const vTag = mainIr.tense === 'past' ? 'verb_past' : (mainIr.modal || 'verb_pres');
          finalTokens.push(realizeWordToken(mainIr.verb, [vTag], rCtx));
        }
        if (embCl.punct) finalTokens.push({ type: 'punct', raw: embCl.punct, out: embCl.punct });
        ci += 2;
        continue;
      }

      const ir = buildClauseIR(cl.words, cl.punct);
      if (ci >= 2 && rawClauses[ci - 1].isConjSep && prevClauseIr) {
        if (ir.type === 'imperative' && prevClauseIr.type === 'declarative') {
          ir.type = 'declarative';
          ir.tense = prevClauseIr.tense;
          ir.modal = ir.modal || prevClauseIr.modal;
        }
      }
      prevClauseIr = ir;
      const realized = realizeClause(ir, rCtx, false);

      if (finalTokens.length) {
        const lastOut = finalTokens[finalTokens.length - 1].out;
        if (lastOut !== ' ' && !/^\s+$/.test(lastOut)) {
          finalTokens.push({ type: 'punct', raw: ' ', out: ' ' });
        }
      }
      realized.forEach((tok, ti) => {
        if (ti > 0) finalTokens.push({ type: 'punct', raw: ' ', out: ' ' });
        finalTokens.push(tok);
      });
      if (cl.punct) {
        finalTokens.push({ type: 'punct', raw: cl.punct, out: cl.punct });
      }
    }

    return finalTokens;
  }

  function translateToString(enInput, ctx = {}) {
    return translateEnglishText(enInput, ctx).map(t => t.out).join('').replace(/\s+([.,!?;:])/g, '$1').trim();
  }

  return {
    RULES,
    parseEnRulesXml,
    normalizeMalayalam,
    mlToIso,
    isoToMl,
    applyCaseSandhiIso,
    applyCaseSandhiChainIso,
    checkPachaPurity,
    lemmatizeEn,
    parseEnglishNumberSpan,
    numberToMalayalam,
    createTinyLM,
    tokenizeAndTag,
    chunkWords,
    buildClauseIR,
    translateEnglishText,
    translateToString
  };
}));