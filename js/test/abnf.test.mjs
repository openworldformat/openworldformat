// The test-only ABNF interpreter (abnf.mjs) against tiny grammars, so a
// bug in it cannot pass for a property of spec/grammar.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AbnfError, abnfBlocks, parseGrammar } from "./abnf.mjs";

/** @param {string} text @param {string} rule @param {string[]} yes @param {string[]} no */
function check(text, rule, yes, no) {
  const g = parseGrammar(text);
  for (const s of yes) assert.equal(g.matches(rule, s), true, `${rule} should match ${JSON.stringify(s)}`);
  for (const s of no) assert.equal(g.matches(rule, s), false, `${rule} should not match ${JSON.stringify(s)}`);
}

test("alternation is not ordered choice: a later alternative is tried after an earlier one matched a prefix", () => {
  // A matcher that commits to "a" when it matches fails "abc"; ABNF matches it.
  check('s = r "c"\nr = "a" / "ab"', "s", ["abc", "ac"], ["ab", "abbc"]);
  check('r = "a" / "ab"', "r", ["a", "ab"], ["", "b", "abc"]);
});

test("repetition keeps every count: no greedy commitment", () => {
  // A greedy *"a" eats every a and leaves none for the last one.
  check('s = *"a" "a"', "s", ["a", "aaa"], ["", "b", "aab"]);
  check('s = 1*"ab" "abc"', "s", ["ababc", "abababc"], ["abc", "ab"]);
});

test("a match is anchored to the whole string", () => {
  check('s = "ab"', "s", ["ab"], ["", "a", "abab", " ab", "ab "]);
});

test("repetition counts: n, n*m, n*, *m, *", () => {
  const g = 'two = 2"a"\nfew = 2*3"a"\nmany = 2*"a"\nupto = *2"a"\nany = *"a"';
  check(g, "two", ["aa"], ["", "a", "aaa"]);
  check(g, "few", ["aa", "aaa"], ["a", "aaaa"]);
  check(g, "many", ["aa", "aaaaa"], ["", "a"]);
  check(g, "upto", ["", "a", "aa"], ["aaa"]);
  check(g, "any", ["", "a", "aaaaaa"], ["b"]);
});

test("a repeated element that can match nothing does not loop", () => {
  check('s = *( *"a" )\nt = *[ "b" ] "c"', "s", ["", "aaa"], ["b"]);
  check('s = *( *"a" )\nt = *[ "b" ] "c"', "t", ["c", "bbc"], ["", "b"]);
});

test("quoted strings ignore case; %s is case-sensitive, %i is not", () => {
  const g = 'q = "ext-"\ns = %s"ext-"\ni = %i"ext-"';
  check(g, "q", ["ext-", "EXT-", "Ext-"], ["ext"]);
  check(g, "s", ["ext-"], ["EXT-", "Ext-"]);
  check(g, "i", ["ext-", "EXT-"], ["ex-"]);
});

test("numeric values: %x, %d and %b, ranges and dot-concatenations", () => {
  const g = "h = %x61-66\nd = %d97.98\nb = %b1100001\nlast = %x10000-10FFFF\nhi = %x7F";
  check(g, "h", ["a", "f"], ["`", "g", "A", ""]);
  check(g, "d", ["ab"], ["AB", "a", "abc"]);
  check(g, "b", ["a"], ["A", "b"]);
  // Code points, not UTF-16 units: an astral character is one.
  check(g, "last", ["\u{1F600}", "\u{10FFFF}"], ["￿", "\u{1F600}\u{1F600}"]);
  check(g, "hi", ["\u007f"], ["~"]);
});

test("groups and options", () => {
  check('s = "a" [ "b" ] ( "c" / "d" )', "s", ["ac", "abd"], ["a", "abbc", "ab"]);
});

test("incremental alternatives extend a rule", () => {
  check('s = "a"\ns =/ "b"\ns =/ "c" "d"', "s", ["a", "b", "cd"], ["c", "d"]);
});

test("comments and continuation lines", () => {
  const g = [
    "; a comment line",
    's = "a" ; the first',
    '    / ";" ; a quoted semicolon is not a comment',
    "    / t",
    't = "t"',
  ].join("\n");
  check(g, "s", ["a", ";", "t"], ["", "b"]);
});

test("core rules: DIGIT, ALPHA and HEXDIG, which takes a to f in either case", () => {
  const g = "d = DIGIT\na = ALPHA\nh = HEXDIG";
  check(g, "d", ["0", "9"], ["a", "/", ":"]);
  check(g, "a", ["a", "Z"], ["0", "@", "[", "`", "{"]);
  check(g, "h", ["0", "a", "F", "f"], ["g", "G"]);
});

test("rule names compare without case", () => {
  check('S = Inner\ninner = "x"', "s", ["x"], ["y"]);
});

test("a rulelist reports undefined, duplicate and unused rules", () => {
  const g = parseGrammar('top = a b\na = "a"\na = "z"\nunused = "u"');
  assert.deepEqual(g.undefined, ["b"]);
  assert.deepEqual(g.duplicates, ["a"]);
  assert.deepEqual(g.unused, ["top", "unused"]);
  assert.deepEqual(parseGrammar('x =/ "a"').incrementsWithoutRule, ["x"]);
  assert.deepEqual(parseGrammar("x = DIGIT").undefined, []);
});

test("malformed ABNF is refused", () => {
  for (const bad of ['s = "a', "s = <prose>", 's = 3*2"a"', "s = %q41", "s = (", 's = "a" )', "  orphan", "= x", "s = %x5A-41"]) {
    assert.throws(() => parseGrammar(bad), AbnfError, bad);
  }
  assert.throws(() => parseGrammar('s = s "a"').matches("s", "a"), AbnfError);
  assert.throws(() => parseGrammar('s = "a"').matches("missing", "a"), AbnfError);
});

test("abnfBlocks takes only blocks fenced as abnf, in order", () => {
  const md = "# t\n\n```abnf\na = \"a\"\n```\n\n```json\n{}\n```\n\n```abnf\nb = a\n```\n";
  assert.deepEqual(abnfBlocks(md), ['a = "a"\n', "b = a\n"]);
});
