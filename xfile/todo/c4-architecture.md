# C4 Architecture 输出功能 — 实施计划

> 创建时间: 2026-05-08
> 状态: 进行中

## 目标

为 CodeGraph 增加 C4 模型架构图输出能力，帮助 AI Coding Agent 和人类开发者了解项目代码结构和流程。

## 支持语言（8 种）

Zig（首选）, Rust, Python, JavaScript/TypeScript, Swift, Kotlin, Objective-C, C/C++

## 模块结构

```
src/architecture/
├── index.ts              # ArchitectureBuilder 公共 API (~200 行)
├── types.ts              # C4 模型 + PackageManifest 类型 (~150 行)
├── detector.ts           # 三层检测管线 (~300 行)
├── parsers/              # 包清单解析器
│   ├── index.ts          # 统一接口 + 注册 (~40 行)
│   ├── rust.ts           # Cargo.toml 解析 (~120 行)
│   ├── npm.ts            # package.json 解析 (~150 行)
│   ├── python.ts         # pyproject.toml 解析 (~120 行)
│   ├── zig.ts            # build.zig.zon 解析 (~120 行)
│   ├── swift.ts          # Package.swift 解析 (~130 行)
│   ├── kotlin.ts         # settings.gradle.kts 解析 (~100 行)
│   ├── cpp.ts            # CMake/Bazel 解析 (~150 行)
│   └── obj-c.ts          # Podfile/Cartfile 解析 (~100 行)
├── aggregator.ts         # 检测结果 → C4 模型聚合 (~400 行)
└── mermaid.ts            # Mermaid C4 渲染 (~350 行)
```

## 三层检测管线

| 层级 | 策略 | 置信度 | 适用场景 |
|------|------|--------|---------|
| Layer 1 | Package Manifest Detection | 0.95 | 中大型项目 |
| Layer 2 | Monorepo + Framework Detection | 0.85 | 所有项目 |
| Layer 3 | Directory Heuristics | 0.60 | 小型项目兜底 |

## 解析器分层

| 层级 | 语言 | 主清单文件 | 格式 | 可解析性 |
|------|------|-----------|------|---------|
| Tier 1 | Rust | Cargo.toml | TOML | 完全可解析 |
| Tier 1 | JS/TS | package.json | JSON | 完全可解析 |
| Tier 1 | Python | pyproject.toml | TOML | 完全可解析 |
| Tier 2 | Zig | build.zig.zon | ZON | 自定义解析器 |
| Tier 2 | Swift | Package.swift | Swift DSL | 正则提取 |
| Tier 3 | Kotlin | settings.gradle.kts | Kotlin DSL | 仅 include() |
| Tier 3 | C/C++ | CMakeLists.txt/BUILD | CMake/Starlark | 仅 add_subdirectory/deps |
| Tier 3 | Obj-C | Podfile/Cartfile | Ruby DSL/文本 | 仅 target/pod |

## C4 视图

| 视图 | Mermaid 类型 | 说明 |
|------|-------------|------|
| Context | flowchart LR | 系统全景 + 外部依赖 |
| Container | flowchart TB | 部署单元 + 技术栈 |
| Component | flowchart TB | 模块架构 + 公共 API |
| Code | classDiagram | 类/接口继承关系 |
| Flow | flowchart TD | 调用链流程 |
| Sequence | sequenceDiagram | 组件间交互时序 |

## 实施阶段

- [x] Phase 1: 基础层 — types.ts + parsers/index.ts
- [x] Phase 2: Tier 1 解析器 — rust.ts + npm.ts + python.ts
- [x] Phase 3: Tier 2 解析器 — zig.ts + swift.ts
- [x] Phase 4: Tier 3 解析器 — kotlin.ts + cpp.ts + obj-c.ts
- [x] Phase 5: 检测管线 detector.ts + 聚合器 aggregator.ts
- [x] Phase 6: Mermaid 渲染 mermaid.ts
- [x] Phase 7: 集成 + 测试 — ArchitectureBuilder + CodeGraph + MCP + CLI

## 关键设计决策

1. Container 边界由 PackageManifest 决定，不用目录猜测
2. 三层管线：高置信度层覆盖低置信度层
3. 不执行任何代码，纯静态解析
4. Mermaid + JSON 双格式输出
5. 每个 C4Model 携带 DetectionResult 元数据，AI Agent 可判断推断可信度
6. 新增单个 MCP 工具 codegraph_architecture，通过 view 参数区分视图类型

## MCP 工具设计

```
codegraph_architecture
  view: context|container|component|code|flow|sequence (required)
  format: mermaid|json (default: mermaid)
  scope: string (for component/code/flow/sequence)
  entryPoint: string (for flow/sequence)
  depth: number (default: 3)
  maxNodes: number (default: 50)
  projectPath: string (optional, cross-project)
```

## 集成修改点

1. `src/index.ts` — CodeGraph 类新增 getArchitecture() 方法
2. `src/mcp/tools.ts` — 新增 codegraph_architecture 工具 + handler
3. `src/bin/codegraph.ts` — 新增 architecture CLI 命令
