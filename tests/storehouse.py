"""Keeps the list of large files in storehouse/ and refuses what GitHub Pages will not serve.

    python3 tests/storehouse.py          check the list
    python3 tests/storehouse.py --write  bring the list up to date after adding files

Everything in storehouse/ is public to anyone who has the address, so nothing private belongs there.
"""
import hashlib, json, sys
from pathlib import Path

HOUSE = Path(__file__).resolve().parent.parent / "storehouse"
FILE_MAX, ALL_MAX = 95_000_000, 900_000_000  # GitHub stops at 100 MB a file and about 1 GB a site


def catalog():
    files = {}
    for p in sorted(HOUSE.rglob("*")):
        if p.is_file() and p != HOUSE / "list.json":
            data = p.read_bytes()
            if len(data) > FILE_MAX:
                sys.exit(f"{p.relative_to(HOUSE)} is over 95 MB; GitHub Pages cannot hold it.")
            files[p.relative_to(HOUSE).as_posix()] = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    if sum(f["bytes"] for f in files.values()) > ALL_MAX:
        sys.exit("The storehouse is over 900 MB; GitHub Pages holds about 1 GB in all.")
    return {"files": files}


if __name__ == "__main__":
    text = json.dumps(catalog(), indent=1) + "\n"
    if "--write" in sys.argv:
        (HOUSE / "list.json").write_text(text)
    elif (HOUSE / "list.json").read_text() != text:
        sys.exit("storehouse/list.json is out of date; run: python3 tests/storehouse.py --write")
    print("storehouse ok")
