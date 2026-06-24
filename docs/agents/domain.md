# Domain Documentation

**Layout:** Single-context

This repository follows a single-context layout with domain documentation at the repo root.

## Domain Context

**Location:** `CONTEXT.md` (repo root, to be created when needed)

The `CONTEXT.md` file contains the project's domain language for AI agents — core concepts, terminology, and boundaries. For kōsen, this might include:

- What a "torrent engine" is vs a "stream key"
- The difference between Direct MP4 and HLS transcoding modes
- What "infoHash" represents
- User roles, auth model, and playback lifecycle
- System boundaries: what kōsen does and doesn't do

Skills like `improve-codebase-architecture`, `diagnose`, and `tdd` read this file to learn the domain vocabulary before making suggestions.

## Architectural Decision Records

**Location:** `docs/decisions.md`

Architectural decisions are documented in a single file at `docs/decisions.md`, which follows the ADR pattern (Context → Decision → Consequences per entry). This is the primary source of past architectural rationale for this repo.

### Consumer Rules for Skills

When engineering skills need domain context:

1. **First**, check if `CONTEXT.md` exists at repo root
2. **Then**, read `docs/decisions.md` for past architectural rationale
3. **Fallback**, read `docs/architecture.md` for implementation-level context

### Note on `docs/adr/`

This repo does not use an `docs/adr/` directory. All architectural decisions live in `docs/decisions.md`. No migration is needed.
