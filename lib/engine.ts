// BriefReady core: deterministic rules, quote verifier, completeness check, questions, brief.
// Pure TypeScript: runs on the server (with AI) and in the browser (rules-only mode).
import * as chrono from "chrono-node";

export type Status = "confirmed" | "unclear" | "missing";
export const FIELD_KEYS = [
  "deliverable", "goal", "pages", "features", "content", "design", "platform",
  "integrations", "deadline", "budget", "hosting", "maintenance", "acceptance",
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export type Item = {
  id: string;
  field: FieldKey;
  statement: string;
  status: Status;
  quote?: string; // exact text from the request (verified)
  start?: number;
  end?: number;
  reason: string;
  question?: string;
  source: "ai" | "rules" | "checklist" | "you";
  edited?: boolean;
  note?: string;
  term?: string; // the vague word or open decision that made it Unclear
  origin?: "request" | "reply";
  done?: boolean; // ticked in the deliverables checklist
};

export type AiPoint = {
  field: FieldKey;
  statement: string;
  quote: string;
  status: "confirmed" | "unclear";
  reason: string;
  question: string;
};

export type TraceStep = { step: "read" | "verify" | "repair" | "critic"; detail: string; ms: number };

export type Analysis = {
  text: string;
  items: Item[];
  rejected: { statement: string; quote: string }[];
  mode: "ai" | "rules";
  notice?: string;
  createdAt: string;
  replyText?: string; // the client's replies so far; items with origin "reply" quote from it
  trace?: TraceStep[]; // the AI review loop, step by step
  engine?: string; // which AI reviewed it, e.g. "Adaption (qwen3.5-397b)"
};

export const MAX_CHARS = 6000;

type Field = { label: string; weight: number; required: boolean; ask: string; re: RegExp };

// Per-type checklist for website / web-app requests. `required` fields become Missing when absent.
export const FIELDS: Record<FieldKey, Field> = {
  deliverable: {
    label: "Project", weight: 9, required: true,
    ask: "What exactly should be built: a full website, a single landing page, or a web app?",
    re: /\b(web ?sites?|site|web ?app|webapp|landing page|portal|portfolio|blog|online (store|shop)|e-?commerce|store|app|application|dashboard|tool|software|system)\b|वेबसाइट|वेब साइट|ऐप/i,
  },
  goal: {
    label: "Goal & audience", weight: 8, required: true,
    ask: "What is the main goal of the site (orders, bookings, leads or just information), and who is it for?",
    re: /\b(goal|purpose|aim|objective|so that|in order to|to (sell|get|increase|grow|attract|showcase|promote|generate|reach|bring)|more (customers|sales|leads|orders|bookings|clients|traffic)|target (audience|customers|users)|audience|taaki|jisse|jisme|jismein)\b|\b(customers?|users?|students?|patients?|clients?|people|tutors?|visitors?|buyers?|members?|parents?|guests?)\b[^.\n]{0,40}?\b(can|could|should be able to|will be able to|sake|sakein|sakte|paye|paaye)\b/i,
  },
  pages: {
    label: "Pages", weight: 9, required: true,
    ask: "Which pages do you need (e.g. Home, About, Services, Contact)?",
    re: /\b(pages?|homepage|home page|about us|contact us|gallery|faq|testimonials|services|sections?|menu|pricing|plans|timings|schedule|profiles?)\b/i,
  },
  features: {
    label: "Features", weight: 10, required: true,
    ask: "Which features must work on day one (e.g. contact form, booking, online payment, login)?",
    re: /\b(features?|functionality|forms?|enquir(y|ies)|inquir(y|ies)|search|filters?|newsletter|reviews?|ratings?|notifications?|subscriptions?|tracking|calculator|quiz|listings?|catalog(ue)?|uploads?|downloads?|should be able to|can (see|view|book|order|pay|contact|download|upload))\b/i,
  },
  content: {
    label: "Content & assets", weight: 7, required: true,
    ask: "Who will provide the text, photos and logo, and when?",
    re: /\b(content|text|copy|copywriting|photos?|images?|pictures?|pics|logos?|videos?|menu card|price ?list|descriptions?|(we|i)('ll| will) (send|provide|give|share)|provide|humare paas|hamare paas|mere paas|hum denge|de denge|bhej denge|dedenge|bhejenge)\b/i,
  },
  design: {
    label: "Look & feel", weight: 6, required: true,
    ask: "Can you share 1–2 websites whose look you like, and your brand colours?",
    re: /(?<!(interior|graphic|fashion) )\bdesign\b(?!\s*(\+|and|&)\s*dev|\s+studio)|\b(look and feel|looks?|style|style guide|brand (guidelines|guide|kit|colou?rs)|theme|colou?rs?|fonts?|layout|branding|ui|ux|animations?|dark mode|reference|inspired|similar to)\b/i,
  },
  platform: {
    label: "Platform / tech", weight: 4, required: false,
    ask: "Do you have a preferred platform (e.g. WordPress, Shopify, custom code)?",
    re: /\b(wordpress|shopify|wix|webflow|squarespace|react|next\.?js|angular|vue|php|laravel|django|html|cms|responsive|mobile[- ]friendly|mobile)\b/i,
  },
  integrations: {
    label: "Integrations", weight: 5, required: false,
    ask: "Which outside services must the site connect to (payments, WhatsApp, Instagram, maps)?",
    re: /(?<!\b(like|as|similar to) )\b(instagram|insta|facebook|fb|whatsapp|youtube|linkedin|twitter|google maps?|maps?|razorpay|stripe|paytm|phonepe|upi|paypal|swiggy|zomato|crm|mailchimp|analytics|api|integrat\w*|social media|sms)\b/i,
  },
  deadline: {
    label: "Deadline", weight: 8, required: true,
    ask: "What exact date must the site be live, and is that date fixed?",
    re: /\b(deadline|due|launch|go(ing)?[- ]live|be live|live (karna|karni|hona|ho|by|before|on)|ready (by|before|in)|deliver(ed|y)? (by|in|within)|within|timeline|no rush|done by|need(ed)? (it )?by|by (mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|next (week|month)|end of (the )?(week|month)|[a-z]+ se pehle|[a-z]+ tak|asap|urgent(ly)?|quickly|soon|jaldi|jldi|immediately)\b|जल्दी/i,
  },
  budget: {
    label: "Budget", weight: 7, required: true,
    ask: "What budget range should I plan for?",
    re: /\b(budget|costs?|charges?|kharcha|rupees?|paise|paisa)\b|₹|\brs\.?\s*\d|\$\s*\d|\b\d[\d,.]*\s*(k|lakhs?|lacs?|thousand|hazaa?r)\b|बजट/i,
  },
  hosting: {
    label: "Domain & hosting", weight: 5, required: true,
    ask: "Do you already own a domain name and hosting, or should I arrange them?",
    re: /\b(domain|hosting|hosted|server|ssl)\b/i,
  },
  maintenance: {
    label: "Updates & support", weight: 5, required: true,
    ask: "After launch, who will update the content, and do you need ongoing support?",
    re: /\b(maintain|maintenance|support|update|updates|updating|edit (it )?(myself|ourselves)|manage (the )?(site|content|website)|after launch|khud|change (the )?(prices|content|menu|timings)|add (new|more) \w+)\b/i,
  },
  acceptance: {
    label: "Sign-off & revisions", weight: 6, required: true,
    ask: "How will we agree the work is finished: how many rounds of changes are included, and who gives final approval?",
    re: /\b(revisions?|rounds? of (changes|edits|revisions)|changes? (allowed|included)|approve|approval|sign[- ]?off|done when|handover|hand over|training)\b/i,
  },
};

type Kind = "quality" | "time" | "money" | "scope" | "decision" | "what";
type Lex = { re: RegExp; kind: Kind; why: string; ask?: string; settledBy?: RegExp };

// Vague-term lexicon, English + Hinglish (+ a few Devanagari words). `decision` terms name a feature
// whose scope is still open, unless the request elsewhere names the option (`settledBy`).
export const LEXICON: Lex[] = [
  { kind: "quality", why: "Subjective word: client and builder may picture different things.",
    re: /\b(modern|simple|clean|nice|good[- ]looking|beautiful|attractive|premium|professional|sleek|stylish|elegant|minimal(istic)?|fancy|cool|unique|creative|catchy|eye[- ]catching|user[- ]friendly|easy to use|intuitive|trendy|classy|aesthetic|smooth|amazing|awesome|world[- ]class|high[- ]quality|top[- ]notch|outdated|old[- ]fashioned|revamp(ed)?|fresh|better|ach+h?a sa|acch?a sa|badhiya|mast|sundar|simple sa|basic sa|decent)\b|अच्छा|सुंदर|आकर्षक|मॉडर्न|सिंपल/i },
  { kind: "time", why: "No exact date given.",
    re: /\b(quickly|quick|asap|urgent(ly)?|soon|jaldi|jldi|immediately|right away|as soon as possible|at the earliest|[a-z]+ se pehle|before [a-z]+|end of (the )?(week|month)|next (week|month)|(timeline|deadline|dates?|time) (is )?flexible|flexible (timeline|deadline|dates?)|no rush)\b|जल्दी/i },
  { kind: "money", why: "No amount given.",
    re: /\b(cheap|low budget|affordable|reasonable|budget[- ]friendly|kam budget|budget (is |hai |thoda |bahut |a bit )*(low|less|tight|limited|kam)|less budget|tight budget|sasta|minimum cost|not too expensive|best price|negotiable|budget (is )?flexible|flexible budget)\b|सस्ता/i },
  { kind: "scope", why: "Open-ended: the exact scope is not stated.",
    re: /\b(etc|and so on|and more|some|a few|few|many|several|multiple|various|stuff|things|everything|all features|all the features|kuch|sab kuch|wagera|waghera|vagaira|whatever|as needed|if possible|maybe|probably|might|kind of|sort of|like other (sites|websites)|similar features|basic features|standard features|no (text|content|photos?|images?|logo) yet|not ready|baad me(in)?|tbd|not sure|pata nahi)\b/i },
  { kind: "what", why: "It isn't clear what exactly should be built.",
    re: /\b(something|anything|kuch|koi) (like|similar|jaisa|aisa)\b|\b(app|website|site|platform) like \w+/i },
  { kind: "decision", why: "Ordering can mean on-site payment, a WhatsApp order or a delivery-app link: very different effort.",
    ask: "For online orders: should customers pay on the site, or just send the order to you (e.g. on WhatsApp)?",
    re: /\b(online orders?|online ordering|order online|(?<!in )orders?|ordering)\b/i,
    settledBy: /\border(s|ing)? (on|via|through|over|by) (whatsapp|call|phone)\b|\bwhatsapp (pe|par|se) order|\b(swiggy|zomato|cod|cash on delivery|razorpay|upi|stripe)\b/i },
  { kind: "decision", why: "Booking can be a simple request form or a live calendar with instant confirmation.",
    ask: "For bookings: should a slot be confirmed instantly from a live calendar, or just sent to you as a request?",
    re: /\b(book(ing|ings)?|appointments?|reservations?)\b/i,
    settledBy: /\b(calendar|slots?|request form|calendly)\b|\bbook(ing|ings)? (on|via|through|over) (whatsapp|call|phone)\b/i },
  { kind: "decision", why: "Payment method and gateway account are not specified.",
    ask: "Which payment methods do you need (UPI, cards, wallets), and do you already have a payment gateway account (e.g. Razorpay)?",
    re: /\b(payments?|pay online|payment gateway|checkout|cart|fees? online|online fees?)\b/i,
    settledBy: /\b(razorpay|stripe|upi|paytm|phonepe|cod|cash on delivery|paypal|card payments?|credit cards?|debit cards?)\b/i },
  { kind: "decision", why: "Who logs in, and what they can do, is not specified.",
    ask: "Who needs to log in (customers, staff, admin), and what should each be able to do?",
    re: /\b(log ?in|sign ?(up|in)|register|registration)\b/i,
    settledBy: /\b(registration|sign ?up) form\b|\blog ?in for \w+|\b(admin|staff|customers?|students?|tutors?|users?|members?|teachers?|parents?) (can )?(log ?in|sign ?in)\b/i },
  { kind: "decision", why: "Store size and order handling are not specified.",
    ask: "Roughly how many products, and do you need stock tracking, shipping and returns?",
    re: /\b(e-?commerce|online (store|shop)|sell online|products?)\b/i,
    settledBy: /\b\d+\+?\s*(products?|items?|skus?)\b/i },
  { kind: "decision", why: "What the admin side must edit is not specified.",
    ask: "What exactly should you be able to edit yourself from the admin side?",
    re: /\b(admin( panel)?|dashboard)\b/i },
  { kind: "decision", why: "“App” can mean a store app or a mobile-friendly website.",
    ask: "Do you need an app on the Play Store / App Store, or a website that works well on mobile?",
    re: /\b(mobile app|(?<!(web|my|our|the|your) )app)\b/i,
    settledBy: /\b(play ?store|app ?store|android|ios|pwa)\b/i },
  { kind: "decision", why: "Chat can be a person, a bot or just a WhatsApp button.",
    ask: "Should chat be with a real person, an automated bot, or just a WhatsApp button?",
    re: /\b(chat ?bot|live chat|chat)\b/i },
  { kind: "decision", why: "Languages and translation source are not specified.",
    ask: "Which languages are needed, and who will provide the translations?",
    re: /\b(multilingual|bilingual|languages?|translations?|hindi|marathi|tamil|telugu|bengali|gujarati|kannada|malayalam|punjabi)\b/i },
];

const TRIGGERS: Partial<Record<Kind, FieldKey>> = {
  quality: "design", time: "deadline", money: "budget", decision: "features", what: "deliverable",
};

function applies(kind: Kind, field: FieldKey) {
  if (kind === "scope") return !["deliverable", "deadline", "budget"].includes(field);
  return TRIGGERS[kind] === field;
}

type Hit = { term: string; kind: Kind; why: string; ask?: string };
// With `context` (the whole request), a decision settled anywhere in it ("Payments via Razorpay") is not
// flagged. Without it, every term counts: that is how fields get triggered.
export function lexHits(s: string, context?: string): Hit[] {
  const hits: Hit[] = [];
  for (const l of LEXICON) {
    const m = s.match(l.re);
    if (!m) continue;
    const ruledOut = l.kind === "decision" && (NEG_BEFORE.test(s.slice(0, m.index)) || NEG_AFTER.test(s.slice(m.index! + m[0].length)));
    if (!(context && (l.settledBy?.test(context) || ruledOut))) hits.push({ term: m[0], kind: l.kind, why: l.why, ask: l.ask });
  }
  return hits;
}

// "no online payment", "don't need a login", "payment gateway nahi chahiye": the client has decided.
// "No idea about payments", "not decided on login" are not decisions.
const NEG_BEFORE = /\b(no|not|without|don'?t (need|want)|do not (need|want)|never)\s+(?!(idea|decided|sure|clarity|clear|finali[sz]ed|yet)\b)(\w+\s+){0,2}$/i;
const NEG_AFTER = /^\s*(\w+\s+)?(nahi|nahin|not (needed|required))\b/i;

const AMOUNT = /((₹|\brs\.?|\binr\b|\$|\busd\b)\s*\d|\b\d[\d,.]*\s*(k|rs|inr|rupees?|usd|dollars?|lakhs?|lacs?|thousand|hazaa?r)\b)/i;
const URL_REF = /\b[\w-]+\.(com|in|org|net|io|co)\b/i;
const DURATION = /\b(in|within)\s+(a|an|one|two|three|four|\d+)\s+(days?|weeks?|months?)\b|\b\d+\s*(days?|weeks?|months?|din|hafte|hafton|mahine)\b/i;
const DEADLINE_WORD = /\b(deadline|due|launch|live|ready|deliver)/i;

// "₹२०,०००" → "₹20,000", so amounts and dates in Devanagari digits are recognised.
const asciiDigits = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));

function hasExactDate(s: string): boolean {
  s = asciiDigits(s);
  if (DURATION.test(s)) return true;
  return chrono.parse(s, new Date(), { forwardDate: true })
    .some((r) => r.start.isCertain("day") && r.start.isCertain("month") && !/^(next|this|coming) (week|month|year)$/i.test(r.text));
}

// Status decided by code, not by the model: the same guards run on rule items and AI items.
function judge(field: FieldKey, quote: string, context: string) {
  const hits = lexHits(quote, context).filter((h) => applies(h.kind, field));
  const why = hits.map((h) => `“${h.term}”: ${h.why}`);
  let unclear = false;
  if (field === "deadline") {
    if (!hasExactDate(quote)) {
      unclear = true;
      if (!hits.some((h) => h.kind === "time")) why.push("No exact date given.");
    } else why.length = 0;
  } else if (field === "budget") {
    if (!AMOUNT.test(asciiDigits(quote))) {
      unclear = true;
      if (!hits.some((h) => h.kind === "money")) why.push("No amount given.");
    } else why.length = 0;
  } else if (hits.length && !(field === "design" && URL_REF.test(quote) && hits.every((h) => h.kind === "quality"))) {
    unclear = true;
  }
  const status: Item["status"] = unclear ? "unclear" : "confirmed";
  const reason = unclear
    ? why.join(" ") || "Stated, but not specific enough to act on."
    : "Stated in the request.";
  return { status, reason, ask: hits.find((h) => h.ask)?.ask, term: unclear ? hits[0]?.term : undefined };
}

// ---------- clause splitting (with character offsets) ----------
type Span = { start: number; end: number };

function trimSpan(text: string, s: number, e: number): Span | null {
  while (s < e && /[\s,.;:!?\-–—"'“”()]/.test(text[s])) s++;
  while (e > s && /[\s,;:!?\-–—"'“”(]/.test(text[e - 1])) e--;
  return e - s >= 2 ? { start: s, end: e } : null;
}

function splitBy(text: string, span: Span, re: RegExp): Span[] {
  const out: Span[] = [];
  const part = text.slice(span.start, span.end);
  let last = 0;
  for (const m of part.matchAll(re)) {
    const t = trimSpan(text, span.start + last, span.start + m.index!);
    if (t) out.push(t);
    last = m.index! + m[0].length;
  }
  const t = trimSpan(text, span.start + last, span.end);
  if (t) out.push(t);
  return out;
}

function relevant(s: string) {
  return FIELD_KEYS.some((k) => FIELDS[k].re.test(s)) || lexHits(s).some((h) => h.kind in TRIGGERS) || hasExactDate(s);
}

const GREETING = /^(hi|hello|hey|hii+|dear|namaste|namaskar|good (morning|afternoon|evening))\b/i;
// A sign-off line is only the sign-off words ("Thanks,", "Kind regards"), not "Thanks for the details".
const SIGN_OFF = /^[ \t]*(thanks|thank you|thanks a lot|many thanks|thanks (and|&) regards|regards|kind regards|warm regards|best regards|with regards|best wishes|best|cheers|sincerely|yours (truly|sincerely|faithfully)|rgds)[ \t]*[,.!]*[ \t]*$/gim;
// Earlier mail or a signature starts at these lines (only once some request text came before them).
const THREAD = /^[ \t]*(on [^\n]{3,120} wrote:|-{2,}|-+ ?original message ?-+|from: [^\n]+|sent from [^\n]+)[ \t]*$/gim;

// Email signatures and earlier mail are blanked with spaces, so offsets stay valid.
export function requestBody(text: string) {
  const hasTextBefore = (i: number) => text.slice(0, i).replace(/\s/g, "").length >= 20;
  let cut = [...text.matchAll(THREAD)].find((m) => hasTextBefore(m.index!))?.index ?? text.length;
  // A sign-off starts the signature only when just a short block follows it (name, title, contact).
  for (const m of text.slice(0, cut).matchAll(SIGN_OFF)) {
    const rest = text.slice(m.index! + m[0].length, cut).split("\n").filter((l) => l.trim() && !/^\s*>/.test(l));
    if (hasTextBefore(m.index!) && rest.length <= 6 && rest.join("").length <= 300) {
      cut = m.index!;
      break;
    }
  }
  return text.slice(0, cut).replace(/^[ \t]*>.*$/gm, (l) => " ".repeat(l.length)) + " ".repeat(text.length - cut);
}

export function splitClauses(text: string): Span[] {
  const body = requestBody(text);
  const clauses: Span[] = [];
  for (const sentence of splitBy(body, { start: 0, end: body.length }, /[.!?।]+(?=\s|$)|[;\n]+/g)) {
    // "Pages: Home, Services, Contact" is one list, not three clauses.
    const isList = /^[^,:]{1,30}:[^,]+(,[^,]+)+$/.test(body.slice(sentence.start, sentence.end));
    const frags = isList ? [sentence] : splitBy(body, sentence, /,(?!\d)|\s(?:and|aur|&|plus|also|but|lekin)\s/gi);
    // Fragments that say nothing on their own ("Home", "Hi bhai") join a neighbour in the same sentence.
    const merged: Span[] = [];
    let carry: number | null = null;
    for (const f of frags) {
      if (relevant(body.slice(f.start, f.end))) {
        merged.push({ start: carry ?? f.start, end: f.end });
        carry = null;
      } else if (merged.length) merged[merged.length - 1].end = f.end;
      else if (!GREETING.test(body.slice(f.start, f.end))) carry ??= f.start;
    }
    clauses.push(...merged);
  }
  return clauses;
}

// ---------- rules extraction ----------
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// The checklist fields a piece of text talks about.
function fieldsFor(quote: string) {
  const fields = new Set<FieldKey>(FIELD_KEYS.filter((k) => FIELDS[k].re.test(quote)));
  for (const h of lexHits(quote)) if (TRIGGERS[h.kind]) fields.add(TRIGGERS[h.kind]!);
  if (hasExactDate(quote)) fields.add("deadline");
  // "We'll share photos next week" is about content, not the project deadline.
  if (fields.has("content") && !DEADLINE_WORD.test(quote) && !hasExactDate(quote)) fields.delete("deadline");
  return fields;
}

export function rulesPoints(text: string): Item[] {
  const items: Item[] = [];
  for (const c of splitClauses(text)) {
    const quote = text.slice(c.start, c.end);
    for (const field of fieldsFor(quote)) {
      const j = judge(field, quote, text);
      items.push({
        id: "", field, statement: cap(quote), status: j.status, quote, start: c.start, end: c.end,
        reason: j.reason, question: j.ask, term: j.term, source: "rules",
      });
    }
  }
  return items;
}

// ---------- quote verifier ----------
type Tok = { w: string; s: number; e: number };
function tokens(s: string): Tok[] {
  return [...s.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((m) => ({ w: m[0].toLowerCase(), s: m.index!, e: m.index! + m[0].length }));
}

function lcs(a: string[], b: string[]) {
  const dp = Array(b.length + 1).fill(0);
  for (const x of a) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = x === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

// Finds the quote in the text, ignoring case, spacing and punctuation. Quotes of 10+ words may differ by
// at most 10% of words (model trimmed one); shorter quotes must match exactly. Anything else is rejected.
// Negations and numbers carry the meaning: a fuzzy match may never add or drop one.
// Quotes over 60 words must match exactly (keeps the O(text × quote²) scan cheap).
const CRITICAL = /^(no|not|never|nahi|nahin|without|nothing|t)$|\d/;
const critical = (ws: string[]) => ws.filter((w) => CRITICAL.test(w)).sort().join(" ");

export function locateQuote(text: string, quote: string): Span | null {
  const T = tokens(text);
  const Q = tokens(quote).map((t) => t.w);
  if (!Q.length || Q.length > T.length) return null;
  for (let i = 0; i + Q.length <= T.length; i++) {
    if (Q.every((w, k) => T[i + k].w === w)) return { start: T[i].s, end: T[i + Q.length - 1].e };
  }
  if (Q.length > 60) return null;
  const qCritical = critical(Q);
  let best: { span: Span; score: number } | null = null;
  for (let i = 0; i + Q.length <= T.length; i++) {
    const win = T.slice(i, i + Q.length);
    const words = win.map((t) => t.w);
    if (critical(words) !== qCritical) continue;
    const score = lcs(Q, words) / Q.length;
    if (score >= 0.9 && (!best || score > best.score)) best = { span: { start: win[0].s, end: win[win.length - 1].e }, score };
  }
  return best?.span ?? null;
}

// ---------- pipeline ----------

// Rules-only review (AI off or unavailable): keyword rules, checklist, guards. No network.
// The rules review's points (with Missing), without the Analysis wrapper's timestamp.
export function ruleItems(text: string): Item[] {
  const items = rulesPoints(text);
  items.push(...missingItems(items));
  items.forEach((it, i) => (it.id = `i${i}`));
  return items;
}

export function analyze(text: string, opts: { notice?: string } = {}): Analysis {
  const items = ruleItems(text);
  const notice = [opts.notice, notWebsite(text, items) ? NO_DELIVERABLE : ""].filter(Boolean).join(" ") || undefined;
  return { text, items, rejected: [], mode: "rules", notice, createdAt: new Date().toISOString() };
}

// AI review (see lib/agent.ts) to brief items. The agent already verified its quotes; this re-checks
// them against the text the user sees (the AI saw contact details masked) and fills Missing from the checklist.
export function fromAgent(
  text: string,
  r: { points: AiPoint[]; missingQuestions: Partial<Record<FieldKey, string>>; notWebsite: boolean; rejected: { statement: string; quote: string }[]; trace: TraceStep[] },
  opts: { verifyText?: string; notice?: string } = {},
): Analysis {
  const rejected = r.rejected.map(({ statement, quote }) => ({ statement, quote }));
  const items: Item[] = [];
  for (const p of r.points) {
    const span = locateQuote(opts.verifyText ?? text, p.quote);
    if (!span) {
      rejected.push({ statement: p.statement, quote: p.quote }); // no quote, no claim
      continue;
    }
    items.push({
      id: "", field: p.field, statement: p.statement, status: p.status, quote: text.slice(span.start, span.end), ...span,
      reason: p.status === "confirmed" ? "Stated in the request." : p.reason.trim().length > 3 ? p.reason : "Needs the client's answer.",
      question: p.status === "unclear" ? p.question || undefined : undefined, source: "ai",
    });
  }
  items.push(...missingItems(items).map((m) => ({ ...m, question: r.missingQuestions[m.field] ?? m.question })));
  items.forEach((it, i) => (it.id = `i${i}`));
  const notWeb = r.notWebsite || fieldStatus(items, "deliverable") === "missing";
  const notice = [opts.notice, notWeb ? NO_DELIVERABLE : ""].filter(Boolean).join(" ") || undefined;
  return { text, items, rejected, mode: "ai", notice, createdAt: new Date().toISOString(), trace: r.trace };
}

// Missing is computed from the checklist, never generated: every required field with no point.
export function missingItems(items: Item[]): Item[] {
  return FIELD_KEYS.filter((k) => FIELDS[k].required && !items.some((i) => i.field === k)).map((k) => ({
    id: `m-${k}`, field: k, statement: "", status: "missing", reason: "Not mentioned in the request.", question: FIELDS[k].ask, source: "checklist",
  }));
}

const WEB = /\b(web ?sites?|web ?app|webapp|landing page|online (store|shop)|e-?commerce|portal|site)\b|वेबसाइट/i;
const NON_WEB = /\b(logo|poster|brochure|visiting cards?|business cards?|reels?|video editing|banner|instagram posts?|flyer|packaging|t-?shirts?)\b/i;
export const notWebsite = (text: string, items: Item[]) =>
  fieldStatus(items, "deliverable") === "missing" || (NON_WEB.test(text) && !WEB.test(text));
export const NO_DELIVERABLE = "BriefReady's checklist is tuned for websites and web apps. Check the Missing list before sending.";

export function fieldStatus(items: Item[], field: FieldKey): Status {
  const its = items.filter((i) => i.field === field);
  return its.some((i) => i.status === "unclear") ? "unclear" : its.some((i) => i.status === "confirmed") ? "confirmed" : "missing";
}

// How close the request is to quotable: the required checklist points, each with its status.
export function readiness(items: Item[]) {
  const fields = FIELD_KEYS.filter((k) => FIELDS[k].required).map((field) => ({ field, label: FIELDS[field].label, status: fieldStatus(items, field) }));
  return { fields, clear: fields.filter((f) => f.status === "confirmed").length, total: fields.length };
}

// ---------- questions ----------
export type Question = { key: string; text: string };

const short = (s: string) => (s.length > 60 ? s.slice(0, 57).trimEnd() + "…" : s);

export function buildQuestions(items: Item[], max = 7): Question[] {
  const pick = new Map<FieldKey, Item>();
  for (const it of items) {
    if (it.status === "confirmed") continue;
    const cur = pick.get(it.field);
    if (!cur || (cur.status === "missing" && it.status === "unclear")) pick.set(it.field, it);
  }
  const score = (it: Item) => FIELDS[it.field].weight + (it.status === "unclear" ? 0.5 : 0);
  return [...pick.values()]
    .sort((a, b) => score(b) - score(a))
    .slice(0, max)
    .map((it) => ({
      key: it.field,
      text: it.question && it.source === "ai"
        ? it.question
        : it.status === "unclear" && it.quote
          ? `You mentioned “${it.quote.length <= 40 || !it.term ? short(it.quote) : it.term}”. ${it.question ?? FIELDS[it.field].ask}`
          : it.question ?? FIELDS[it.field].ask,
    }));
}

export function clientMessage(questions: string[]) {
  return [
    "Hi! Thanks for sharing the details. Before I send a quote and timeline, could you help me with a few quick questions?",
    "",
    ...questions.map((q, i) => `${i + 1}. ${q}`),
    "",
    "Thanks!",
  ].join("\n");
}

// ---------- brief ----------
const DELIVERABLE_FIELDS: FieldKey[] = ["deliverable", "pages", "features", "integrations"];

export function briefRows(items: Item[]) {
  return FIELD_KEYS.map((field) => {
    const its = items.filter((i) => i.field === field);
    return {
      field,
      label: FIELDS[field].label,
      confirmed: its.filter((i) => i.status === "confirmed"),
      unclear: its.filter((i) => i.status === "unclear"),
    };
  }).filter((r) => FIELDS[r.field].required || r.confirmed.length || r.unclear.length);
}

// One line per deliverable: the same clause can back several fields; it is unclear if any of them is.
export function checklist(items: Item[]) {
  const byText = new Map<string, Item>();
  for (const i of items) {
    if (!DELIVERABLE_FIELDS.includes(i.field) || i.status === "missing" || !i.statement.trim()) continue;
    const key = (i.quote ?? i.statement).trim().toLowerCase(); // one line per client phrase, even if it settles two fields
    const seen = byText.get(key);
    if (!seen) byText.set(key, i);
    else byText.set(key, { ...seen, status: seen.status === "unclear" || i.status === "unclear" ? "unclear" : seen.status, done: seen.done || i.done });
  }
  return [...byText.values()];
}

// A defined `note` means the user confirmed this point themselves (the UI asks how).
function evidence(i: Item) {
  if (i.note !== undefined) return i.note ? ` (confirmed by you: ${i.note})` : i.source === "you" ? " (added by you)" : " (confirmed by you)";
  return i.quote && i.quote !== i.statement ? ` (client: “${i.quote}”)` : "";
}

export function briefMarkdown(a: Analysis, items: Item[], questions: string[]) {
  const title = items.find((i) => i.field === "deliverable" && i.status === "confirmed")?.statement || "Website project";
  const date = new Date(a.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const L: string[] = [
    `# Project brief: ${title}`,
    "",
    `*Draft, check before sending. Prepared with BriefReady on ${date}. Only facts the client stated are listed as agreed; everything else is marked "To be confirmed".*`,
    "",
    "## Scope",
  ];
  for (const r of briefRows(items)) {
    const parts = r.confirmed.map((i) => `${i.statement}${evidence(i)}`);
    if (r.unclear.length) parts.push(`To be confirmed (client said: ${r.unclear.map((i) => `“${i.quote ?? i.statement}”`).join(", ")})`);
    if (!parts.length) parts.push("To be confirmed");
    L.push(`- **${r.label}:** ${parts.join("; ")}`);
  }
  const list = checklist(items);
  if (list.length) {
    L.push("", "## Deliverables checklist");
    for (const i of list) L.push(`- [${i.done ? "x" : " "}] ${i.statement}${i.status === "unclear" ? " *(to be confirmed)*" : ""}`);
  }
  if (questions.length) {
    L.push("", "## Questions for the client");
    questions.forEach((q, n) => L.push(`${n + 1}. ${q}`));
  }
  L.push("", "## Original request", "", ...a.text.split("\n").map((l) => `> ${l}`));
  return L.join("\n");
}

export function toPlainText(md: string) {
  return md
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^- \[ \] /gm, "[ ] ")
    .replace(/^> ?/gm, "  ");
}

// Emails and phone numbers are masked before text goes to the AI. Same length, so offsets still line up.
export function maskContacts(text: string) {
  return text.replace(/[\w.+-]+@[\w-]+\.[\w.]+|\+\d[\d\s-]{8,}\d|(?<![\w₹$.,-])[6-9]\d{4}[\s-]?\d{5}(?![\w-])/g, (m, at: number) =>
    m.includes("@") || !/(budget|₹|rs\.?|inr|price|cost|\$)\s*$/i.test(text.slice(Math.max(0, at - 15), at)) ? "#".repeat(m.length) : m,
  );
}
