"""Private JSON-lines translator. No network access or database credentials needed."""
import json
from pathlib import Path
import re
import sys

import ctranslate2
import sentencepiece

# Preserve source links and addresses byte-for-byte, including case.
PARTS = re.compile(r"(https?://[^\s]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,30}|\n+)")
SENTENCES = re.compile(r"(?<=[.!?؟।])\s+|(?<=[。！？])")



class Tokenizer:
    def __init__(self, directory):
        self.language = directory.name
        self.sp = None
        if (directory / "sentencepiece.model").is_file():
            self.sp = sentencepiece.SentencePieceProcessor(
                model_file=str(directory / "sentencepiece.model")
            )
        else:
            from sacremoses import MosesTokenizer, MosesDetokenizer, MosesPunctNormalizer
            from subword_nmt.apply_bpe import BPE
            self.normalizer = MosesPunctNormalizer(lang=self.language)
            self.source = MosesTokenizer(lang=self.language)
            self.target = MosesDetokenizer(lang="en")
            with (directory / "bpe.model").open(encoding="utf-8") as file:
                self.bpe = BPE(file)

    def encode(self, text):
        if self.sp:
            return self.sp.encode(text, out_type=str)
        return self.bpe.segment_tokens(self.source.tokenize(self.normalizer.normalize(text)))

    def decode(self, tokens):
        if self.sp:
            return "".join(tokens).replace("▁", " ").strip()
        return self.target.detokenize(" ".join(tokens).replace("@@ ", "").split())


def translate(texts, tokenizer, model):
    pieces = []
    layouts = []
    for text in texts:
        layout = []
        layouts.append(layout)
        for index, part in enumerate(PARTS.split(text)):
            if index % 2 or not any(c.isalpha() for c in part):
                layout.append(part)
                continue
            if part.startswith(" "):
                layout.append(" ")
            first = True
            for sentence in SENTENCES.split(part):
                # Many non-Latin projects start with an English headline or contain
                # software names. Passing those to a script-specific model can corrupt them.
                if (tokenizer.language in {"ar", "bg", "bn", "fa", "hi", "ja", "ko", "ru", "uk", "zh"}
                        and not re.search(r"[^\x00-\u02ff\W\d_]", sentence)):
                    if not first:
                        layout.append(" ")
                    layout.append(sentence.strip())
                    first = False
                    continue
                tokens = tokenizer.encode(sentence.strip())
                # CTranslate2 otherwise truncates a long continuous passage.
                while tokens:
                    split = min(180, len(tokens))
                    if split < len(tokens):
                        split = next((i for i in range(split, 100, -1) if tokens[i].startswith("▁")), split)
                    if not first:
                        layout.append(" ")
                    first = False
                    layout.append(len(pieces))
                    pieces.append(tokens[:split])
                    tokens = tokens[split:]
            if part.endswith(" "):
                layout.append(" ")

    results = model.translate_batch(
        pieces, beam_size=1, max_batch_size=32, max_input_length=0,
        max_decoding_length=420, no_repeat_ngram_size=4, replace_unknowns=True,
    ) if pieces else []
    decoded = [tokenizer.decode(r.hypotheses[0]) for r in results]
    return ["".join(decoded[i] if isinstance(i, int) else i for i in row).strip()
            for row in layouts]


def main():
    directory = Path(sys.argv[1])
    tokenizer = Tokenizer(directory)
    # The Castilian OPUS model degenerates into repeated tokens under int8.
    precision = "float32" if directory.name == "es" else "int8"
    model = ctranslate2.Translator(
        str(directory / "model"), device="cpu", compute_type=precision,
        intra_threads=4, inter_threads=1,
    )
    for line in sys.stdin:
        records = json.loads(line)
        output = translate([item for row in records for item in row], tokenizer, model)
        print(json.dumps(list(zip(output[::2], output[1::2])), ensure_ascii=False), flush=True)


if __name__ == "__main__":
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    main()
