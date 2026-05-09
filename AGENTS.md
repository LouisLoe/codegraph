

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
└── todo/
    └── <session>.md  # 按会话隔离的任务跟踪，避免多会话冲突
```

### 知识维护规则

- **开始工作时**，如果 `xfile/knowledge.md`存在，先 Read 它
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

## CodeGraph CLI 使用指南

CodeGraph builds a semantic knowledge graph of codebases for faster, smarter code exploration.
通过 Bash 工具调用 `codegraph` CLI 命令进行代码探索和语义分析。

### If `.codegraph/` exists in the project

**NEVER call `codegraph explore` or `codegraph context` directly in the main session.** These tools return large amounts of source code that fills up main session context. Instead, ALWAYS spawn an Explore agent for any exploration question (e.g., "how does X work?", "explain the Y system", "where is Z implemented?").

**When spawning Explore agents**, include this instruction in the prompt:

> This project has CodeGraph initialized (.codegraph/ exists). Use `codegraph explore` as your PRIMARY tool — it returns full source code sections from all relevant files in one call.
>
> **Rules:**
> 1. Follow the explore call budget in the `codegraph explore` tool description — it scales automatically based on project size.
> 2. Do NOT re-read files that codegraph_explore already returned source code for. The source sections are complete and authoritative.
> 3. Only fall back to grep/glob/read for files listed under "Additional relevant files" if you need more detail, or if codegraph returned no results.

**The main session may only use these lightweight tools directly** (for targeted lookups before making edits, not for exploration):

### 可用 CLI 命令

| 命令 | 用途 | 示例场景 |
|------|------|----------|
| `codegraph query <search>` | 按名称搜索符号 | 查找函数、类、接口定义 |
| `codegraph context <task>` | 为任务构建上下文 | 理解特定功能的实现 |
| `codegraph explore <query>` | 深度探索（分组源码） | 理解复杂系统的工作流程 |
| `codegraph callers <symbol>` | 查找调用者 | 分析函数被哪些地方调用 |
| `codegraph callees <symbol>` | 查找被调用者 | 追踪函数依赖 |
| `codegraph impact <symbol>` | 分析变更影响 | 修改前评估影响范围 |
| `codegraph node <symbol>` | 获取符号详情 | 查看函数签名、文档、源码 |
| `codegraph files` | 获取项目结构 | 快速浏览文件树 |
| `codegraph status` | 检查索引状态 | 确认索引是否最新 |
| `codegraph architecture` | 生成架构图 | 理解项目架构、模块依赖、调用流程 |
| `codegraph sync` | 增量同步 | 文件变更后更新索引 |
| `codegraph affected [files]` | 查找受影响的测试 | CI 中定位需要运行的测试 |

### 使用原则

1. **通过 Bash 工具调用** — 使用 `codegraph <command>` 而非 MCP 工具
2. **`--json` 获取结构化输出** — 方便程序解析，如 `codegraph query foo --json`
3. **搜索 → 探索** — 先 `codegraph query` 找符号名，再 `codegraph explore` 深入理解
4. **影响分析优先** — 修改前用 `codegraph impact` 评估影响，避免破坏其他模块
5. **相信索引** — explore 输出已包含完整源码，不需要重复读取文件
6. **架构理解用 D2 视图** — 先 `codegraph architecture -v context` 了解全局，再用 `-v component -s <scope>` 深入模块

### 架构图使用指南

`codegraph architecture` 使用 D2 DSL 渲染架构图，提供以下视图：

| 视图 | 参数 | 用途 |
|------|------|------|
| `context` | — | 系统全景 + 目录级依赖 + 外部依赖 |
| `container` | — | 同 context，含数据库标记 |
| `component` | `-s <scope>` | 模块内类/接口结构及依赖关系 |
| `code` | `-s <scope>` | 同 component，类级代码结构 |
| `flow` | `-e <symbol>` | 从入口函数追踪调用链 |
| `sequence` | `-e <symbol>` | 组件间交互时序图 |

**推荐探索路径**：`context` → `component -s <scope>` → `flow -e <symbol>`

**输出格式**：`-f ascii`（默认，终端友好）、`-f d2`（D2 DSL 源码）、`-f svg`（图片）、`-f json`（结构化）

| 选项 | 描述 | 默认值 |
|------|------|--------|
| `-v, --view <type>` | 视图类型 | （必选） |
| `-s, --scope <path>` | 模块路径（component/code 使用） | — |
| `-e, --entry-point <symbol>` | 入口符号（flow/sequence 使用） | — |
| `-d, --depth <n>` | 遍历深度 | `5` |
| `-n, --max-nodes <n>` | 图中最大元素数 | `50` |
| `-f, --format <fmt>` | 输出格式: ascii, d2, svg, png, json | `ascii` |

### 示例用法

```bash
# 搜索 ExtractionOrchestrator 类
codegraph query ExtractionOrchestrator

# 深度探索 AST 解析流程
codegraph explore "TreeSitterExtractor AST parse extract"

# 分析修改影响
codegraph impact extractFunction

# 获取符号详情（含源码）
codegraph node --code extractFunction

# 查找谁调用了 extractFunction
codegraph callers extractFunction

# 查找 extractFunction 调用了谁
codegraph callees extractFunction

# 获取项目文件结构
codegraph files --filter src/extraction

# 了解系统全景和外部依赖
codegraph architecture -v context

# 了解部署单元和技术栈
codegraph architecture -v container

# 深入 mcp 模块的组件结构
codegraph architecture -v component -s src/mcp

# 查看 mcp 模块的类级代码结构
codegraph architecture -v code -s src/mcp

# 追踪 serializeToBuffer 的调用流程
codegraph architecture -v flow -e serializeToBuffer -d 5

# 查看 handleSearch 的组件间交互时序
codegraph architecture -v sequence -e handleSearch

# 获取结构化 JSON 输出
codegraph architecture -v container -f json

# 获取 D2 DSL 源码（AI agent 消费）
codegraph architecture -v context -f d2

# 获取 SVG 图片输出
codegraph architecture -v component -s src/mcp -f svg

# 查找受影响的测试文件
git diff --name-only | codegraph affected --stdin

# 增量同步索引
codegraph sync
```

### If `.codegraph/` does NOT exist
At the start of a session, ask the user if they'd like to initialize CodeGraph:
"I notice this project doesn't have CodeGraph initialized. Would you like me to run `codegraph init -i` to build a code knowledge graph?"

### 注意事项
- CodeGraph 使用本地 SQLite 数据库，数据完全离线存储
- 文件修改后需要重新索引（`codegraph sync` 自动检测）
- `npm run build` 后 CLI 命令立即使用新代码，无需重启
- MCP 模式仍可通过 `codegraph serve --mcp` 使用，但 CLI 优先
