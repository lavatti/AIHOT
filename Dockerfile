# One image for every role: setup (migrations and seed), api, worker and web.
# Build arg NPM_REGISTRY switches the npm registry (e.g. https://registry.npmmirror.com in mainland China).
FROM node:24-trixie-slim AS base
WORKDIR /app
# pg_dump for the optional database backups (Debian's client matches the PostgreSQL 17 server in compose).
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client ca-certificates \
 && rm -rf /var/lib/apt/lists/*

FROM base AS build
ARG NPM_REGISTRY=
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/backend/package.json packages/backend/
COPY packages/contracts/package.json packages/contracts/
COPY industry/package.json industry/
COPY site/package.json site/
COPY modules/labor-indices/package.json modules/labor-indices/
COPY modules/country-intelligence/package.json modules/country-intelligence/
COPY modules/data-api/package.json modules/data-api/
COPY modules/research-reports/package.json modules/research-reports/
COPY modules/industry-intelligence/package.json modules/industry-intelligence/
COPY modules/editorial-briefing/package.json modules/editorial-briefing/
COPY modules/company-tracker/package.json modules/company-tracker/
COPY modules/personal-intelligence/package.json modules/personal-intelligence/
COPY modules/profession-intelligence/package.json modules/profession-intelligence/
COPY modules/promo-slots/package.json modules/promo-slots/
RUN npm ci --no-audit --no-fund ${NPM_REGISTRY:+--registry=$NPM_REGISTRY}
COPY . .
ARG AIHOT_COMMIT_SHA=unknown
ARG AIHOT_UPDATE_REPO=lavatti/LabourLens
ARG AIHOT_UPDATE_BRANCH=test-server
# Prefer AIHOT_COMMIT_SHA, then .git/HEAD, then GitHub API; private repos returning 404/401 skip gracefully without failing the build.
RUN node -e '(async()=>{const fs=require("fs");let sha=process.env.AIHOT_COMMIT_SHA;if(!sha||sha==="unknown"){try{const h=fs.readFileSync(".git/HEAD","utf8").trim();if(h.startsWith("ref: ")){const r=h.slice(5).trim();if(fs.existsSync(".git/"+r))sha=fs.readFileSync(".git/"+r,"utf8").trim();else if(fs.existsSync(".git/packed-refs")){const l=fs.readFileSync(".git/packed-refs","utf8").split("\n").find(x=>x.endsWith(" "+r));if(l)sha=l.split(" ")[0];}}else sha=h;}catch{}}if((!sha||sha==="unknown")&&process.env.AIHOT_UPDATE_REPO&&process.env.AIHOT_UPDATE_BRANCH){try{const r=await fetch("https://api.github.com/repos/"+process.env.AIHOT_UPDATE_REPO+"/commits/"+encodeURIComponent(process.env.AIHOT_UPDATE_BRANCH),{headers:{Accept:"application/vnd.github.sha","User-Agent":"aihot-docker-build"},signal:AbortSignal.timeout(3000)});if(r.ok){const t=(await r.text()).trim();if(/^[0-9a-f]{7,40}$/i.test(t))sha=t;}else{await r.body?.cancel().catch(()=>{});}}catch{}}if(sha&&sha!=="unknown")fs.writeFileSync(".aihot-commit",sha+"\n");})()' \
 && rm -rf .git \
 && npm run build -w @aihot/web && npm prune --omit=dev --no-audit --no-fund

FROM base
ARG AIHOT_RELEASE=
ARG AIHOT_COMMIT_SHA=unknown
ENV NODE_ENV=production AIHOT_RELEASE=${AIHOT_RELEASE} AIHOT_COMMIT_SHA=${AIHOT_COMMIT_SHA}
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.ts"]
