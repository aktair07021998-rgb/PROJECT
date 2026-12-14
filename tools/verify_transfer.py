"""Verify an extracted PROJECT transfer package. Python 3.9+, stdlib only.

Run before building, from the package root: python verify_transfer.py
For a repo checkout: python tools/verify_transfer.py --self-test
Integrity checks do not prove authorship or safety.
"""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import sys
import tempfile
import unittest

def digest(data):
    return hashlib.sha256(data).hexdigest()

def verify(root):
    root = Path(root).resolve()
    errors = []
    try:
        manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
        entries = manifest["files"]
        if not isinstance(entries, list):
            raise ValueError("files must be a list")
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return ["Invalid manifest: " + str(exc)], 0
    expected = {}
    for entry in entries:
        try:
            name = entry["path"]
            parts = name.split("/")
            if (not isinstance(name, str) or "\\" in name or ":" in name or
                    any(p in ("", ".", "..") for p in parts) or
                    PurePosixPath(name).is_absolute() or name == "manifest.json"):
                raise ValueError("unsafe path")
            if name in expected:
                raise ValueError("duplicate path")
            if type(entry["bytes"]) is not int or entry["bytes"] < 0:
                raise ValueError("invalid size")
            if not re.fullmatch(r"[a-f0-9]{64}", entry["sha256"]):
                raise ValueError("invalid SHA-256")
            expected[name] = entry
        except (ValueError, KeyError, TypeError, AttributeError) as exc:
            errors.append("Invalid entry: " + str(exc))
    actual = set()
    for path in root.rglob("*"):
        name = path.relative_to(root).as_posix()
        if path.is_symlink():
            errors.append("Symlink not allowed: " + name)
        elif path.is_file() and name != "manifest.json":
            actual.add(name)
    for name in sorted(actual - expected.keys()):
        errors.append("Unexpected file: " + name)
    for name in sorted(expected.keys() - actual):
        errors.append("Missing file: " + name)
    for name in sorted(expected.keys() & actual):
        path = root / name
        if not path.resolve().is_relative_to(root):
            errors.append("Unsafe path: " + name)
            continue
        data = path.read_bytes()
        if len(data) != expected[name]["bytes"] or digest(data) != expected[name]["sha256"]:
            errors.append("Integrity mismatch: " + name)
    if "source_file_count" in manifest:
        actual_source = {n for n in actual if n.startswith("PROJECT/")}
        if len(actual_source) != manifest["source_file_count"]:
            errors.append("Source file count mismatch")
        try:
            tree = (root / "reference/current-tree.txt").read_text(encoding="utf-8").splitlines()
            tracked = set()
            for row in tree:
                meta, name = row.split("\t", 1)
                mode, kind, sha = meta.split()
                if kind != "blob" or mode not in ("100644", "100755"):
                    raise ValueError("unsupported Git entry")
                name = "PROJECT/" + name
                if name not in actual_source:
                    raise ValueError("missing Git file: " + name)
                data = (root / name).read_bytes()
                blob = hashlib.sha1(("blob " + str(len(data)) + "\0").encode() + data).hexdigest()
                if blob != sha:
                    errors.append("Git blob mismatch: " + name)
                tracked.add(name)
            if tracked != actual_source:
                errors.append("Git tree file set mismatch")
        except (OSError, ValueError) as exc:
            errors.append("Invalid Git tree: " + str(exc))
        for a, b in (
            ("PROJECT/tools/verify_transfer.py", "verify_transfer.py"),
            ("PROJECT/AI_CONTEXT.md", "handover/AI_CONTEXT.md"),  # R3 legacy
            ("PROJECT/START_HERE.md", "handover/START_HERE.md"),
            ("PROJECT/management/ROADMAP-MANAGEMENT.md", "handover/ROADMAP_95_130.md"),  # R3 legacy
            ("PROJECT/management/ROADMAP.md", "handover/ROADMAP.md"),
        ):
            if a in actual and b in actual and (root/a).read_bytes() != (root/b).read_bytes():
                errors.append("Duplicated document mismatch: " + b)
        try:
            package = json.loads((root / "PROJECT/app/package.json").read_text())
            if package["version"] != manifest["version"]:
                errors.append("Application version mismatch")
        except (OSError, ValueError, KeyError) as exc:
            errors.append("Invalid package metadata: " + str(exc))
    return errors, len(expected)

class VerifierTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.data = b"PROJECT"
        (self.root / "file.txt").write_bytes(self.data)
        self.entry = {"path":"file.txt","bytes":len(self.data),"sha256":digest(self.data)}
        self.write([self.entry])

    def write(self, entries):
        (self.root/"manifest.json").write_text(json.dumps({"files":entries}), encoding="utf-8")

    def test_valid(self):
        self.assertEqual(verify(self.root), ([], 1))

    def test_modified(self):
        (self.root/"file.txt").write_bytes(b"CHANGED")
        self.assertTrue(verify(self.root)[0])

    def test_missing(self):
        (self.root/"file.txt").unlink()
        self.assertTrue(verify(self.root)[0])

    def test_unexpected(self):
        (self.root/"extra").touch()
        self.assertTrue(verify(self.root)[0])

    def test_duplicate(self):
        self.write([self.entry, self.entry])
        self.assertTrue(verify(self.root)[0])

    def test_traversal(self):
        self.write([dict(self.entry,path="../file.txt")])
        self.assertTrue(verify(self.root)[0])

    def test_symlink(self):
        (self.root/"file.txt").unlink()
        (self.root/"file.txt").symlink_to(self.root/"manifest.json")
        self.assertTrue(verify(self.root)[0])

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(VerifierTests))
        return 0 if result.wasSuccessful() else 1
    errors, count = verify(args.root)
    if errors:
        print("\n".join(errors))
        return 1
    print(f"OK: {count} files match SHA-256 and size; source tree and duplicate documents checked when present.")
    print("Integrity is not proof of authorship or safety. Review source before running.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
