/**
 * Copy rules for the built site (v3). tests/lint/content.mjs applies them to every text file
 * in dist/ (HTML, CSS, JS, JSON, the worker), so they cover the classic page, the world
 * chunk, placards, cards and the search corpus alike.
 *
 * The brief: professional. No story, scores, achievements, leaderboards (as a
 * game feature), timers, mascots, puns, emoji or hype words. Research terms stay legal:
 * "Open LLM Leaderboard", "scored 94.3%" and "race condition" are facts, not gimmicks, so the
 * patterns below target the gimmick phrasing only.
 *
 * To accept one specific match, add an ALLOW entry: the rule id, a substring of the reported
 * context, and the reason.
 */

/** Phrases that must never ship, anywhere in dist/ (HTML comments included). */
export const BANNED_COPY = [
  // carried over from v2
  { id: 'sudo-hire', re: /sudo\s+hire/i, why: 'gimmick copy' },
  { id: 'konami', re: /\bkonami\b/i, why: 'game easter egg' },
  { id: 'konami-sequence', re: /ArrowUp\W{1,6}ArrowUp\W{1,6}ArrowDown\W{1,6}ArrowDown/, why: 'the Konami code by another name' },
  { id: 'job-title-hype', re: /\b(?:ninjas?|wizard(?:s|ry)?|rock[\s-]?stars?|gurus?|unicorns?|jedi|superstar)\b|\b10x\s+(?:engineer|developer|dev|programmer)s?\b/i, why: 'hype job-title copy' },
  // game mechanics
  { id: 'score', re: /\b(?:high|best|final|top|your|my)[\s-]scores?\b|\bscore\s*:\s*\d|\bpoints?\s+earned\b|\bbeat\s+(?:my|the|your)\s+(?:score|time|record)\b/i, why: 'no scores' },
  { id: 'achievement', re: /\bachievements?\b|\btrophy\b|\btrophies\b|\bbadges?\s+(?:earned|unlocked)\b|\bunlocked\b|\bcollectibles?\b/i, why: 'no achievements' },
  { id: 'leaderboard-feature', re: /\b(?:global|weekly|daily|our|the\s+site'?s?)\s+leaderboard\b|\btop\s+of\s+the\s+leaderboard\b|\byour\s+rank(?:ing)?\b|\bhall\s+of\s+fame\b/i, why: 'no leaderboards as a feature' },
  { id: 'timer', re: /\bcountdown\b|\bstopwatch\b|\bbest\s+time\b|\blap\s+times?\b|\btime\s+trials?\b|\bspeedrun/i, why: 'no timers or races' },
  { id: 'game-copy', re: /\bgame\s+over\b|\byou\s+(?:win|won|lose|lost)\b|\blevel(?:l?ed|l?ing)?[\s-]up\b|\bplayer\s+(?:one|1)\b|\bpress\s+start\b|\bnew\s+record\b|\bquest\b|\bpower[\s-]?ups?\b/i, why: 'no game copy' },
  { id: 'story', re: /\bonce\s+upon\b|\bour\s+hero\b|\bchapter\s+(?:one|two|three|\d)\b|\bthe\s+adventure\s+begins\b|\bembark\b/i, why: 'no story' },
  { id: 'mascot', re: /\bmascot\b|\bsidekick\b/i, why: 'no mascots' },
  { id: 'bruno-features', re: /\bwhispers?\b|\bhonk\b|\bdrift(?:ing)?\s+the\s+car\b/i, why: 'not a copy of bruno-simon.com' },
  // marble and rolling puns
  {
    id: 'pun',
    re: /\bmarble[\s-]?ous\b|\bon\s+a\s+roll\b|\blet'?s\s+(?:get\s+)?roll(?:ing)?\b|\b(?:lose|lost)\s+(?:your|my|his)\s+marbles\b|\bhave\s+a\s+ball\b|\bball'?s\s+in\s+your\s+court\b|\brock\s+and\s+roll\b|\bkeep\s+(?:it\s+)?rolling\b|\bready\s+to\s+roll\b/i,
    why: 'no puns',
  },
  // hype words
  {
    id: 'hype',
    re: /\brevolutionar(?:y|ize)\b|\bcutting[\s-]edge\b|\bgame[\s-]?chang(?:ing|er)\b|\bblazing(?:ly)?[\s-]fast\b|\bworld[\s-]class\b|\bnext[\s-]gen(?:eration)?\b|\bmind[\s-]?blowing\b|\bsupercharg(?:e|ed|ing)\b|\bunleash(?:es|ed|ing)?\b|\bgroundbreaking\b|\bstate[\s-]of[\s-]the[\s-]art\b|\bawesome\b|\binsanely\b|\bepic\b|\bbest[\s-]in[\s-]class\b|\bdisrupt(?:ive|ing)?\b|\bsynerg(?:y|ies)\b|\bcrushing\s+it\b|\bpassionate\s+about\b|\bmagic(?:al)?\b/i,
    why: 'no hype words',
  },
];

/**
 * Truth rules from the brief. `re` fails anywhere. `anchor` + `near` fails when both occur
 * in the same sentence (or string literal), unless `unless` also occurs there.
 */
export const TRUTH_RULES = [
  { id: 'phone-link', re: /\btel:/i, why: 'no phone number, ever' },
  { id: 'phone-jsonld', re: /"telephone"\s*:/i, why: 'no phone number in structured data' },
  { id: 'exactly-once', re: /exactly[\s-]+once/i, why: 'never claim exactly-once, even negated' },
  {
    id: 'temporal-rag-generation',
    anchor: /temporal-rag/i,
    near: /\bgenerat(?:ion|es|ive|ed|or|ing)\b/i,
    unless: /\b(?:no|not|without|never)\b[^.]{0,30}generat/i,
    why: 'temporal-rag is retrieval; never call it generation',
  },
  {
    id: 'servegate-speed',
    anchor: /servegate/i,
    near: /\bfaster\b|\bspeed[\s-]?ups?\b|\blatency\b|\bthroughput\b|\bquicker\b|\bmilliseconds?\b|\b\d+(?:\.\d+)?\s?ms\b|\b\d+(?:\.\d+)?x\b|\btimes as fast\b/i,
    unless: /no speed claim|not a speed claim|call counts only/i,
    why: 'no speed claim for servegate',
  },
  {
    id: 'recall-one-as-win',
    anchor: /\brecall(?:@\d+)?\b/i,
    near: /\b1\.0{1,2}\b/,
    unless: /exhaustive|not a win|is it a win|a win\?/i,
    why: '1.00 recall is exhaustive search, never a win',
  },
  { id: 'commit-history', re: /\bcommit\s+history\b|\b\d[\d,]*\s+commits\b/i, why: 'no claims about commit history' },
  {
    id: 'time-spent',
    re: /\b(?:spent|took(?:\s+me)?|built\s+(?:it\s+)?in|in\s+just|over\s+the\s+(?:past|last))\s+(?:about\s+|nearly\s+|almost\s+|only\s+)?\d+\s+(?:hours|days|weeks|months|years)\b/i,
    why: 'no claims about how long anything took',
  },
  {
    id: 'invented-proof',
    re: /\btestimonials?\b|\baward[\s-]winning\b|\btrusted\s+by\b|\b\d[\d,.]*\s*[kKmM]?\+?\s+(?:happy\s+)?(?:users|customers|downloads|installs)\b|\b\d[\d,.]*\s*[kK]?\+?\s+(?:github\s+)?stars\b/i,
    why: 'no invented users, testimonials, awards or metrics',
  },
];

/**
 * Keep explanations plain. Personal introductions, project descriptions, and contact copy
 * can use the first person. The lint identifies each field by its path in the content module.
 */
export const VOICE_RULES = [
  { id: 'second-person', re: /\byou(?:r|rs|rself)?\b/i, why: 'the reader is not addressed' },
  {
    id: 'first-person',
    re: /\b(?:I|me|my|mine|we|our|ours)\b|\bus\b/,
    except: /^(?:person\.(?:summary|lede|openTo|building)|pitch\.line|(?:plandesk|lineages|turtledove)\.summary|labsIntro\.text|contact\.text)$/,
    why: 'use the first person in personal introductions, project summaries, or contact copy',
  },
  { id: 'question', re: /\?/, why: 'no questions put to the reader' },
  { id: 'exclamation', re: /!/, why: 'no exclamations' },
  {
    id: 'figure-of-speech',
    re: /\b(?:is|are|it is|that is) like\b|^like (?:a|an|the)\b|\blike a (?:bus|recipe|ticket|librarian|bouncer|chef|junior|senior)\b|\bopen-book exam\b|\bUSB for\b|\bthink of (?:it|this)\b|\bimagine\b/i,
    why: 'explain the thing itself, not what it is like',
  },
  {
    id: 'storytelling',
    re: /\broll(?:s|ed)? on\b|\bround it goes\b|\bthis one is\b|\bon purpose\b|\bworst possible\b|\bearn(?:s|ed) its place\b|\bhas the final say\b|\bthe search is real\b|\bactually work\b|\bcomes? down\b/i,
    why: 'no narration, no drama',
  },
  {
    id: 'spelling',
    re: /\b(?:behaviour|colour|labelled|recognis(?:e|es|ed)|organis(?:e|es|ed)|grey|centre(?!\w)|modelling|favour|catalogue)\b/i,
    why: 'American spelling',
  },
];
/**
 * Strings the voice rules do not apply to, by path: things that are quoted as they were
 * said (recorded exchanges, example queries), names and links.
 */
export const VOICE_EXEMPT = [
  /^plandesk\.examples\./, // recorded answers, verbatim
  /^ask\.examples\./, // example queries
  /^ask\.tries\.\d+\.q$/, // the same queries, behind their short labels
  /\.(?:href|url|repo|paper|photo|email|examplesSource|ogImage)$/,
  /^site\.url$/,
];

/**
 * The marks of a page that was generated rather than written: arrows on every button, dots
 * between words, eyebrows and pills over headlines, cream backgrounds, one italic word in the
 * headline, sparkles, the words "quiet" and "real", numbered sections, pulsing dots, glows
 * behind the hero, Instrument Serif, colored left borders, two-word sentences, sections that
 * fade in on scroll, dithering, and boasting.
 *
 * SLOP_TEXT runs on every text file in dist/ and on the string literals of the source (the
 * search corpus, which quotes the READMEs, is built without these words). SLOP_COPY runs on
 * the site's own words: every string in content.ts and tour.ts that VOICE_EXEMPT does not
 * cover, the string literals of the other source modules, and the visible text of each page
 * outside quotations. SLOP_STYLE runs on every stylesheet. Colors everywhere are checked
 * with isCream.
 */
export const SLOP_TEXT = [
  { id: 'slop-word', re: /\b(?:quiet(?:ly|er|est|ness)?|real(?:ly)?)\b/i, why: '"quiet" and "real" are filler' },
  {
    id: 'slop-glyph',
    re: /[\u2190-\u21FF\u2794\u2798-\u27AF\u27B1-\u27BE\u27F0-\u27FF\u2900-\u297F\u2B05-\u2B07\u2B95\u203A\u00BB\u25B6\u25B8\u25BA\u2726-\u2729\u2733\u2734\u2747\u2756\u25C6\u25C7\u2605\u2606]|\s->\s/u,
    why: 'no arrows or sparkles in the copy or on buttons',
  },
  { id: 'slop-serif', re: /instrument[\s-]?serif/i, why: 'no Instrument Serif' },
  { id: 'slop-dither', re: /\bdithering\s*[:=]\s*(?:!0|true)\b|\bdither(?:ed)?\s*\(|\buDither\b/, why: 'no dithering' },
  { id: 'slop-scroll-reveal', re: /\bIntersectionObserver\b|\bdata-aos\b/, why: 'sections do not fade in on scroll' },
];

/** The site's own words (see SLOP_TEXT for where each list runs). */
export const SLOP_COPY = [
  { id: 'slop-dot', re: /\S[ \u00A0]+[\u00B7\u2219\u22C5\u2022\u25CF][ \u00A0]+\S|&(?:middot|bull|#183|#xb7|#8226);/i, why: 'no dots between words; use a comma or a new line' },
  { id: 'slop-number', re: /(?:^|[\s>(])0[1-9](?=[\s.:/\u2014\u2013-]+\p{Lu})/u, why: 'no numbered sections' },
  {
    id: 'slop-boast',
    re: /\b(?:seamless(?:ly)?|effortless(?:ly)?|robust(?:ly|ness)?|powerful(?:ly)?|elevat(?:e|es|ed|ing)|delv(?:e|es|ing)|leverag(?:e|es|ed|ing)|empower(?:s|ed|ing)?|journey|(?:hand-?)?crafted|meticulous(?:ly)?|battle[\s-]tested|production[\s-](?:grade|ready)|rigorous(?:ly)?|elegant(?:ly)?|beautiful(?:ly)?|stunning|truly|incredibl[ey]|extremely|obsess(?:ed|ion)?|bespoke|polished|unparalleled|unmatched|world[’']s|deep(?:ly)?\s+(?:expertise|experience)|thoughtful(?:ly)?|delightful|intuitive|innovative|sophisticated|holistic|tapestry|realm|showcas(?:e|es|ed|ing)|spearhead(?:s|ed|ing)?|pioneer(?:s|ed|ing)?|flawless(?:ly)?|bulletproof|lightning[\s-]fast|cutting[\s-]edge|state[\s-]of[\s-]the[\s-]art|world[\s-]class|best[\s-]in[\s-]class|passionate|game[\s-]chang\w*|revolutionar\w*|revolutioniz\w*|next[\s-]gen\w*|blazing(?:ly)?)\b/i,
    why: 'say what it does, not how good it is',
  },
];

/** Sentences with fewer than this many words read as slogans ("No fluff. Just results."). */
export const SHORTEST_SENTENCE = 3;

/** Stylesheets: dist/ and the source. */
export const SLOP_STYLE = [
  { id: 'slop-italic', re: /font-style\s*:\s*italic|\bfont\s*:\s*italic\b/i, why: 'no italic headline words' },
  {
    id: 'slop-serif-font',
    re: /font(?:-family)?\s*:[^;}]*?(?:(?<!sans-)\bserif\b|\bGeorgia\b|\bTimes\b|Garamond|Playfair|Fraunces|\bLora\b|Merriweather|Newsreader)/i,
    why: 'one sans family; no display serif',
  },
  {
    id: 'slop-left-border',
    re: /border-(?:left|inline-start)\s*:\s*(?:[2-9]|\d{2,})(?:\.\d+)?px\s+(?:solid|double|dashed)\s+(?!transparent\b|#0000\b)[^;}\s]|border-(?:left|inline-start)\s*:\s*(?:0?\.[2-9]|[1-9])\d*(?:\.\d+)?r?em\s|border-(?:left|inline-start)-width\s*:\s*(?:[2-9]|\d{2,})|border-width\s*:\s*0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+[2-9]|box-shadow\s*:[^;}]*\binset\s+[2-9]px\s+0(?:px)?\s/i,
    why: 'no colored stripe down the left edge',
  },
  { id: 'slop-pill', re: /border-radius\s*:\s*[^;}]*?(?:\b(?:9|[1-9]\d+)(?:\.\d+)?px|\b(?:0?\.[6-9]\d*|[1-9]\d*(?:\.\d+)?)r?em\b|\b\d+(?:\.\d+)?(?:vh|vw|vmax)\b)/i, why: 'no pills or soft cards: corners stay under 9px' },
  {
    id: 'slop-glow',
    re: /blur\(\s*(?:[1-9]\d|\d{3,})(?:\.\d+)?px\s*\)|radial-gradient\(|box-shadow\s*:[^;}]*?-?\d+(?:px)?\s+-?\d+(?:px)?\s+(?:[2-9]\d|\d{3,})px/i,
    why: 'no glows or blurred blobs',
  },
  { id: 'slop-pulse', re: /@keyframes\s+[\w-]*(?:pulse|ping|blink|glow|breathe|throb)|animation(?:-iteration-count)?\s*:[^;}]*\binfinite\b/i, why: 'nothing pulses' },
  { id: 'slop-scroll-reveal', re: /\.(?:reveal|fade-?in|fade-?up|in-view|aos-animate|is-revealed)\b|\[data-aos/i, why: 'sections do not fade in on scroll' },
  { id: 'slop-eyebrow', re: /\.[\w-]*(?:eyebrow|kicker|overline|pill)\b/i, why: 'no eyebrows or pills over headlines' },
  { id: 'slop-eyebrow', re: /text-transform\s*:\s*uppercase|font-variant(?:-caps)?\s*:\s*(?:all-)?small-caps/i, why: 'no small uppercase labels over headlines' },
  { id: 'slop-number', re: /decimal-leading-zero|content\s*:[^;}]*\bcounter\(/i, why: 'no numbered sections' },
  { id: 'slop-arrow', re: /content\s*:\s*["'][^"']*\\0*(?:21[9a-f][0-9a-f]|203a|bb|279[89a-f]|27a[0-9a-f]|2b95)\b/i, why: 'no arrows on buttons' },
  // (a chevron drawn with two sides of a border, turned 45 degrees)
  { id: 'slop-arrow', re: /border-width\s*:\s*(?:(?:\d*\.)?[1-9][\d.]*px\s+(?:\d*\.)?[1-9][\d.]*px\s+0(?:px)?\s+0(?:px)?|0(?:px)?\s+(?:\d*\.)?[1-9][\d.]*px\s+(?:\d*\.)?[1-9][\d.]*px\s+0(?:px)?|0(?:px)?\s+0(?:px)?\s+(?:\d*\.)?[1-9][\d.]*px\s+(?:\d*\.)?[1-9][\d.]*px|(?:\d*\.)?[1-9][\d.]*px\s+0(?:px)?\s+0(?:px)?\s+(?:\d*\.)?[1-9][\d.]*px)\s*[;}]/i, why: 'no arrows drawn in CSS' },
  { id: 'slop-dot', re: /content\s*:\s*["'][^"']*(?:[·•∙⋅●]|\\0*(?:b7|2022|2219|22c5|25cf)\b)/i, why: 'no dots between words' },
  { id: 'slop-scroll-reveal', re: /animation-timeline\s*:\s*(?:view|scroll)\(/i, why: 'sections do not fade in on scroll' },
];

/** A color that is very light and warm: cream, ivory, beige, linen. */
export const isCream = ([r, g, b]) => Math.min(r, g, b) >= 200 && r - b >= 8;

/** Matches that are fine, with the reason. `context` must be a substring of the reported context. */
export const ALLOW = [
  { rule: 'game-copy', context: 'You won’t have to pay the 6% tax if any 2024 excess', why: 'Verbatim IRS quotation from a published PlanDesk evaluation.' },
];

/**
 * Emoji in visible copy. Extended_Pictographic catches emoji that render as text by default
 * too (they turn into emoji on iOS); the three ordinary typographic marks are allowed unless
 * an emoji variation selector follows them.
 */
export const TYPOGRAPHIC_OK = new Set(['©', '®', '™']);
export const EMOJI = /\p{Extended_Pictographic}️?|️|⃣|[\u{1F1E6}-\u{1F1FF}]/gu;
