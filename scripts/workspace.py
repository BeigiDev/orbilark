"""Portable, standard-library backups of the Orbilark and Atlas SQLite files."""

import argparse
from contextlib import closing, ExitStack
from datetime import datetime, timezone
from hashlib import file_digest
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import tempfile
from zipfile import BadZipFile, ZIP_DEFLATED, ZipFile

FORMAT = "orbilark-workspace-v1"
SCHEMAS = {
    "rove.sqlite": ({3, 4}, {"jobs", "listings", "sources", "keywords"}),
    "atlas.sqlite": ({3}, {"documents", "vectors", "chats", "messages"}),
}


def readonly(path):
    # A live WAL must remain visible, including commits not checkpointed yet.
    return closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=30))


def describe(path, name):
    versions, required = SCHEMAS[name]
    with readonly(path) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        schema = db.execute("PRAGMA user_version").fetchone()[0]
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
        if schema not in versions or not required <= tables:
            raise ValueError(f"Unrecognized {name} schema {schema}. Check the source and app version.")
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError(f"{name} failed integrity checks")
        if db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError(f"{name} has broken references")
    with path.open("rb") as f:
        digest = file_digest(f, "sha256").hexdigest()
    return {"schema": schema, "size": path.stat().st_size, "sha256": digest}


def publish(path, target):
    # Staging on the destination volume permits atomic, exclusive publication.
    # FAT/exFAT and some Docker shares need a copy with exclusive creation.
    try:
        os.link(path, target)
    except FileExistsError:
        raise
    except OSError:
        with path.open("rb") as source, target.open("xb") as dest:
            try:
                shutil.copyfileobj(source, dest)
                dest.flush()
                os.fsync(dest.fileno())
            except BaseException:
                dest.close()
                target.unlink(missing_ok=True)
                raise


def backup(archive, paths):
    archive.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if os.path.lexists(archive):
        raise FileExistsError(f"Choose a new backup name. {archive} already exists.")
    with tempfile.TemporaryDirectory(dir=archive.parent) as tmp:
        bundle = Path(tmp) / "bundle.zip"
        records = {}
        with ZipFile(bundle, "x", ZIP_DEFLATED, compresslevel=1) as output:
            for name, source in paths.items():
                snapshot = Path(tmp) / name
                with readonly(source) as db, closing(sqlite3.connect(snapshot)) as dest:
                    db.backup(dest, pages=512)
                    dest.execute("PRAGMA journal_mode=DELETE")
                records[name] = describe(snapshot, name)
                output.write(snapshot, name)
                snapshot.unlink()
            manifest = {
                "format": FORMAT,
                "created": datetime.now(timezone.utc).isoformat(),
                "files": records,
            }
            output.writestr("manifest.json", json.dumps(manifest, indent=2))
        with bundle.open("rb+") as f:
            os.fsync(f.fileno())
        with ZipFile(bundle) as check:
            if check.testzip() is not None:
                raise ValueError("ZIP verification failed")
        publish(bundle, archive)


def ensure_available(path):
    for suffix in ("", "-journal", "-wal", "-shm"):
        if os.path.lexists(str(path) + suffix):
            raise FileExistsError(f"{path}{suffix} exists. Restore into new data directories.")


def unpack(archive, paths=None):
    if paths:
        for path in paths.values():
            ensure_available(path)
    with ExitStack() as stack:
        staged = {}
        with ZipFile(archive) as source:
            # Never extract paths supplied by the archive.
            if sorted(source.namelist()) != sorted([*SCHEMAS, "manifest.json"]):
                raise ValueError("Expected exactly two databases and one manifest")
            if source.getinfo("manifest.json").file_size > 8192:
                raise ValueError("Invalid manifest size")
            manifest = json.loads(source.read("manifest.json"))
            if manifest.get("format") != FORMAT or set(manifest["files"]) != set(SCHEMAS):
                raise ValueError("Invalid workspace manifest")
            for name in SCHEMAS:
                parent = paths[name].parent if paths else None
                if parent:
                    parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                tmp = stack.enter_context(tempfile.TemporaryDirectory(dir=parent))
                path = Path(tmp) / name
                expected = manifest["files"][name]
                if source.getinfo(name).file_size != expected["size"]:
                    raise ValueError(f"Wrong size for {name}")
                with source.open(name) as original, path.open("xb") as dest:
                    shutil.copyfileobj(original, dest)
                    dest.flush()
                    os.fsync(dest.fileno())
                if describe(path, name) != expected:
                    raise ValueError(f"Checksum or schema mismatch for {name}")
                if paths:
                    staged[name] = path
                else:
                    path.unlink()
        if paths:
            published = []
            try:
                for name, stage in staged.items():
                    target = paths[name]
                    ensure_available(target)
                    publish(stage, target)
                    published.append(target)
            except BaseException:
                for target in published:
                    target.unlink(missing_ok=True)
                raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["backup", "verify", "restore"])
    parser.add_argument("archive", type=Path, help="Private ZIP path")
    parser.add_argument("--dashboard-dir", type=Path, default=os.getenv("DATA_DIR") or "data")
    parser.add_argument("--atlas-dir", type=Path, default=os.getenv("ATLAS_DATA") or "rag/data")
    args = parser.parse_args()
    paths = {
        "rove.sqlite": args.dashboard_dir / "rove.sqlite",
        "atlas.sqlite": args.atlas_dir / "atlas.sqlite",
    }
    if args.command == "backup":
        backup(args.archive, paths)
    else:
        unpack(args.archive, paths if args.command == "restore" else None)
    print("Restored" if args.command == "restore" else "Verified", args.archive)


if __name__ == "__main__":
    os.umask(0o077)
    try:
        main()
    except (OSError, sqlite3.Error, BadZipFile, ValueError, TypeError, KeyError) as error:
        sys.exit(f"Workspace operation failed. {error}")
