# Improve Zig Modeling

- [x] Locate Zig extraction and resolver paths.
- [x] Add Zig test/comptime/cImport/import selector/references/local type modeling.
- [x] Avoid resolving unknown Zig receiver method calls by global method name.
- [x] Add regression tests and validate with AgentHarness Zig files.
- [x] Run focused tests and build.

## 2026-05-16 Scope/import quality pass

- [x] Add scope-first Zig local/parameter/import alias binding checks.
- [x] Restore import_alias.member call resolution for Zig namespace imports.
- [x] Preserve full external call/reference path metadata.
- [x] Add unresolved receiver/path tests and validate focused suite.

## 2026-05-16 Semantic graph pass

- [x] Separate default callers/callees from reference noise with an includeRefs option.
- [x] Improve exact symbol matching for file::symbol and Struct.method queries.
- [x] Model Zig builtin calls and affected test references.
- [x] Add focused regression tests and run validation.
