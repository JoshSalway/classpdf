"""Resolve merge conflicts where one side only changed the brand name.

Run by sync-upstream.sh with zdiff3 conflict markers in place.
"""
import re
import subprocess
from collections import Counter

HUNK = re.compile(
    r"<<<<<<< [^\n]*\n(.*?)\|\|\|\|\|\|\| [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n",
    re.S,
)


def brand(text):
    text = re.sub(r"https?://(www\.)?bentopdf\.com", "https://classpdf.com", text)
    return text.replace("BentoPDF", "ClassPDF")


def squash(text):
    return re.sub(r"\s+", "", text)


def resolve(match):
    ours, base, theirs = match.groups()
    if squash(ours) in (squash(base), squash(brand(base))):
        return brand(theirs)
    if squash(theirs) == squash(base) or squash(brand(theirs)) == squash(ours):
        return ours
    return match.group(0)


def demo():
    hunk = "<<<<<<< a\n{}\n||||||| b\n{}\n=======\n{}\n>>>>>>> c\n".format
    assert HUNK.sub(resolve, hunk("ClassPDF x", "BentoPDF x", "BentoPDF y")) == "ClassPDF y\n"
    assert HUNK.sub(resolve, hunk("mine", "x", "x")) == "mine\n"
    both = hunk("mine", "x", "theirs")
    assert HUNK.sub(resolve, both) == both


demo()
unmerged = subprocess.run(
    ["git", "diff", "--name-only", "--diff-filter=U"],
    capture_output=True, text=True, check=True,
).stdout.splitlines()
left = Counter()
for path in unmerged:
    try:
        with open(path, encoding="utf8") as f:
            text = f.read()
    except (FileNotFoundError, UnicodeDecodeError):
        left[path] += 1
        continue
    if "<<<<<<< " not in text or path == "package-lock.json":
        left[path] += 1
        continue
    text = HUNK.sub(resolve, text)
    with open(path, "w", encoding="utf8") as f:
        f.write(text)
    count = text.count("<<<<<<< ")
    if count:
        left[path] = count
    else:
        subprocess.run(["git", "add", path], check=True)
print(f"{len(unmerged) - len(left)} files resolved, {len(left)} need a person:")
for path, count in left.most_common():
    print(f"  {count:3} {path}")
