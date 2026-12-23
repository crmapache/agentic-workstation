# syntax=docker/dockerfile:1
#
# Облако Agentic Workstation (ADR 0102): процесс Node и база SQLite в томе /data. В базе - шифр
# записей, ключа к нему у сервера нет, и открытые копии опубликованных страниц (ADR 0279).
# Контекст сборки - корень репозитория: облаку нужны пакет протокола и схема страниц из
# artifact-kit. Сама страница собирается до образа, на Mac: apps/cloud/scripts/build-page.sh
# кладёт её в apps/cloud/page.
#
#   bash apps/cloud/scripts/build-page.sh && docker build -f apps/cloud/Dockerfile -t aw-cloud:local .

FROM node:24-alpine AS build
WORKDIR /repo
RUN npm install -g pnpm@11.5.0
COPY . .
# Рантайм - зависимости облака без dev. Наши пакеты - исходники TypeScript: Node снимает типы сам,
# но не у файлов внутри node_modules, поэтому они лежат рядом папками, а в node_modules - ссылки
# на них (настоящий путь файла - вне node_modules).
RUN set -eu; \
  pnpm install --frozen-lockfile --prod --filter "@agentic-workstation/cloud"; \
  pnpm --filter @agentic-workstation/cloud deploy --prod --legacy /deploy; \
  mkdir -p /out; \
  cp -a /deploy/node_modules /out/node_modules; \
  for pair in protocol:cloud-protocol kit:artifact-kit; do \
    dir="${pair%%:*}"; name="${pair#*:}"; \
    rm -rf "/out/node_modules/@agentic-workstation/$name"; \
    mkdir -p "/out/$dir"; \
    cp -R "packages/$name/src" "packages/$name/package.json" "/out/$dir/"; \
    ln -s "../../$dir" "/out/node_modules/@agentic-workstation/$name"; \
  done; \
  cp -R /deploy/src /deploy/package.json /out/; \
  test -f apps/cloud/page/site.html; \
  cp -R apps/cloud/page /out/page; \
  rm -rf /out/src/__fixtures__ /out/kit/src/demo /out/kit/src/styles; \
  find /out/src /out/protocol /out/kit -name '*.test.ts' -delete

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4464
ENV CLOUD_DATA_DIR=/data
# За Traefik Coolify: X-Forwarded-For верится только ближнему собеседнику из частной сети.
ENV CLOUD_TRUST_PROXY=1
# Метка сборки от скрипта выкладки (apps/cloud/scripts/cloud-deploy.sh): её отдаёт /v1/info.
ARG BUILD_ID=dev
ENV CLOUD_BUILD=$BUILD_ID
COPY --from=build --chown=node:node /out ./
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]
USER node
EXPOSE 4464
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q -O - http://127.0.0.1:4464/healthz || exit 1
CMD ["node", "src/index.ts"]
