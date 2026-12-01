FROM node:24-alpine AS build
WORKDIR /workspace
ARG VITE_API_BASE_URL=https://api.farmafind.click
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} VITE_APP_MODE=production
COPY package.json package-lock.json .npmrc ./
COPY backend/package.json backend/package.json
COPY notifications/package.json notifications/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci
COPY frontend frontend
COPY scripts scripts
RUN npm run build --workspace @farmafind/frontend

FROM nginx:1.27-alpine AS runtime
COPY --from=build /workspace/frontend/dist /usr/share/nginx/html
COPY deploy/nginx/run-nginx.sh /usr/local/bin/run-farmafind-nginx
RUN chmod 0555 /usr/local/bin/run-farmafind-nginx
ENTRYPOINT ["/usr/local/bin/run-farmafind-nginx"]
