#!/usr/bin/env python3
"""Checks every _data/i18n/<code>.yml against en.yml: same keys and list lengths, the same
{placeholders} and HTML tags in each string, and no text left in English by mistake.
Usage: scripts/check-i18n.py [code ...]   (all languages when none are given)"""
import re, sys, pathlib, yaml
root = pathlib.Path(__file__).resolve().parent.parent / "_data" / "i18n"
en = yaml.safe_load((root / "en.yml").read_text())
# Strings that may stay identical to English: names, notation, numbers.
SAME_OK = re.compile(r"^(\{\w+\}|[A-Z0-9][A-Za-z0-9 .,()≈+x/-]*|Pyraminx|Skewb|CFOP|Roux|ZZ|OLL|PLL|CMLL|EOLine|F2L.*|Pro|Beta|ao5|FAQ|Studio|Gel)$")
problems = []
def walk(a, b, path, code):
    if isinstance(a, dict):
        if not isinstance(b, dict): problems.append(f"{code}: {path} should be a map"); return
        for k in a:
            if k not in b: problems.append(f"{code}: missing {path}.{k}")
            else: walk(a[k], b[k], f"{path}.{k}", code)
        for k in b:
            if k not in a: problems.append(f"{code}: extra {path}.{k}")
    elif isinstance(a, list):
        if not isinstance(b, list) or len(a) != len(b): problems.append(f"{code}: {path} needs {len(a)} items"); return
        for i, (x, y) in enumerate(zip(a, b)): walk(x, y, f"{path}[{i}]", code)
    else:
        a, b = str(a), str(b)
        if sorted(re.findall(r"\{\w+\}", a)) != sorted(re.findall(r"\{\w+\}", b)):
            problems.append(f"{code}: {path} placeholders differ")
        if sorted(re.findall(r"</?\w+", a)) != sorted(re.findall(r"</?\w+", b)):
            problems.append(f"{code}: {path} HTML tags differ")
        if a == b and len(a) > 3 and not SAME_OK.match(a) and not path.endswith((".key", ".brands", ".locale", ".value", ".copyright")):
            problems.append(f"{code}: {path} is still English: {a[:50]}")
codes = sys.argv[1:] or sorted(p.stem for p in root.glob("*.yml") if p.stem != "en")
for code in codes:
    try: walk(en, yaml.safe_load((root / f"{code}.yml").read_text()), "", code)
    except Exception as e: problems.append(f"{code}: {e}")
print("\n".join(problems) or f"{len(codes)} languages OK")
sys.exit(1 if problems else 0)
