"""Tests for check_tutorial.py. Run:  python3 -m unittest discover -s docs/tutorial/tools"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import check_tutorial as ct

GO_SOURCE = """\
package httpapi

import "net/http"

func handleHealthz(w http.ResponseWriter, r *http.Request) {
\tw.Header().Set("Content-Type", "text/plain")
\tw.WriteHeader(http.StatusOK)
\tw.Write([]byte("ok"))
}

func other() {}
"""


def excerpt(*lines: str) -> list[str]:
    return list(lines)


class ExcerptTests(unittest.TestCase):
    def test_a_faithful_excerpt_passes(self):
        block = excerpt(
            "func handleHealthz(w http.ResponseWriter, r *http.Request) {",
            '\tw.Header().Set("Content-Type", "text/plain")',
        )
        self.assertIsNone(ct.check_excerpt(block, GO_SOURCE))

    def test_indentation_and_blank_lines_do_not_matter(self):
        block = excerpt(
            "func handleHealthz(w http.ResponseWriter, r *http.Request) {",
            "",
            '    w.Header().Set("Content-Type", "text/plain")',
        )
        self.assertIsNone(ct.check_excerpt(block, GO_SOURCE))

    def test_a_changed_line_fails_and_says_where(self):
        block = excerpt(
            "func handleHealthz(w http.ResponseWriter, r *http.Request) {",
            '\tw.Header().Set("Content-Type", "application/json")',
        )
        reason = ct.check_excerpt(block, GO_SOURCE)
        self.assertIsNotNone(reason)
        self.assertIn("application/json", reason)

    def test_skipping_a_source_line_without_a_gap_marker_fails(self):
        block = excerpt(
            "func handleHealthz(w http.ResponseWriter, r *http.Request) {",
            "w.WriteHeader(http.StatusOK)",  # a line was skipped in between
        )
        self.assertIsNotNone(ct.check_excerpt(block, GO_SOURCE))

    def test_a_gap_marker_allows_skipping(self):
        block = excerpt(
            "func handleHealthz(w http.ResponseWriter, r *http.Request) {",
            "// ...",
            "w.WriteHeader(http.StatusOK)",
        )
        self.assertIsNone(ct.check_excerpt(block, GO_SOURCE))

    def test_parts_must_stay_in_file_order(self):
        block = excerpt("func other() {}", "// ...", "func handleHealthz(w http.ResponseWriter, r *http.Request) {")
        self.assertIsNotNone(ct.check_excerpt(block, GO_SOURCE))

    def test_other_comment_styles_are_gap_markers(self):
        for marker in ("# ...", "-- …", "/* ... */", "{/* … */}"):
            block = excerpt("package httpapi", marker, "func other() {}")
            self.assertIsNone(ct.check_excerpt(block, GO_SOURCE), marker)


class DocumentTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        (self.root / "api").mkdir()
        (self.root / "api" / "server.go").write_text(GO_SOURCE, encoding="utf-8")
        self.docs = self.root / "docs" / "tutorial"
        self.docs.mkdir(parents=True)

    def tearDown(self):
        self._tmp.cleanup()

    def write(self, name: str, text: str) -> None:
        (self.docs / name).write_text(text, encoding="utf-8")

    def problems(self) -> list[str]:
        return ct.check_docs(self.root, self.docs, tracked=[]).problems

    def test_a_clean_tutorial_has_no_problems(self):
        self.write("README.md", "# Start\n\nSee [one](01-one.md#the-heading).\n")
        self.write(
            "01-one.md",
            "# One\n\n## The heading\n\n**`api/server.go`**\n\n```go\nfunc other() {}\n```\n",
        )
        self.assertEqual(self.problems(), [])

    def test_a_wrong_excerpt_is_reported_with_file_and_line(self):
        self.write("README.md", "# Start\n\n[one](01-one.md)\n")
        self.write("01-one.md", "# One\n\n**`api/server.go`**\n```go\nfunc nope() {}\n```\n")
        problems = self.problems()
        self.assertEqual(len(problems), 1)
        self.assertIn("01-one.md:4", problems[0])

    def test_an_uncaptioned_block_is_not_checked(self):
        self.write("README.md", "# Start\n\n[one](01-one.md)\n")
        self.write("01-one.md", "# One\n\n```csharp\nthis is not go at all\n```\n")
        self.assertEqual(self.problems(), [])

    def test_an_excerpt_of_a_missing_file_fails(self):
        self.write("README.md", "# Start\n\n[one](01-one.md)\n")
        self.write("01-one.md", "# One\n\n**`api/gone.go`**\n```go\nx\n```\n")
        self.assertTrue(any("does not exist" in p for p in self.problems()))

    def test_a_broken_link_and_a_broken_anchor_fail(self):
        self.write("README.md", "# Start\n\n[one](01-one.md) [bad](missing.md)\n")
        self.write("01-one.md", "# One\n\n[x](README.md#nowhere) and [y](#also-nowhere)\n")
        problems = self.problems()
        self.assertTrue(any("missing.md" in p for p in problems))
        self.assertTrue(any("#nowhere" in p for p in problems))
        self.assertTrue(any("#also-nowhere" in p for p in problems))

    def test_links_in_code_are_ignored(self):
        self.write("README.md", "# Start\n\n[one](01-one.md)\n")
        self.write("01-one.md", "# One\n\nUse `[a](nowhere.md)` like this:\n\n```md\n[a](nowhere.md)\n```\n")
        self.assertEqual(self.problems(), [])

    def test_a_chapter_missing_from_the_readme_fails(self):
        self.write("README.md", "# Start\n")
        self.write("01-one.md", "# One\n")
        self.assertTrue(any("does not link to 01-one.md" in p for p in self.problems()))

    def test_chapters_without_a_readme_fail_but_an_empty_folder_is_fine(self):
        self.assertEqual(self.problems(), [])
        self.write("01-one.md", "# One\n")
        self.assertTrue(any("README.md is missing" in p for p in self.problems()))

    def test_an_unclosed_fence_and_a_second_h1_fail(self):
        self.write("README.md", "# Start\n\n[one](01-one.md)\n")
        self.write("01-one.md", "# One\n\n# Two\n\n```go\nfunc other() {}\n")
        problems = self.problems()
        self.assertTrue(any("never closed" in p for p in problems))
        self.assertTrue(any("exactly one H1" in p for p in problems))

    def test_unfinished_markers_fail_outside_code(self):
        self.write("README.md", "# Start\n\n[one](01-one.md)\n")
        self.write("01-one.md", "# One\n\nTODO: write this.\n\nThe word `TODO` in code is fine.\n")
        problems = self.problems()
        self.assertEqual(len(problems), 1)
        self.assertIn("01-one.md:3", problems[0])


class FileMapTests(unittest.TestCase):
    def test_every_source_file_must_be_named(self):
        tracked = [
            "api/cmd/server/main.go",
            "api/cmd/server/main_test.go",  # tests are exempt
            "api/go.sum",  # exempt
            "app/src/lib/api-client.ts",
            "app/src/lib/api-client.test.ts",  # exempt
            "docs/tutorial/README.md",  # exempt
            "deploy/Caddyfile",
            "AGENTS.md",
        ]
        report = ct.Report()
        ct.check_file_map("`api/cmd/server/main.go` and `deploy/Caddyfile`", tracked, report)
        missing = sorted(p.rsplit("does not mention ", 1)[1] for p in report.problems)
        self.assertEqual(missing, ["AGENTS.md", "app/src/lib/api-client.ts"])

    def test_the_desktop_shell_must_be_named_but_generated_files_need_not_be(self):
        tracked = [
            "desktop/src-tauri/src/main.rs",
            "desktop/src-tauri/tauri.conf.json",
            "desktop/package-lock.json",  # generated, exempt
            "desktop/src-tauri/Cargo.lock",  # generated, exempt
            "desktop/src-tauri/icons/icon.png",  # generated, exempt
        ]
        report = ct.Report()
        ct.check_file_map("`desktop/src-tauri/tauri.conf.json`", tracked, report)
        missing = sorted(p.rsplit("does not mention ", 1)[1] for p in report.problems)
        self.assertEqual(missing, ["desktop/src-tauri/src/main.rs"])


class SlugTests(unittest.TestCase):
    def test_github_style_anchors(self):
        self.assertEqual(ct.slugify("The `FileOps` port, in 5 minutes!"), "the-fileops-port-in-5-minutes")
        self.assertEqual(ct.slugify("C# → Go: errors"), "c--go-errors")

    def test_duplicate_headings_get_numbered(self):
        anchors = ct.anchors_of("# A\n\n## Same\n\n## Same\n")
        self.assertEqual(anchors, {"a", "same", "same-1"})


if __name__ == "__main__":
    unittest.main()
