#!/usr/bin/env python3
"""Scan the website codebase and regenerate the architecture knowledge graph.

Paths are resolved from this file, so the script works from any checkout.
Generator failures are fatal: no ``|| true`` masking.

Usage:
    python3 scripts/sync_graph_with_code.py          # regenerate + verify
    python3 scripts/sync_graph_with_code.py --check  # verify inventory only
"""

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

WEBSITE_DIR = Path(__file__).resolve().parents[1]
RETRIEVER_DIR = WEBSITE_DIR.parent / "retriever"
VAULT_DIR = WEBSITE_DIR.parent / "Prateek_Ecosystem_Vault"
DOCS_DIR = WEBSITE_DIR / "docs"
NODES_DIR = DOCS_DIR / "architecture_nodes"

GENERATOR_SCRIPTS = [
    "generate_architecture_nodes.py",
    "upgrade_architecture_nodes.py",
    "enrich_docs_links.py",
    "create_architecture_canvas.py",
    "create_subsystem_canvases.py",
    "generate_architecture_index.py",
    "audit_contracts.py",
    "generate_architecture_map.py",
]


def scan_app_routes() -> list[str]:
    routes = []
    app_dir = WEBSITE_DIR / "src" / "app"
    for page_file in app_dir.rglob("page.tsx"):
        rel = page_file.parent.relative_to(app_dir)
        route_path = "/" if str(rel) == "." else f"/{rel}"
        routes.append(route_path)
    return sorted(routes)


def scan_api_routes() -> list[str]:
    apis = []
    api_dir = WEBSITE_DIR / "src" / "app" / "api"
    for route_file in api_dir.rglob("route.ts"):
        rel = route_file.parent.relative_to(api_dir)
        apis.append(f"/api/{rel}")
    return sorted(apis)


def verify_inventory(app_routes: list[str], api_routes: list[str]) -> None:
    if not app_routes:
        raise SystemExit("✗ No App Router pages found; scanner did not run.")
    if not api_routes:
        raise SystemExit("✗ No API route handlers found; scanner did not run.")


def run_generator(script_name: str) -> None:
    script = WEBSITE_DIR / "scripts" / script_name
    if not script.is_file():
        raise SystemExit(f"✗ Missing generator script: {script}")

    result = subprocess.run(
        [sys.executable, str(script)],
        cwd=WEBSITE_DIR,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.stdout:
        print(result.stdout, end="")
    if result.returncode != 0:
        if result.stderr:
            print(result.stderr, file=sys.stderr, end="")
        raise SystemExit(f"✗ {script_name} failed with exit code {result.returncode}")


def verify_generated_artifacts() -> None:
    if not NODES_DIR.is_dir() or not any(NODES_DIR.glob("*.md")):
        raise SystemExit(f"✗ Architecture node inventory is empty: {NODES_DIR}")

    required = [
        DOCS_DIR / "00_ARCHITECTURE_INDEX.md",
        DOCS_DIR / "MASTER_ARCHITECTURE_MAP.canvas",
    ]
    missing = [str(path) for path in required if not path.exists()]
    if missing:
        raise SystemExit(f"✗ Generated architecture artifacts missing: {missing}")


def sync_to_vault() -> None:
    if not VAULT_DIR.is_dir():
        print(f"ℹ Vault not found at {VAULT_DIR}; skipping vault sync.")
        return

    runbooks_dir = VAULT_DIR / "runbooks"
    runbooks_dir.mkdir(exist_ok=True)

    sources = list((DOCS_DIR / "runbooks").glob("*.md"))
    retriever_runbooks = RETRIEVER_DIR / "docs" / "runbooks"
    if retriever_runbooks.is_dir():
        sources.extend(retriever_runbooks.glob("*.md"))
    for runbook in sources:
        shutil.copy2(runbook, runbooks_dir / runbook.name)

    index = DOCS_DIR / "00_ARCHITECTURE_INDEX.md"
    if index.exists():
        content = index.read_text(encoding="utf-8").replace(
            "(architecture_nodes/", "(Prateek_Website/architecture_nodes/"
        )
        (VAULT_DIR / "00_ARCHITECTURE_INDEX.md").write_text(content, encoding="utf-8")
    print(f"✓ Synced {len(sources)} runbook(s) and the architecture index to the vault")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify route/file inventory only; do not regenerate artifacts.",
    )
    args = parser.parse_args()

    print("🔍 Scanning codebase AST, App Router routes, and API endpoints...")
    app_routes = scan_app_routes()
    api_routes = scan_api_routes()
    print(f"✓ Detected {len(app_routes)} App Router routes: {', '.join(app_routes)}")
    print(
        f"✓ Detected {len(api_routes)} API route handlers: {', '.join(api_routes[:5])}..."
    )
    verify_inventory(app_routes, api_routes)

    if args.check:
        verify_generated_artifacts()
        print("✓ Check passed: inventory and generated artifacts are present.")
        return

    for script_name in GENERATOR_SCRIPTS:
        print(f"\n▶ {script_name}")
        run_generator(script_name)

    verify_generated_artifacts()
    sync_to_vault()
    print("\n✨ Codebase and Architecture Knowledge Graph are synchronized!")


if __name__ == "__main__":
    main()
