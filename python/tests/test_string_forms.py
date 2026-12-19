"""The string forms (spec/grammar.md) through this package's own reader:
every case of conformance/grammar/cases.json for an extension's name gets
the verdict the grammar gives it from the op classifier, which recognises
an extension op by its name (spec/profiles.md, "Extensions"; the rule is
proposed in spec/rfcs/string-forms.md). The other forms are run through
the Rust reference's asset functions and the JS package's tests.
"""

import json
import unittest
from pathlib import Path

from openworldformat import classify_op

CASES = Path(__file__).resolve().parents[2] / "conformance" / "grammar" / "cases.json"


class ExtensionNameTest(unittest.TestCase):
    def test_classify_op_recognises_exactly_the_extension_names_the_grammar_matches(self):
        rule = json.loads(CASES.read_text(encoding="utf-8"))["rules"]["extension-name"]
        cases = [(c["string"], True) for c in rule["match"]]
        cases += [(c["string"], False) for c in rule["no_match"]]
        self.assertTrue(cases)
        for name, verdict in cases:
            with self.subTest(name=name):
                kind = classify_op({name: {}})["kind"]
                self.assertEqual(kind == "extension", verdict)


if __name__ == "__main__":
    unittest.main()
