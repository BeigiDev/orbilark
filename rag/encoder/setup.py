"""Fetch the pinned Apache-2.0 MiniLM export once. No inference-time network access."""

import hashlib
import os
import tempfile
from pathlib import Path
from urllib.request import urlopen


DIRECTORY = Path(os.environ.get(
    "ATLAS_ENCODER_DIR", Path(__file__).resolve().parent.parent / "data" / "encoder"
))
BASE = "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9/"
FILES = {
    "onnx/model_quantized.onnx": "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
    "tokenizer.json": "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
}


def valid(file, checksum):
    if not file.is_file():
        return False
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == checksum


def verify(download=False):
    for remote, checksum in FILES.items():
        local = DIRECTORY / Path(remote).name
        if valid(local, checksum):
            continue
        if not download:
            raise RuntimeError("Run encoder/setup.py first")
        DIRECTORY.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=DIRECTORY, delete=False) as temp:
            path = Path(temp.name)
        try:
            print("Downloading", remote, flush=True)
            with urlopen(BASE + remote, timeout=90) as response, path.open("wb") as stream:
                while payload := response.read(64 * 1024):
                    if stream.tell() + len(payload) > 24_000_000:
                        raise ValueError("Unexpected file size")
                    stream.write(payload)
            if not valid(path, checksum):
                raise ValueError("Unexpected checksum for " + remote)
            path.replace(local)
        finally:
            path.unlink(missing_ok=True)


if __name__ == "__main__":
    verify(download=True)
    print("Verified MiniLM encoder")
