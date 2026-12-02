.PHONY: dev build test check lint format

dev:
	python3 server.py

build:
	python3 build.py

test:
	python3 -m unittest discover -s tests

check:
	python3 -m py_compile server.py app/server.py app/handlers.py app/db.py

lint:
	ruff check .

format:
	ruff format .