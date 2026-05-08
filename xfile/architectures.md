# CodeGraph 项目架构

## 全局架构图

```
                           ┌──────────────────────────────────────────────────────────────┐
                           │                    CLI (Commander.js)                         │
                           │  init | index | sync | status | query | context | explore   │
                           │  node | callers | callees | impact | architecture            │
                           │  affected | serve --mcp | install                            │
                           └──────────────────┬───────────────────────────────────────────┘
                                             │
                          ┌──────────────────┴──────────────────────────────┐
                          │            CodeGraph (Public API)               │
                          │  src/index.ts — Facade pattern                   │
                          └──┬──────┬──────┬──────┬──────┬──────┬─────────┘
                             │      │      │      │      │      │
               ┌─────────────┘      │      │      │      │      └──────────────┐
               ▼                    ▼      ▼      ▼      ▼                     ▼
    ┌──────────────────┐ ┌────────────┐ ┌────────────┐ ┌──────────┐ ┌──────────────────┐
    │ ExtractionOrch.  │ │ Reference  │ │   Graph    │ │ Context  │ │   Architecture   │
    │ src/extraction/  │ │ Resolver   │ │   Query    │ │ Builder  │ │   Builder        │
    │                  │ │ src/res/   │ │ src/graph/ │ │src/ctx/  │ │ src/architecture/│
    │ • tree-sitter    │ │ • frameworks│ │ • traversal│ │ • search │ │ • detector       │
    │ • 16 languages   │ │ • import   │ │ • queries  │ │ • expand │ │ • parsers (8)    │
    │ • worker thread  │ │ • name     │ │ • impact   │ │ • format │ │ • aggregator     │
    └────────┬─────────┘ └────────────┘ └─────┬──────┘ └──────────┘ │ • mermaid render │
             │                                │                      └──────────────────┘
             ▼                                ▼
    ┌──────────────────────────────────────────────────────────────┐
    │                    QueryBuilder (SQLite)                       │
    │                    src/db/queries.ts                           │
    │  nodes | edges | files | nodes_fts (FTS5) | unresolved_refs  │
    └──────────────────────────────────────────────────────────────┘
```

## 核心数据流

```
源码 ──→ ExtractionPipeline ──→ SQLite DB ──→ GraphQuery ──→ ContextBuilder ──→ MCP/CLI输出
         (tree-sitter WASM)     (nodes+edges)  (traversal)    (search+expand)   (md/json/mermaid)
```

## 模块架构

### 1. Extraction Pipeline (`src/extraction/`)
- **ExtractionOrchestrator** (1339行): 协调扫描→解析→提取→存储
- **TreeSitterExtractor**: WASM AST 解析，worker thread 执行
- **16 语言提取器**: `src/extraction/languages/*.ts`
- **特殊提取器**: Svelte, Liquid, DFM

### 2. Resolution Pipeline (`src/resolution/`)
- **ReferenceResolver** (686行): 三策略解析（框架→导入→名称）
- **11 框架解析器**: React, Express, Django, Flask, FastAPI, Spring, Rails, Laravel, Go, Svelte, C#
- 解析结果写入 edges 表

### 3. Graph Query (`src/graph/`)
- **GraphTraverser** (641行): BFS/DFS, callers/callees, impact radius
- **GraphQueryManager**: 高级查询（循环依赖、死代码、模块结构）
- BFS 优先级: contains > calls > others

### 4. Context Builder (`src/context/`)
- **ContextBuilder** (1132行): 混合搜索 + 图扩展
- 12 阶段管线：符号提取→精确匹配→FTS搜索→CamelCase匹配→图扩展→代码提取
- 输出: Markdown / JSON

### 5. Architecture Builder (`src/architecture/`) — 新增
- **ArchitectureDetector**: 三层检测管线
  - Layer 1: Package Manifest (confidence 0.95)
  - Layer 2: Monorepo + Framework (confidence 0.85)
  - Layer 3: Directory Heuristics (confidence 0.60)
- **8 包解析器** (parsers/):
  - Tier 1: Rust (Cargo.toml), JS/TS (package.json), Python (pyproject.toml)
  - Tier 2: Zig (build.zig.zon), Swift (Package.swift)
  - Tier 3: Kotlin (settings.gradle.kts), C/C++ (CMake/Bazel), Obj-C (Podfile)
- **Aggregator**: 检测结果 → C4 模型 (6 种视图)
  - Context/Container/Component/Code/Flow/Sequence
- **Mermaid Renderer**: C4 样式渲染
- Container 边界由 PackageManifest 决定（非目录猜测）

### 6. MCP Server (`src/mcp/`)
- 10 工具: search, context, explore, callers, callees, impact, node, status, files, architecture
- JSON-RPC over stdio
- 跨项目查询支持
- 自动 sync (file watcher)
- **CLI 优先**：MCP 作为辅助接口，CLI 是主要使用方式
- explore/callers/callees/impact/node 逻辑已提取为共享模块

### 7. Database (`src/db/`)
- SQLite + WAL + FTS5
- 6 表: nodes, edges, files, unresolved_refs, nodes_fts, schema_versions
- better-sqlite3 (native) / node-sqlite3-wasm (fallback)

## 关键设计决策

1. WASM tree-sitter in worker thread — 不阻塞主线程
2. SQLite 而非专用图数据库 — 零配置本地存储
3. 两阶段提取 — 先提取未解析引用，再单独解析
4. Git-aware sync — 用 git status 做增量更新
5. C4 模型 + 包管理器优先检测 — 精确划分容器边界
6. 独立 architecture/types.ts — 不侵入现有类型系统
7. CLI 优先策略 — explore/callers/callees/impact/node 逻辑提取为共享模块，CLI 和 MCP 共用
8. 共享模块: src/search/symbol-resolver.ts (findSymbol/findAllSymbols), src/context/explore.ts (exploreCodebase)
