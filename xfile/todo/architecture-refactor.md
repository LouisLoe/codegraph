# CodeGraph Architecture 工具重构计划

> ✅ **已完成** - 2026-05-16
> 文档已更新：AGENTS.md、CHANGELOG.md

## 背景与决策

当前 `architecture` 工具有 7 个视图：`context`、`container`、`component`、`code`、`layered`、`flow`、`sequence`。
其中前 5 个在实现上几乎完全共用一个 `generateArchitectureD2()` 入口，通过 `scope` 参数和目录数量隐式切换“目录级”或“符号级”输出。

**决策：删除 `context/container/component/code/layered`，重建一个统一的 `architecture` 视图。**

理由：
- 这不是对外发布的工具，目前处于 beta 状态，无需考虑向后兼容。
- 工具初衷就是“完整呈现代码整体和不同组件的架构”，分裂的视图反而让用户困惑。
- 合并后，`architecture` 默认输出就是最佳完整架构图；指定 `scope` 时输出组件边界架构图。
- `flow` 和 `sequence` 保留但暂不优化。

---

## 新目标：Architecture 视图

CodeGraph 架构工具最终只保留 3 类图：

| 图 | 用途 |
|---|---|
| `architecture` | 统一架构图。默认整体架构；指定 `scope` 时展示组件边界架构 |
| `flow` | 从入口符号出发的调用/控制流图（暂不优化） |
| `sequence` | 时序图（暂不优化） |

---

## 新行为定义

### 无 scope（默认整体架构）

输出：
- 外部依赖 / 调用者
- 内部组件 + 子模块（两层）
- 功能/能力域分组
- 结构依赖边
- 核心控制流 / 数据流（高亮）
- 每个组件的重要符号标注

### 有 scope（组件边界架构）

输出：
- 该组件的外部调用者
- 该组件的外部依赖
- 内部模块 + 子模块（两层）
- 功能/能力域分组
- 跨边界边
- 核心控制流 / 数据流
- 重要符号标注

---

## 新 CLI 设计

保留 3 个命令：

```bash
codegraph architecture [options]
codegraph flow --entry-point <symbol> [options]
codegraph sequence --entry-point <symbol> [options]
```

`architecture` 参数：

```bash
-s, --scope <path>        指定组件/目录，生成 scoped 架构图
-f, --format <format>     d2 | ascii | svg | png | json
-n, --max-nodes <number>  最大节点数
--max-depth <number>      内部子模块深度，默认 2
--symbols <mode>          none | important | all，默认 important
-p, --path <path>         项目路径
```

---

## 新 MCP 设计

删除 `view` 参数，保留/新增 3 个 MCP 工具：

```text
codegraph_architecture
codegraph_flow
codegraph_sequence
```

`codegraph_architecture` 输入：

```ts
{
  scope?: string
  format?: 'd2' | 'ascii' | 'svg' | 'png' | 'json'
  maxNodes?: number
  maxDepth?: number   // 默认 2
  symbols?: 'none' | 'important' | 'all'
  projectPath?: string
}
```

---

## 核心内部改造

### 1. 新增统一中间模型

不要再在 `d2-generator.ts` 里边分析边拼字符串。

新增文件：`src/architecture/model.ts`

```ts
interface ArchitectureModel {
  root: ArchitectureBoundary
  groups: ArchitectureGroup[]
  components: ArchitectureComponent[]
  externalNodes: ExternalNode[]
  edges: ArchitectureEdge[]
  flows: ArchitectureFlow[]
  symbols: ImportantSymbol[]
}

interface ArchitectureGroup {
  id: string
  label: string
  kind: 'entry' | 'interface' | 'domain' | 'feature' | 'policy' | 'analysis' | 'storage' | 'foundation' | 'external' | 'unknown'
  componentIds: string[]
  confidence: number
}

interface ArchitectureComponent {
  id: string
  label: string
  path: string
  role: string
  nodeCount: number
  subcomponents: ArchitectureSubcomponent[]  // 最多两层
}

interface ArchitectureSubcomponent {
  id: string
  label: string
  path: string
  nodeCount: number
}

interface ArchitectureEdge {
  source: string
  target: string
  kind: 'depends_on' | 'calls' | 'imports' | 'uses_external' | 'data_flow' | 'control_flow'
  weight: number
  label?: string
  highlighted?: boolean
}

interface ImportantSymbol {
  name: string
  kind: string
  filePath: string
  line?: number
  componentId: string
  reason: 'entry_point' | 'exported_api' | 'high_fan_in' | 'high_fan_out' | 'public_type'
}
```

### 2. 新增模型构建器

文件：`src/architecture/model-builder.ts`

职责：
- 无 `scope` 时构建整体架构模型
- 有 `scope` 时构建组件边界模型
- 统一外部依赖、内部组件、分组、边、符号、流
- 替代当前 `generateArchitectureD2()` 中“root scope 或子目录 >=3 就目录图，否则符号图”的隐式逻辑

### 3. 新增功能分组检测器

文件：`src/architecture/group-detector.ts`

分组不基于 Phase，而基于功能/能力域。

输入来源（按优先级）：
1. 目录命名启发：`cli`、`api`、`routes` → entry；`storage`、`db` → storage；`rules`、`analyzers` → analysis
2. 包/框架检测：express → api_server，react → web_frontend
3. 文件依赖拓扑：强关联模块合并为同一功能域
4. 入口文件导出关系：`lib.zig` 中按导入块聚合
5. 注释辅助：如 `// Phase 6: Rule Engine` 可作为 label hint，但不作为唯一分组依据

预期分组（AgentHarness）：

```text
Entry / Interface
- cli
- ipc

Episode Engine
- episodes
- harness

Rule & Analyzer Engine
- rules
- analyzers
  - zig
  - generic

Safety / Policy
- safety
- profile

Neural Graph
- neuron
- events

Infrastructure / Foundation
- storage
- core
- config
```

### 4. 子模块固定两层

只支持：

```text
组件
└── 子模块
```

例如：

```text
analyzers
- zig
- generic
```

不展开到文件级，除非用重要符号标注。

### 5. 重要符号标注

架构图不是代码细节图，但需要显示关键结构信息。

标注规则：
- `main`
- CLI command handler
- IPC handler
- exported public functions
- public struct / class / interface
- 高 fan-in / 高 fan-out 符号
- 每个组件最多 2-4 个重要符号

D2 label 格式：

```
analyzers\n374 nodes\nAnalyzer, Registry, Finding
```

ASCII 下控制长度，避免炸图。

### 6. 核心控制/数据流

架构图里要区分两类边：

结构依赖（细线、默认灰色）：
```text
rules -> storage: depends on
```

关键控制/数据流（粗线、高亮色）：
```text
cli -> episodes: command flow
episodes -> rules: rule generation
rules -> analyzers: analysis flow
```

实现策略：
1. 从入口模块识别入口符号：`main`、CLI command、handler、route、exported API
2. BFS 调用图，映射到组件/分组级别
3. 过滤基础设施噪声：`core`、`config`、`storage`、`util`
4. 只保留跨组件/跨分组主路径
5. 最多高亮 5-8 条核心流

---

## D2 渲染策略

`xfile/knowledge.md` 已记录 D2 ASCII 对嵌套容器 + 跨容器边支持很差，会产生重复节点。

必须分两套渲染：

| format | 策略 |
|---|---|
| `d2` / `svg` / `png` / `json` | 使用嵌套容器，完整表达分组和层次 |
| `ascii` | 使用 flat DSL，通过 label 表达分组，避免 D2 重复节点 |

不要让一个 D2 DSL 同时服务所有格式。

---

## 文件改造清单

| 文件 | 动作 |
|---|---|
| `src/architecture/types.ts` | 删除旧 `C4View`，新增统一架构模型类型 |
| `src/architecture/index.ts` | 删除旧 view 分流，改成 architecture/flow/sequence 三类入口 |
| `src/architecture/d2-generator.ts` | 拆分或重写为 model renderer |
| `src/architecture/model.ts` | 新增，统一架构模型类型定义 |
| `src/architecture/model-builder.ts` | 新增，构建统一架构模型 |
| `src/architecture/group-detector.ts` | 新增，功能/能力分组 |
| `src/architecture/flow-summarizer.ts` | 新增，架构级核心流摘要 |
| `src/architecture/d2-renderer.ts` | 基本保留，只接收新的 D2 输出 |
| `src/mcp/tools.ts` | 删除 `view` 参数，拆分 architecture/flow/sequence 工具 |
| `src/bin/codegraph.ts` | 重做 CLI 命令 |

---

## 实施顺序

1. 定义 `ArchitectureModel` 类型
2. 实现整体架构模型构建（无 scope）
3. 实现 scoped 组件边界模型构建（有 scope）
4. 实现功能分组检测
5. 实现两层子模块提取
6. 实现重要符号选择
7. 实现结构依赖边
8. 实现核心控制/数据流摘要
9. 实现 nested D2 renderer（d2/svg/png/json）
10. 实现 flat ASCII renderer（ascii）
11. 改 CLI
12. 改 MCP
13. 用 AgentHarness 重新索引并验证输出

---

## 验收标准

### 测试 1：整体架构图

```bash
codegraph architecture --path /Users/luyi/Documents/Workspace/TurboQuant/agent/agentharness --format d2
```

期望输出：
- 包含外部依赖（如 `sqlite3`）
- 内部组件按功能域分组
- `analyzers` 包含子模块 `zig` 和 `generic`
- 关键控制流高亮（如 `cli -> episodes -> rules -> analyzers`）
- 重要符号标注（如 `main`、`run`、`Analyzer`）
- 分层清晰，上下方向合理

### 测试 2：组件边界架构图

```bash
codegraph architecture --scope core/src/analyzers --path /Users/luyi/Documents/Workspace/TurboQuant/agent/agentharness --format d2
```

期望输出：
- 外部调用者：`cli`、`episodes`、`rules`
- 内部模块：`analyzers`、`zig`、`generic`
- 外部依赖：`core`、`storage`
- 重要符号：`Analyzer`、`Registry`、`Finding`
- 关键流：谁调用 analyzers，analyzers 输出到哪里

### 测试 3：ASCII 输出

```bash
codegraph architecture --format ascii
```

期望输出：
- 扁平布局，无嵌套容器
- 通过 label 和连接线清晰表达分组和依赖
- 不重复节点，可读性好

---

## 注意事项

- D2 ASCII 渲染的已知限制已在 `xfile/knowledge.md` 中记录，nested D2 必须避免用于 ascii。
- `tree-sitter-wasms` Zig 语法版本早于 Zig 0.16，但核心语法（fn, struct, enum, call）未变，不影响提取功能。
- Node 24 + web-tree-sitter 内存泄漏问题已通过按语言隔离 Worker 缓解，开发时注意不在主线程中做大规模语法解析。
