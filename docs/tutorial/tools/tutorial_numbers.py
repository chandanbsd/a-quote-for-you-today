#!/usr/bin/env python3
"""Keeps the numbers in docs/tutorial honest.

The chapters quote numbers that go stale whenever the app or the tutorial changes: files,
lines, tests, imports between layers, diagrams, words. check_tutorial.py cannot see them.
This script measures each one and compares it with what the chapters say.

  python3 docs/tutorial/tools/tutorial_numbers.py

prints one line per quoted number: the chapter and line that quotes it, and whether it
matches. It exits with 1 if a number is stale or a sentence it looks for has gone, and with
2 if it could not measure at all (no jest, results it cannot read, not a git checkout).

  python3 docs/tutorial/tools/tutorial_numbers.py --write

also rewrites each stale number in its chapter (only the number, nothing around it), then
reports again from the files as they are now. Stage the chapters afterwards: git add -A.

How each number is measured. This file is the method, so the method cannot drift from
a guide that describes it:

  source files, lines   every app/src/**/*.ts(x) that is not *.test.* and not under
                        app/src/test-utils/. Lines are counted as an editor numbers
                        them: a last line without a newline still counts.
  tests and helpers     the *.test.* files plus everything under app/src/test-utils/
  files per layer       the first folder under app/src: app, components, hooks, lib,
                        constants, types (chapter 10 draws the last two as one box)
  layer imports         `from '@/<layer>/` in the source files of a layer, one per
                        import statement. test-utils and assets are not layers, and a
                        layer importing from itself is not an arrow of the picture.
  tests                 one run of the app's jest suite on a cold cache (--no-cache), read
                        from `jest --json`: suites, tests and snapshots in all, per area of
                        chapter 20's table (components, hooks, lib, lib/notes) and per file.
                        Every test must pass: the chapters say "N passed, N total".
  run time              shown next to the chapters' "about 22 seconds", never compared and
                        never rewritten: it depends on what else the machine is doing.
  chapters, diagrams    the chapter files (every .md in docs/tutorial except the README) and
                        the ```mermaid blocks of every .md there, the README included
  words                 the whitespace-separated words of the lines outside code blocks, in
                        the chapters only, to the nearest thousand. Markdown marks count as
                        words: that is what reproduced the 68,713 the guide counted on main
                        608bb7f.

A few numbers were written by hand and the method has never reproduced them. Such a quote
carries a KnownDifference: the number it was granted for, and why. It is reported as a known
difference and --write leaves it alone, but only while the chapter still says that number.

Which files count: the ones git tracks plus the ones it has not seen yet and no
.gitignore hides (what `git add -A` would stage). A new file that is not staged is
therefore counted too, and so is a file you are about to commit.

The tests are run for you (about half a minute, longer on a busy machine) and need
app/node_modules, so run `npm ci` in app/ first. To reuse an earlier run instead, pass
--jest-json FILE with the output of
`CI=1 ./node_modules/.bin/jest --no-watchman --no-cache --json --outputFile=FILE`.
"""

from __future__ import annotations

import argparse
import fnmatch
import json
import os
import re
import subprocess
import sys
import tempfile
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath

from check_tutorial import scan

APP_SOURCE = "app/src"
LAYERS = ("app", "components", "hooks", "lib", "constants", "types")
LEAVES = ("constants", "types")  # chapter 10 draws these two as one box that imports nothing
IMPORT = re.compile(r"""from ['"]@/([a-z-]+)/""")
# The areas of chapter 20's table, longest path first: lib/notes/ sits inside lib/ but has its own row.
JEST_AREAS = (
    ("lib/notes", "src/lib/notes/"),
    ("components", "src/components/"),
    ("hooks", "src/hooks/"),
    ("lib", "src/lib/"),
)

# What a quoted number can be compared to.
MATCH = "match"
DIFFERS = "differs"
NOT_FOUND = "not found"
AMBIGUOUS = "ambiguous"
INFO = "not compared"
KNOWN = "known difference"


# A dataclass is a class that is mostly data: Python writes the constructor and the equality
# for it, much like a C# record. frozen=True makes it immutable.
@dataclass(frozen=True)
class KnownDifference:
    """A number a chapter has always written differently from the method's, left alone on purpose."""

    written: int  # the number the decision covers; any other wrong number is stale as usual
    reason: str


@dataclass(frozen=True)
class Quote:
    """One place in a chapter where a measured number is written down."""

    fact: str  # the measured number it quotes, a key of Measurement.facts
    file: str  # the chapter, relative to docs/tutorial
    pattern: str  # a regular expression; group 1 is the number as the chapter writes it
    report_only: bool = False  # show the number next to the measurement, but never compare or rewrite it
    rounded_to: int = 1  # the chapter rounds the measurement to a multiple of this ("about 67,000")
    known_difference: KnownDifference | None = None


@dataclass
class Finding:
    """What comparing one Quote with the measurement found."""

    quote: Quote
    status: str
    line: int = 0  # 1-based line in the chapter; 0 when the quote could not be located
    written: int | None = None  # the number as the chapter writes it
    measured: float | None = None  # the number the files hold
    span: tuple[int, int] = (0, 0)  # where the number sits in the chapter's text: (start, end)
    expected: float | None = None  # what the chapter should say: the measurement, rounded the way the chapter rounds
    detail: str = ""  # why a quote could not be located, or why a difference is known


@dataclass
class Measurement:
    # default_factory gives every Measurement its own dict: a plain `= {}` would be one dict shared by all.
    facts: dict[str, float] = field(default_factory=dict)
    problems: list[str] = field(default_factory=list)  # the numbers cannot be trusted until fixed
    notes: list[str] = field(default_factory=list)  # worth knowing, nothing to fix

    def update(self, other: Measurement) -> None:
        self.facts.update(other.facts)
        self.problems += other.problems
        self.notes += other.notes


class ToolError(Exception):
    """The tool could not do its job (as opposed to finding a stale number)."""


@dataclass
class Report:
    findings: list[Finding]
    problems: list[str]
    notes: list[str]
    fixed: list[Finding] = field(default_factory=list)  # the stale numbers --write replaced


def run_git(root: Path, *args: str) -> str:
    """What `git <args>` prints inside `root`."""
    # *args takes any number of strings (C#: params string[]); in the list, * spreads them out again.
    result = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    if result.returncode != 0:
        raise ToolError(f"git {' '.join(args)} failed in {root}: {result.stderr.strip()}")
    return result.stdout


def list_files(root: Path, *flags: str) -> list[str]:
    """The paths `git ls-files <flags>` lists under app/src.

    -z ends each path with a NUL instead of a newline and stops git from quoting a name that has
    non-ASCII letters or odd characters. A quoted path matches nothing on disk, so without it such a
    file would be skipped without a word.
    """
    printed = run_git(root, "ls-files", "-z", *flags, "--", APP_SOURCE)
    return [path for path in printed.split("\0") if path]


def existing_typescript(root: Path, paths: list[str]) -> list[str]:
    """The TypeScript files among `paths` that are really on disk (git still lists a deleted one)."""
    # The expression inside sorted(...) is a generator expression: LINQ's Where and Select in one line.
    return sorted(p for p in paths if p.endswith((".ts", ".tsx")) and (root / p).is_file())


def app_source_files(root: Path) -> tuple[list[str], list[str]]:
    """TypeScript files under app/src as (tracked, untracked), relative to `root`.

    Untracked means git has not seen the file yet and no .gitignore hides it: exactly what
    `git add -A` would stage. Counting only tracked files would miss a new file until it
    is staged, and the number would be wrong without a word.
    """
    tracked = list_files(root, "--cached")
    untracked = list_files(root, "--others", "--exclude-standard")
    return existing_typescript(root, tracked), existing_typescript(root, untracked)


def kind_of(path: str) -> str:
    """"test", "helper" or "source" for a path under app/src."""
    if fnmatch.fnmatch(PurePosixPath(path).name, "*.test.*"):
        return "test"  # checked first: jest runs a test inside test-utils as a suite
    if path.startswith(f"{APP_SOURCE}/test-utils/"):
        return "helper"
    return "source"


def layer_of(path: str) -> str | None:
    """The layer folder a path under app/src sits in, or None for a file outside the six."""
    first_part = PurePosixPath(path).relative_to(APP_SOURCE).parts[0]  # a file name when it sits in app/src itself
    return first_part if first_part in LAYERS else None


def count_files_and_lines(texts: dict[str, str]) -> dict[str, float]:
    """Source, test and helper files and their lines, from the text of every file under app/src."""
    lines = {path: len(text.splitlines()) for path, text in texts.items()}
    sources = [path for path in texts if kind_of(path) == "source"]
    tests = [path for path in texts if kind_of(path) == "test"]
    helpers = [path for path in texts if kind_of(path) == "helper"]

    facts: dict[str, float] = {
        "source.files": len(sources),
        "source.lines": sum(lines[path] for path in sources),
        "tests.files": len(tests),
        "tests_and_helpers.files": len(tests) + len(helpers),
        "tests_and_helpers.lines": sum(lines[path] for path in tests + helpers),
    }
    for path in sources:
        facts[f"lines:{path}"] = lines[path]
    return facts


def count_layer_files(sources: dict[str, str]) -> dict[str, float]:
    """Source files per layer, as chapter 10's picture draws them."""
    # A Counter is a dictionary that answers 0 for a key it has not seen.
    files_in_layer = Counter(layer_of(path) for path in sources)
    facts: dict[str, float] = {
        f"layer.files:{layer}": files_in_layer[layer] for layer in ("app", "components", "hooks", "lib")
    }
    facts["layer.files:constants_and_types"] = sum(files_in_layer[layer] for layer in LEAVES)
    return facts


def count_layer_imports(sources: dict[str, str]) -> dict[str, float]:
    """Import statements from each layer into each other layer, from the text of the source files."""
    imports: Counter[tuple[str, str]] = Counter()  # (from layer, to layer) -> number of statements
    for path, text in sources.items():
        layer = layer_of(path)
        if layer is None:
            continue
        for target in IMPORT.findall(text):
            if target in LAYERS:
                imports[(layer, target)] += 1

    facts: dict[str, float] = {}
    for layer in LAYERS:
        for target in LAYERS:
            if layer != target:
                facts[f"imports:{layer}>{target}"] = imports[(layer, target)]
    facts["imports:lib>others"] = sum(imports[("lib", t)] for t in LAYERS if t != "lib")
    facts["imports:constants_and_types>others"] = sum(
        imports[(leaf, t)] for leaf in LEAVES for t in LAYERS if t != leaf
    )
    return facts


def measure_app_source(root: Path) -> Measurement:
    """Files, lines, files per layer and imports between layers, from the files of app/src."""
    tracked, untracked = app_source_files(root)
    texts = {path: (root / path).read_text(encoding="utf-8") for path in tracked + untracked}
    sources = {path: text for path, text in texts.items() if kind_of(path) == "source"}

    measurement = Measurement(count_files_and_lines(texts))
    measurement.facts.update(count_layer_files(sources))
    measurement.facts.update(count_layer_imports(sources))
    for path in sources:
        if layer_of(path) is None:
            measurement.problems.append(f"{path} is in none of the six layers, so chapter 10's picture has no box for it")
    if untracked:
        measurement.notes.append(
            f"{len(untracked)} file(s) under {APP_SOURCE} are not tracked by git yet and were counted anyway "
            "(git add -A stages them)"
        )
    return measurement


def measure_docs(docs_dir: Path) -> Measurement:
    """Chapters, diagrams and prose words of the tutorial itself."""
    pages = sorted(docs_dir.glob("*.md"))
    diagrams = words = 0
    for page in pages:
        fences, prose, _ = scan(page.read_text(encoding="utf-8"))  # check_tutorial.py's reader of Markdown
        diagrams += sum(1 for fence in fences if fence.info == "mermaid")
        if page.name != "README.md":
            words += sum(len(line.split()) for _, line in prose)
    chapters = [page for page in pages if page.name != "README.md"]
    return Measurement({"chapters": len(chapters), "diagrams": diagrams, "words": words})


def jest_area_of(relative: str) -> str | None:
    """The row of chapter 20's table a test file belongs to; `relative` is its path from app/."""
    # next(iterator, default) is C#'s FirstOrDefault.
    return next((name for name, prefix in JEST_AREAS if relative.startswith(prefix)), None)


def jest_disagrees_with_git(ran: set[str], root: Path) -> list[str]:
    """Problems when jest ran other test files than git lists. Both are paths from the repository root.

    The numbers are only true if jest ran the very files the file counts are made of.
    """
    tracked, untracked = app_source_files(root)
    listed = {path for path in tracked + untracked if kind_of(path) == "test"}
    problems = [f"{path} is a test file, but jest did not run it" for path in sorted(listed - ran)]
    problems += [f"jest ran {path}, which git does not list as a test file" for path in sorted(ran - listed)]
    return problems


def summarise_jest(data: dict, root: Path) -> Measurement:
    """Suites, tests, snapshots and run time from the results `jest --json` wrote, in all, per area and per file.

    jest writes one entry per test file in `testResults`, and one `assertionResults` entry per test.
    """
    app_dir = root / "app"
    measurement = Measurement()
    files_in_area: Counter[str] = Counter()
    tests_in_area: Counter[str] = Counter()
    ran: set[str] = set()  # the test files jest ran, relative to the repository
    suites = tests = suites_not_passed = tests_not_passed = 0

    for suite in data["testResults"]:
        try:
            relative = Path(suite["name"]).relative_to(app_dir).as_posix()
        except ValueError:
            measurement.problems.append(f"jest ran {suite['name']}, which is not in {app_dir}: are these results from another checkout?")
            continue
        count = len(suite["assertionResults"])
        ran.add(f"app/{relative}")
        suites += 1
        tests += count
        measurement.facts[f"jest.file.tests:{relative}"] = count
        if suite["status"] != "passed":
            suites_not_passed += 1
        # sum(1 for ... if ...) counts the matches, like LINQ's Count(predicate).
        tests_not_passed += sum(1 for test in suite["assertionResults"] if test["status"] != "passed")

        area = jest_area_of(relative)
        if area is None:
            measurement.problems.append(f"app/{relative} is in none of chapter 20's four areas, so its table has no row for it")
        else:
            files_in_area[area] += 1
            tests_in_area[area] += count

    measurement.facts["jest.suites"] = suites
    measurement.facts["jest.tests"] = tests
    measurement.facts["jest.snapshots"] = data["snapshot"]["total"]
    last_end = max((suite["endTime"] for suite in data["testResults"]), default=data["startTime"])
    measurement.facts["jest.seconds"] = (last_end - data["startTime"]) / 1000
    for name, _ in JEST_AREAS:
        measurement.facts[f"jest.area.files:{name}"] = files_in_area[name]
        measurement.facts[f"jest.area.tests:{name}"] = tests_in_area[name]

    if suites_not_passed or tests_not_passed:
        measurement.problems.append(
            f"{suites_not_passed} suite(s) and {tests_not_passed} test(s) did not pass, "
            "and the chapters say every test passes: fix them first"
        )
    measurement.problems += jest_disagrees_with_git(ran, root)
    return measurement


def read_jest_results(path: Path) -> dict:
    """The results of an earlier run, from a file `jest --json --outputFile=<path>` wrote."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise ToolError(f"cannot read the jest results in {path}: {error}")


def run_jest(app_dir: Path, command: list[str] | None = None) -> dict:
    """Run the app's tests on a cold cache and return the results `jest --json` wrote.

    `command` stands in for the jest binary (the tests of this tool use a fake one).
    """
    if command is None:
        jest = app_dir / "node_modules" / ".bin" / "jest"
        if not jest.is_file():
            raise ToolError(f"{jest} is missing: run `npm ci` in {app_dir} first")
        command = [str(jest)]

    # `with` is C#'s `using`: the temporary folder is deleted when the block ends.
    with tempfile.TemporaryDirectory() as folder:
        results = Path(folder) / "jest.json"
        # CI=1 stops jest from starting its watch mode. --no-watchman, because Watchman can stall
        # it. --no-cache, so the run time is the cold one the chapters quote. A failing test makes
        # jest exit with 1 but it still writes the results, so the exit code is not checked here.
        try:
            run = subprocess.run(
                [*command, "--no-watchman", "--no-cache", "--json", f"--outputFile={results}"],
                cwd=app_dir,
                env={**os.environ, "CI": "1"},  # a copy of the environment with CI added, like an object spread
                capture_output=True,
                text=True,
            )
        except OSError as error:
            raise ToolError(f"could not start jest: {error}")
        if not results.is_file():
            raise ToolError("jest wrote no results. Its last output:\n" + "\n".join(run.stderr.splitlines()[-15:]))
        return read_jest_results(results)


def round_to(value: float, unit: int) -> int:
    """`value` to the nearest multiple of `unit`, halves upwards (Python's round() would send 68,500 down)."""
    return int((value + unit / 2) // unit * unit)


def check_quote(quote: Quote, text: str, facts: dict[str, float]) -> Finding:
    """Compare the number `quote` finds in a chapter's `text` with the measured fact."""
    matches = list(re.finditer(quote.pattern, text))
    if not matches:
        return Finding(quote, NOT_FOUND, detail="the sentence was reworded or moved")
    if len(matches) > 1:
        return Finding(quote, AMBIGUOUS, detail=f"the pattern matches {len(matches)} times; make it more specific")

    if quote.fact not in facts:
        return Finding(quote, NOT_FOUND, detail=f"nothing was measured as {quote.fact} (a renamed or deleted file?)")

    number = matches[0].group(1)
    written = int(number.replace(",", ""))
    line = text.count("\n", 0, matches[0].start(1)) + 1
    measured = facts[quote.fact]
    expected = measured if quote.rounded_to == 1 else round_to(measured, quote.rounded_to)
    known = quote.known_difference
    detail = ""
    if quote.report_only:
        status = INFO
    elif written == expected:
        status = MATCH
    elif known is not None and written == known.written:
        status, detail = KNOWN, known.reason
    else:
        status = DIFFERS
    return Finding(
        quote, status, line=line, written=written, measured=measured, span=matches[0].span(1), expected=expected, detail=detail
    )


def check_quotes(docs_dir: Path, quotes: tuple[Quote, ...], facts: dict[str, float]) -> list[Finding]:
    """check_quote for every quote, reading each chapter once."""
    texts: dict[str, str | None] = {}
    findings = []
    for quote in quotes:
        if quote.file not in texts:
            path = docs_dir / quote.file
            texts[quote.file] = path.read_text(encoding="utf-8") if path.is_file() else None
        text = texts[quote.file]
        if text is None:
            findings.append(Finding(quote, NOT_FOUND, detail=f"{quote.file} does not exist"))
        else:
            findings.append(check_quote(quote, text, facts))
    return findings


def apply_fixes(text: str, stale: list[Finding]) -> str:
    """`text` with each stale number replaced by the one the chapter should say.

    The numbers are replaced from the bottom up: a new number can be longer or shorter than the
    old one, and that would move every position after it but none before it.
    """
    for finding in sorted(stale, key=lambda f: f.span[0], reverse=True):
        start, end = finding.span
        text = text[:start] + format_number(finding.expected) + text[end:]
    return text


def write_fixes(docs_dir: Path, quotes: tuple[Quote, ...], facts: dict[str, float]) -> list[Finding]:
    """Replace the stale numbers in the chapters and return the findings it fixed.

    A chapter is read, changed and written in one go, so the positions found are the positions
    replaced. A chapter with nothing stale is not written at all. A quote that cannot be located
    (or is ambiguous) is skipped: guessing could rewrite the wrong number.
    """
    fixed: list[Finding] = []
    for file in sorted({quote.file for quote in quotes}):
        path = docs_dir / file
        if not path.is_file():
            continue
        # newline="" keeps every line ending as it is. The default would turn CRLF into LF when reading and,
        # on Windows, every LF into CRLF when writing: lines the fix has no business touching.
        with open(path, encoding="utf-8", newline="") as handle:
            text = handle.read()
        findings = [check_quote(quote, text, facts) for quote in quotes if quote.file == file]
        stale = [finding for finding in findings if finding.status == DIFFERS]
        if stale:
            with open(path, "w", encoding="utf-8", newline="") as handle:
                handle.write(apply_fixes(text, stale))
            fixed.extend(stale)
    return fixed


def import_row(label: str, source: str, targets: tuple[str, ...]) -> tuple[Quote, ...]:
    """Quotes for one row of chapter 10's import table.

    `label` is the row's first cell as written. The next cell holds one number per target,
    joined by " + " ("6 + 12 + 5 + 1"), or a single number that may be bold ("**0**").
    """
    quotes = []
    for position, target in enumerate(targets):
        before = r"[\d,]+ \+ " * position
        after = r" \+ [\d,]+" * (len(targets) - position - 1)
        pattern = re.escape(f"| {label} | ") + before + r"\**([\d,]+)\**" + after + r" \|"
        quotes.append(Quote(f"imports:{source}>{target}", "10-app-architecture.md", pattern))
    return tuple(quotes)


def area_row(label: str, area: str) -> tuple[Quote, Quote]:
    """Quotes for one row of chapter 20's table of areas: its number of files, then its number of tests.

    `label` is a regular expression for the row's first cell.
    """
    chapter = "20-testing-the-app.md"
    return (
        Quote(f"jest.area.files:{area}", chapter, rf"\| {label} \| ([\d,]+) \| [\d,]+ \|"),
        Quote(f"jest.area.tests:{area}", chapter, rf"\| {label} \| [\d,]+ \| ([\d,]+) \|"),
    )


# Every place the chapters quote a measured number. Reword one of these sentences and the
# tests fail, which is the cue to change its pattern here.
QUOTES: tuple[Quote, ...] = (
    # chapter 00, "How big is it?"
    Quote("source.files", "00-big-picture.md", r"App TypeScript / TSX \(production code\) \| ([\d,]+) \|"),
    Quote("source.lines", "00-big-picture.md", r"App TypeScript / TSX \(production code\) \| [\d,]+ \| ([\d,]+) \|"),
    Quote("tests.files", "00-big-picture.md", r"App tests \(([\d,]+) files\) \+ test helpers"),
    Quote("tests_and_helpers.files", "00-big-picture.md", r"test helpers \| ([\d,]+) \|"),
    Quote("tests_and_helpers.lines", "00-big-picture.md", r"test helpers \| [\d,]+ \| ([\d,]+) \|"),
    # chapter 10: its first sentence, which the README repeats, and its picture of the layers
    Quote("source.files", "10-app-architecture.md", r"the ([\d,]+) source files stop being a maze"),
    Quote("source.files", "README.md", r"the ([\d,]+) source files stop being a maze"),
    Quote("layer.files:app", "10-app-architecture.md", r"<b>app/</b> \(routes\)<br/>([\d,]+) files"),
    Quote("layer.files:components", "10-app-architecture.md", r"<b>components/</b><br/>([\d,]+) files"),
    Quote("layer.files:hooks", "10-app-architecture.md", r"<b>hooks/</b><br/>([\d,]+) files"),
    Quote("layer.files:lib", "10-app-architecture.md", r"<b>lib/</b><br/>([\d,]+) files"),
    Quote("layer.files:constants_and_types", "10-app-architecture.md", r"<b>types/</b><br/>([\d,]+) files"),
    # chapter 10: the import table
    *import_row("`app/` → `components/`", "app", ("components",)),
    *import_row("`app/` → `hooks/`, `lib/`, `constants/`, `types/`", "app", ("hooks", "lib", "constants", "types")),
    *import_row("`components/` → `hooks/`", "components", ("hooks",)),
    *import_row("`components/` → `lib/`, `constants/`, `types/`", "components", ("lib", "constants", "types")),
    *import_row("`hooks/` → `lib/`, `constants/`, `types/`", "hooks", ("lib", "constants", "types")),
    *import_row("`lib/` → anything in this app", "lib", ("others",)),
    *import_row("`constants/`, `types/` → anything", "constants_and_types", ("others",)),
    # chapter 12, "Code touched"
    Quote("lines:app/src/lib/notes/notes-core.ts", "12-notes-core.md", r"notes-core\.ts` \(([\d,]+) lines\)"),
    # chapter 20: its first sentence, which the README repeats; a run time is only shown, see report_only
    Quote("jest.tests", "20-testing-the-app.md", r"> ([\d,]+) tests in [\d,]+ files that run"),
    Quote("jest.suites", "20-testing-the-app.md", r"> [\d,]+ tests in ([\d,]+) files that run"),
    Quote("jest.seconds", "20-testing-the-app.md", r"files that run in about ([\d,]+) seconds with no", report_only=True),
    Quote("jest.tests", "README.md", r"\(20-testing-the-app\.md\) \| ([\d,]+) tests in [\d,]+ files"),
    Quote("jest.suites", "README.md", r"\(20-testing-the-app\.md\) \| [\d,]+ tests in ([\d,]+) files"),
    Quote("jest.seconds", "README.md", r"\(20-testing-the-app\.md\) \| [\d,]+ tests in [\d,]+ files that run in about ([\d,]+) seconds", report_only=True),
    # chapter 20: jest's own summary
    Quote("jest.suites", "20-testing-the-app.md", r"Test Suites: ([\d,]+) passed, [\d,]+ total"),
    Quote("jest.suites", "20-testing-the-app.md", r"Test Suites: [\d,]+ passed, ([\d,]+) total"),
    Quote("jest.tests", "20-testing-the-app.md", r"Tests:\s+([\d,]+) passed, [\d,]+ total"),
    Quote("jest.tests", "20-testing-the-app.md", r"Tests:\s+[\d,]+ passed, ([\d,]+) total"),
    Quote("jest.snapshots", "20-testing-the-app.md", r"(?m)^Snapshots:\s+([\d,]+) total"),
    Quote("jest.seconds", "20-testing-the-app.md", r"(?m)^Time:\s+~([\d,]+) s", report_only=True),
    Quote("jest.snapshots", "20-testing-the-app.md", r"`Snapshots: ([\d,]+) total`"),
    # chapter 20: the table of areas, then the sentences below it
    *area_row(r"`components/`", "components"),
    *area_row(r"`hooks/`", "hooks"),
    *area_row(r"`lib/` \([^)]*\)", "lib"),
    *area_row(r"`lib/notes/`", "lib/notes"),
    Quote("jest.suites", "20-testing-the-app.md", r"\| \*\*Total\*\* \| \*\*([\d,]+)\*\* \| \*\*[\d,]+\*\* \|"),
    Quote("jest.tests", "20-testing-the-app.md", r"\| \*\*Total\*\* \| \*\*[\d,]+\*\* \| \*\*([\d,]+)\*\* \|"),
    Quote("jest.area.tests:lib/notes", "20-testing-the-app.md", r"\(([\d,]+) tests in `lib/notes`, [\d,]+ of them in `notes-core`\.\)"),
    Quote("jest.file.tests:src/lib/notes/notes-core.test.ts", "20-testing-the-app.md", r"\([\d,]+ tests in `lib/notes`, ([\d,]+) of them in `notes-core`\.\)"),
    Quote("jest.tests", "20-testing-the-app.md", r"- ([\d,]+) tests run in about [\d,]+ seconds"),
    Quote("jest.seconds", "20-testing-the-app.md", r"tests run in about ([\d,]+) seconds;", report_only=True),
    # the README's snapshot, the file map, and chapters 12, 14 and 19 on single test files
    Quote("jest.suites", "README.md", r"([\d,]+) suites with [\d,]+ passing tests"),
    Quote("jest.tests", "README.md", r"[\d,]+ suites with ([\d,]+) passing tests"),
    Quote("jest.suites", "25-file-map.md", r"\): ([\d,]+) files, [\d,]+ tests, next to the files they test"),
    Quote("jest.tests", "25-file-map.md", r"\): [\d,]+ files, ([\d,]+) tests, next to the files they test"),
    Quote("jest.file.tests:src/lib/notes/notes-core.test.ts", "12-notes-core.md", r"`notes-core\.test\.ts` runs ([\d,]+) test cases"),
    Quote("jest.file.tests:src/lib/notes/notes-repository.test.ts", "14-notes-repository-and-react.md", r"Notable scenarios \(([\d,]+) tests\)"),
    Quote("jest.file.tests:src/lib/notes/notes-file-store.test.ts", "19-platforms-and-desktop.md", r"held to the same ([\d,]+) tests as the phone's"),
    # the README's first line
    Quote("chapters", "README.md", r"<strong>([\d,]+) chapters</strong>"),
    Quote("diagrams", "README.md", r"<strong>([\d,]+) diagrams</strong>"),
    Quote(
        "words",
        "README.md",
        r"about <strong>([\d,]+) words</strong>",
        rounded_to=1000,
        known_difference=KnownDifference(
            67_000,
            "never reproduced by this method (68,713 words on main 608bb7f, more since): the owner has not "
            "yet chosen between the README's figure and the method's",
        ),
    ),
)


def format_number(value: float) -> str:
    """4458 as "4,458", and a measurement with a fraction (seconds) with one decimal."""
    return f"{int(value):,}" if float(value).is_integer() else f"{value:,.1f}"


def describe(finding: Finding) -> tuple[str, str, str, str]:
    """The four columns of a finding's line: status, chapter and line, fact, and what it found."""
    where = f"docs/tutorial/{finding.quote.file}"
    if finding.line:
        where += f":{finding.line}"
    if finding.status == MATCH:
        detail = format_number(finding.written)
    elif finding.status in (DIFFERS, KNOWN):
        detail = f"chapter says {format_number(finding.written)}, counted {format_number(finding.measured)}"
        if finding.expected != finding.measured:
            detail += f", which rounds to {format_number(finding.expected)}"
        if finding.status == KNOWN:
            detail += f". Left alone: {finding.detail}"
    elif finding.status == INFO:
        detail = f"chapter says {format_number(finding.written)}, this run measured {format_number(finding.measured)}"
    else:
        detail = finding.detail
    return finding.status, where, finding.quote.fact, detail


def render(report: Report) -> list[str]:
    """The report as lines of text: what --write changed, one line per quoted number, then
    problems, notes and a summary."""
    lines: list[str] = []
    if report.fixed:
        lines.append(f"changed {len(report.fixed)} number(s):")
        for finding in report.fixed:
            _, where, fact, _ = describe(finding)
            lines.append(f"  {where}  {fact}  {format_number(finding.written)} -> {format_number(finding.expected)}")
        lines.append("")

    rows = [describe(finding) for finding in report.findings]
    widths = [max((len(row[column]) for row in rows), default=0) for column in range(3)]
    lines.extend(
        f"{status:<{widths[0]}}  {where:<{widths[1]}}  {fact:<{widths[2]}}  {detail}"
        for status, where, fact, detail in rows
    )
    lines.extend(f"PROBLEM  {problem}" for problem in report.problems)
    lines.extend(f"note: {note}" for note in report.notes)

    count = Counter(finding.status for finding in report.findings)
    if count[INFO]:
        lines.append(f"note: {INFO} means shown for information, never compared or rewritten (a run time depends on the machine)")
    lines.append(
        f"\n{len(report.findings)} quoted number(s): {count[MATCH]} match, {count[DIFFERS]} differ, "
        f"{count[KNOWN]} known difference(s), {count[INFO]} not compared, "
        f"{count[NOT_FOUND] + count[AMBIGUOUS]} not found, {len(report.problems)} problem(s)"
    )
    if report.fixed:
        lines.append("The chapters changed: run `git add -A` before you commit.")
    return lines


def exit_status(report: Report) -> int:
    """1 when a number is stale, a sentence is gone or the measurement is in doubt."""
    stale = [f for f in report.findings if f.status in (DIFFERS, NOT_FOUND, AMBIGUOUS)]
    return 1 if stale or report.problems else 0


def main(argv: list[str] | None = None, quotes: tuple[Quote, ...] | None = None, jest_command: list[str] | None = None) -> int:
    default_root = Path(__file__).resolve().parents[3]
    parser = argparse.ArgumentParser(description="Compare the numbers the tutorial quotes with the numbers in the code.")
    parser.add_argument("--root", type=Path, default=default_root, help="repository root")
    parser.add_argument("--write", action="store_true", help="fix the numbers that are stale")
    parser.add_argument("--jest-json", type=Path, help="read the results of an earlier jest run instead of running the tests")
    args = parser.parse_args(argv)

    root = args.root.resolve()
    docs_dir = root / "docs" / "tutorial"
    quotes = QUOTES if quotes is None else quotes
    try:
        measurement = measure_app_source(root)
        measurement.update(measure_docs(docs_dir))
        if any(quote.fact.startswith("jest.") for quote in quotes):  # running the tests is slow: only when asked about them
            if args.jest_json:
                results = read_jest_results(args.jest_json)
            else:
                print("running the app's tests on a cold cache, which takes a while...", file=sys.stderr)
                results = run_jest(root / "app", jest_command)
            measurement.update(summarise_jest(results, root))
    except ToolError as error:
        print(f"error: {error}", file=sys.stderr)
        return 2

    fixed: list[Finding] = []
    notes = list(measurement.notes)
    if args.write and measurement.problems:
        notes.append("nothing was written: the measurement has problems, so its numbers cannot be trusted yet")
    elif args.write:
        fixed = write_fixes(docs_dir, quotes, measurement.facts)
    findings = check_quotes(docs_dir, quotes, measurement.facts)
    report = Report(findings, measurement.problems, notes, fixed)

    for line in render(report):
        print(line)
    return exit_status(report)


if __name__ == "__main__":
    sys.exit(main())
