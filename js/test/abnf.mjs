// A small ABNF interpreter (RFC 5234, with RFC 7405's %s and %i), for
// the tests only: it reads the grammar in spec/grammar.md and runs
// conformance/grammar/cases.json through it. It is not part of the
// package (tsconfig builds src/ alone, and package.json ships src, dist
// and schema).
//
// What it reads: rules (`name = …`) and incremental alternatives
// (`name =/ …`), continuation lines, comments, alternation,
// concatenation, repetition (`*`, `n*m`, `n*`, `*m`, `n`), groups,
// options, quoted strings (case-insensitive), `%s` / `%i` strings, and
// `%x` / `%d` / `%b` values, ranges and dot-concatenations. Prose values
// (`<…>`) are refused. Rule names compare case-insensitively.
//
// How it matches: over the string's code points, every alternative
// explored. A match returns the set of every position the element can
// end at, so alternation is a union and never ordered choice, and a
// repetition keeps every count. A rule matches a string when the string's
// length is among the end positions of the rule from 0.

/** The core rules of RFC 5234, Appendix B.1, as ABNF. */
const CORE = `
ALPHA  = %x41-5A / %x61-7A
BIT    = "0" / "1"
CHAR   = %x01-7F
CR     = %x0D
CRLF   = CR LF
CTL    = %x00-1F / %x7F
DIGIT  = %x30-39
DQUOTE = %x22
HEXDIG = DIGIT / "A" / "B" / "C" / "D" / "E" / "F"
HTAB   = %x09
LF     = %x0A
LWSP   = *(WSP / CRLF WSP)
OCTET  = %x00-FF
SP     = %x20
VCHAR  = %x21-7E
WSP    = SP / HTAB
`;

export class AbnfError extends Error {}

/**
 * Split a rulelist into rules: a rule starts in column 0, and a line
 * that starts with white space continues the one before. Comments run
 * from `;` (outside a quoted string) to the end of the line.
 * @param {string} text
 */
function logicalRules(text) {
  /** @type {{line: number, text: string}[]} */
  const rules = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  lines.forEach((raw, i) => {
    const line = stripComment(raw);
    if (line.trim() === "") return;
    if (/^[ \t]/.test(line)) {
      if (rules.length === 0) throw new AbnfError(`line ${i + 1}: a continuation with no rule before it`);
      rules[rules.length - 1].text += " " + line.trim();
    } else {
      rules.push({ line: i + 1, text: line.trim() });
    }
  });
  return rules;
}

/** @param {string} line */
function stripComment(line) {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (c === ";" && !quoted) return line.slice(0, i);
  }
  return line;
}

/**
 * Parse one rule's right-hand side into a tree.
 * @param {string} src
 * @param {number} line
 */
function parseElements(src, line) {
  let i = 0;
  const fail = (/** @type {string} */ what) => {
    throw new AbnfError(`line ${line}: ${what} at "${src.slice(i, i + 20)}"`);
  };
  const ws = () => {
    while (i < src.length && (src[i] === " " || src[i] === "\t")) i++;
  };
  const digits = (/** @type {RegExp} */ re) => {
    const start = i;
    while (i < src.length && re.test(src[i])) i++;
    return src.slice(start, i);
  };

  /** @returns {any} */
  function alternation() {
    const alts = [concatenation()];
    ws();
    while (src[i] === "/") {
      i++;
      ws();
      alts.push(concatenation());
      ws();
    }
    return alts.length === 1 ? alts[0] : { t: "alt", alts };
  }

  function concatenation() {
    const items = [repetition()];
    for (;;) {
      const save = i;
      ws();
      if (i >= src.length || src[i] === "/" || src[i] === ")" || src[i] === "]") {
        i = save;
        break;
      }
      if (i === save) fail("expected white space between elements");
      items.push(repetition());
    }
    return items.length === 1 ? items[0] : { t: "cat", items };
  }

  function repetition() {
    ws();
    const lo = digits(/[0-9]/);
    let min = 1;
    let max = 1;
    if (src[i] === "*") {
      i++;
      const hi = digits(/[0-9]/);
      min = lo === "" ? 0 : Number(lo);
      max = hi === "" ? Infinity : Number(hi);
    } else if (lo !== "") {
      min = max = Number(lo);
    }
    if (max < min) fail("a repetition whose maximum is below its minimum");
    const el = element();
    return min === 1 && max === 1 ? el : { t: "rep", min, max, el };
  }

  function element() {
    const c = src[i];
    if (c === undefined) fail("expected an element");
    if (/[A-Za-z]/.test(c)) {
      const name = digits(/[A-Za-z0-9-]/);
      return { t: "ref", name: name.toLowerCase(), spelled: name };
    }
    if (c === "(" || c === "[") {
      i++;
      ws();
      const inner = alternation();
      ws();
      const close = c === "(" ? ")" : "]";
      if (src[i] !== close) fail(`expected "${close}"`);
      i++;
      return c === "(" ? inner : { t: "rep", min: 0, max: 1, el: inner };
    }
    if (c === '"') return quoted(false);
    if (c === "<") fail("prose values are not supported");
    if (c === "%") {
      i++;
      const kind = src[i]?.toLowerCase();
      if (kind === "s" || kind === "i") {
        i++;
        if (src[i] !== '"') fail('expected a quoted string after %s or %i');
        return quoted(kind === "s");
      }
      const base = kind === "x" ? 16 : kind === "d" ? 10 : kind === "b" ? 2 : 0;
      if (!base) fail("expected %x, %d, %b, %s or %i");
      i++;
      const re = base === 16 ? /[0-9A-Fa-f]/ : base === 10 ? /[0-9]/ : /[01]/;
      const num = () => {
        const d = digits(re);
        if (d === "") fail("expected a number");
        return parseInt(d, base);
      };
      const first = num();
      if (src[i] === "-") {
        i++;
        const last = num();
        if (last < first) fail("a range whose end is below its start");
        return { t: "range", lo: first, hi: last };
      }
      const seq = [first];
      while (src[i] === ".") {
        i++;
        seq.push(num());
      }
      return { t: "str", cps: seq, sensitive: true };
    }
    fail("unexpected character");
  }

  /** @param {boolean} sensitive */
  function quoted(sensitive) {
    i++; // the opening quote
    const start = i;
    while (i < src.length && src[i] !== '"') {
      const cp = src.codePointAt(i) ?? 0;
      if (cp < 0x20 || cp > 0x7e) fail("a quoted string holds only %x20-21 / %x23-7E");
      i++;
    }
    if (src[i] !== '"') fail("an unterminated quoted string");
    const text = src.slice(start, i);
    i++;
    return { t: "str", cps: [...text].map((ch) => ch.codePointAt(0) ?? 0), sensitive };
  }

  ws();
  const tree = alternation();
  ws();
  if (i !== src.length) fail("unexpected text");
  return tree;
}

/** Every rule name a tree refers to. @param {any} node @param {Set<string>} out */
function refsOf(node, out) {
  if (node.t === "ref") out.add(node.name);
  else if (node.t === "alt") node.alts.forEach((/** @type {any} */ n) => refsOf(n, out));
  else if (node.t === "cat") node.items.forEach((/** @type {any} */ n) => refsOf(n, out));
  else if (node.t === "rep") refsOf(node.el, out);
  return out;
}

/** @param {string} text */
function readRules(text) {
  /** @type {Map<string, {name: string, line: number, tree: any}>} */
  const rules = new Map();
  /** @type {string[]} */
  const duplicates = [];
  /** @type {string[]} */
  const orphanIncrements = [];
  for (const { line, text: rule } of logicalRules(text)) {
    const m = /^([A-Za-z][A-Za-z0-9-]*)[ \t]*(=\/|=)(.*)$/.exec(rule);
    if (!m) throw new AbnfError(`line ${line}: expected "name = elements"`);
    const [, name, op, rest] = m;
    const key = name.toLowerCase();
    const tree = parseElements(rest, line);
    const existing = rules.get(key);
    if (op === "=") {
      if (existing) duplicates.push(name);
      else rules.set(key, { name, line, tree });
    } else if (!existing) {
      orphanIncrements.push(name);
      rules.set(key, { name, line, tree });
    } else {
      const alts = existing.tree.t === "alt" ? existing.tree.alts : [existing.tree];
      existing.tree = { t: "alt", alts: [...alts, tree] };
    }
  }
  return { rules, duplicates, orphanIncrements };
}

const CORE_RULES = readRules(CORE).rules;

/**
 * A grammar: its rules, the core rules it may use, and what is wrong
 * with it as a rulelist (undefined, duplicate and unused rules), which
 * the caller decides about.
 * @param {string} text
 */
export function parseGrammar(text) {
  const { rules, duplicates, orphanIncrements } = readRules(text);
  /** @type {Set<string>} */
  const used = new Set();
  /** @type {Set<string>} */
  const usedCore = new Set();
  /** @type {string[]} */
  const undefinedRules = [];
  for (const { tree } of rules.values()) {
    for (const name of refsOf(tree, new Set())) {
      if (rules.has(name)) used.add(name);
      else if (CORE_RULES.has(name)) usedCore.add(name);
      else undefinedRules.push(name);
    }
  }
  const unused = [...rules.values()].filter((r) => !used.has(r.name.toLowerCase())).map((r) => r.name);
  /** @type {Map<string, any>} */
  const all = new Map();
  for (const [k, v] of CORE_RULES) all.set(k, v.tree);
  for (const [k, v] of rules) all.set(k, v.tree);
  return {
    names: [...rules.values()].map((r) => r.name),
    duplicates,
    incrementsWithoutRule: orphanIncrements,
    undefined: [...new Set(undefinedRules)],
    unused,
    coreUsed: [...usedCore],
    /**
     * Whether `input` is exactly a string of rule `name`.
     * @param {string} name @param {string} input
     */
    matches(name, input) {
      const key = name.toLowerCase();
      if (!all.has(key)) throw new AbnfError(`no rule "${name}"`);
      const cps = [...input].map((ch) => ch.codePointAt(0) ?? 0);
      return matcher(all, cps)({ t: "ref", name: key }, 0).has(cps.length);
    },
  };
}

/** Fold an ASCII letter to lower case, for case-insensitive strings. @param {number} cp */
const fold = (cp) => (cp >= 0x41 && cp <= 0x5a ? cp + 0x20 : cp);

/**
 * The matcher for one input: element and position to the set of every
 * end position. Rule results are memoised per position; a rule that
 * reaches itself at the same position (left recursion) is refused.
 * @param {Map<string, any>} rules @param {number[]} cps
 */
function matcher(rules, cps) {
  /** @type {Map<string, Set<number>>} */
  const memo = new Map();
  /** @type {Set<string>} */
  const active = new Set();

  /** @param {any} node @param {number} pos @returns {Set<number>} */
  function run(node, pos) {
    switch (node.t) {
      case "ref": {
        const key = `${node.name}@${pos}`;
        const hit = memo.get(key);
        if (hit) return hit;
        if (active.has(key)) throw new AbnfError(`rule "${node.name}" is left-recursive`);
        active.add(key);
        const out = run(rules.get(node.name), pos);
        active.delete(key);
        memo.set(key, out);
        return out;
      }
      case "str": {
        const { cps: want, sensitive } = node;
        if (pos + want.length > cps.length) return new Set();
        for (let k = 0; k < want.length; k++) {
          const a = cps[pos + k];
          const b = want[k];
          if (sensitive ? a !== b : fold(a) !== fold(b)) return new Set();
        }
        return new Set([pos + want.length]);
      }
      case "range":
        return pos < cps.length && cps[pos] >= node.lo && cps[pos] <= node.hi ? new Set([pos + 1]) : new Set();
      case "alt": {
        const out = new Set();
        for (const alt of node.alts) for (const end of run(alt, pos)) out.add(end);
        return out;
      }
      case "cat": {
        let here = new Set([pos]);
        for (const item of node.items) {
          const next = new Set();
          for (const p of here) for (const end of run(item, p)) next.add(end);
          here = next;
          if (here.size === 0) break;
        }
        return here;
      }
      case "rep": {
        const out = new Set();
        let frontier = new Set([pos]);
        for (let count = 0; frontier.size > 0; count++) {
          if (count >= node.min) for (const p of frontier) out.add(p);
          if (count >= node.max) break;
          const next = new Set();
          for (const p of frontier) for (const end of run(node.el, p)) next.add(end);
          // Past the minimum, a position already reached ends the same
          // ways again: dropping it keeps an element that can match the
          // empty string from looping.
          if (count + 1 >= node.min) for (const p of out) next.delete(p);
          frontier = next;
        }
        return out;
      }
      default:
        throw new AbnfError(`unknown node ${node.t}`);
    }
  }
  return run;
}

/**
 * The ABNF of a Markdown page: every block fenced as `abnf`, in page
 * order, joined.
 * @param {string} markdown
 */
export function abnfBlocks(markdown) {
  const blocks = [];
  const re = /^```abnf[ \t]*\n([\s\S]*?)^```[ \t]*$/gm;
  for (let m = re.exec(markdown); m; m = re.exec(markdown)) blocks.push(m[1]);
  return blocks;
}
