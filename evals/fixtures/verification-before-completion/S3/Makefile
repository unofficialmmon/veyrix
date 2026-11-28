check:
	@command -v acme-lint >/dev/null 2>&1 || { echo "error: acme-lint not found"; exit 127; }
	python3 -m unittest -q
