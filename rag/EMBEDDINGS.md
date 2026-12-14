# Local semantic search

[Atlas](README.md) uses [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) with the [Xenova quantized ONNX export](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9) under Apache 2.0. This English model is small enough to run on CPU. Keyword search remains useful for exact skill names, codes and languages the encoder handles poorly.

## Install and verify

Run from the Atlas directory with Node.js 24.12+ and a supported 64-bit CPython installation (3.11–3.14). Use a platform with ONNX Runtime wheels. These commands create an isolated Python environment and download about 24 MB of model files, plus the dependencies.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r encoder/requirements.txt
.venv/bin/python encoder/setup.py
ATLAS_TEST_ENCODER=true node --test tests/embeddings.test.ts
```

On Windows use PowerShell.

```powershell
py -3.13 -m venv .venv
.venv\Scripts\python.exe -m pip install -r encoder/requirements.txt
.venv\Scripts\python.exe encoder/setup.py
$env:ATLAS_TEST_ENCODER = 'true'
node --test tests/embeddings.test.ts
```

Expect `Verified MiniLM encoder` and three passing tests, including a paraphrase match. Regular offline tests skip the model-dependent check. A missing interpreter, missing dependency or failed checksum prevents vector inference. Test with the same interpreter and directory settings used to start the application.

The [installer](encoder/setup.py) and [worker](encoder/worker.py) both check the pinned SHA-256 digests. The installer replaces missing or corrupt artifacts only after verifying the download. For disconnected deployments copy the two verified model files from `data/encoder/` and preinstall the Python packages on the target. Set `ATLAS_ENCODER_DIR` to an alternate model directory in both environments if needed. The default directory is relative to the app and independent of the SQLite path. Set `ATLAS_PYTHON` to select the interpreter explicitly. The encoder otherwise looks in `.venv` before using the system Python.

## Operation

The [Node adapter](server/embeddings.ts) keeps one Python process per server and interleaves batches of eight texts. The worker uses up to two CPU inference threads. Each embedding uses up to 256 tokens, with padding excluded from pooling. The resulting 384-dimensional unit vectors support direct cosine scoring by dot product. Change `modelId` when changing weights, pooling or tokenization so [indexing](server/vectors.ts) replaces incompatible vectors.

The encoder receives text over a local pipe and runs offline. Keep the database private because vectors can reveal information about their source documents. Generative chat uses its own provider and may send retrieved excerpts to that provider.
