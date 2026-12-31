# Build with this implementation directory as context:
#
#   docker build -t stackverse/gateway-python:local gateways/python

FROM python:3.16.0a3-slim AS build
ARG GRPC_PYTHON_BUILD_EXT_COMPILER_JOBS=4
RUN apt-get update && apt-get install -y --no-install-recommends build-essential libffi-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /build
RUN python -m venv /venv
ENV PATH="/venv/bin:${PATH}"
RUN python -m pip install --upgrade pip
COPY requirements-316.txt ./
# Build native dependencies once per lockfile while gRPC lacks CPython 3.16 wheels.
RUN CFLAGS="-O1 -g0" CXXFLAGS="-O1 -g0" \
    GRPC_PYTHON_BUILD_EXT_COMPILER_JOBS="$GRPC_PYTHON_BUILD_EXT_COMPILER_JOBS" \
    python -m pip install --no-cache-dir -r requirements-316.txt
COPY pyproject.toml ./
COPY stackverse_gateway stackverse_gateway
RUN python -m pip install --no-cache-dir --no-deps . && python -m pip check

FROM python:3.16.0a3-slim
RUN addgroup --system app && adduser --system --ingroup app app
WORKDIR /app
ENV PATH="/venv/bin:${PATH}"
ENV OTEL_SDK_DISABLED=true
COPY --from=build /venv /venv
USER app
EXPOSE 8000
ENTRYPOINT ["python", "-m", "stackverse_gateway"]
