"""Install pinned Argos packages into the private model cache, one language at a time."""
from hashlib import file_digest
import json
import os
from pathlib import Path
from shutil import copyfileobj
import sys
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile

BASE = Path(os.getenv("DATA_DIR", "data"))
MODELS = Path(os.getenv("TRANSLATION_MODELS", BASE / "translation-models"))
PACKAGES = json.loads(Path(__file__).with_name("packages.json").read_text())


def install(language):
    package, checksum = PACKAGES[language]
    target = MODELS / language
    if (target / "model/model.bin").is_file() and (target / "metadata.json").is_file():
        print(f"Found {language}")
        return
    print(f"Installing {language}", flush=True)
    with TemporaryDirectory(dir=MODELS) as temp:
        archive = Path(temp) / package
        unpack = Path(temp) / "model-files"
        with urlopen(f"https://argos-net.com/v1/{package}", timeout=90) as response:
            with archive.open("wb") as file:
                copyfileobj(response, file)
        with archive.open("rb") as file:
            if file_digest(file, "sha256").hexdigest() != checksum:
                raise ValueError(f"{package} failed SHA-256 verification")
        with ZipFile(archive) as source:
            for origin in source.namelist():
                name = origin.partition("/")[2]
                if not name or name.endswith("/"):
                    continue
                if not name.startswith("model/") and name not in (
                    "sentencepiece.model", "bpe.model", "metadata.json", "README.md", "LICENSE"
                ):
                    continue
                path = unpack / name
                if not path.resolve().is_relative_to(unpack.resolve()):
                    raise ValueError("Unexpected archive path")
                path.parent.mkdir(parents=True, exist_ok=True)
                with source.open(origin) as data, path.open("wb") as output:
                    copyfileobj(data, output)
        meta = json.loads((unpack / "metadata.json").read_text(encoding="utf-8"))
        if meta["from_code"] != language or meta["to_code"] != "en":
            raise ValueError("Unexpected language pair")
        unpack.rename(target)


if __name__ == "__main__":
    MODELS.mkdir(parents=True, exist_ok=True)
    failures = []
    for code in sys.argv[1:] or PACKAGES:
        try:
            install(code)
        except Exception as error:
            print(f"Could not install {code}: {error}", file=sys.stderr)
            failures.append(code)
    sys.exit(1 if failures else 0)
