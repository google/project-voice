# Project VOICE

*   This project has a Node.js frontend (Lit) and a Python backend.
*   This project uses `uv` for Python package management.
*   To build and run locally:
    ```bash
    npm i
    npm run dev
    ```

## AI Agent Documentation Protocol
When contributing to Project VOICE:
1. **Consult Docs First**: Check [`docs/INDEX.md`](docs/INDEX.md) to locate existing architectural boundaries, feature contracts, and runbooks before designing changes.
2. **Synchronize Docs**: For non-trivial modifications altering architecture, features, workflows, APIs, or operational runbooks, update living documents in `docs/` in-place (updating `last_verified` and frontmatter metadata).
3. **Living Truth**: Keep living architecture and feature specs in sync with git HEAD; update existing documentation in-place rather than creating abandoned proposal documents.

## License Headers
* When creating any new files, always add the Google Apache 2.0 license header at the top.
