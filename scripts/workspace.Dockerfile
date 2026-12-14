FROM python:3.13-slim-trixie
WORKDIR /workspace
# Match the node user in both app images, including newly initialized volumes.
RUN mkdir -p data rag/data && chown 1000:1000 data rag/data
COPY workspace.py ./
USER 1000:1000
ENTRYPOINT ["python", "workspace.py"]
CMD ["--help"]
