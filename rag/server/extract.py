"""One local, bounded extraction per process. No file paths or URLs from callers."""

from io import BytesIO
import logging
import sys
import zipfile


def restrict():
    logging.disable(logging.CRITICAL)

    def prevent_connections(event, _args):
        if event in ("socket.connect", "socket.getaddrinfo"):
            raise PermissionError()

    sys.addaudithook(prevent_connections)

    # Compressed PDF streams may expand before the page text limit applies.
    if sys.platform.startswith("linux"):
        import resource

        for kind, cap in ((resource.RLIMIT_AS, 384 << 20), (resource.RLIMIT_CPU, 10)):
            soft, hard = resource.getrlimit(kind)
            if soft == resource.RLIM_INFINITY or soft > cap:
                resource.setrlimit(kind, (cap, hard))


def pdf(stream):
    from pypdf import PdfReader

    document = PdfReader(stream)
    if document.is_encrypted:
        sys.exit(4)
    if len(document.pages) > 500:
        sys.exit(3)
    for i, page in enumerate(document.pages, 1):
        text = page.extract_text().strip()
        if text:
            yield f"[Page {i}]\n{text}"


def word(stream):
    from docx import Document
    from docx.text.paragraph import Paragraph

    # Check the whole archive before python-docx follows internal relationships.
    # No archive member is ever extracted to disk.
    with zipfile.ZipFile(stream) as archive:
        parts = archive.infolist()
        if len(parts) > 512 or sum(p.file_size for p in parts) > 32 << 20:
            sys.exit(3)
        if len({p.filename for p in parts}) != len(parts):
            sys.exit(2)
        for part in parts:
            if part.flag_bits & 1 or part.compress_type not in (
                zipfile.ZIP_STORED,
                zipfile.ZIP_DEFLATED,
            ):
                sys.exit(2)

    for block in Document(stream).iter_inner_content():
        if isinstance(block, Paragraph):
            yield block.text
        else:
            for row in block.rows:
                yield "\t".join(cell.text for cell in row.cells)


def main():
    restrict()
    stream = BytesIO(sys.stdin.buffer.read(8 * 1024 * 1024 + 1))
    if stream.getbuffer().nbytes > 8 * 1024 * 1024:
        sys.exit(3)
    extract = {"pdf": pdf, "docx": word}[sys.argv[1]]
    remaining = 500_000
    blocks = []
    for block in extract(stream):
        text = block.strip()
        if not text:
            continue
        remaining -= len(text) + (2 if blocks else 0)
        if remaining < 0:
            sys.exit(3)
        blocks.append(text)
    sys.stdout.buffer.write("\n\n".join(blocks).encode("utf-8"))


if __name__ == "__main__":
    try:
        main()
    except ImportError:
        sys.exit(5)
    except MemoryError:
        sys.exit(3)
    except Exception:
        # Keep parser error text, document snippets and local paths private.
        sys.exit(2)
