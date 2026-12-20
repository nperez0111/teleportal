FROM oven/bun:1-alpine AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY playground/package.json ./playground/
COPY docs/package.json ./docs/
COPY examples/cloudflare/package.json ./examples/cloudflare/
COPY examples/excalidraw/package.json ./examples/excalidraw/
RUN bun install --frozen-lockfile --filter teleportal --filter playground

COPY tsconfig.json ./
COPY assets/pepper.svg ./assets/
COPY docs/public/inter.woff2 ./docs/public/
COPY src ./src
COPY playground ./playground
RUN bun run compile:demo

FROM scratch
# Bun's Linux executable still dynamically links musl, libgcc and libstdc++.
COPY --from=build /lib/ld-musl-*.so.1 /lib/
COPY --from=build /usr/lib/libgcc_s.so.1 /usr/lib/libstdc++.so.6 /usr/lib/
COPY --from=build /app/playground/dist-bin/teleportal /usr/local/bin/teleportal
ENV NODE_ENV=production
USER 65534:65534
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD ["/usr/local/bin/teleportal", "--healthcheck"]
ENTRYPOINT ["/usr/local/bin/teleportal"]
