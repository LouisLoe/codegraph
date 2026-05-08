

## 核心原则

- **简单优先** — 每次改动尽可能简单，只影响最少的代码
- **不要偷懒** — 找到根因，不要临时修补，达到资深开发者标准
- **约束即资产** — 禁令清单是项目最重要的文档，比代码更有价值
- **人是裁判，不是球员** — 遇到不确定的决策，暂停并提交审批，不要自行判断

---

## Subagent策略

- 尽量使用子代理 Subagent，让主对话的上下文只呈现结论
- 把研究、探索、并行分析这些工作分给子代理 Subagent
- 把编译、问题定位、提交git这些工作分给子代理 Subagent
- 复杂问题就通过子代理 Subagent投入更多算力
- 每个子代理 Subagent只做一个任务，以保持专注执行
- **所有子代理 Subagent继承完整禁令清单，没有例外**

## 上下文规范
- 文章只显示与本对话有关的片段和内容概要
- 保持主对话上下文精简与专注
- **禁止把代码全文、文章全文和问题日志全文显示在上下文中**

## git 提交行为规则
- 人工确认后，方可提交git
- **禁止自动提交**
- 与本次任务相关的全部文件，除编译产生的之外，都应归档提交

---

## 项目知识维护

每个项目在根目录维护 `xfile/` 目录，由 agent 自主管理：

```
<project>/xfile/
├── knowledge.md    # 项目知识：架构决策、踩过的坑、非显而易见的约定
├── lessons.md      # 纠正记录：用户纠正后沉淀的经验
├── architectures.md # 项目整体架构，主要模块架构，保持全局结构信息
└── todo/
    └── <session>.md  # 按会话隔离的任务跟踪，避免多会话冲突
```

### 知识维护规则

- **开始工作时**，如果 `xfile/knowledge.md`和`xfile/architectures.md` 存在，先 Read 它们
- **要变更架构时** 主动更新 `xfile/architectures.md` ，并记录：
- 架构改进后是否距离“最小Effort原则”更近，差距还有多少
- 用一个可视化图形体现全局整体架构、内部控制流和数据流
- 各用一个可视化图形体现关键模块的整体架构和时序图
- **发现值得记录的信息时**，主动追加到 `. xfile/knowledge.md`。值得记录的：
  - 架构决策及其原因（为什么选 A 不选 B）
  - 踩过的坑（某个 API 的隐藏行为、某个配置的副作用）
  - 项目特有的约定（命名规范、目录结构逻辑、部署流程）
  - 依赖之间的关系和版本约束
- **不记录**：代码里能直接读到的、git log 能查到的、临时性的调试信息
- **用户纠正后**，更新 `xfile/lessons.md`，格式：`- 教训内容。原因：xxx`
- **通用 pattern 的纠正**，建议用户提炼为新禁令加入本文件

### 任务跟踪

- 计划写到 `xfile/todo/<session>.md`，`<session>` 用简短的任务描述命名（如 `fix-auth.md`、`add-api.md`），避免多会话写同一文件冲突
- 边做边标记完成项
- 目录不存在时自行创建

---

## 项目特定禁令

> 以下区域由人类维护。每当发现新的错误 pattern 时，在此追加一条禁令。
> 格式：`- 禁止 xxx，因为 yyy。`

---

## CodeGraph MCP 使用指南

本项目已配置 CodeGraph MCP 服务器，用于代码探索和语义分析。

### 可用 MCP 工具

| 工具名 | 用途 | 示例场景 |
|--------|------|----------|
| `codegraph_search` | 按名称搜索符号 | 查找函数、类、接口定义 |
| `codegraph_context` | 为任务构建上下文 | 理解特定功能的实现 |
| `codegraph_explore` | 深度探索（单次调用） | 理解复杂系统的工作流程 |
| `codegraph_callers` | 查找调用者 | 分析函数被哪些地方调用 |
| `codegraph_callees` | 查找被调用者 | 追踪函数依赖 |
| `codegraph_impact` | 分析变更影响 | 修改前评估影响范围 |
| `codegraph_node` | 获取符号详情 | 查看函数签名、文档、源码 |
| `codegraph_files` | 获取项目结构 | 快速浏览文件树 |
| `codegraph_status` | 检查索引状态 | 确认索引是否最新 |
| `codegraph_architecture` | 生成 C4 架构图 | 理解项目架构、模块依赖、调用流程，交互时序 |

### 使用原则

1. **优先使用 `codegraph_explore`** — 单次调用可返回多文件完整上下文，替代多次 grep/glob/read
2. **搜索 → 探索** — 先用 `codegraph_search` 找到关键符号名，再用 `codegraph_explore` 深入理解
3. **影响分析优先** — 修改前使用 `codegraph_impact` 评估影响，避免破坏其他模块
4. **相信索引** — CodeGraph 返回的源码是完整的，不需要重复读取文件
5. **架构理解用 C4 视图** — 先用 `codegraph_architecture(view="context")` 了解全局，再逐步深入

### C4 架构图使用指南

`codegraph_architecture` 工具基于 C4 模型，提供 6 种视图，帮助从宏观到微观理解项目：

| 视图 | 参数 | 用途 | 适用场景 |
|------|------|------|---------|
| `context` | — | 系统全景 + 外部依赖 | 首次接触项目，了解系统边界 |
| `container` | — | 部署单元 + 技术栈 | 理解有哪些可部署的服务/应用 |
| `component` | `scope` | 模块内部架构 | 深入某个目录的组件结构 |
| `code` | `scope` | 类/接口继承关系 | 理解类型系统的设计 |
| `flow` | `entryPoint` | 调用链流程 | 追踪某个入口的执行路径 |
| `sequence` | `entryPoint` | 组件间交互时序 | 理解模块间的调用时序 |

**推荐探索路径**：`context` → `container` → `component` → `code`

**输出格式**：
- `mermaid`（默认）— 生成 Mermaid 图表代码，可在 GitHub/VS Code 渲染
- `json` — 结构化数据，供程序化消费

**容器边界检测**：自动扫描包管理器清单（Cargo.toml, package.json, pyproject.toml, build.zig.zon, Package.swift, settings.gradle.kts, CMakeLists.txt 等）精确划分容器边界，而非依赖目录猜测。

### 示例用法

```
// 搜索 ExtractionOrchestrator 类
使用 codegraph_search 查找 ExtractionOrchestrator

// 深度探索 AST 解析流程
使用 codegraph_explore 探索 "TreeSitterExtractor AST parse extract"

// 分析修改影响
使用 codegraph_impact 分析修改 extractFunction 的影响

// 获取项目文件结构
使用 codegraph_files 获取 src/extraction 目录结构

// 了解系统全景和外部依赖
使用 codegraph_architecture(view="context")

// 了解部署单元和技术栈
使用 codegraph_architecture(view="container")

// 深入 mcp 模块的组件结构
使用 codegraph_architecture(view="component", scope="src/mcp")

// 查看 mcp 模块的类继承关系
使用 codegraph_architecture(view="code", scope="src/mcp")

// 追踪 handleSearch 的调用流程
使用 codegraph_architecture(view="flow", entryPoint="handleSearch")

// 查看 handleSearch 的组件间交互时序
使用 codegraph_architecture(view="sequence", entryPoint="handleSearch")

// 获取结构化 JSON 数据供程序消费
使用 codegraph_architecture(view="container", format="json")
```

### 注意事项

- CodeGraph 使用本地 SQLite 数据库，数据完全离线存储
- 文件修改后需要重新索引（`codegraph sync` 自动检测）
- 运行 `codegraph status` 查看最新索引状态
