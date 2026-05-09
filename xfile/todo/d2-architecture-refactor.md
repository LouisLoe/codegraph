# D2 架构图重构计划

## 决策记录

### 为什么选择 D2
- graph-easy 已 16 年未更新，Perl 技术栈，维护性差
- D2 是现代声明式图表语言，Go 实现，活跃维护
- D2 原生支持 `shape: sequence_diagram`，覆盖所有三种图表类型
- D2 CLI 支持 ASCII/SVG/PNG 多种输出格式
- `d2 --stdout-format ascii --ascii-mode extended - -` 可直接从 stdin 渲染 ASCII

### 为什么删除 C4 模型
- C4 的 context/container/component/code 是人为固定层次，不自然
- 用户需要的是"指定范围看架构"，而非"选择某个预设层次"
- D2 DSL 本身就是声明式结构，可替代 C4Model IR
- 减少一次数据转换，降低信息损失

### 为什么删除 ascii.ts 和 mermaid.ts
- 效果不好，不需要保留
- D2 是最佳方案，断代更替，无需向后兼容
- D2 背后的 Dagre 布局算法有 30 年积累，远超手写字符串拼接

### 核心设计原则
- **分层是默认行为**：所有图表类型（architecture/flow/sequence）默认分层
- **默认深度 7 层**：足够展现完整结构，用户可通过 --depth 缩小
- **scope + type 二维模型**：scope 决定粒度，type 决定表达方式

---

## 实施计划

### Phase 1: 新增 D2 渲染器（最小可用）

**目标**：能通过 D2 CLI 渲染出分层的 ASCII 架构图

#### 任务

- [ ] 1.1 创建 `src/architecture/d2-renderer.ts`
  - 调用 `d2` CLI 将 D2 DSL 渲染为 ASCII/SVG/PNG
  - 检测 d2 是否安装，未安装时给出友好提示
  - 支持 `--stdout-format ascii --ascii-mode extended`
  - 支持 stdin 输入，避免临时文件
  - 超时处理（复杂图可能需要几秒）

- [ ] 1.2 创建 `src/architecture/d2-generator.ts`
  - `generateArchitectureD2(scope, graphData, detection, depth=7)` → D2 DSL
  - `generateFlowD2(entryPoint, graphData, depth=7)` → D2 DSL
  - `generateSequenceD2(entryPoint, graphData, depth=7)` → D2 DSL
  - 所有生成器默认 depth=7
  - 所有生成器默认生成分层结构
  - D2 语法：`{ }` 词法嵌套、`shape: class`、`shape: cylinder`、`shape: person`、`shape: sequence_diagram`、`direction: down`

- [ ] 1.3 修改 `src/architecture/index.ts`
  - `formatArchitectureOutput` 改为调用 d2-generator + d2-renderer
  - 保留 ArchitectureBuilder 类，但简化为 detector + d2-generator 编排
  - 移除对 ascii.ts 和 mermaid.ts 的引用

#### D2 生成器核心逻辑

##### Architecture 生成器

```
输入: scope路径, AggregationContext, DetectionResult, depth
输出: D2 DSL 字符串

步骤:
1. 确定起始范围（scope 参数 → 查询节点集）
2. 从起始范围开始，按目录/包结构向下展开 depth 层
3. 每层用 D2 `{ }` 嵌套
4. 叶子节点用 shape: class / shape: cylinder
5. 查询层间依赖边，生成 D2 连接
6. 添加分层样式（每层不同底色）
```

7 层映射:
| 层级 | 分组依据 | D2 表示 |
|------|---------|---------|
| L1 | System | `system: { }` |
| L2 | Package | `package: { }` |
| L3 | Module (顶层目录) | `module: { }` |
| L4 | Sub-module (子目录) | `submodule: { }` |
| L5 | File | `file: { }` |
| L6 | Class/Interface | `ClassName: { shape: class }` |
| L7 | Method/Field | class 内的 method 行 |

##### Flow 生成器

```
输入: entryPoint符号, AggregationContext, depth
输出: D2 DSL 字符串

步骤:
1. 从 entryPoint 开始 BFS 遍历 calls 边，depth=7
2. 按调用深度分为 7 个水平层 (L0~L6)
3. 每层一个 D2 group: `L0_entry: { ... }`
4. 层内节点用 shape: rectangle + label
5. 入口节点高亮 style.fill
6. 生成层内和层间连接
```

##### Sequence 生成器

```
输入: entryPoint符号, AggregationContext, depth
输出: D2 DSL 字符串

步骤:
1. 从 entryPoint 开始 BFS 遍历 calls 边
2. 将调用者/被调用者按包含的类/模块分组为 participants
3. 提取参与者间消息序列
4. 按交互阶段分组（初始化/执行/清理等）
5. 生成 D2 sequence_diagram:
   shape: sequence_diagram
   participant_a -> participant_b: message
6. 阶段用嵌套 group 表示
```

---

### Phase 2: CLI 重构

**目标**：新 CLI 命令结构，scope + type 模型

- [ ] 2.1 修改 `src/bin/codegraph.ts`
  - 移除 `-v, --view` 参数（不再有 C4 视图概念）
  - 新增子命令结构:
    - `codegraph architecture [-s scope] [-d depth] [-f format]`
    - `codegraph flow -e entry [-d depth] [-f format]`
    - `codegraph sequence -e entry [-d depth] [-f format]`
  - `-f, --format`: ascii (默认) | d2 | svg | png
  - `-d, --depth`: 默认 7
  - `-s, --scope`: 可选，默认项目根
  - `-e, --entry`: flow/sequence 必需

- [ ] 2.2 修改 `src/index.ts`
  - `getArchitecture` 方法签名更新
  - 移除 `view` 参数，改为 `type` + `scope` + `entry`
  - 内部调用 d2-generator + d2-renderer

- [ ] 2.3 保留向后兼容（短期）
  - `-v context` 映射到 `architecture -s <root>`
  - `-v container` 映射到 `architecture -s <package>`
  - `-v component` 映射到 `architecture -s <scope>`
  - `-v code` 映射到 `architecture -s <scope> -d 7`（展开到方法级）
  - `-v flow` 映射到 `flow -e <entry>`
  - `-v sequence` 映射到 `sequence -e <entry>`
  - `-v layered` 映射到 `architecture -s <root> --group-by layer`
  - 打印 deprecation warning

---

### Phase 3: 清理删除

- [ ] 3.1 删除 `src/architecture/ascii.ts`
- [ ] 3.2 删除 `src/architecture/mermaid.ts`
- [ ] 3.3 删除 `src/architecture/types.ts` 中的 C4 类型
  - 保留: DetectionResult, PackageManifest, MonorepoInfo, FrameworkInfo, ContainerRole, ArchitecturePattern, PackageDependency, PackageEcosystem
  - 删除: C4Model, C4Element, C4Relationship, C4Metadata, C4ViewLevel, C4SupplementaryView, C4ExtendedView, C4View, C4ElementKind, FlowModel, FlowStep, SequenceModel, SequenceParticipant, SequenceMessage, LayeredModel, LayerInfo, LayerElement, LayerRelationship, ArchitectureOptions
- [ ] 3.4 删除 `src/architecture/aggregator.ts`
  - 其逻辑已融入 d2-generator.ts
- [ ] 3.5 清理所有对已删除文件的引用

---

### Phase 4: IR/类型优化

- [ ] 4.1 定义新的轻量类型（在 d2-generator.ts 内部或独立 types 文件）
  - `ScopeResolution` — scope 到节点集的映射结果
  - `GroupedNodes` — 分层分组后的节点结构
  - `GraphEdge` — 通用边表示
  - 这些类型服务于 D2 生成，不是格式无关的 IR

- [ ] 4.2 扩展 `AggregationContext` 接口
  - `getNodesInScope(scope: string, depth: number)` — 按深度查询节点
  - `getContainmentHierarchy(rootId: string, depth: number)` — 包含关系层次
  - `getCallChain(entryId: string, depth: number)` — 调用链
  - `getCrossGroupDependencies(groups: GroupedNodes)` — 跨组依赖

---

### Phase 5: 测试与验证

- [ ] 5.1 为 d2-generator 编写单元测试
  - 各 scope 级别的 architecture 生成
  - flow 生成（不同深度）
  - sequence 生成
  - 边界情况：空图、单节点、深层嵌套

- [ ] 5.2 为 d2-renderer 编写集成测试
  - d2 未安装时的错误提示
  - d2 已安装时的渲染输出
  - 不同格式输出（ascii/svg/png）

- [ ] 5.3 端到端验证
  - 用 codegraph 自身作为测试项目
  - 对比新旧输出质量
  - 确保所有 CLI 命令正常工作

---

## 关键文件清单

| 操作 | 文件 | 行数 |
|------|------|------|
| 新增 | `src/architecture/d2-generator.ts` | ~400 (预估) |
| 新增 | `src/architecture/d2-renderer.ts` | ~80 (预估) |
| 重写 | `src/architecture/index.ts` | 74 → ~60 |
| 修改 | `src/index.ts` | 局部修改 |
| 修改 | `src/bin/codegraph.ts` | 局部修改 |
| 保留 | `src/architecture/detector.ts` | 194 (不变) |
| 删除 | `src/architecture/ascii.ts` | 766 |
| 删除 | `src/architecture/mermaid.ts` | 365 |
| 删除 | `src/architecture/aggregator.ts` | 761 |
| 删除 | `src/architecture/types.ts` | 189 (保留检测相关类型) |

## 风险与缓解

| 风险 | 缓解 |
|------|------|
| d2 未安装 | 友好提示 + 安装命令说明 |
| d2 渲染超时 | 设置 30s 超时 + 复杂图截断 |
| d2 ASCII 输出质量不如预期 | 先用 `-f d2` 输出 DSL 验证，再用 d2 渲染验证 |
| 大图 d2 性能 | 限制节点数（默认 50，可调） |
| 向后兼容 | Phase 2.3 临时映射，下个版本移除 |
