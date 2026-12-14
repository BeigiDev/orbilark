"""Private, local inference. Input and output are one batch per line on stdio."""

import base64
import json
import os
import sys

os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
from setup import DIRECTORY, verify


def main():
    verify()
    tokenizer = Tokenizer.from_file(str(DIRECTORY / "tokenizer.json"))
    tokenizer.enable_padding()
    tokenizer.enable_truncation(max_length=256)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = ort.InferenceSession(
        str(DIRECTORY / "model_quantized.onnx"),
        options,
        providers=["CPUExecutionProvider"],
    )

    for line in sys.stdin.buffer:
        batch = json.loads(line)
        if not isinstance(batch, list) or not 1 <= len(batch) <= 8:
            raise ValueError("Invalid batch")
        encoded = tokenizer.encode_batch(batch)
        mask = np.array([row.attention_mask for row in encoded], dtype=np.int64)
        inputs = {
            "input_ids": np.array([row.ids for row in encoded], dtype=np.int64),
            "attention_mask": mask,
            "token_type_ids": np.zeros_like(mask),
        }
        hidden = session.run(None, inputs)[0]
        # Padding does not contribute to pooling. Unit length makes the dot
        # product equal cosine similarity, so no extra division at query time.
        pooled = (hidden * mask[:, :, None].astype(np.float32)).sum(axis=1)
        vectors = pooled / np.linalg.norm(pooled, axis=1, keepdims=True)
        if vectors.shape != (len(batch), 384) or not np.isfinite(vectors).all():
            raise ValueError("Invalid model result")
        print(base64.b64encode(vectors.astype("<f4").tobytes()).decode("ascii"), flush=True)


if __name__ == "__main__":
    main()
