FROM python:3.15.2-slim-bookworm
WORKDIR /app
RUN mkdir -p /app/data /app/backend && chown -R 10001:10001 /app
ENV MULTIENDSTACK_BIND_ADDRESS=0.0.0.0 SERVER_PORT=8080 MULTIENDSTACK_DB_FILE=/app/data/multiendstack-django.sqlite MULTIENDSTACK_STATIC_DIR=/app/backend/static
COPY --chown=10001:10001 dist/backend/ /app/backend/
ENV PYTHONDONTWRITEBYTECODE=1
WORKDIR /app/backend
RUN pip install --no-cache-dir 'Django>=5.1,<6'
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["python3", "/app/backend/server.py"]
