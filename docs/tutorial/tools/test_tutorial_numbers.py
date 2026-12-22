"""Tests for tutorial_numbers.py. Run:  python3 -m unittest discover -s docs/tutorial/tools"""

from __future__ import annotations

import contextlib
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import tutorial_numbers as tn

REPO_ROOT = Path(__file__).resolve().parents[3]


def pick(facts: dict, *names: str) -> dict:
    """The named facts, with None for a fact that was not measured (so a missing one fails an assertion)."""
    return {name: facts.get(name) for name in names}


class RepoTestCase(unittest.TestCase):
    """A throwaway git repository in a temporary folder, with helpers to fill it."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name).resolve()  # resolved, as main() does: jest reports real paths
        self.git("init", "--quiet")

    def tearDown(self):
        self._tmp.cleanup()

    def git(self, *args: str) -> None:
        subprocess.run(["git", "-C", str(self.root), *args], check=True, capture_output=True)

    def write(self, relative: str, text: str) -> None:
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


def jest_assertion(status: str = "passed") -> dict:
    """One entry of a suite's assertionResults, with every field jest writes."""
    return {
        "ancestorTitles": ["a describe"],
        "duration": 5,
        "failureDetails": [],
        "failureMessages": [],
        "fullName": "a describe does a thing",
        "invocations": 1,
        "location": None,
        "numPassingAsserts": 1,
        "retryReasons": [],
        "status": status,
        "title": "does a thing",
    }


JEST_START = 1_000_000  # milliseconds since 1970, as jest writes them


def jest_results(root: Path, tests_per_file: dict[str, int], finish: dict[str, int] | None = None, snapshots: int = 0) -> dict:
    """What `jest --json` writes for a run over `tests_per_file`: a test file, relative to app/, and its
    number of tests. `finish` says how many milliseconds after the start a file's suite ended (2000 by default)."""
    finish = finish or {}
    results = [
        {
            "assertionResults": [jest_assertion() for _ in range(count)],
            "endTime": JEST_START + finish.get(relative, 2000),
            "message": "",
            "name": str(root / "app" / relative),
            "startTime": JEST_START + 100,
            "status": "passed",
            "summary": "",
        }
        for relative, count in tests_per_file.items()
    ]
    total = sum(tests_per_file.values())
    return {
        "numFailedTestSuites": 0,
        "numFailedTests": 0,
        "numPassedTestSuites": len(results),
        "numPassedTests": total,
        "numPendingTestSuites": 0,
        "numPendingTests": 0,
        "numRuntimeErrorTestSuites": 0,
        "numTodoTests": 0,
        "numTotalTestSuites": len(results),
        "numTotalTests": total,
        "openHandles": [],
        "snapshot": {"total": snapshots, "matched": 0, "unmatched": 0},
        "startTime": JEST_START,
        "success": True,
        "testResults": results,
        "wasInterrupted": False,
    }


class JestTestCase(RepoTestCase):
    """A repository plus a way to say what `jest --json` wrote for it."""

    def jest(self, tests_per_file: dict[str, int], finish: dict[str, int] | None = None, snapshots: int = 0) -> dict:
        """jest_results for this repository, with the test files created so git lists what jest ran."""
        for relative in tests_per_file:
            self.write(f"app/{relative}", "// a test\n")
        return jest_results(self.root, tests_per_file, finish, snapshots)


class AppSourceFilesTests(RepoTestCase):
    def test_a_file_git_has_not_seen_yet_is_listed_too(self):
        self.write("app/src/lib/staged.ts", "export const a = 1;\n")
        self.git("add", "app/src/lib/staged.ts")
        self.write("app/src/lib/new.ts", "export const b = 2;\n")  # never added

        tracked, untracked = tn.app_source_files(self.root)

        self.assertEqual(tracked, ["app/src/lib/staged.ts"])
        self.assertEqual(untracked, ["app/src/lib/new.ts"])

    def test_an_ignored_file_is_not_listed(self):
        self.write(".gitignore", "generated.ts\n")
        self.write("app/src/lib/generated.ts", "export {};\n")
        self.write("app/src/lib/kept.ts", "export {};\n")

        self.assertEqual(tn.app_source_files(self.root), ([], ["app/src/lib/kept.ts"]))

    def test_a_tracked_file_that_was_deleted_from_disk_is_not_listed(self):
        self.write("app/src/lib/gone.ts", "export {};\n")
        self.git("add", "app/src/lib/gone.ts")
        (self.root / "app/src/lib/gone.ts").unlink()

        self.assertEqual(tn.app_source_files(self.root), ([], []))

    def test_a_name_git_would_quote_is_still_listed(self):
        # `git ls-files` prints "app/src/lib/caf\303\251.ts" in quotes unless it is told not to, and a quoted
        # path matches nothing on disk: the file would be skipped without a word.
        self.write("app/src/lib/café.ts", "export {};\n")
        self.assertEqual(tn.app_source_files(self.root), ([], ["app/src/lib/café.ts"]))

    def test_only_typescript_files_under_app_src_are_listed(self):
        staged = ("app/src/a.ts", "app/src/global.css", "app/jest/setup.js", "api/c.ts")
        unstaged = ("app/src/b.tsx", "app/src/notes.md", "app/other.ts")
        for path in staged + unstaged:
            self.write(path, "x\n")
        self.git("add", *staged)

        tracked, untracked = tn.app_source_files(self.root)

        self.assertEqual(tracked, ["app/src/a.ts"])
        self.assertEqual(untracked, ["app/src/b.tsx"])


class FormatNumberTests(unittest.TestCase):
    def test_numbers_of_a_thousand_or_more_get_a_separator_as_in_the_chapters(self):
        for number, written in ((75, "75"), (999, "999"), (1000, "1,000"), (4458, "4,458"), (1234567, "1,234,567")):
            with self.subTest(number):
                self.assertEqual(tn.format_number(number), written)


class KindOfTests(unittest.TestCase):
    def test_a_file_with_test_in_its_name_is_a_test(self):
        for path in (
            "app/src/lib/a.test.ts",
            "app/src/components/b.test.tsx",
            "app/src/components/app-tabs.web.test.tsx",
        ):
            with self.subTest(path):
                self.assertEqual(tn.kind_of(path), "test")

    def test_everything_under_test_utils_is_a_helper(self):
        for path in ("app/src/test-utils/memory-file-ops.ts", "app/src/test-utils/deeper/x.tsx"):
            with self.subTest(path):
                self.assertEqual(tn.kind_of(path), "helper")

    def test_a_test_inside_test_utils_is_still_a_test(self):
        # jest runs it as a suite, so it must be counted with the suites.
        self.assertEqual(tn.kind_of("app/src/test-utils/fake.test.ts"), "test")

    def test_everything_else_is_source_even_the_shared_contract_suite(self):
        for path in (
            "app/src/lib/api-client.ts",
            "app/src/app/_layout.tsx",
            "app/src/lib/notes/notes-file-store.contract.ts",
        ):
            with self.subTest(path):
                self.assertEqual(tn.kind_of(path), "source")


# A miniature app. Every number the tests expect below is counted by hand from this tree.
FIXTURE = {
    # 3 lines
    "app/src/app/_layout.tsx": (
        "import { Shell } from '@/components/shell';\n"
        "import { load } from '@/lib/load';\n"
        "export default Shell;\n"
    ),
    # 5 lines; the import that spans three of them is one statement
    "app/src/components/shell.tsx": (
        "import {\n"
        "  useData,\n"
        "} from '@/hooks/use-data';\n"
        "import { Colors } from '@/constants/colors';\n"
        "export const Shell = Colors;\n"
    ),
    # 2 lines; a test, so its imports are not counted
    "app/src/components/shell.test.tsx": (
        "import { load } from '@/lib/load';\n"
        "import { Shell } from '@/components/shell';\n"
    ),
    # 2 lines, the last one without a newline; double quotes are imports too
    "app/src/hooks/use-data.ts": (
        'import { load } from "@/lib/load";\n'
        "export const useData = load;"
    ),
    # 4 lines; test-utils and assets are not layers, and lib importing lib is no arrow of the picture
    "app/src/lib/load.ts": (
        "import { fake } from '@/test-utils/fake';\n"
        "import icon from '@/assets/icon.svg';\n"
        "import { parse } from '@/lib/parse';\n"
        "export const load = fake;\n"
    ),
    "app/src/constants/colors.ts": "export const Colors = 1;\n",  # 1 line
    "app/src/types/quote.ts": "export type Quote = string;\n",  # 1 line
    # 2 lines (the second is blank); a helper
    "app/src/test-utils/fake.ts": "export const fake = 1;\n\n",
    # not TypeScript
    "app/src/global.css": ":root {}\n",
}


class MeasureAppSourceTests(RepoTestCase):
    def setUp(self):
        super().setUp()
        for path, text in FIXTURE.items():
            self.write(path, text)
        self.measurement = tn.measure_app_source(self.root)
        self.facts = self.measurement.facts

    def test_counts_source_files_and_lines_but_not_tests_helpers_or_css(self):
        self.assertEqual(
            pick(self.facts, "source.files", "source.lines"),
            {"source.files": 6, "source.lines": 16},
        )

    def test_a_last_line_without_a_newline_still_counts(self):
        self.assertEqual(pick(self.facts, "lines:app/src/hooks/use-data.ts"), {"lines:app/src/hooks/use-data.ts": 2})

    def test_counts_tests_and_helpers_together(self):
        self.assertEqual(
            pick(self.facts, "tests.files", "tests_and_helpers.files", "tests_and_helpers.lines"),
            {"tests.files": 1, "tests_and_helpers.files": 2, "tests_and_helpers.lines": 4},
        )

    def test_counts_source_files_per_layer(self):
        self.assertEqual(
            pick(
                self.facts,
                "layer.files:app",
                "layer.files:components",
                "layer.files:hooks",
                "layer.files:lib",
                "layer.files:constants_and_types",
            ),
            {
                "layer.files:app": 1,
                "layer.files:components": 1,
                "layer.files:hooks": 1,
                "layer.files:lib": 1,
                "layer.files:constants_and_types": 2,
            },
        )

    def test_counts_import_statements_between_layers(self):
        self.assertEqual(
            pick(
                self.facts,
                "imports:app>components",
                "imports:app>lib",
                "imports:app>hooks",
                "imports:components>hooks",
                "imports:components>constants",
                "imports:hooks>lib",
            ),
            {
                "imports:app>components": 1,
                "imports:app>lib": 1,
                "imports:app>hooks": 0,
                "imports:components>hooks": 1,  # one statement over three lines
                "imports:components>constants": 1,
                "imports:hooks>lib": 1,  # written with double quotes
            },
        )

    def test_imports_in_test_files_are_not_counted(self):
        # shell.test.tsx imports lib/load, but only production code is counted.
        self.assertEqual(pick(self.facts, "imports:components>lib"), {"imports:components>lib": 0})

    def test_test_utils_and_assets_are_not_layers_and_a_layer_may_import_itself(self):
        # lib/load.ts imports from test-utils, from assets and from lib itself, and still
        # imports nothing from another layer.
        self.assertEqual(
            pick(self.facts, "imports:lib>others", "imports:constants_and_types>others"),
            {"imports:lib>others": 0, "imports:constants_and_types>others": 0},
        )

    def test_imports_from_another_layer_add_up_in_others(self):
        self.write("app/src/lib/load.ts", "import { Colors } from '@/constants/colors';\nimport { Q } from '@/types/quote';\n")
        self.write("app/src/constants/colors.ts", "import { Q } from '@/types/quote';\n")
        self.write("app/src/types/quote.ts", "import { Colors } from '@/constants/colors';\n")
        facts = tn.measure_app_source(self.root).facts
        self.assertEqual(
            pick(facts, "imports:lib>others", "imports:constants_and_types>others"),
            {"imports:lib>others": 2, "imports:constants_and_types>others": 2},  # one from each leaf
        )

    def test_a_source_file_outside_the_six_layers_is_a_problem(self):
        self.write("app/src/stray.ts", "export {};\n")
        problems = tn.measure_app_source(self.root).problems
        self.assertEqual(len(problems), 1)
        self.assertIn("app/src/stray.ts", problems[0])

    def test_files_git_does_not_track_yet_are_mentioned(self):
        # Nothing in the fixture was added, so every file is untracked.
        self.assertTrue(self.measurement.notes)
        self.git("add", "-A")
        self.assertEqual(tn.measure_app_source(self.root).notes, [])


README_TEXT = (
    "# Start\n\n"
    "These seven words are not counted here.\n\n"
    "```mermaid\n"
    "flowchart LR\n"
    "  a --> b\n"
    "```\n"
)
ONE_TEXT = (
    "# One\n"  # 2 words: the Markdown mark is a word
    "\n"
    "Three plain words.\n"  # 3
    "\n"
    "```mermaid\n"
    "flowchart LR\n"
    "  a --> b\n"
    "```\n"
    "\n"
    "```go\n"
    "func words() {}\n"
    "```\n"
    "\n"
    "Another mermaid below.\n"  # 3
    "\n"
    "```mermaid\n"
    "flowchart LR\n"
    "  c --> d\n"
    "```\n"
)
TWO_TEXT = "# Two\n\nOne more line here.\n"  # 2 + 4 words


class MeasureDocsTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.docs = Path(self._tmp.name)
        (self.docs / "README.md").write_text(README_TEXT, encoding="utf-8")
        (self.docs / "01-one.md").write_text(ONE_TEXT, encoding="utf-8")
        (self.docs / "02-two.md").write_text(TWO_TEXT, encoding="utf-8")
        self.facts = tn.measure_docs(self.docs).facts

    def tearDown(self):
        self._tmp.cleanup()

    def test_counts_the_chapters_but_not_the_readme(self):
        self.assertEqual(pick(self.facts, "chapters"), {"chapters": 2})

    def test_counts_mermaid_blocks_in_every_file_the_readme_included(self):
        # one in the README, two in chapter one; the go block is not a diagram
        self.assertEqual(pick(self.facts, "diagrams"), {"diagrams": 3})

    def test_counts_the_words_outside_code_blocks_in_the_chapters_only(self):
        # (2 + 3 + 3) in chapter one, (2 + 4) in chapter two; nothing from the README or from code
        self.assertEqual(pick(self.facts, "words"), {"words": 14})


class SummariseJestTests(JestTestCase):
    def summarise(self, data: dict) -> tn.Measurement:
        return tn.summarise_jest(data, self.root)

    def test_counts_suites_and_tests(self):
        data = self.jest({"src/lib/a.test.ts": 3, "src/hooks/b.test.ts": 2})
        facts = self.summarise(data).facts
        self.assertEqual(pick(facts, "jest.suites", "jest.tests"), {"jest.suites": 2, "jest.tests": 5})

    def test_counts_files_and_tests_per_area(self):
        data = self.jest(
            {
                "src/components/a.test.tsx": 4,
                "src/components/b.test.tsx": 1,
                "src/hooks/c.test.ts": 2,
                "src/lib/d.test.ts": 3,
                "src/lib/notes/e.test.ts": 6,
            }
        )
        facts = self.summarise(data).facts
        self.assertEqual(
            pick(
                facts,
                "jest.area.files:components",
                "jest.area.tests:components",
                "jest.area.files:hooks",
                "jest.area.tests:hooks",
                "jest.area.files:lib",
                "jest.area.tests:lib",
                "jest.area.files:lib/notes",
                "jest.area.tests:lib/notes",
            ),
            {
                "jest.area.files:components": 2,
                "jest.area.tests:components": 5,
                "jest.area.files:hooks": 1,
                "jest.area.tests:hooks": 2,
                "jest.area.files:lib": 1,  # lib/notes/ has its own row and is not counted again here
                "jest.area.tests:lib": 3,
                "jest.area.files:lib/notes": 1,
                "jest.area.tests:lib/notes": 6,
            },
        )

    def test_counts_the_tests_of_each_file_by_its_path_in_app(self):
        data = self.jest({"src/lib/d.test.ts": 3, "src/lib/notes/e.test.ts": 6})
        facts = self.summarise(data).facts
        self.assertEqual(
            pick(facts, "jest.file.tests:src/lib/d.test.ts", "jest.file.tests:src/lib/notes/e.test.ts"),
            {"jest.file.tests:src/lib/d.test.ts": 3, "jest.file.tests:src/lib/notes/e.test.ts": 6},
        )

    def test_counts_snapshots(self):
        data = self.jest({"src/lib/a.test.ts": 1}, snapshots=2)
        self.assertEqual(pick(self.summarise(data).facts, "jest.snapshots"), {"jest.snapshots": 2})

    def test_run_time_is_from_the_start_to_the_last_suite_to_finish(self):
        data = self.jest(
            {"src/lib/a.test.ts": 1, "src/lib/b.test.ts": 1},
            finish={"src/lib/a.test.ts": 3000, "src/lib/b.test.ts": 7500},
        )
        self.assertEqual(pick(self.summarise(data).facts, "jest.seconds"), {"jest.seconds": 7.5})

    def test_a_clean_run_has_no_problems(self):
        data = self.jest({"src/lib/a.test.ts": 2, "src/components/b.test.tsx": 1})
        self.write("app/src/lib/a.ts", "export {};\n")  # source and helper files are not test files
        self.write("app/src/test-utils/helper.ts", "export {};\n")
        self.assertEqual(self.summarise(data).problems, [])

    def test_a_test_that_did_not_pass_is_a_problem(self):
        data = self.jest({"src/lib/a.test.ts": 2})
        data["testResults"][0]["assertionResults"][1]["status"] = "failed"
        self.assertEqual(len(self.summarise(data).problems), 1)

    def test_a_skipped_test_is_a_problem_too(self):
        # The chapters say "N passed, N total", which a skipped test would make untrue.
        data = self.jest({"src/lib/a.test.ts": 2})
        data["testResults"][0]["assertionResults"][0]["status"] = "pending"
        self.assertEqual(len(self.summarise(data).problems), 1)

    def test_a_suite_that_could_not_run_is_a_problem(self):
        data = self.jest({"src/lib/a.test.ts": 0})
        data["testResults"][0]["status"] = "failed"
        self.assertEqual(len(self.summarise(data).problems), 1)

    def test_a_test_outside_the_four_areas_is_a_problem(self):
        data = self.jest({"src/app/route.test.tsx": 1})
        problems = self.summarise(data).problems
        self.assertEqual(len(problems), 1)
        self.assertIn("src/app/route.test.tsx", problems[0])

    def test_a_test_file_jest_did_not_run_is_a_problem(self):
        data = self.jest({"src/lib/a.test.ts": 1})
        self.write("app/src/lib/b.test.ts", "// never run\n")
        problems = self.summarise(data).problems
        self.assertEqual(len(problems), 1)
        self.assertIn("app/src/lib/b.test.ts", problems[0])

    def test_a_test_file_git_does_not_list_is_a_problem(self):
        data = self.jest({"src/lib/a.test.ts": 1, "src/lib/hidden.test.ts": 1})
        self.write(".gitignore", "hidden.test.ts\n")
        problems = self.summarise(data).problems
        self.assertEqual(len(problems), 1)
        self.assertIn("hidden.test.ts", problems[0])

    def test_results_from_another_checkout_are_a_problem(self):
        data = self.jest({"src/lib/a.test.ts": 1})
        data["testResults"][0]["name"] = "/somewhere/else/app/src/lib/a.test.ts"
        problems = self.summarise(data).problems
        self.assertTrue(any("/somewhere/else" in problem for problem in problems))


# A stand-in for the jest binary: it writes the results file it is asked for and exits, so the
# runner can be tested without Node.
FAKE_JEST = """\
import json, os, sys
args = sys.argv[1:]
value = lambda name: next((a.split("=", 1)[1] for a in args if a.startswith(name + "=")), None)
if "--fake-no-output" in args:
    print("jest: could not start", file=sys.stderr)
elif "--fake-garbage" in args:
    open(value("--outputFile"), "w").write("this is not json")
else:
    results = value("--fake-result")
    data = json.load(open(results)) if results else {"testResults": []}
    data.update(argv=args, cwd=os.getcwd(), ci=os.environ.get("CI"))
    json.dump(data, open(value("--outputFile"), "w"))
sys.exit(int(value("--fake-exit") or 0))
"""


class RunJestTests(RepoTestCase):
    def setUp(self):
        super().setUp()
        self.app = self.root / "app"
        self.app.mkdir()
        self.fake = self.root / "fake_jest.py"
        self.fake.write_text(FAKE_JEST, encoding="utf-8")

    def run_fake(self, *flags: str) -> dict:
        return tn.run_jest(self.app, command=[sys.executable, str(self.fake), *flags])

    def test_runs_jest_inside_app_on_a_cold_cache_without_watchman(self):
        data = self.run_fake()
        self.assertIn("--no-cache", data["argv"])
        self.assertIn("--no-watchman", data["argv"])
        self.assertEqual(Path(data["cwd"]).resolve(), self.app)
        self.assertEqual(data["ci"], "1")

    def test_tests_that_fail_still_return_their_results(self):
        # jest exits with 1 when a test fails, but it still writes the results.
        self.assertIn("testResults", self.run_fake("--fake-exit=1"))

    def test_jest_that_writes_no_results_is_an_error_that_shows_its_output(self):
        with self.assertRaises(tn.ToolError) as caught:
            self.run_fake("--fake-no-output", "--fake-exit=1")
        self.assertIn("could not start", str(caught.exception))

    def test_results_that_are_cut_short_are_an_error_not_a_crash(self):
        with self.assertRaises(tn.ToolError) as caught:
            self.run_fake("--fake-garbage")
        self.assertIn("cannot read the jest results", str(caught.exception))

    def test_a_jest_that_cannot_start_is_an_error_not_a_crash(self):
        with self.assertRaises(tn.ToolError) as caught:
            tn.run_jest(self.app, command=["/no/such/jest"])
        self.assertIn("could not start jest", str(caught.exception))

    def test_without_node_modules_the_error_says_to_install_them(self):
        with self.assertRaises(tn.ToolError) as caught:
            tn.run_jest(self.app)
        self.assertIn("npm ci", str(caught.exception))


class CheckQuoteTests(unittest.TestCase):
    QUOTE = tn.Quote("source.files", "00-big-picture.md", r"\| Code \| ([\d,]+) \|")

    def check(self, text: str, measured: int = 4458) -> tn.Finding:
        return tn.check_quote(self.QUOTE, text, {"source.files": measured})

    def test_a_number_that_equals_the_measurement_matches(self):
        finding = self.check("intro\n| Code | 4458 |\n")
        self.assertEqual((finding.status, finding.line, finding.written), (tn.MATCH, 2, 4458))

    def test_a_different_number_differs_and_keeps_both(self):
        finding = self.check("| Code | 4,000 |\n")
        self.assertEqual((finding.status, finding.written, finding.measured), (tn.DIFFERS, 4000, 4458))

    def test_thousands_separators_are_read(self):
        self.assertEqual(self.check("| Code | 4,458 |\n").status, tn.MATCH)

    def test_a_sentence_that_was_reworded_is_not_found(self):
        self.assertEqual(self.check("| Source | 4,458 |\n").status, tn.NOT_FOUND)

    def test_a_pattern_that_matches_twice_is_ambiguous(self):
        # Guessing which one to edit could rewrite the wrong number.
        self.assertEqual(self.check("| Code | 4,458 |\n| Code | 4,458 |\n").status, tn.AMBIGUOUS)

    def test_a_report_only_quote_is_shown_but_never_compared(self):
        quote = tn.Quote("jest.seconds", "20.md", r"about (\d+) seconds", report_only=True)
        finding = tn.check_quote(quote, "runs in about 22 seconds\n", {"jest.seconds": 68.1})
        self.assertEqual((finding.status, finding.line, finding.written, finding.measured), (tn.INFO, 1, 22, 68.1))

    def test_a_fact_nothing_measured_is_not_found(self):
        # For example a quote about one test file, after that file was renamed.
        finding = tn.check_quote(self.QUOTE, "| Code | 4,458 |\n", {})
        self.assertEqual(finding.status, tn.NOT_FOUND)
        self.assertIn("source.files", finding.detail)


class ImportRowTests(unittest.TestCase):
    def numbers_found(self, row: str, quotes: tuple[tn.Quote, ...]) -> dict:
        return {q.fact: tn.check_quote(q, row, {q.fact: 0}).written for q in quotes}

    def test_each_quote_reads_its_own_number_of_the_cell(self):
        label = "`app/` → `hooks/`, `lib/`, `types/`"
        quotes = tn.import_row(label, "app", ("hooks", "lib", "types"))
        row = f"| {label} | 6 + 12 + 1 | A route may call a hook |\n"
        self.assertEqual(
            self.numbers_found(row, quotes),
            {"imports:app>hooks": 6, "imports:app>lib": 12, "imports:app>types": 1},
        )

    def test_a_single_bold_number_is_read(self):
        label = "`lib/` → anything in this app"
        quotes = tn.import_row(label, "lib", ("others",))
        row = f"| {label} | **0** | The bottom layer imports **nothing** |\n"
        self.assertEqual(self.numbers_found(row, quotes), {"imports:lib>others": 0})

    def test_a_number_with_a_thousands_separator_is_read(self):
        # The chapters write 4,458; a count of imports could one day reach four digits as well.
        label = "`app/` → `hooks/`, `lib/`"
        quotes = tn.import_row(label, "app", ("hooks", "lib"))
        row = f"| {label} | 1,200 + 5,000 | note |\n"
        self.assertEqual(self.numbers_found(row, quotes), {"imports:app>hooks": 1200, "imports:app>lib": 5000})

    def test_a_row_with_another_label_is_not_read(self):
        quotes = tn.import_row("`app/` → `components/`", "app", ("components",))
        row = "| `hooks/` → `components/` | 10 | something else |\n"
        self.assertEqual(tn.check_quote(quotes[0], row, {"imports:app>components": 10}).status, tn.NOT_FOUND)


class RoundedQuoteTests(unittest.TestCase):
    QUOTE = tn.Quote("words", "README.md", r"about ([\d,]+) words", rounded_to=1000)

    def check(self, written: str, measured: int) -> tn.Finding:
        return tn.check_quote(self.QUOTE, f"about {written} words\n", {"words": measured})

    def test_a_number_rounded_the_way_the_chapter_rounds_matches(self):
        self.assertEqual(self.check("73,000", 72733).status, tn.MATCH)

    def test_a_different_number_differs_and_names_the_rounded_one(self):
        finding = self.check("72,000", 72733)
        self.assertEqual(
            (finding.status, finding.written, finding.measured, finding.expected),
            (tn.DIFFERS, 72000, 72733, 73000),
        )

    def test_half_a_thousand_rounds_up(self):
        # Python's round() sends 68,500 and 69,500 to the even thousand, down and up.
        for measured, expected in ((68499, 68000), (68500, 69000), (69500, 70000)):
            with self.subTest(measured):
                self.assertEqual(self.check("1", measured).expected, expected)


class KnownDifferenceTests(unittest.TestCase):
    QUOTE = tn.Quote(
        "words",
        "README.md",
        r"about ([\d,]+) words",
        rounded_to=1000,
        known_difference=tn.KnownDifference(67000, "the method has never counted this"),
    )

    def check(self, written: str) -> tn.Finding:
        return tn.check_quote(self.QUOTE, f"about {written} words\n", {"words": 72733})

    def test_the_number_it_was_granted_for_is_known_and_not_stale(self):
        finding = self.check("67,000")
        self.assertEqual(finding.status, tn.KNOWN)
        self.assertIn("never counted", finding.detail)

    def test_any_other_wrong_number_is_stale_again(self):
        # Otherwise the exemption would hide the next mistake in the same sentence.
        self.assertEqual(self.check("70,000").status, tn.DIFFERS)

    def test_the_measured_number_matches(self):
        self.assertEqual(self.check("73,000").status, tn.MATCH)


class RenderTests(unittest.TestCase):
    def test_a_changed_line_shows_the_number_that_was_written_not_the_measurement(self):
        quote = tn.Quote("words", "README.md", r"about (\d+) words", rounded_to=1000)
        finding = tn.Finding(quote, tn.DIFFERS, line=6, written=60000, measured=72733, expected=73000)

        lines = tn.render(tn.Report([], [], [], fixed=[finding]))

        changed = [line for line in lines if "README.md:6" in line]
        self.assertEqual(len(changed), 1)
        self.assertIn("60,000 -> 73,000", changed[0])  # the chapter now says "about 73,000", whatever the files hold


class AreaRowTests(unittest.TestCase):
    def test_the_two_quotes_read_the_files_column_and_the_tests_column(self):
        files, tests = tn.area_row(r"`lib/` \([^)]*\)", "lib")
        row = "| `lib/` (format, config, history merge) | 11 | 1,048 |\n"
        self.assertEqual(
            (tn.check_quote(files, row, {files.fact: 0}).written, tn.check_quote(tests, row, {tests.fact: 0}).written),
            (11, 1048),
        )
        self.assertEqual((files.fact, tests.fact), ("jest.area.files:lib", "jest.area.tests:lib"))

    def test_another_area_is_not_read(self):
        files, _ = tn.area_row(r"`lib/` \([^)]*\)", "lib")
        row = "| `hooks/` | 9 | 80 |\n"
        self.assertEqual(tn.check_quote(files, row, {files.fact: 0}).status, tn.NOT_FOUND)


class CheckQuotesTests(unittest.TestCase):
    def test_a_chapter_that_does_not_exist_is_not_found(self):
        with tempfile.TemporaryDirectory() as folder:
            quote = tn.Quote("source.files", "gone.md", r"(\d+) files")
            findings = tn.check_quotes(Path(folder), (quote,), {"source.files": 3})
        self.assertEqual([f.status for f in findings], [tn.NOT_FOUND])


class WriteFixesTests(unittest.TestCase):
    QUOTES = (
        tn.Quote("source.files", "big.md", r"\| Code \| ([\d,]+) \|"),
        tn.Quote("source.lines", "big.md", r"\| Code \| [\d,]+ \| ([\d,]+) \|"),
    )
    FACTS = {"source.files": 75, "source.lines": 4458}

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.docs = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def chapter(self, text: str) -> Path:
        path = self.docs / "big.md"
        path.write_text(text, encoding="utf-8")
        return path

    def fix(self, text: str) -> tuple[str, list[tn.Finding]]:
        return self.fix_with(self.QUOTES, text, self.FACTS)

    def fix_with(self, quotes: tuple[tn.Quote, ...], text: str, facts: dict) -> tuple[str, list[tn.Finding]]:
        path = self.chapter(text)
        fixed = tn.write_fixes(self.docs, quotes, {**self.FACTS, **facts})
        return path.read_text(encoding="utf-8"), fixed

    def test_a_stale_number_is_replaced_and_the_rest_of_the_line_is_kept(self):
        text, fixed = self.fix("intro\n| Code | 70 | 4,458 | trailing words |\n")
        self.assertEqual(text, "intro\n| Code | 75 | 4,458 | trailing words |\n")
        self.assertEqual(len(fixed), 1)

    def test_a_number_of_a_thousand_or_more_is_written_with_its_separator(self):
        text, _ = self.fix("| Code | 75 | 999 |\n")
        self.assertEqual(text, "| Code | 75 | 4,458 |\n")

    def test_two_stale_numbers_on_one_line_are_both_replaced(self):
        # Each new number is longer than the old one, so the second must be found where it moved to.
        text, fixed = self.fix("| Code | 7 | 100 |\n")
        self.assertEqual(text, "| Code | 75 | 4,458 |\n")
        self.assertEqual(len(fixed), 2)

    def test_numbers_that_match_leave_the_file_unwritten(self):
        path = self.chapter("| Code | 75 | 4,458 |\n")
        os.utime(path, (1_000_000_000, 1_000_000_000))  # an old modification time
        self.assertEqual(tn.write_fixes(self.docs, self.QUOTES, self.FACTS), [])
        self.assertEqual(path.stat().st_mtime, 1_000_000_000)  # not even rewritten

    def test_line_endings_are_left_exactly_as_they_are(self):
        # "Only the number changes" has to hold for every byte: a text-mode rewrite would turn these CRLFs into LFs.
        path = self.docs / "big.md"
        path.write_bytes(b"intro\r\n| Code | 70 | 4,458 |\r\n")
        tn.write_fixes(self.docs, self.QUOTES, self.FACTS)
        self.assertEqual(path.read_bytes(), b"intro\r\n| Code | 75 | 4,458 |\r\n")

    def test_a_quote_that_cannot_be_located_is_skipped_and_the_others_are_fixed(self):
        text, fixed = self.fix("| Code | 70 | gone |\n")
        self.assertEqual(text, "| Code | 75 | gone |\n")
        self.assertEqual([f.quote.fact for f in fixed], ["source.files"])

    def test_a_known_difference_is_left_alone_and_the_rest_of_the_chapter_is_fixed(self):
        words = tn.Quote(
            "words", "big.md", r"about ([\d,]+) words", rounded_to=1000, known_difference=tn.KnownDifference(67000, "kept")
        )
        text, fixed = self.fix_with(self.QUOTES + (words,), "| Code | 70 | 4,458 | about 67,000 words\n", {"words": 72733})
        self.assertEqual(text, "| Code | 75 | 4,458 | about 67,000 words\n")
        self.assertEqual([f.quote.fact for f in fixed], ["source.files"])

    def test_a_rounded_number_is_written_the_way_the_chapter_rounds(self):
        words = tn.Quote("words", "big.md", r"about ([\d,]+) words", rounded_to=1000)
        text, _ = self.fix_with((words,), "about 60,000 words\n", {"words": 72733})
        self.assertEqual(text, "about 73,000 words\n")

    def test_a_report_only_number_is_never_rewritten(self):
        quote = tn.Quote("jest.seconds", "big.md", r"about (\d+) seconds", report_only=True)
        path = self.chapter("runs in about 22 seconds\n")
        self.assertEqual(tn.write_fixes(self.docs, (quote,), {"jest.seconds": 68.1}), [])
        self.assertEqual(path.read_text(encoding="utf-8"), "runs in about 22 seconds\n")

    def test_a_chapter_that_does_not_exist_is_skipped(self):
        quote = tn.Quote("source.files", "gone.md", r"(\d+) files")
        self.assertEqual(tn.write_fixes(self.docs, (quote,), self.FACTS), [])

    def test_an_ambiguous_quote_is_not_guessed_at(self):
        before = "| Code | 70 | 1 |\n| Code | 70 | 1 |\n"
        text, fixed = self.fix(before)
        self.assertEqual((text, fixed), (before, []))


class MainTests(RepoTestCase):
    QUOTES = (
        tn.Quote("source.files", "00-big-picture.md", r"Files: (\d+) of source"),
        tn.Quote("source.lines", "00-big-picture.md", r"Lines: ([\d,]+) in all"),
    )

    def setUp(self):
        super().setUp()
        self.write("app/src/lib/a.ts", "export const a = 1;\nexport const b = 2;\n")  # 2 lines
        self.write("app/src/lib/c.ts", "export const c = 3;\n")  # 1 line
        self.git("add", "-A")

    def chapter(self, text: str) -> None:
        self.write("docs/tutorial/00-big-picture.md", text)

    def run_main(self, *flags: str) -> tuple[int, str]:
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            status = tn.main(["--root", str(self.root), *flags], quotes=self.QUOTES)
        return status, output.getvalue()

    def read_chapter(self) -> str:
        return (self.root / "docs/tutorial/00-big-picture.md").read_text(encoding="utf-8")

    def test_exits_0_when_every_number_matches(self):
        self.chapter("Files: 2 of source\nLines: 3 in all\n")
        self.assertEqual(self.run_main()[0], 0)

    def test_the_report_names_the_chapter_and_line_of_every_quote(self):
        self.chapter("Files: 2 of source\nLines: 3 in all\n")
        _, output = self.run_main()
        self.assertIn("00-big-picture.md:1", output)
        self.assertIn("00-big-picture.md:2", output)

    def test_exits_1_and_says_which_number_is_stale(self):
        self.chapter("Files: 2 of source\nLines: 99 in all\n")
        status, output = self.run_main()
        self.assertEqual(status, 1)
        stale = [line for line in output.splitlines() if "00-big-picture.md:2" in line]
        self.assertEqual(len(stale), 1)
        self.assertRegex(stale[0], r"\b99\b")  # what the chapter says
        self.assertRegex(stale[0], r"\b3\b")  # what the files hold

    def test_a_new_file_that_is_not_staged_is_counted(self):
        # An easy mistake: add a file, run the tool, forget `git add`. A count of tracked files
        # alone would still say 2 files and 3 lines here.
        self.write("app/src/lib/d.ts", "export const d = 4;\n")
        self.chapter("Files: 3 of source\nLines: 4 in all\n")
        self.assertEqual(self.run_main()[0], 0)

    def test_exits_1_when_the_measurement_has_a_problem(self):
        self.write("app/src/stray.ts", "export {};\n")  # in none of the six layers
        self.chapter("Files: 3 of source\nLines: 4 in all\n")  # right, but the picture is incomplete
        status, output = self.run_main()
        self.assertEqual(status, 1)
        self.assertIn("app/src/stray.ts", output)

    def test_a_plain_report_never_changes_a_chapter(self):
        stale = "Files: 2 of source\nLines: 99 in all\n"
        self.chapter(stale)
        self.assertEqual(self.run_main()[0], 1)
        self.assertEqual(self.read_chapter(), stale)

    def test_write_fixes_the_stale_number_and_exits_0(self):
        self.chapter("Files: 2 of source\nLines: 99 in all\n")
        status, _ = self.run_main("--write")
        self.assertEqual(status, 0)
        self.assertEqual(self.read_chapter(), "Files: 2 of source\nLines: 3 in all\n")

    def test_write_lists_each_change_with_the_old_and_the_new_number(self):
        self.chapter("Files: 2 of source\nLines: 99 in all\n")
        _, output = self.run_main("--write")
        changed = [line for line in output.splitlines() if "99" in line]  # the old number, once
        self.assertEqual(len(changed), 1)
        self.assertIn("00-big-picture.md:2", changed[0])
        self.assertRegex(changed[0], r"\b3\b")  # and the new one beside it
        self.assertNotIn(tn.DIFFERS, output)  # while the report that follows finds nothing stale

    def test_write_reminds_you_to_stage_the_chapters_only_when_it_changed_one(self):
        self.chapter("Files: 2 of source\nLines: 99 in all\n")
        _, changed = self.run_main("--write")
        self.assertIn("git add", changed)
        _, unchanged = self.run_main("--write")
        self.assertNotIn("git add", unchanged)

    def test_write_changes_nothing_while_the_measurement_has_a_problem(self):
        self.write("app/src/stray.ts", "export {};\n")  # in none of the six layers
        stale = "Files: 3 of source\nLines: 99 in all\n"
        self.chapter(stale)
        status, _ = self.run_main("--write")
        self.assertEqual(status, 1)
        self.assertEqual(self.read_chapter(), stale)

    def test_write_still_exits_1_when_a_quoted_sentence_is_gone(self):
        self.chapter("Files: 9 of source\nThe lines were reworded.\n")
        status, _ = self.run_main("--write")
        self.assertEqual(status, 1)
        self.assertEqual(self.read_chapter(), "Files: 2 of source\nThe lines were reworded.\n")

    def test_a_folder_that_is_not_a_git_checkout_is_an_error_not_an_empty_report(self):
        # Without a repository there are no files to list. That must not look like "nothing to count".
        with tempfile.TemporaryDirectory() as folder:
            errors = io.StringIO()
            with contextlib.redirect_stderr(errors), contextlib.redirect_stdout(io.StringIO()):
                status = tn.main(["--root", folder], quotes=())
        self.assertEqual(status, 2)
        self.assertIn("git", errors.getvalue())

    def test_exits_1_when_a_quoted_sentence_is_gone(self):
        self.chapter("Files: 2 of source\nThe lines were reworded.\n")
        status, output = self.run_main()
        self.assertEqual(status, 1)
        self.assertIn(tn.NOT_FOUND, output)


class MainJestTests(JestTestCase):
    QUOTES = (
        tn.Quote("jest.tests", "20-testing-the-app.md", r"(\d+) tests in"),
        tn.Quote("jest.seconds", "20-testing-the-app.md", r"about (\d+) seconds", report_only=True),
    )

    def setUp(self):
        super().setUp()
        self.results = self.root / "jest.json"
        self.data = self.jest({"src/lib/a.test.ts": 3, "src/hooks/b.test.ts": 2}, finish={"src/lib/a.test.ts": 3400})  # 5 tests, 3.4 s

    def chapter(self, text: str) -> None:
        self.write("docs/tutorial/20-testing-the-app.md", text)

    def read_chapter(self) -> str:
        return (self.root / "docs/tutorial/20-testing-the-app.md").read_text(encoding="utf-8")

    def run_main(self, *flags: str, jest_command: list[str] | None = None) -> tuple[int, str]:
        self.results.write_text(json.dumps(self.data), encoding="utf-8")
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            status = tn.main(["--root", str(self.root), *flags], quotes=self.QUOTES, jest_command=jest_command)
        return status, output.getvalue()

    def test_reads_the_results_of_a_jest_run_from_a_file(self):
        self.chapter("5 tests in 2 files that run in about 2 seconds\n")
        self.assertEqual(self.run_main("--jest-json", str(self.results))[0], 0)

    def test_a_stale_test_count_fails_and_write_fixes_it(self):
        self.chapter("9 tests in 2 files that run in about 2 seconds\n")
        self.assertEqual(self.run_main("--jest-json", str(self.results))[0], 1)
        self.assertEqual(self.run_main("--jest-json", str(self.results), "--write")[0], 0)
        self.assertEqual(self.read_chapter(), "5 tests in 2 files that run in about 2 seconds\n")

    def test_the_run_time_is_shown_but_never_fails_the_run_or_changes_the_chapter(self):
        text = "5 tests in 2 files that run in about 22 seconds\n"  # the run took 3.4 s
        self.chapter(text)
        status, output = self.run_main("--jest-json", str(self.results), "--write")
        self.assertEqual(status, 0)
        self.assertEqual(self.read_chapter(), text)
        self.assertIn("3.4", output)

    def test_a_test_that_did_not_pass_stops_the_numbers_from_being_trusted(self):
        self.data["testResults"][0]["assertionResults"][0]["status"] = "failed"
        text = "9 tests in 2 files that run in about 2 seconds\n"
        self.chapter(text)
        status, _ = self.run_main("--jest-json", str(self.results), "--write")
        self.assertEqual(status, 1)
        self.assertEqual(self.read_chapter(), text)  # nothing was written

    def test_a_results_file_that_does_not_exist_is_an_error_not_a_stale_number(self):
        self.chapter("5 tests in 2 files that run in about 2 seconds\n")
        errors = io.StringIO()
        with contextlib.redirect_stderr(errors):
            status, _ = self.run_main("--jest-json", str(self.root / "missing.json"))
        self.assertEqual(status, 2)
        self.assertIn("missing.json", errors.getvalue())

    def test_a_results_file_that_is_not_json_is_an_error(self):
        self.chapter("5 tests in 2 files that run in about 2 seconds\n")
        self.results.write_text("this is not json", encoding="utf-8")
        with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
            status = tn.main(["--root", str(self.root), "--jest-json", str(self.results)], quotes=self.QUOTES)
        self.assertEqual(status, 2)

    def test_the_last_line_counts_every_kind_of_finding(self):
        # Gates and guides read this line, so its shape is a contract.
        quotes = self.QUOTES + (
            tn.Quote("jest.suites", "20-testing-the-app.md", r"in (\d+) files"),  # stale
            tn.Quote("jest.tests", "20-testing-the-app.md", r"reworded (\d+)"),  # gone
        )
        self.chapter("5 tests in 3 files that run in about 22 seconds\n")
        self.results.write_text(json.dumps(self.data), encoding="utf-8")
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            tn.main(["--root", str(self.root), "--jest-json", str(self.results)], quotes=quotes)
        self.assertEqual(
            output.getvalue().splitlines()[-1],
            "4 quoted number(s): 1 match, 1 differ, 0 known difference(s), 1 not compared, 1 not found, 0 problem(s)",
        )

    def test_without_a_results_file_main_runs_jest_itself(self):
        fake = self.root / "fake_jest.py"
        fake.write_text(FAKE_JEST, encoding="utf-8")
        self.results.write_text(json.dumps(self.data), encoding="utf-8")
        self.chapter("5 tests in 2 files that run in about 2 seconds\n")
        command = [sys.executable, str(fake), f"--fake-result={self.results}"]
        with contextlib.redirect_stderr(io.StringIO()) as progress:
            status, _ = self.run_main(jest_command=command)
        self.assertEqual(status, 0)
        self.assertTrue(progress.getvalue())  # it says so on stderr while the slow part runs, not in the report


class MainDocsTests(RepoTestCase):
    QUOTES = (
        tn.Quote("chapters", "README.md", r"<b>(\d+)</b> chapters"),
        tn.Quote("diagrams", "README.md", r"<b>(\d+)</b> diagrams"),
        tn.Quote(
            "words",
            "README.md",
            r"<b>(\d+)</b> words",
            known_difference=tn.KnownDifference(15, "the figure predates the method"),
        ),
    )

    def setUp(self):
        super().setUp()
        self.write("docs/tutorial/01-one.md", ONE_TEXT)
        self.write("docs/tutorial/02-two.md", TWO_TEXT)

    def readme(self, chapters: int = 2, diagrams: int = 3, words: int = 15) -> None:
        self.write(
            "docs/tutorial/README.md",
            f"<b>{chapters}</b> chapters, <b>{diagrams}</b> diagrams, <b>{words}</b> words\n"
            "```mermaid\nflowchart LR\n```\n",
        )

    def run_main(self, *flags: str) -> tuple[int, str]:
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            status = tn.main(["--root", str(self.root), *flags], quotes=self.QUOTES)
        return status, output.getvalue()

    def read_readme(self) -> str:
        return (self.root / "docs/tutorial/README.md").read_text(encoding="utf-8")

    def test_a_known_difference_is_shown_with_its_reason_and_does_not_fail_the_run(self):
        self.readme()  # the chapters hold 14 words, the README says 15
        status, output = self.run_main()
        self.assertEqual(status, 0)
        self.assertIn("predates the method", output)
        last_line = output.splitlines()[-1]
        self.assertIn("0 differ", last_line)
        self.assertIn("1 known difference(s)", last_line)

    def test_the_same_sentence_with_another_wrong_number_fails_the_run(self):
        self.readme(words=16)
        self.assertEqual(self.run_main()[0], 1)

    def test_write_fixes_a_stale_count_and_leaves_the_known_difference_alone(self):
        self.readme(chapters=9, diagrams=9)
        status, _ = self.run_main("--write")
        self.assertEqual(status, 0)
        self.assertIn("<b>2</b> chapters, <b>3</b> diagrams, <b>15</b> words", self.read_readme())


class RealChaptersTests(unittest.TestCase):
    """The registry and the chapters must stay in step: reword a sentence and this fails."""

    def test_every_registered_quote_is_found_exactly_once(self):
        docs = REPO_ROOT / "docs" / "tutorial"
        for quote in tn.QUOTES:
            with self.subTest(f"{quote.file} {quote.fact}"):
                text = (docs / quote.file).read_text(encoding="utf-8")
                finding = tn.check_quote(quote, text, {quote.fact: 0})
                self.assertNotIn(finding.status, (tn.NOT_FOUND, tn.AMBIGUOUS))

    def test_every_registered_quote_reads_a_number_with_thousands_separators(self):
        # The chapters write 4,458, and what the tool writes later has to be read back the same way.
        docs = REPO_ROOT / "docs" / "tutorial"
        for quote in tn.QUOTES:
            with self.subTest(f"{quote.file} {quote.fact}"):
                text = (docs / quote.file).read_text(encoding="utf-8")
                start, end = re.search(quote.pattern, text).span(1)
                rewritten = text[:start] + tn.format_number(1234567) + text[end:]
                self.assertEqual(tn.check_quote(quote, rewritten, {quote.fact: 0}).written, 1234567)

    def test_the_readmes_word_count_is_compared_to_the_nearest_thousand(self):
        quote = next(q for q in tn.QUOTES if q.fact == "words")
        text = (REPO_ROOT / "docs" / "tutorial" / quote.file).read_text(encoding="utf-8")
        start, end = tn.check_quote(quote, text, {"words": 0}).span
        about_73_000 = text[:start] + "73,000" + text[end:]
        self.assertEqual(tn.check_quote(quote, about_73_000, {"words": 72733}).status, tn.MATCH)

    def test_a_run_time_is_never_compared(self):
        # It depends on what else the machine is doing (a busy one took three times as long), so a
        # compared run time would make the gate fail for no reason of the code's.
        compared = [quote for quote in tn.QUOTES if quote.fact == "jest.seconds" and not quote.report_only]
        self.assertEqual(compared, [])

    def test_every_registered_quote_names_a_fact_the_tool_measures(self):
        # A typo in a fact name would otherwise show up as "not found" on the first real run.
        jest_files = {  # one test file per area, and the three whose own counts the chapters quote
            "src/components/a.test.tsx": 1,
            "src/hooks/b.test.ts": 1,
            "src/lib/c.test.ts": 1,
            "src/lib/notes/notes-core.test.ts": 1,
            "src/lib/notes/notes-repository.test.ts": 1,
            "src/lib/notes/notes-file-store.test.ts": 1,
        }
        facts = {
            **tn.measure_app_source(REPO_ROOT).facts,
            **tn.summarise_jest(jest_results(REPO_ROOT, jest_files), REPO_ROOT).facts,
            **tn.measure_docs(REPO_ROOT / "docs" / "tutorial").facts,
        }
        unmeasured = sorted({quote.fact for quote in tn.QUOTES if quote.fact not in facts})
        self.assertEqual(unmeasured, [])


if __name__ == "__main__":
    unittest.main()
