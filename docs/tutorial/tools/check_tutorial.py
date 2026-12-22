#!/usr/bin/env python3
"""Keeps the tutorial in docs/tutorial honest.

A tutorial that quotes code goes stale the day the code changes. This script
re-checks, on demand, the things that can be checked mechanically:

  1. Quoted code is real. A line of the form  **`path/in/repo`**  directly above
     a fenced code block marks that block as a verbatim excerpt of the file.
     Every non-blank line of the block must exist in the file, in order, and
     lines that sit next to each other in the block must sit next to each other
     in the file (blank lines are ignored). A line that is only a comment
     containing an ellipsis (`// ...`, `# ...`, `-- ...`, `/* ... */`) marks
     a deliberate gap. Blocks without such a caption are illustrations and are
     not checked.
  2. Relative links work: the file exists and, for Markdown targets, so does
     the heading an #anchor points at.
  3. Every chapter is linked from README.md.
  4. Fences are closed, every file has exactly one H1, and no TODO / TBD /
     FIXME markers are left in the prose.
  5. file-map.md names every source file of the app, API, desktop shell, deploy and CI setup.

Run it from anywhere:   python3 docs/tutorial/tools/check_tutorial.py
It exits with 1 if anything is wrong. Diagrams are checked separately by
check-mermaid.mjs (it needs Node and the mermaid package), and the numbers the
chapters quote (files, lines, tests, diagrams, words) by tutorial_numbers.py.
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

CAPTION = re.compile(r"^\*\*`([^`]+)`\*\*")
FENCE = re.compile(r"^\s*(`{3,}|~{3,})(.*)$")
HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
GAP = re.compile(r"^(?:\{/\*|/\*|//|#|--)\s*(?:…|\.\.\.)\s*(?:\*/\}|\*/)?$")
LINK = re.compile(r"\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
INLINE_CODE = re.compile(r"`[^`]*`")
MARKER = re.compile(r"\b(TODO|TBD|FIXME)\b")

# Files the file map does not have to list one by one: tests, lock files, media and
# generated icons, and the documents.
FILE_MAP_EXEMPT = re.compile(
    r"(_test\.go$|\.test\.tsx?$|^api/go\.sum$|^app/package-lock\.json$|^app/assets/|^store-listing/|^docs/"
    r"|^desktop/package-lock\.json$|^desktop/src-tauri/Cargo\.lock$|^desktop/src-tauri/icons/)"
)
FILE_MAP_ROOTS = ("api/", "app/", "deploy/", ".github/", "desktop/")
FILE_MAP_ROOT_FILES = ("AGENTS.md", "CLAUDE.md", ".gitignore")


@dataclass
class Fence:
    start: int  # 1-based line number of the opening fence
    info: str
    lines: list[str]
    caption: str | None  # repo path named on the line above, if any


@dataclass
class Report:
    problems: list[str] = field(default_factory=list)
    files: int = 0
    excerpts: int = 0
    excerpt_lines: int = 0
    links: int = 0

    def add(self, where: str, message: str) -> None:
        self.problems.append(f"{where}: {message}")


def scan(text: str) -> tuple[list[Fence], list[tuple[int, str]], int | None]:
    """Splits Markdown into fenced blocks and prose lines.

    Returns (fences, prose, unclosed_fence_line). Prose is a list of
    (line number, text) for every line outside a fence.
    """
    fences: list[Fence] = []
    prose: list[tuple[int, str]] = []
    open_fence: tuple[str, int, str, list[str], str | None] | None = None
    previous_nonblank: str | None = None
    blank_run = 0

    for number, line in enumerate(text.splitlines(), start=1):
        match = FENCE.match(line)
        if open_fence is None:
            if match:
                caption = None
                if previous_nonblank is not None and blank_run <= 1:
                    found = CAPTION.match(previous_nonblank)
                    caption = found.group(1) if found else None
                open_fence = (match.group(1), number, match.group(2).strip(), [], caption)
                continue
            prose.append((number, line))
            if line.strip():
                previous_nonblank, blank_run = line, 0
            else:
                blank_run += 1
        else:
            marker, start, info, body, caption = open_fence
            if match and match.group(1)[0] == marker[0] and len(match.group(1)) >= len(marker) and not match.group(2).strip():
                fences.append(Fence(start, info, body, caption))
                open_fence = None
                previous_nonblank, blank_run = None, 0
            else:
                body.append(line)

    return fences, prose, (open_fence[1] if open_fence else None)


def find_segment(source: list[str], segment: list[str], start: int) -> int | None:
    """Index in `source` (>= start) where `segment` appears line for line."""
    last = len(source) - len(segment)
    for i in range(start, last + 1):
        if source[i : i + len(segment)] == segment:
            return i
    return None


def explain_mismatch(source: list[str], segment: list[str], start: int) -> str:
    """A readable reason why `segment` was not found: where it stops matching."""
    best_length, best_index = 0, None
    for i in range(start, len(source)):
        length = 0
        while length < len(segment) and i + length < len(source) and source[i + length] == segment[length]:
            length += 1
        if length > best_length:
            best_length, best_index = length, i
    if best_index is None:
        return f"cannot find the line {segment[0]!r}"
    got = source[best_index + best_length] if best_index + best_length < len(source) else "(end of file)"
    return (
        f"after {segment[best_length - 1]!r} the file has {got!r}, "
        f"but the excerpt says {segment[best_length]!r}"
    )


def check_excerpt(block: list[str], source_text: str) -> str | None:
    """None when `block` is a faithful excerpt of `source_text`, else a reason."""
    source = [line.strip() for line in source_text.splitlines() if line.strip()]
    segments: list[list[str]] = [[]]
    for raw in block:
        line = raw.strip()
        if not line:
            continue
        if GAP.match(line):
            if segments[-1]:
                segments.append([])
            continue
        segments[-1].append(line)

    position = 0
    for segment in segments:
        if not segment:
            continue
        found = find_segment(source, segment, position)
        if found is None:
            return explain_mismatch(source, segment, position)
        position = found + len(segment)
    return None


def slugify(heading: str) -> str:
    """GitHub's anchor for a heading (close enough for the headings used here)."""
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading)
    text = re.sub(r"<[^>]+>", "", text).replace("`", "")
    text = re.sub(r"[^\w\- ]", "", text.strip().lower())
    return text.replace(" ", "-")


def anchors_of(text: str) -> set[str]:
    _, prose, _ = scan(text)
    seen: dict[str, int] = {}
    anchors: set[str] = set()
    for _, line in prose:
        match = HEADING.match(line)
        if not match:
            continue
        slug = slugify(match.group(2))
        count = seen.get(slug, 0)
        seen[slug] = count + 1
        anchors.add(slug if count == 0 else f"{slug}-{count}")
    return anchors


def check_file(path: Path, root: Path, report: Report) -> None:
    text = path.read_text(encoding="utf-8")
    name = path.relative_to(root).as_posix()
    fences, prose, unclosed = scan(text)
    report.files += 1

    if unclosed is not None:
        report.add(f"{name}:{unclosed}", "code fence is never closed")

    h1_count = sum(1 for _, line in prose if re.match(r"^#\s+\S", line))
    if h1_count != 1:
        report.add(name, f"expected exactly one H1, found {h1_count}")

    for fence in fences:
        if fence.caption is None:
            continue
        source = root / fence.caption
        where = f"{name}:{fence.start}"
        if not source.is_file():
            report.add(where, f"excerpt names {fence.caption}, which does not exist")
            continue
        report.excerpts += 1
        report.excerpt_lines += sum(1 for line in fence.lines if line.strip())
        reason = check_excerpt(fence.lines, source.read_text(encoding="utf-8"))
        if reason is not None:
            report.add(where, f"not an excerpt of {fence.caption}: {reason}")

    for number, line in prose:
        stripped = INLINE_CODE.sub("", line)
        if MARKER.search(stripped):
            report.add(f"{name}:{number}", f"unfinished marker left in the text: {line.strip()[:60]!r}")
        for target in LINK.findall(stripped):
            check_link(path, root, name, number, target, text, report)


def check_link(path: Path, root: Path, name: str, number: int, target: str, own_text: str, report: Report) -> None:
    if re.match(r"^[a-z][a-z0-9+.-]*:", target, flags=re.IGNORECASE):
        return  # http(s):, mailto:, ...
    report.links += 1
    where = f"{name}:{number}"
    file_part, _, anchor = target.partition("#")
    file_part = file_part.split("?", 1)[0]

    if file_part == "":
        if anchor and anchor not in anchors_of(own_text):
            report.add(where, f"no heading for #{anchor} in this file")
        return

    resolved = (path.parent / file_part).resolve()
    if not resolved.exists():
        report.add(where, f"link target {target} does not exist")
        return
    if anchor and resolved.suffix == ".md" and anchor not in anchors_of(resolved.read_text(encoding="utf-8")):
        report.add(where, f"{file_part} has no heading for #{anchor}")


def check_readme_lists_chapters(docs_dir: Path, root: Path, report: Report) -> None:
    if not any(docs_dir.glob("*.md")):
        return  # nothing written yet, so nothing to index
    readme = docs_dir / "README.md"
    if not readme.is_file():
        report.add(docs_dir.relative_to(root).as_posix(), "README.md is missing")
        return
    text = readme.read_text(encoding="utf-8")
    for chapter in sorted(docs_dir.glob("*.md")):
        if chapter.name == "README.md":
            continue
        if f"]({chapter.name}" not in text:
            report.add("README.md", f"does not link to {chapter.name}")


def required_in_file_map(tracked: list[str]) -> list[str]:
    wanted = []
    for path in tracked:
        if FILE_MAP_EXEMPT.search(path):
            continue
        if path.startswith(FILE_MAP_ROOTS) or path in FILE_MAP_ROOT_FILES:
            wanted.append(path)
    return wanted


def check_file_map(map_text: str, tracked: list[str], report: Report) -> None:
    for path in required_in_file_map(tracked):
        if f"`{path}`" not in map_text:
            report.add("file-map.md", f"does not mention {path}")


def git_tracked_files(root: Path) -> list[str]:
    result = subprocess.run(
        ["git", "-C", str(root), "ls-files"], capture_output=True, text=True, check=True
    )
    return result.stdout.splitlines()


def check_docs(root: Path, docs_dir: Path, tracked: list[str] | None = None) -> Report:
    report = Report()
    for path in sorted(docs_dir.glob("*.md")):
        check_file(path, root, report)
    check_readme_lists_chapters(docs_dir, root, report)

    file_map = docs_dir / "25-file-map.md"
    if file_map.is_file() and tracked is not None:
        check_file_map(file_map.read_text(encoding="utf-8"), tracked, report)
    return report


def main(argv: list[str] | None = None) -> int:
    default_root = Path(__file__).resolve().parents[3]
    parser = argparse.ArgumentParser(description="Check the tutorial's quoted code, links and structure.")
    parser.add_argument("--root", type=Path, default=default_root, help="repository root")
    parser.add_argument("--docs", type=Path, default=None, help="tutorial folder (default: <root>/docs/tutorial)")
    parser.add_argument(
        "--tracked-root",
        type=Path,
        default=None,
        help="git checkout whose tracked files the file map must cover (default: --root)",
    )
    args = parser.parse_args(argv)

    root = args.root.resolve()
    docs_dir = (args.docs or root / "docs" / "tutorial").resolve()
    tracked_root = (args.tracked_root or root).resolve()
    report = check_docs(root, docs_dir, tracked=git_tracked_files(tracked_root))

    for problem in report.problems:
        print(f"FAIL  {problem}")
    print(
        f"\n{report.files} file(s), {report.excerpts} excerpt(s) "
        f"({report.excerpt_lines} lines), {report.links} relative link(s) checked, "
        f"{len(report.problems)} problem(s)"
    )
    return 1 if report.problems else 0


if __name__ == "__main__":
    sys.exit(main())
