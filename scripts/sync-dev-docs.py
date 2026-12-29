#!/usr/bin/env python3
"""把 docs/ 里的源文档同步成 APK 内置副本（android/dev-docs/）。

九份映射见 PAIRS；版本日志取自仓库根目录。

规则：
- 源文档顶部加“自动生成，请改源文档”的说明；
- 相对链接改成 GitHub 地址（APK 内置副本里没有 docs/ 目录）；
- `--check` 只比较，不写入；有漂移时退出码 1。
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = "https://github.com/znbb2223/gitcg-tool/blob/v0.11.183"

PAIRS = {
    'README.md':'docs/README.md', 'build.md':'docs/BUILD.zh.md',
    'guide.md':'docs/USER-GUIDE.zh.md', 'handoff.md':'docs/HANDOFF-183.zh.md',
    'decklib-data.md':'docs/DATA.zh.md', 'decklib-update.md':'docs/ASSETS.zh.md',
    'KNOWN-ISSUES.md':'docs/KNOWN-ISSUES.zh.md', 'MAINTENANCE.md':'docs/MAINTENANCE.zh.md',
    'changelog.txt':'CHANGELOG.md',
}

HEADER = (
    "> 0.11.183 · 本文件由 `scripts/sync-dev-docs.py` 从 `{source}` 自动生成，请改源文档。\n"
    "> 校验：`python3 scripts/sync-dev-docs.py --check`\n\n"
)


def link_to_github(match: re.Match, parent: Path) -> str:
    label, target = match.group(1), match.group(2)
    if target.startswith(("http://", "https://", "#", "mailto:")):
        return match.group(0)
    path, sep, anchor = target.partition('#')
    resolved = (parent / path).resolve(strict=True)
    repo = REPO.replace('/blob/', '/tree/') if resolved.is_dir() else REPO
    return f"[{label}]({repo}/{resolved.relative_to(ROOT).as_posix()}{sep}{anchor})"


def build(src_rel: str) -> str:
    text = (ROOT / src_rel).read_text(encoding="utf-8")
    text = re.sub(r"\[([^\]]*)\]\(([^)]+)\)", lambda m: link_to_github(m, (ROOT/src_rel).parent), text)
    return HEADER.format(source=src_rel) + text


def main() -> int:
    check = "--check" in sys.argv
    changed = []
    folder = ROOT/'android/dev-docs'
    extra = {p.name for p in folder.iterdir()} - PAIRS.keys()
    if extra:
        sys.exit(f'未登记的内置资料：{extra}')
    for name, src_rel in PAIRS.items():
        dst_rel = 'android/dev-docs/' + name
        content = build(src_rel)
        dst = ROOT / dst_rel
        old = dst.read_bytes() if dst.exists() else b''
        if old != content.encode():
            changed.append(dst_rel)
            if not check:
                dst.write_text(content, encoding="utf-8")
    if check:
        if changed:
            print("以下内置副本与源文档不一致：", ", ".join(changed))
            print("执行 python3 scripts/sync-dev-docs.py 重新生成。")
            return 1
        print("android/dev-docs 与 docs/ 源文档一致。")
        return 0
    print("已同步：", ", ".join(changed) if changed else "（无变化）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
