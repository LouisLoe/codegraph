# Architecture 工具重构方案

> ✅ **已完成** - 2026-05-16
> 
> 严格遵循 `xfile/todo/architecture-refactor.md` 要求
> 采用 AI 式开发：模块一次成型，最后拼接
> 不采用人类逐步迭代方式

---

## 修正版原则

- **严格只按** `xfile/todo/architecture-refactor.md` 执行
- **不再参考** 已删除的 `d2-architecture-refactor.md`
- **不做旧 `view` 兼容**：删除 `context/container/component/code/layered`，不做映射
- **一步到位**：每个模块一次性完成，最后拼接验证
- **契约优先**：先冻结类型和接口，再并行实现模块

---

## 总体方案

目标：直接替换旧 architecture 工具为统一新架构

| 图类型 | 新入口 | 说明 |
|--------|--------|------|
| `architecture` | `codegraph architecture` / `codegraph_architecture` | 统一架构图，无 scope 看整体，有 scope 看组件边界 |
| `flow` | `codegraph flow` / `codegraph_flow` | 保留现有能力，暂不优化 |
| `sequence` | `codegraph sequence` / `codegraph_sequence` | 保留现有能力，暂不优化 |

核心数据流：

```text
CodeGraph DB / AggregationContext
        ↓
ArchitectureModelBuilder
        ↓
ArchitectureModel
        ↓
D2 Renderers
        ↓
CLI / MCP / API
```

---

## 模块契约（Batch 0）

### ArchitectureOptions

```ts
{
  scope?: string              // 组件/目录路径，指定时生成 scoped 架构图
  format?: 'd2' | 'ascii' | 'svg' | 'png' | 'json'
  maxNodes?: number           // 最大节点数，默认 50
  maxDepth?: number           // 子模块深度，默认 2
  symbols?: 'none' | 'important' | 'all'  // 符号模式，默认 important
  projectPath?: string
}
```

### ArchitectureModel（唯一 IR）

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

### ArchitectureContext（数据访问契约）

Builder 需要的访问能力：

```ts
interface ArchitectureContext {
  // 节点查询
  getNodesByKind(kind: string): Node[]
  getNodesInFile(filePath: string): Node[]
  getAllNodes(): Node[]
  
  // 模块结构
  getModuleStructure(): Map<string, string[]>
  getTopLevelDirs(scopeDir: string): string[]
  
  // 依赖关系
  getFileDependencies(filePath: string): string[]
  getFileDependents(filePath: string): string[]
  getOutgoingEdges(nodeId: string): Edge[]
  getIncomingEdges(nodeId: string): Edge[]
  
  // 调用和层级
  traverseBFS(startId: string, options: any): { nodes: Map<string, Node>, edges: Edge[], roots: string[] }
  getChildren(nodeId: string): Node[]
  getExportedSymbols(filePath: string): SymbolInfo[]
  
  // 指标计算
  getNodeMetrics(nodeId: string): { fanIn: number, fanOut: number }
  
  // 统计
  getStats(): { nodeCount: number, fileCount: number }
  getAllFilePaths(): string[]
}
```

### ArchitectureRenderer

```ts
function renderArchitectureModel(
  model: ArchitectureModel,
  format: 'd2' | 'ascii' | 'svg' | 'png' | 'json',
  options?: any
): string

// nested renderer 用于 d2/svg/png/json
// flat renderer 用于 ascii
```

---

## 关键设计

### 1. ArchitectureModel 是唯一 IR

**`json` 格式输出 `ArchitectureModel`，不是 `{ d2: string }`**

原因：
- 新文档明确要求新增统一中间模型
- JSON 服务机器消费和调试
- D2 只是渲染产物
- 不应让 renderer 直接访问 DB

### 2. 整体架构和 scoped 架构共用 builder

同一个 `ArchitectureModelBuilder.buildArchitectureModel({ scope, maxNodes, maxDepth, symbols })`：

**无 `scope`（整体架构）：**
- root = project
- components = 顶层内部组件 + 两层子模块
- externalNodes = 外部依赖
- groups = 功能/能力域分组
- edges = 结构依赖 + 高亮核心流
- symbols = 每组件 2-4 个重要符号

**有 `scope`（组件边界架构）：**
- root = scoped boundary
- components = scope 内模块 + 两层子模块
- externalNodes = 外部调用者 + 外部依赖
- edges = 跨边界边 + 内部结构边 + 核心流
- symbols = scope 内重要符号

### 3. ASCII 与 D2 分开生成

**一个 DSL 不能同时服务所有格式**

| format | DSL 策略 |
|--------|---------|
| `d2` / `svg` / `png` | nested DSL，有 group/container，可嵌套 |
| `ascii` | flat DSL，无嵌套容器，无 class shape，label 单行，最多 10-12 节点 |

ASCII 限制硬编码：
- 最多 10-12 主要节点
- 所有 label 单行（不用 `\n`）
- 不使用嵌套 container
- 不使用 `shape: class` 展示成员
- 节点超限用摘要替代

### 4. 保留 flow/sequence，只拆入口

本次只做：
- CLI/MCP/API 入口拆分
- 现有 `generateFlowD2`、`generateSequenceD2` 保留
- 不把 flow/sequence 混入 architecture model 重构

原因：文档要求 `flow` 和 `sequence` 保留但暂不优化

### 5. 不做旧 view 兼容

删除：
- `C4View` 类型
- `context/container/component/code/layered`
- MCP `view` 参数
- CLI `--view`

旧参数调用应直接报错，显示新命令提示

---

## AI 式执行计划（批次并行）

### Batch 0: 契约冻结（主线程）

一次性完成类型和接口设计，冻结契约供后续模块依赖：

| 契约 | 内容 | 输出 |
|------|------|------|
| ArchitectureOptions | scope/format/maxNodes/maxDepth/symbols | 类型定义 |
| ArchitectureModel | 完整 IR 结构 | 类型定义 |
| ArchitectureContext | builder 所需数据访问方法 | 接口定义 |
| ArchitectureRenderer | renderArchitectureModel 签名 | 函数签名 |

完成标准：
- [ ] `src/architecture/model.ts` 包含所有类型定义
- [ ] 后续模块只依赖这些契约
- [ ] renderer 不直接访问 DB
- [ ] CLI/MCP 不直接拼 D2

### Batch 1: 模型模块（子代理并行）

**子代理 A: 数据访问扩展**
- 扩展 `AggregationContext` 或新建 `src/architecture/context.ts`
- 一次性补齐所需访问能力：
  - getAllNodes()
  - getOutgoingEdges()
  - getIncomingEdges()
  - getNodeMetrics()
  - getExportedSymbols()

**子代理 B: 分组检测器**
- 实现 `src/architecture/group-detector.ts`
- 一次性支持所有分组策略：
  - 目录命名启发（cli/api/routes → entry；storage/db → storage）
  - 包/框架检测（express → api_server，react → web_frontend）
  - 文件依赖拓扑聚类
  - 入口导出关系聚合
  - 注释 hint 辅助

**子代理 C: 流摘要器 + 符号选择器**
- 实现 `src/architecture/flow-summarizer.ts`
- 实现重要符号选择（内置于 model-builder 或独立）
- 一次性支持：
  - 入口符号识别（main、CLI command、handler、route）
  - BFS 调用图映射到组件级别
  - 基础设施过滤（core、config、storage、util）
  - 最多 5-8 条核心流
  - 每组件 2-4 个重要符号

**主线程装配: `model-builder.ts`**
- 整合数据访问、分组、流摘要、符号选择
- 同时支持整体架构和 scoped 组件边界架构
- 一次性返回完整 `ArchitectureModel`

完成标准：
- [ ] `ArchitectureModel` 包含验收标准需要的所有信息
- [ ] 用 `format=json` 快速验证整体和 scoped 两种模型
- [ ] 不依赖 D2 输出判断模型正确性

### Batch 2: 渲染模块（子代理并行）

**子代理 D: nested D2 renderer**
- 从 `ArchitectureModel` 生成 nested D2 DSL
- 用于 `d2/svg/png/json` 格式
- 支持完整分组和层次表达
- 结构依赖（灰色细线）、核心流（高亮粗线）

**子代理 E: flat ASCII renderer**
- 从 `ArchitectureModel` 生成 flat D2 DSL
- 用于 `ascii` 格式
- 无嵌套容器、无重复节点、label 单行
- 节点数硬限制 10-12

**子代理 F: D2 渲染器整合**
- 重写 `src/architecture/d2-generator.ts`
- 根据 format 选择 nested/flat renderer
- 保留 `d2-renderer.ts` 调用 D2 CLI

完成标准：
- [ ] `format=d2` 输出可读 DSL
- [ ] `format=ascii` 不重复节点
- [ ] `format=json` 输出 ArchitectureModel
- [ ] `format=svg/png` 仍通过 d2 CLI

### Batch 3: 入口模块（子代理并行）

**子代理 G: architecture 入口**
- 重写 `src/architecture/index.ts`
- 删除旧 view 分流
- 新入口：
  - `buildArchitecture()` → `ArchitectureModel`
  - `buildFlow()` → 调用旧 `generateFlowD2`
  - `buildSequence()` → 调用旧 `generateSequenceD2`

**子代理 H: Core API**
- 更新 `src/index.ts`
- 新 API：
  - `getArchitecture(options)`
  - `getFlow(entryPoint, options)`
  - `getSequence(entryPoint, options)`

**子代理 I: CLI 重构**
- 重写 `src/bin/codegraph.ts`
- 三命令结构：
  ```bash
  codegraph architecture [options]
  codegraph flow --entry-point <symbol> [options]
  codegraph sequence --entry-point <symbol> [options]
  ```
- 删除 `--view` 参数
- 旧 view 调用显示错误提示

**子代理 J: MCP 重构**
- 更新 `src/mcp/tools.ts`
- 三 MCP 工具：
  - `codegraph_architecture`
  - `codegraph_flow`
  - `codegraph_sequence`
- 删除 `view` 参数

完成标准：
- [ ] 不存在旧 `view` 参数
- [ ] 不存在 `context/container/component/code/layered` 用户入口
- [ ] flow/sequence 可继续使用旧内部生成逻辑

### Batch 4: 清理模块（主线程）

一次性删除或收敛旧实现：

| 对象 | 处理 | 原因 |
|------|------|------|
| `C4View` | 删除 | 旧 view 已废弃 |
| 旧 view switch | 删除 | 新架构不需要 |
| 旧 architecture 隐式切换逻辑 | 删除 | model-builder 替代 |
| `aggregator.ts` 类型壳 | 迁移到 context.ts 后删除 | 只剩类型壳时无价值 |
| 无用测试 | 更新或删除 | 测试新架构 |
| README/MCP 描述 | 更新 | 描述新入口 |

完成标准：
- [ ] 代码里搜不到 `context|container|component|code|layered` 作为 architecture view
- [ ] 旧 D2 generator 不再自己分析 DB，只消费 model

### Batch 5: 验证模块（子代理并行）

**子代理 K: 测试和验收**

验收测试 1：整体架构图
```bash
# 命令
codegraph architecture --path /Users/luyi/Documents/Workspace/TurboQuant/agent/agentharness --format d2

# 期望
# - 包含外部依赖（如 sqlite3）
# - 内部组件按功能域分组
# - analyzers 包含子模块 zig 和 generic
# - 关键控制流高亮（cli -> episodes -> rules -> analyzers）
# - 重要符号标注（main、run、Analyzer）
```

验收测试 2：组件边界架构图
```bash
# 命令
codegraph architecture --scope core/src/analyzers --path /Users/luyi/Documents/Workspace/TurboQuant/agent/agentharness --format d2

# 期望
# - 外部调用者：cli、episodes、rules
# - 内部模块：analyzers、zig、generic
# - 外部依赖：core、storage
# - 重要符号：Analyzer、Registry、Finding
# - 核心流入/流出边
```

验收测试 3：ASCII 输出
```bash
# 命令
codegraph architecture --format ascii

# 期望
# - 扁平布局，无嵌套容器
# - 无重复节点
# - 可读性好
```

同时运行：
- [ ] TypeScript 类型检查
- [ ] 现有测试
- [ ] 新增 architecture 测试
- [ ] MCP schema 快照

---

## 文件结构

最终结构：

```
src/architecture/
├── index.ts                 # 新入口：architecture/flow/sequence
├── model.ts                 # ArchitectureModel 类型定义
├── context.ts               # ArchitectureContext 接口 + 实现
├── model-builder.ts         # 模型构建器（整体 + scoped）
├── group-detector.ts        # 功能域分组检测
├── flow-summarizer.ts       # 核心流摘要
├── symbol-selector.ts       # 重要符号选择（可选）
├── d2-generator.ts          # nested/flat D2 DSL 生成
├── d2-renderer.ts           # D2 CLI 渲染
├── detector.ts              # 框架检测器（保留）
└── parsers/                 # 保留

src/index.ts                 # 更新 public API
src/mcp/tools.ts             # 三 MCP 工具
src/bin/codegraph.ts         # 三 CLI 命令
```

---

## 验收定义

### 整体架构图验收

- [ ] 包含外部依赖
- [ ] 内部组件按功能域分组
- [ ] 子模块最多两层
- [ ] 每组件 2-4 个重要符号标注
- [ ] 5-8 条核心控制/数据流高亮
- [ ] D2 输出层次清晰
- [ ] ASCII 输出 flat、无重复节点

### 组件边界图验收

- [ ] 展示 scope 内部模块和子模块
- [ ] 展示外部调用者
- [ ] 展示外部依赖
- [ ] 展示跨边界边
- [ ] 展示 scope 内重要符号
- [ ] 展示核心流入/流出

### 接口验收

- [ ] CLI 只有 `architecture`、`flow`、`sequence` 三类图入口
- [ ] MCP 拆成 `codegraph_architecture`、`codegraph_flow`、`codegraph_sequence`
- [ ] `codegraph_architecture` 没有 `view` 参数
- [ ] 旧 `context/container/component/code/layered` 不再存在

---

## 执行建议

**下一步**：立即启动 Batch 0 契约冻结

1. 主线程编写 `src/architecture/model.ts` 完整类型定义
2. 定义 `ArchitectureContext` 接口
3. 冻结契约后，分发子代理并行执行 Batch 1/2/3
4. 主线程最后装配和清理（Batch 4/5）

**风险缓解**：
- 契约一旦冻结，后续模块只依赖契约，不互相依赖
- 单模块失败不影响其他模块（可独立重试）
- 最后验证时统一拼装测试
