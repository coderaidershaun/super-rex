"""Copies the plugin files that the mod's kit tests read into the mod's source, because a plugin test cannot read the plugin's own files.

Run from the repo root: `python3 scripts/gen-plugin-copies.py` writes each copy;
`python3 scripts/gen-plugin-copies.py --check` writes nothing and exits 1 when a copy differs from what it would write.
"""

import json
import pathlib
import sys

TABLE_SOURCE = pathlib.Path("plugin/assign/table.json")
TABLE_TARGET = pathlib.Path("plugin/hooks/assign/table.fixture.ts")

TIER_FOLDER = pathlib.Path("plugin/library/rex-agent-prompting")
TIER_FILES = ["haiku.md", "sonnet.md", "opus.md", "fable.md"]
TIER_TARGET = pathlib.Path("plugin/hooks/pipeline/tier-files.fixture.ts")

GENERATED = "// Made by scripts/gen-plugin-copies.py; do not edit it by hand: change the source, then run the script again."


def literal(path: pathlib.Path) -> str:
    return json.dumps(path.read_text(encoding="utf-8"), ensure_ascii=False)


def render_table() -> str:
    return (
        "// A copy of the assignment table for the kit tests, which cannot read the plugin's own files.\n"
        f"{GENERATED}\n"
        f"export const TABLE_TEXT = {literal(TABLE_SOURCE)}\n"
    )


def render_tiers() -> str:
    lines = [f"  {json.dumps(name)}: {literal(TIER_FOLDER / name)}," for name in TIER_FILES]
    return (
        "// A verbatim copy of the four tier files of rex-agent-prompting, for the kit tests only: a plugin test cannot read the plugin's own files.\n"
        f"{GENERATED}\n"
        "\n"
        "export const TIER_FILE_COPIES: { readonly [file: string]: string } = {\n"
        + "\n".join(lines)
        + "\n}\n"
    )


def main(argv: list[str]) -> int:
    copies = [(TABLE_TARGET, render_table()), (TIER_TARGET, render_tiers())]
    if argv == ["--check"]:
        stale = [target for target, text in copies if (target.read_text(encoding="utf-8") if target.is_file() else None) != text]
        for target in stale:
            print(f"gen-plugin-copies --check: {target} differs from its source; run python3 scripts/gen-plugin-copies.py", file=sys.stderr)
        return 1 if stale else 0
    if argv:
        raise SystemExit(f"gen-plugin-copies: unknown arguments {argv}; use no argument, or --check")
    for target, text in copies:
        target.write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
