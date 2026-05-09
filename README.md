<div align="center">

# CodeGraph

### Supercharge Claude Code with Semantic Code Intelligence

**94% fewer tool calls · 77% faster exploration · 100% local**

[![npm version](https://img.shields.io/npm/v/@colbymchenry/codegraph.svg)](https://www.npmjs.com/package/@colbymchenry/codegraph)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)

[![Windows](https://img.shields.io/badge/Windows-supported-blue.svg)](#)
[![macOS](https://img.shields.io/badge/macOS-supported-blue.svg)](#)
[![Linux](https://img.shields.io/badge/Linux-supported-blue.svg)](#)

<br />

### Get Started

```bash
npx @colbymchenry/codegraph
```

<sub>Interactive installer configures Claude Code automatically</sub>

![1_C_VYnhpys0UHrOuOgpgoyw](https://github.com/user-attachments/assets/f168182f-4d9a-44e0-94d7-08d018cc8a3a)

</div>

---

## Why CodeGraph?

When Claude Code explores a codebase, it spawns **Explore agents** that scan files with grep, glob, and Read — consuming tokens on every tool call.

**CodeGraph gives those agents a pre-indexed knowledge graph** — symbol relationships, call graphs, and code structure. Agents query the graph instantly instead of scanning files.

### Benchmark Results

Tested across 6 real-world codebases comparing Claude Code's Explore agent **with** and **without** CodeGraph:

> **Average: 92% fewer tool calls · 71% faster**

| Codebase | With CG | Without CG | Improvement |
|----------|---------|------------|-------------|
| **VS Code** · TypeScript | 3 calls, 17s | 52 calls, 1m 37s | **94% fewer · 82% faster** |
| **Excalidraw** · TypeScript | 3 calls, 29s | 47 calls, 1m 45s | **94% fewer · 72% faster** |
| **Claude Code** · Python + Rust | 3 calls, 39s | 40 calls, 1m 8s | **93% fewer · 43% faster** |
| **Claude Code** · Java | 1 call, 19s | 26 calls, 1m 22s | **96% fewer · 77% faster** |
| **Alamofire** · Swift | 3 calls, 22s | 32 calls, 1m 39s | **91% fewer · 78% faster** |
| **Swift Compiler** · Swift/C++ | 6 calls, 35s | 37 calls, 2m 8s | **84% fewer · 73% faster** |

<details>
<summary><strong>Full benchmark details</strong></summary>

All tests used Claude Opus 4.6 (1M context) with Claude Code v2.1.91. Each test spawned a single Explore agent with the same question.

**Queries used:**
| Codebase | Query |
|----------|-------|
| VS Code | "How does the extension host communicate with the main process?" |
| Excalidraw | "How does collaborative editing and real-time sync work?" |
| Claude Code (Python+Rust) | "How does tool execution work end to end?" |
| Claude Code (Java) | "How does tool execution work end to end?" |
| Alamofire | "Trace how a request flows from Session.request() through to the URLSession layer" |
| Swift Compiler | "How does the Swift compiler handle error diagnostics?" |

**With CodeGraph — the agent uses `codegraph_explore` and stops:**
| Codebase | Files Indexed | Nodes | Tool Uses | Tokens | Time | File Reads |
|----------|--------------|-------|-----------|--------|------|------------|
| VS Code (TypeScript) | 4,002 | 59,377 | 3 | 56.6k | 17s | 0 |
| Excalidraw (TypeScript) | 626 | 9,859 | 3 | 57.1k | 29s | 0 |
| Claude Code (Python+Rust) | 115 | 3,080 | 3 | 67.1k | 39s | 0 |
| Claude Code (Java) | — | — | 1 | 40.8k | 19s | 0 |
| Alamofire (Swift) | 102 | 2,624 | 3 | 57.3k | 22s | 0 |
| Swift Compiler (Swift/C++) | 25,874 | 272,898 | 6 | 77.4k | 35s | 0 |

**Without CodeGraph — the agent uses grep, find, ls, and Read extensively:**
| Codebase | Tool Uses | Tokens | Time | File Reads |
|----------|-----------|--------|------|------------|
| VS Code (TypeScript) | 52 | 89.4k | 1m 37s | ~15 |
| Excalidraw (TypeScript) | 47 | 77.9k | 1m 45s | ~20 |
| Claude Code (Python+Rust) | 40 | 69.3k | 1m 8s | ~15 |
| Claude Code (Java) | 26 | 73.3k | 1m 22s | ~15 |
| Alamofire (Swift) | 32 | 52.4k | 1m 39s | ~10 |
| Swift Compiler (Swift/C++) | 37 | 99.1k | 2m 8s | ~20 |

**Key observations:**
- With CodeGraph, the agent **never fell back to reading files** — it trusted the codegraph explore results completely
- Without CodeGraph, agents spent most of their time on discovery (find, ls, grep) before they could even start reading relevant code
- The Java codebase needed only **1 codegraph explore call** to answer the entire question
- Cross-language queries (Python+Rust) worked seamlessly — CodeGraph's graph traversal found connections across language boundaries
- The Swift benchmark (Alamofire) traced a **9-step call chain** from `Session.request()` to `URLSession.dataTask()` — CodeGraph's graph traversal at depth 3 captured the full chain in one explore call
- The **Swift Compiler** benchmark is the largest codebase tested (**25,874 files, 272,898 nodes**) — CodeGraph indexed it in under 4 minutes and the agent answered a complex cross-cutting question with **6 explore calls and zero file reads** in 35 seconds

</details>

---

## Key Features

| | |
|---|---|
| **Smart Context Building** | One tool call returns entry points, related symbols, and code snippets — no expensive exploration agents |
| **Full-Text Search** | Find code by name instantly across your entire codebase, powered by FTS5 |
| **Impact Analysis** | Trace callers, callees, and the full impact radius of any symbol before making changes |
| **Architecture Diagrams** | Generate system context, component, flow, and sequence diagrams from your code graph — D2 DSL with ASCII/SVG/PNG output |
| **Always Fresh** | File watcher uses native OS events (FSEvents/inotify/ReadDirectoryChangesW) with debounced auto-sync — the graph stays current as you code, zero config |
| **21+ Languages** | TypeScript, JavaScript, Python, Go, Rust, Java, C#, PHP, Ruby, C, C++, Swift, Kotlin, Dart, Svelte, Liquid, Pascal/Delphi, Zig, Objective-C |
| **100% Local** | No data leaves your machine. No API keys. No external services. SQLite database only |

---

## Quick Start

### 1. Run the Installer

```bash
npx @colbymchenry/codegraph
```

The installer will:
- Prompt to install `codegraph` globally
- Configure the MCP server in `~/.claude.json` (optional, CLI is the primary interface)
- Set up auto-allow permissions for CodeGraph tools
- Add global instructions to `~/.claude/CLAUDE.md`
- Optionally initialize your current project

### 2. Initialize Projects

```bash
cd your-project
codegraph init -i
```

That's it! Use `codegraph` CLI commands directly — no server restart needed. Code changes take effect after `npm run build`.

<details>
<summary><strong>CLI-First vs MCP</strong></summary>

CodeGraph is **CLI-first**: agents call `codegraph` commands via Bash, which is more token-efficient than MCP tool calls. `npm run build` makes changes take effect immediately — no server restart.

MCP mode is still available for tools that prefer it:
```bash
codegraph serve --mcp   # Start MCP server (optional)
```

</details>

<details>
<summary><strong>Manual Setup (Alternative)</strong></summary>

**Install globally:**
```bash
npm install -g @colbymchenry/codegraph
```

**Add to `~/.claude.json` (optional, for MCP mode):**
```json
{
  "mcpServers": {
    "codegraph": {
      "type": "stdio",
      "command": "codegraph",
      "args": ["serve", "--mcp"]
    }
  }
}
```

</details>

<details>
<summary><strong>Global Instructions Reference</strong></summary>

The installer automatically adds these instructions to `~/.claude/CLAUDE.md`:

```markdown
## CodeGraph

CodeGraph builds a semantic knowledge graph of codebases for faster, smarter code exploration.

### If `.codegraph/` exists in the project

CodeGraph is CLI-first — agents call `codegraph` commands via Bash, which is more token-efficient than MCP tool calls.

**NEVER call `codegraph explore` or `codegraph context` directly in the main session.** These commands return large amounts of source code that fills up main session context. Instead, ALWAYS spawn an Explore agent for any exploration question.

**When spawning Explore agents**, include this instruction in the prompt:

> This project has CodeGraph initialized (.codegraph/ exists). Use `codegraph explore` as your PRIMARY command — it returns full source code sections from all relevant files in one call.
>
> **Rules:**
> 1. Follow the explore call budget shown in the output — it scales automatically based on project size.
> 2. Do NOT re-read files that codegraph explore already returned source code for. The source sections are complete and authoritative.
> 3. Only fall back to grep/glob/read for files listed under "Additional relevant files" if you need more detail, or if codegraph returned no results.

**The main session may only use these lightweight commands directly** (for targeted lookups before making edits, not for exploration):

| Command | Use For |
|---------|---------|
| `codegraph query` | Find symbols by name |
| `codegraph callers` / `codegraph callees` | Trace call flow |
| `codegraph impact` | Check what's affected before editing |
| `codegraph node` | Get a single symbol's details |
| `codegraph architecture` | Understand project structure at different levels |

### If `.codegraph/` does NOT exist

At the start of a session, ask the user if they'd like to initialize CodeGraph:

"I notice this project doesn't have CodeGraph initialized. Would you like me to run `codegraph init -i` to build a code knowledge graph?"
```

</details>

---

## How It Works

```
┌─────────────────────────────────────────────────────────────────┐
│                        AI Agent                                  │
│                                                                  │
│  "Implement user authentication"                                 │
│           │                                                      │
│           ▼                                                      │
│  ┌─────────────────┐      ┌─────────────────┐                   │
│  │  Explore Agent  │ ──── │  Explore Agent  │                   │
│  └────────┬────────┘      └────────┬────────┘                   │
│           │                        │                             │
└───────────┼────────────────────────┼─────────────────────────────┘
            │                        │
            ▼                        ▼
┌───────────────────────────────────────────────────────────────────┐
│                     CodeGraph CLI                                  │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐               │
│  │   query     │  │   callers   │  │   explore   │               │
│  │  "auth"     │  │  "login()"  │  │  for task   │               │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘               │
│         │                │                │                       │
│  ┌─────────────┐         │                │                       │
│  │ architecture│         │                │                       │
│  │  D2 views   │         │                │                       │
│  └──────┬──────┘         │                │                       │
│         │                │                │                       │
│         └────────────────┼────────────────┘                       │
│                          ▼                                        │
│              ┌───────────────────────┐                            │
│              │   SQLite Graph DB     │                            │
│              │   • 387 symbols       │                            │
│              │   • 1,204 edges       │                            │
│              │   • Instant lookups   │                            │
│              └───────────────────────┘                            │
└───────────────────────────────────────────────────────────────────┘
```

1. **Extraction** — [tree-sitter](https://tree-sitter.github.io/) parses source code into ASTs. Language-specific queries extract nodes (functions, classes, methods) and edges (calls, imports, extends, implements).

2. **Storage** — Everything goes into a local SQLite database (`.codegraph/codegraph.db`) with FTS5 full-text search.

3. **Resolution** — After extraction, references are resolved: function calls → definitions, imports → source files, class inheritance, and framework-specific patterns.

4. **Architecture Detection** — Package manifests (Cargo.toml, package.json, pyproject.toml, build.zig.zon, etc.) are scanned to detect project structure, monorepo boundaries, and container roles. Results feed into architecture views rendered by D2.

5. **Auto-Sync** — The MCP server watches your project using native OS file events. Changes are debounced (2-second quiet window), filtered to source files only, and incrementally synced. For CLI usage, run `codegraph sync` after code changes to update the index.

---

## CLI Reference

```bash
codegraph                         # Run interactive installer
codegraph install                 # Run installer (explicit)
codegraph init [path]             # Initialize in a project (--index to also index)
codegraph uninit [path]           # Remove CodeGraph from a project (--force to skip prompt)
codegraph index [path]            # Full index (--force to re-index, --quiet for less output)
codegraph sync [path]             # Incremental update
codegraph status [path]           # Show statistics
codegraph query <search>          # Search symbols (--kind, --limit, --json)
codegraph files [path]            # Show file structure (--format, --filter, --max-depth, --json)
codegraph context <task>          # Build context for AI (--format, --max-nodes)
codegraph explore <query>         # Deep exploration with grouped source code (--max-files)
codegraph node <symbol>           # Get symbol details (--code for source, --json)
codegraph callers <symbol>        # Find callers (--depth, --limit, --json)
codegraph callees <symbol>        # Find callees (--depth, --limit, --json)
codegraph impact <symbol>         # Analyze change impact radius (--depth, --json)
codegraph architecture            # Generate architecture diagrams (D2)
codegraph affected [files...]     # Find test files affected by changes (see below)
codegraph serve --mcp             # Start MCP server (optional)
```

### `codegraph architecture`

Generates architecture diagrams using D2 DSL. Understand your project at different abstraction levels with ASCII, SVG, PNG, or D2 source output.

```bash
codegraph architecture --view context                                    # System overview + external dependencies
codegraph architecture --view container                                  # System overview + database markers
codegraph architecture --view component --scope src/mcp                  # Module-level class/interface structure
codegraph architecture --view code --scope src/mcp                       # Class-level code structure
codegraph architecture --view flow --entry-point handleSearch            # Call flow from entry point
codegraph architecture --view sequence --entry-point handleSearch        # Component interaction sequence
codegraph architecture --view context --format d2                        # D2 DSL source output
codegraph architecture --view component --scope src/mcp --format svg     # SVG image output
codegraph architecture --view container --format json                    # JSON structured output
```

| Option | Description | Default |
|--------|-------------|---------|
| `-v, --view <type>` | View type: context, container, component, code, flow, sequence | (required) |
| `-s, --scope <path>` | Module path (required for component/code) | — |
| `-e, --entry-point <symbol>` | Entry symbol name (required for flow/sequence) | — |
| `-d, --depth <n>` | Traversal depth for flow/sequence | `5` |
| `-n, --max-nodes <n>` | Max elements in diagram | `50` |
| `-f, --format <fmt>` | Output format: ascii, d2, svg, png, json | `ascii` |
| `-p, --path <path>` | Project path | current directory |

**Recommended exploration path**: `context` → `component -s <scope>` → `flow -e <symbol>`

### `codegraph affected`

Traces import dependencies transitively to find which test files are affected by changed source files.

```bash
codegraph affected src/utils.ts src/api.ts         # Pass files as arguments
git diff --name-only | codegraph affected --stdin   # Pipe from git diff
codegraph affected src/auth.ts --filter "e2e/*"     # Custom test file pattern
```

| Option | Description | Default |
|--------|-------------|---------|
| `--stdin` | Read file list from stdin | `false` |
| `-d, --depth <n>` | Max dependency traversal depth | `5` |
| `-f, --filter <glob>` | Custom glob to identify test files | auto-detect |
| `-j, --json` | Output as JSON | `false` |
| `-q, --quiet` | Output file paths only | `false` |

**CI/hook example:**

```bash
#!/usr/bin/env bash
AFFECTED=$(git diff --name-only HEAD | codegraph affected --stdin --quiet)
if [ -n "$AFFECTED" ]; then
  npx vitest run $AFFECTED
fi
```

---

## MCP Tools (Optional)

When running as an MCP server (`codegraph serve --mcp`), CodeGraph exposes these tools. **CLI commands are preferred** — they're more token-efficient and require no server process.

| Tool | Purpose |
|------|---------|
| `codegraph_search` | Find symbols by name across the codebase |
| `codegraph_context` | Build relevant code context for a task |
| `codegraph_explore` | Deep multi-file exploration with source code in a single call |
| `codegraph_callers` | Find what calls a function |
| `codegraph_callees` | Find what a function calls |
| `codegraph_impact` | Analyze what code is affected by changing a symbol |
| `codegraph_node` | Get details about a specific symbol (optionally with source code) |
| `codegraph_files` | Get indexed file structure (faster than filesystem scanning) |
| `codegraph_status` | Check index health and statistics |
| `codegraph_architecture` | Generate architecture diagrams — context, container, component, code, flow, sequence |

### `codegraph_architecture`

Generate architecture views for understanding project structure at different abstraction levels. Rendered using D2 DSL with multiple output formats.

| Parameter | Required | Description |
|-----------|----------|-------------|
| `view` | Yes | `context` \| `container` \| `component` \| `code` \| `flow` \| `sequence` |
| `format` | No | `d2` (default for AI agents), `ascii` (terminal text), `svg` (image), `json` (structured) |
| `scope` | For component/code | Directory path (e.g., `"src/mcp"`) |
| `entryPoint` | For flow/sequence | Function/method name (e.g., `"handleSearch"`) |
| `depth` | No | Traversal depth for flow/sequence (default: 5) |
| `maxNodes` | No | Max elements in diagram (default: 50) |
| `projectPath` | No | Path to a different indexed project |

**View Types:**

| View | What It Shows | Output |
|------|---------------|--------|
| `context` | System overview + directory-level dependencies + external deps | D2 diagram |
| `container` | System overview + database markers | D2 diagram |
| `component` | Module-level class/interface structure with `uses`/`implements` edges | D2 diagram |
| `code` | Class-level code structure | D2 diagram |
| `flow` | Call chain from an entry point | D2 diagram |
| `sequence` | Component interaction timeline | D2 sequence diagram |

---

## Library Usage

```typescript
import CodeGraph from '@colbymchenry/codegraph';

const cg = await CodeGraph.init('/path/to/project');
// Or: const cg = await CodeGraph.open('/path/to/project');

await cg.indexAll({
  onProgress: (p) => console.log(`${p.phase}: ${p.current}/${p.total}`)
});

const results = cg.searchNodes('UserService');
const callers = cg.getCallers(results[0].node.id);
const context = await cg.buildContext('fix login bug', { maxNodes: 20, includeCode: true, format: 'markdown' });
const impact = cg.getImpactRadius(results[0].node.id, 2);

// Architecture diagrams (D2)
const contextView = cg.getArchitecture({ view: 'context' });          // ASCII by default
const containerView = cg.getArchitecture({ view: 'container' });
const componentView = cg.getArchitecture({ view: 'component', scope: 'src/mcp' });
const codeView = cg.getArchitecture({ view: 'code', scope: 'src/mcp' });
const flowView = cg.getArchitecture({ view: 'flow', entryPoint: 'handleSearch' });
const sequenceView = cg.getArchitecture({ view: 'sequence', entryPoint: 'handleSearch', depth: 5 });
const d2View = cg.getArchitecture({ view: 'context', format: 'd2' });     // D2 DSL source
const svgView = cg.getArchitecture({ view: 'container', format: 'svg' }); // SVG image
const jsonView = cg.getArchitecture({ view: 'container', format: 'json' });  // JSON string

cg.watch();   // auto-sync on file changes
cg.unwatch(); // stop watching
cg.close();
```

---

## Configuration

The `.codegraph/config.json` file controls indexing:

```json
{
  "version": 1,
  "languages": ["typescript", "javascript"],
  "exclude": ["node_modules/**", "dist/**", "build/**", "*.min.js"],
  "frameworks": [],
  "maxFileSize": 1048576,
  "extractDocstrings": true,
  "trackCallSites": true
}
```

| Option | Description | Default |
|--------|-------------|---------|
| `languages` | Languages to index (auto-detected if empty) | `[]` |
| `exclude` | Glob patterns to ignore | `["node_modules/**", ...]` |
| `frameworks` | Framework hints for better resolution | `[]` |
| `maxFileSize` | Skip files larger than this (bytes) | `1048576` (1MB) |
| `extractDocstrings` | Extract docstrings from code | `true` |
| `trackCallSites` | Track call site locations | `true` |

## Supported Languages

| Language | Extension | Status |
|----------|-----------|--------|
| TypeScript | `.ts`, `.tsx` | Full support |
| JavaScript | `.js`, `.jsx`, `.mjs` | Full support |
| Python | `.py` | Full support |
| Go | `.go` | Full support |
| Rust | `.rs` | Full support |
| Java | `.java` | Full support |
| C# | `.cs` | Full support |
| PHP | `.php` | Full support |
| Ruby | `.rb` | Full support |
| C | `.c`, `.h` | Full support |
| C++ | `.cpp`, `.hpp`, `.cc` | Full support |
| Swift | `.swift` | Full support |
| Kotlin | `.kt`, `.kts` | Full support |
| Dart | `.dart` | Full support |
| Zig | `.zig` | Full support |
| Objective-C | `.m`, `.mm` | Full support |
| Svelte | `.svelte` | Full support (script extraction, Svelte 5 runes, SvelteKit routes) |
| Liquid | `.liquid` | Full support |
| Pascal / Delphi | `.pas`, `.dpr`, `.dpk`, `.lpr` | Full support (classes, records, interfaces, enums, DFM/FMX form files) |

## Troubleshooting

**"CodeGraph not initialized"** — Run `codegraph init` in your project directory first.

**Indexing is slow** — Check that `node_modules` and other large directories are excluded. Use `--quiet` to reduce output overhead.

**MCP server not connecting** — Ensure the project is initialized/indexed, verify the path in your MCP config, and check that `codegraph serve --mcp` works from the command line. Note: CLI commands (`codegraph query`, `codegraph explore`, etc.) work without the MCP server.

**Missing symbols** — Run `codegraph sync` to update the index after file changes. The MCP server also auto-syncs on save if running. Check that the file's language is supported and isn't excluded by config patterns.

## License

MIT

---

<div align="center">

**Made for the Claude Code community**

[Report Bug](https://github.com/colbymchenry/codegraph/issues) · [Request Feature](https://github.com/colbymchenry/codegraph/issues)

</div>
