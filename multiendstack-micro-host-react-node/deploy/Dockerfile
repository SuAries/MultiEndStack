FROM node:22.23.5-bookworm-slim
WORKDIR /app
RUN mkdir -p /app/data /app/backend && chown -R 10001:10001 /app
ENV MULTIENDSTACK_BIND_ADDRESS=0.0.0.0 SERVER_PORT=8080 MULTIENDSTACK_DB_FILE=/app/data/multiendstack-node.sqlite MULTIENDSTACK_STATIC_DIR=/app/backend/static
COPY --chown=10001:10001 dist/backend/ /app/backend/
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["node", "/app/backend/server.mjs"]
