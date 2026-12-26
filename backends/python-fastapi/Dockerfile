# Build with the REPOSITORY ROOT as context (the image needs spec/messages):
#
#   docker build -t stackverse/backend-python-fastapi:local -f backends/python-fastapi/Dockerfile .

FROM python:3.16.0a2-slim AS build
ARG GRPC_PYTHON_BUILD_EXT_COMPILER_JOBS=4
RUN apt-get update && apt-get install -y --no-install-recommends build-essential libffi-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /build
RUN python -m venv /venv
ENV PATH="/venv/bin:${PATH}"
RUN python -m pip install --upgrade pip
COPY backends/python-fastapi/pyproject.toml ./
COPY backends/python-fastapi/stackverse_backend stackverse_backend
# CFFI 2.1.1 uses Py_FileSystemDefaultEncoding, removed in CPython 3.16.
# Pin the upstream fix by commit and archive digest until a compatible release.
# Limit native compilation time and debug data while grpcio lacks wheels.
RUN CFLAGS="-O1 -g0" CXXFLAGS="-O1 -g0" \
    GRPC_PYTHON_BUILD_EXT_COMPILER_JOBS="$GRPC_PYTHON_BUILD_EXT_COMPILER_JOBS" \
    python -m pip install --no-cache-dir . \
    "cffi @ https://github.com/python-cffi/cffi/archive/809c8648bdc540a5312e70e9b3364961ac802938.tar.gz#sha256=ef7b0eec6b5d75ec91024ba130ac8ec4ff38670ee630ad8e066c9fb756046363"
RUN python -m pip check

FROM python:3.16.0a2-slim
RUN apt-get update && apt-get install -y --no-install-recommends libpq5 && rm -rf /var/lib/apt/lists/*
RUN addgroup --system app && adduser --system --ingroup app app
WORKDIR /app
ENV PATH="/venv/bin:${PATH}"
COPY --from=build /venv /venv
COPY backends/python-fastapi/migrations migrations
COPY spec/messages seed/messages
ENV MIGRATIONS_DIR=/app/migrations
ENV SEED_MESSAGES_DIR=/app/seed/messages
ENV OTEL_SDK_DISABLED=true
USER app
EXPOSE 8080
ENTRYPOINT ["python", "-m", "stackverse_backend"]
