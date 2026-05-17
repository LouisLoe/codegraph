# CodeGraph 项目知识

## 架构决策

- **WASM 语法 vs 仓库语法**：tree-sitter-wasms 中打包的 Zig 语法与 maxxnino/tree-sitter-zig（已归档）仓库的语法完全不同。WASM 版本使用常规节点名（function_declaration, call_expression, field_expression），而仓库版本使用不同的命名（SuffixExpr, FieldOrFnCall, FnProto）。始终以实际 WASM 解析输出为准。

- **Zig AST 字段名缺失**：Zig WASM 语法中多个节点没有字段名（fieldName），如 struct_declaration/enum_declaration 没有 body 字段名，function_declaration 的 parameters 也没有字段名。必须使用 `namedChildren.find()` 代替 `childForFieldName()`。

- **Zig 变量声明即类型声明**：`const MyStruct = struct { ... }` 中，struct/enum/union 是 variable_declaration 的子节点。通过 `resolveTypeAliasKind` hook 正确分类为 struct/enum 而非 type_alias。

- **按语言隔离 Worker**：每个语言使用独立 Worker 线程（`Map<Language, Worker>`），而非所有语言共享一个 Worker。原因：tree-sitter #5547 — `scratch_query_cursor` 泄漏 native 内存（每语言 300-900MB），`--max-old-space-size` 无法限制（不在 V8 managed heap），只有销毁 V8 isolate 才能回收。按语言隔离后：(1) 内存泄漏不跨语言叠加；(2) 可按语言设置不同回收间隔（Swift/ObjC/C++ 每 50 文件回收，Go/Python 每 200）；(3) 单语言崩溃不影响其他语言。

- **父进程零 WASM 解析边界**：长期运行的 CodeGraph/MCP/CLI 查询进程禁止静态导入 `src/extraction/grammars.ts` 或 `src/extraction/tree-sitter.ts`。生产入口导入 `src/extraction/orchestrator.ts`；兼容 barrel `src/extraction/index.ts` 可以为测试/直接解析 API 静态导出 WASM parser。语言检测放在 `src/extraction/language-detection.ts`，索引解析通过 `child_process.fork(dist/extraction/parse-worker.js)` 执行。原因：V8 WASM `Fatal process out of memory: Zone` 是进程级崩溃，`worker_threads`、`resourceLimits`、`--max-old-space-size` 都不能保证保护父进程；child process 崩溃可恢复。

- **Worker resourceLimits**：Worker 线程设置 `maxOldGenerationSizeMb: 1024`，对 JS heap 有效但对 native 内存泄漏无效（tree-sitter #5547 的泄漏在 V8 Zone/native 内存）。

- **nodeIdMap 代替线性搜索**：`buildQualifiedName()` 和 `isInsideClassLikeNode()` 使用 `Map<string, Node>` 代替 `Array.find()`，复杂度从 O(n²) 降为 O(n)。

## 踩过的坑

- **Zig resolveBody 必须返回自身**：struct_declaration/enum_declaration 没有子字段名包装的 body，所有成员直接作为 namedChildren 存在。resolveBody 需要返回节点自身（而非查找 body 子节点），让 extractStruct/extractEnum 遍历其 namedChildren。

- **Zig 方法识别**：Zig 的方法通过 parent 链判断（function_declaration 在 struct_declaration 内），而非通过 self 参数。getReceiverType 向上查找 struct_declaration → variable_declaration 中的 identifier 作为接收者类型名。

- **Zig import 节点类型**：WASM 语法中 @import 解析为 `builtin_function`（不是 `import_builtin`）。extractImport 需要检查 builtin_identifier 的文本是否为 `@import`。

- **Zig @import 路径解析**：`@import("cli/cli.zig")` 这类带 `.zig` 或 `/` 的路径应按当前文件目录解析，即使没有 `./` 前缀；`@import("std")` 是外部标准库包，不应尝试解析成本地文件。

- **Zig 局部变量建模**：函数体内 `variable_declaration` 需要入图为 `local_const` / `local_variable`，并把 `=` 后初始化表达式摘要放入 signature，便于检索依赖和数据流线索。

- **Zig receiver.method 解析可信度**：未知 receiver 的 Zig 方法调用不能按全局方法名 fallback 解析，否则 `b.step`（`*std.Build`）会误连到项目内 `Statement.step`。只有 import alias、明确类型名或局部类型推断给出的 candidates 才可解析 receiver method。

- **Zig local 解析边界**：`local_const` / `local_variable` 禁止跨文件 exact-match 解析。`allocator`、`writer`、`config`、`id` 这类局部名跨文件同名概率极高，跨文件连边会污染 impact analysis。

- **Zig external 链式调用**：`std.*`、`builtin.*`、`c.*` 链式调用必须以 root 建模为 `external_module` 并记录 `external_call` / `external_reference`，不能退化成最后一段（如 `info`、`now`）再做项目内 exact-match。

- **Zig test/comptime 作用域**：`test_declaration` 和 `comptime_statement` 必须建 `test_block` / `comptime_block` 作用域节点，并通过 function-body walker 处理内部变量；不能直接 `visitNode` block children，否则 `variable_declaration` 会先走 type_alias 分支。

- **Zig scope-first 解析**：函数参数和局部变量必须通过 `enterFunctionScope`/`visitNode` 登记为 local name，再由成员表达式先查 local name，禁止把 `init.io` 里的参数 `init` 解析到跨文件/同文件全局函数。import alias 是例外，`cli.run` 必须保持普通 `calls`/`references`，交给 import resolver 解析到目标文件导出的 `run`。

- **Zig import alias 多段成员解析**：`sqlite_store.SqliteGraphStore.init(...)` 这类调用要保留完整 callee path。resolver 对 namespace import 的 `memberName` 若包含 `.`，先定位目标文件里的容器符号（如 `SqliteGraphStore`），再匹配其 `qualifiedName` 下的末段方法（如 `init`）。

- **Zig external path 元数据**：`std.log.info`、`std.json.parseFromSlice`、`c.sqlite3_open_v2` 等仍只连到全局唯一 `external_module` root，但 `external_call`/`external_reference` 边必须带 `metadata.name/root/member_path` 保存完整 API path，避免架构依赖图和 API 使用统计退化成只有 `std`/`c`。

- **Zig 局部节点不参与全局 name matching**：`local_const` / `local_variable` / `parameter` 不能作为 resolver 的普通 exact/qualified/fuzzy 目标。局部引用应在 extractor 阶段通过 lexical scope 处理，无法确认时保留 unresolved；否则同文件不同函数里的 `pattern`、`writer` 等同名局部会误连。

- **Zig payload capture 是局部符号**：`for (...) |item, i|`、`if (...) |value|`、`while (...) |entry|`、`catch |err|` 的 `payload` identifier 必须登记为 local name 并建 `local_variable`（signature=`capture`），否则后续同名引用会逃逸到全局解析。

- **Zig `const X = struct { ... }` 建模路径**：函数体内局部 struct 不能只走 `local_const`，必须通过 type-alias classification 建 `struct`，并继续遍历 struct body，让局部 comparator/helper namespace 内的 `fn lessThan` 等成为 `method`。

- **Zig qualifiedName 必须带文件路径**：Zig 容易在不同文件/局部 namespace 里重复 `run`、`init`、`lessThan`。Zig 节点的 `qualifiedName` 使用 `<file>::<scope>::<name>`，搜索/解析依赖 `endsWith` 保持短名兼容。

- **Zig imports 边目标优先 file**：`@import("x.zig")` 的 `imports` 引用在 resolver 中优先经 `resolveImportPath` 连到 `file:<resolved>`，不要通过普通 name matching 连到 `import_alias` / `type_alias`。`std` 等外部包仍可连到 `external_module`。

- **Zig inline @import 调用**：`@import("cli.zig").run()` 和 `@import("types.zig").Thing` 必须保留完整 referenceName，并由 resolver 按 import 源文件 + member path 解析；不能退化成裸 `run`/`Thing` 后全局匹配。

- **Zig unknown receiver 调用**：`writer.print()` 这类 receiver 类型不明的调用记录 `member_call` 边（target=`external_module:zig_member`，metadata 保存 receiver/member/name），同时保留 `calls_unresolved`，禁止解析到同名局部或项目内无关方法。

- **Node 24 + web-tree-sitter OOM**：Node 24.9.0 + web-tree-sitter 0.25.10 在多语言索引时 V8 Zone OOM 崩溃。根因是 tree-sitter #5547（`scratch_query_cursor` native 内存泄漏），V8 13.6 的 CppHeap 所有权变更和 Sandbox 1TB 虚拟地址空间预留可能加剧。JSDoc 注释中不能写 `*/`（会被当作注释结束符）。

- **Node 24 + Vitest 全量套件 OOM**：`npm test` 和 `npx vitest run --pool=forks --poolOptions.forks.singleFork=true` 在 Node 24.9.0 下仍可能于 WASM background compilation 触发 `Fatal process out of memory: Zone` / `Worker exited unexpectedly`，不是 `--max-old-space-size` 可解决的 JS heap 问题。Zig/解析相关改动优先用 focused test + `npm run build` 验证；全量稳定性需切到 Node 22/20 或等待 web-tree-sitter/V8 修复。

## D2 ASCII 渲染经验

- **嵌套容器 + 跨容器边 = 重复节点**：D2 无法将跨容器的边连接到容器内部的节点，会在容器外创建同名重复节点并连接到重复节点。这是 ASCII 输出难看的根因。
- **ASCII 输出必须用 flat DSL**：不使用容器，只用节点和边。容器层级通过命名约定表示（如 `src.extraction.orchestrator` 作为扁平节点标签）。
- **`near` 关键字不可用**：ELK 引擎（D2 默认）不支持 `near` 引用其他对象，仅支持常量值。
- **方向选择**：`direction: down` 适合多层结构（利用纵向空间）；`direction: right` 适合线性流程。嵌套容器 + `direction: right` = 横向溢出。
- **可读节点上限**：flat 布局约 10-12 节点；嵌套布局约 6-8 个顶层形状。超出后边交叉难以追踪。
- **容器深度最多 1 层**：且仅当边在容器内部时可用。跨容器边在任何深度都会破坏 ASCII 输出。
- **D2 特殊字符**：`@` 需引号包裹，`.` 是嵌套操作符，`*` 静默丢弃，`:` 和 `;` 静默误解析，`<` `>` 报错。
- **`shape: class` ASCII 下只渲染空框**：类内部成员不显示，必须用普通节点+多行 label 代替。
- **`\n` 在 D2 label 中不是换行**：D2 不解释 `\n` 为换行符，标签变成单行导致盒子超宽。单行标签更安全。
- **emoji 在 ASCII 下渲染差**：不要在 D2 标签中使用 emoji，改用文本标记（`I:` 表示 interface，`E:` 表示 enum）。
- **从 class 节点 BFS 无法遍历 method 的 calls 边**：BFS 从 class 节点出发不会自动遍历其 method 子节点的出边。必须显式从每个 method 子节点做 BFS，再聚合为 class→class 边。
- **Flow 视图节点 ID 必须用可读名称**：原始 hash ID（如 `function_a9d65f8c...`）导致 D2 节点标签不可读，需 `idMap` 做原始ID→可读ID映射。
- **每层节点数限制**：Flow 视图每层超过 4 个节点终端宽度就不够。
- **Component view 切换逻辑**：root scope 或子目录 ≥3 时用目录级 view，否则用代码元素级 view（class/interface + exported function）。
- **Architecture scope 必须先解析到索引路径**：用户常用模块名（如 `architecture`）不一定是项目根相对路径，必须先解析到 `.codegraph` 索引中的真实路径（如 `src/architecture`）；无匹配或多匹配时应明确报错，不能生成 0-node fallback 图。
- **Architecture renderer 必须消费完整模型**：`ArchitectureModel` 中的 `groups`、`flows`、`symbols` 都是架构视图验收项。D2/ASCII renderer 不能只画 `components` 和 `edges`，否则 `--symbols`、核心控制/数据流和能力域分组会在图里失效。

## 依赖关系

- tree-sitter-wasms@0.1.13 (2025-10-07)：早于 Zig 0.16.0 (2026-04-13)，不含 0.16 新语法支持（@Struct, @Enum 等新内置函数），但核心语法结构（fn, struct, enum, call）未变，不影响主要提取功能。

- web-tree-sitter@0.25.10：受 tree-sitter #5547 影响（scratch_query_cursor native 内存泄漏），影响 Node 18/20/22/24 全版本。上游尚未修复。

## Flow Summarizer 实现

### 核心流程检测策略

**Step 1: 入口符号识别**
- 使用 `DEFAULT_ENTRY_PATTERNS` 匹配入口符号名
- 支持 `main`, `run`, `start`, `execute`, `handle*`, `*Handler`, `*Command`, `*Route`, `*Controller` 等模式
- 同时搜索 entry components 内节点和全局搜索

**Step 2: BFS 调用图遍历**
- 从入口符号开始 BFS（`context.traverseBFS`）
- 深度限制 5，边类型限制为 `calls` 和 `control_flow`
- 将节点路径映射到组件级别，记录跨组件调用链

**Step 3: 基础设施噪声过滤**
- 使用 `DEFAULT_INFRASTRUCTURE_FILTERS` 过滤：`core`, `config`, `storage`, `util`, `helper`, `common`, `shared` 等
- 过滤后路径至少保留 2 个组件才有效

**Step 4: 路径聚类**
- 按起点-终点聚类相似路径
- 每个聚类选择频率最高或最长的代表路径
- 更新频率为聚类大小

**Step 5: 流程选择**
- 最多返回 8 条核心流程（默认）
- 评分算法考虑：频率、路径长度、入口点重要性
- 优先选择覆盖不同业务场景的流程（不同入口点和路径长度）

### 流程类型推断

- `command_flow`: CLI 命令处理器（entry 包含 command/cli/handle）
- `request_flow`: API 端点（entry 包含 route/api/controller）
- `event_flow`: 事件处理器（entry 包含 event/listen/on）
- `data_flow`: 默认数据流

### 文件位置

- 实现：`src/architecture/flow-summarizer.ts`
- 导出：`src/architecture/index.ts`
- 类型定义：`src/architecture/model.ts`（ArchitectureFlow, FlowDetectionOptions）
- 接口定义：`src/architecture/context.ts`（ArchitectureContext, NodeInfo）
