# Runner image: Node HTTP service + the language toolchains it executes.
# Also used as the sandbox image by the docker backend (RUNNER_SANDBOX_IMAGE=coderoom-runner).
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 default-jdk-headless g++ util-linux ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Never run untrusted code as root: RLIMIT_NPROC is not enforced for uid 0.
RUN useradd --create-home --uid 10001 runner
WORKDIR /app
COPY package.json ./
COPY src ./src
USER runner

ENV RUNNER_PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+(process.env.RUNNER_PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/index.mjs"]
