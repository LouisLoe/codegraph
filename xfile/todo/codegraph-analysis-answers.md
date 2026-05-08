# CodeGraph 项目分析回答

> 分析时间: 2026-05-08
> 基于: colbymchenry/codegraph 项目

---

## 问题 1: CodeGraph 技术栈与代码解析

### 1.1 技术栈总览

| 层次 | 技术 | 说明 |
|------|------|------|
| 编程语言 | TypeScript 94.8%, JavaScript 5.2% | Node.js 运行时 (v18+ 到 v25) |
| AST 解析 | **web-tree-sitter** (v0.25.3) | 基于 WASM 的跨平台 AST 解析 |
| WASM 语法文件 | **tree-sitter-wasms** (v0.1.11) | 预编译的各语言 `.wasm` 语法文件 |
| 数据库 | **SQLite** (node-sqlite3-wasm) | 本地关系型存储，**非专用图数据库** |
| 全文搜索 | **FTS5** | SQLite 内置虚拟表 |
| 文件匹配 | **picomatch** | glob 模式匹配 |
| CLI 框架 | **commander** | 命令行交互 |
| 安装引导 | **@clack/prompts** | 交互式安装 |

### 1.2 代码解析流程

```
源文件 → 语言检测 → WASM 解析 → AST 遍历 → 节点提取 → 引用解析 → SQLite 存储
```

**详细步骤:**

1. **文件扫描** (`ExtractionOrchestrator` in `src/extraction/index.ts`)
   - 递归扫描项目目录
   - 应用 include/exclude glob 模式
   - 计算文件内容哈希用于增量更新

2. **语言检测** (`detectLanguage()` in `src/extraction/grammars.ts:177`)
   - 根据文件扩展名判断语言
   - 特殊处理 `.h` 文件 (C vs C++ 启发式判断)
   - 返回 `Language` 枚举值

3. **WASM 解析**
   - `loadGrammarsForLanguages()` 按需加载对应语言的 `.wasm` 语法文件
   - `web-tree-sitter` 将源码解析为 AST
   - 使用 `Parser.parse()` 生成 `Tree` 对象

4. **AST 遍历** (`TreeSitterExtractor` in `src/extraction/tree-sitter.ts`)
   - 递归遍历 AST 节点
   - 根据 `LanguageExtractor` 配置识别各类代码元素
   - 提取函数、类、方法、变量、调用等节点

5. **引用解析** (`ReferenceResolver` in `src/resolution/index.ts`)
   - 处理导入/导出关系
   - 解析函数调用指向
   - 建立跨文件的符号链接

### 1.3 图数据库 — 实际上是 SQLite 关系型存储

**重要澄清**: CodeGraph **不是**使用 Neo4j 等专用图数据库，而是用 **SQLite 的关系表**模拟知识图谱。

**核心表结构** (`src/db/schema.sql`):

| 表名 | 作用 | 关键字段 |
|------|------|----------|
| `nodes` | 代码符号 | id, kind, name, qualified_name, file_path, signature, docstring |
| `edges` | 关系连接 | source, target, kind (calls/imports/extends/contains/...) |
| `files` | 源文件跟踪 | path, content_hash, language, size, indexed_at |
| `unresolved_refs` | 待解析引用 | from_node_id, reference_name, reference_kind |
| `nodes_fts` | 全文搜索 | FTS5 虚拟表 (name, qualified_name, docstring, signature) |

**图遍历实现** (`src/graph/traversal.ts`):
- 使用 `GraphTraverser` 类
- 实现 BFS/DFS 算法
- 通过 SQL 查询 edges 表进行关系遍历
- 而非使用图数据库的原生图查询语言 (如 Cypher)

**存储位置**: 每个项目的 `.codegraph/codegraph.db` 文件

---

## 问题 2: 架构设计输出与 UML/Mermaid 增强

### 2.1 当前输出能力

CodeGraph **当前不支持**直接输出架构设计图、流程图或时序图。

**现有输出格式** (`src/context/formatter.ts`):

- **Markdown** — 入口点列表、相关符号、代码块 (`formatContextAsMarkdown()`)
- **JSON** — 结构化序列化 (`formatContextAsJson()`)
- **ASCII tree** — subgraph 关系树 (`formatSubgraphTree()`)

当前 `BuildContextOptions.format` 仅支持 `'markdown' | 'json'` (`src/types.ts:753`)。

### 2.2 数据层已有的图信息（可利用）

数据库已存储了生成图表所需的**全部关系数据**:

| 图类型 | 所需数据 | 数据库中对应的 EdgeKind |
|--------|----------|------------------------|
| **UML 类图** | 类继承、接口实现、包含关系 | `extends`, `implements`, `contains` |
| **时序图** | 函数调用链 | `calls` |
| **组件图/架构图** | 模块依赖 | `imports`, `exports` |
| **流程图** | 调用图 + 分支逻辑 | `calls`, `references` |

**NodeKind 枚举** (`src/types.ts:14-36`) 包含:
- `class`, `struct`, `interface`, `trait`, `protocol`
- `function`, `method`, `property`, `field`
- `import`, `export`, `route`, `component`

### 2.3 增强方案 — 添加 UML/Mermaid 输出

需要新增一个 `src/visualization/` 模块:

#### 步骤 1: 扩展类型定义 (`src/types.ts`)

```typescript
// 修改 BuildContextOptions
interface BuildContextOptions {
  // ... existing fields
  format?: 'markdown' | 'json' | 'mermaid' | 'plantuml' | 'svg';
  diagramType?: 'class' | 'sequence' | 'architecture' | 'callgraph';
}
```

#### 步骤 2: 创建可视化模块

**新建 `src/visualization/` 目录结构**:
```
src/visualization/
├── index.ts                 # 主入口
├── mermaid-generator.ts     # Mermaid 语法生成
├── plantuml-generator.ts    # PlantUML 语法生成
├── diagram-types.ts         # 图表类型定义
└── utils.ts                 # 辅助函数
```

**`src/visualization/mermaid-generator.ts` 示例**:

```typescript
import { Subgraph, Node, Edge } from '../types';

export function generateMermaidClassDiagram(subgraph: Subgraph): string {
  const lines = ['classDiagram'];
  const nodes = Array.from(subgraph.nodes.values());
  
  // 生成类定义
  for (const node of nodes) {
    if (['class', 'struct', 'interface'].includes(node.kind)) {
      lines.push(`class ${node.name} {`);
      // 添加成员 (需要查询 children)
      lines.push('}');
    }
  }
  
  // 生成关系
  for (const edge of subgraph.edges) {
    const source = subgraph.nodes.get(edge.source);
    const target = subgraph.nodes.get(edge.target);
    if (!source || !target) continue;
    
    switch (edge.kind) {
      case 'extends':
        lines.push(`${target.name} <|-- ${source.name} : extends`);
        break;
      case 'implements':
        lines.push(`${target.name} <|.. ${source.name} : implements`);
        break;
      case 'contains':
        lines.push(`${source.name} *-- ${target.name} : contains`);
        break;
    }
  }
  
  return lines.join('\n');
}

export function generateMermaidSequenceDiagram(
  entryPoints: Node[], 
  edges: Edge[],
  maxDepth: number = 5
): string {
  const lines = ['sequenceDiagram'];
  const participants = new Set<string>();
  
  // 收集参与者
  for (const edge of edges.filter(e => e.kind === 'calls')) {
    // 需要根据 edge 反查节点所属文件/模块
    participants.add(edge.source);
    participants.add(edge.target);
  }
  
  // 声明参与者
  for (const p of participants) {
    lines.push(`participant ${p}`);
  }
  
  // 生成调用序列
  for (const edge of edges.filter(e => e.kind === 'calls')) {
    lines.push(`${edge.source}->>${edge.target}: call`);
  }
  
  return lines.join('\n');
}
```

#### 步骤 3: 扩展 Context Builder

修改 `src/context/index.ts` 中的 `ContextBuilder`:

```typescript
import { generateMermaidClassDiagram } from '../visualization/mermaid-generator';

class ContextBuilder {
  async buildContext(task: string, options: BuildContextOptions): Promise<string> {
    const subgraph = await this.findRelevantContext(task, options);
    
    switch (options.format) {
      case 'mermaid':
        return this.formatAsMermaid(subgraph, options.diagramType);
      case 'plantuml':
        return this.formatAsPlantUML(subgraph, options.diagramType);
      case 'json':
        return formatContextAsJson({ ... });
      default:
        return formatContextAsMarkdown({ ... });
    }
  }
  
  private formatAsMermaid(subgraph: Subgraph, type?: string): string {
    switch (type) {
      case 'class':
        return generateMermaidClassDiagram(subgraph);
      case 'sequence':
        return generateMermaidSequenceDiagram(subgraph.roots, subgraph.edges);
      default:
        return generateMermaidClassDiagram(subgraph);
    }
  }
}
```

#### 步骤 4: 扩展 MCP 工具 (`src/mcp/tools.ts`)

添加新的 MCP 工具:

```typescript
{
  name: 'codegraph_diagram',
  description: 'Generate architecture diagrams (class diagram, sequence diagram, etc.)',
  inputSchema: {
    type: 'object',
    properties: {
      type: {
        type: 'string',
        description: 'Diagram type: class, sequence, architecture',
        enum: ['class', 'sequence', 'architecture'],
      },
      format: {
        type: 'string',
        description: 'Output format: mermaid, plantuml',
        enum: ['mermaid', 'plantuml'],
        default: 'mermaid',
      },
      query: {
        type: 'string',
        description: 'Query to find relevant symbols',
      },
      projectPath: projectPathProperty,
    },
    required: ['type'],
  },
}
```

#### 步骤 5: 扩展 CLI (`src/bin/codegraph.ts`)

添加 CLI 命令:

```typescript
program
  .command('diagram')
  .description('Generate architecture diagrams')
  .option('-t, --type <type>', 'Diagram type (class, sequence, architecture)', 'class')
  .option('-f, --format <format>', 'Output format (mermaid, plantuml)', 'mermaid')
  .option('-q, --query <query>', 'Query for relevant symbols')
  .action(async (options) => {
    const cg = await CodeGraph.open('.');
    const diagram = await cg.generateDiagram(options.type, options.format, options.query);
    console.log(diagram);
  });
```

#### 潜在挑战

1. **布局复杂度**: 大型项目的类图可能过于复杂，需要分层或过滤
2. **时序图深度**: 调用链可能很深，需要设置合理的 `maxDepth` 限制
3. **渲染依赖**: Mermaid/PlantUML 需要客户端渲染 (Markdown 预览器或浏览器)

---

## 问题 3: 新增 Zig 和 Objective-C 语言支持

### 3.1 需要修改的文件清单

共需修改 **5 个现有文件** + 新增 **2 个语言提取器文件**:

| 序号 | 文件路径 | 操作 | 说明 |
|------|----------|------|------|
| 1 | `src/types.ts` | 修改 | 添加语言类型 |
| 2 | `src/extraction/grammars.ts` | 修改 | 添加 WASM 映射和扩展名映射 |
| 3 | `src/extraction/languages/zig.ts` | 新增 | Zig 提取器 |
| 4 | `src/extraction/languages/objective-c.ts` | 新增 | Objective-C 提取器 |
| 5 | `src/extraction/languages/index.ts` | 修改 | 注册提取器 |
| 6 | `src/types.ts` (DEFAULT_CONFIG) | 修改 | 添加文件模式和排除规则 |
| 7 | `src/extraction/grammars.ts` (getLanguageDisplayName) | 修改 | 添加显示名称 |

### 3.2 详细修改步骤

#### 步骤 1: 添加类型定义 (`src/types.ts`)

在 `Language` 类型 (`src/types.ts:58-78`) 中添加:

```typescript
export type Language =
  | ...existing languages...
  | 'zig'
  | 'objective_c'
  | 'objective_cpp'  // Objective-C++
  | 'unknown';
```

在 `DEFAULT_CONFIG.include` 数组 (`src/types.ts:482-530`) 中添加:
```typescript
// Zig
'**/*.zig',

// Objective-C
'**/*.m',
'**/*.mm',  // Objective-C++
```

在 `DEFAULT_CONFIG.exclude` 数组中添加 Zig 编译缓存:
```typescript
'**/.zig-cache/**',
'**/zig-out/**',
```

#### 步骤 2: 添加 WASM 和扩展名映射 (`src/extraction/grammars.ts`)

在 `WASM_GRAMMAR_FILES` 对象 (`src/extraction/grammars.ts:19-37`) 中添加:

```typescript
const WASM_GRAMMAR_FILES: Record<GrammarLanguage, string> = {
  ...existing mappings...
  zig: 'tree-sitter-zig.wasm',
  objective_c: 'tree-sitter-objc.wasm',      // 需确认实际文件名
  objective_cpp: 'tree-sitter-objc.wasm',    // 通常共用同一语法
};
```

在 `EXTENSION_MAP` 对象 (`src/extraction/grammars.ts:42-77`) 中添加:
```typescript
export const EXTENSION_MAP: Record<string, Language> = {
  ...existing mappings...
  '.zig': 'zig',
  '.m': 'objective_c',
  '.mm': 'objective_cpp',
};
```

**关键前提**: 需要确认 `tree-sitter-wasms` npm 包是否包含对应 WASM 文件:

```bash
ls node_modules/tree-sitter-wasms/out/ | grep -E "(zig|objc)"
```

**如果不包含** (如 Zig 可能不存在)，需要像 Pascal 一样:
1. 自行编译 WASM 文件 (参考 tree-sitter-zig 仓库)
2. 放入 `src/extraction/wasm/` 目录
3. 在 `loadGrammarsForLanguages()` (`src/extraction/grammars.ts:106-136`) 中添加特殊处理:

```typescript
// 参考 Pascal 的特殊处理 (grammars.ts:125)
const wasmPath = lang === 'pascal' || lang === 'zig'
  ? path.join(__dirname, 'wasm', wasmFile)  // 本地路径
  : require.resolve(`tree-sitter-wasms/out/${wasmFile}`);
```

#### 步骤 3: 创建 Zig 提取器 (`src/extraction/languages/zig.ts`)

```typescript
/**
 * Zig Language Extractor
 * 
 * References:
 * - tree-sitter-zig: https://github.com/tree-sitter/tree-sitter-zig
 * - Zig AST node types: https://github.com/tree-sitter/tree-sitter-zig/blob/master/src/node-types.json
 */

import type { Node as SyntaxNode } from 'web-tree-sitter';
import { getNodeText, getChildByField } from '../tree-sitter-helpers';
import type { LanguageExtractor } from '../tree-sitter-types';

export const zigExtractor: LanguageExtractor = {
  // Zig 没有传统 class，使用 struct 模拟
  functionTypes: ['function_declaration'],          // fn name() T { ... }
  classTypes: [],                                     // Zig 没有 class
  methodTypes: ['function_declaration'],             // struct 内的函数通过 receiver 识别
  interfaceTypes: [],                                // Zig 没有 interface (comptime 鸭子类型)
  structTypes: ['struct_declaration'],               // const MyStruct = struct { ... };
  enumTypes: ['enum_declaration'],                   // const MyEnum = enum { ... };
  enumMemberTypes: ['container_field'],              // enum/struct 的字段
  typeAliasTypes: ['variable_declaration'],          // const MyType = ...;
  importTypes: ['import_builtin'],                  // @import("...")
  callTypes: ['call_expression'],                     // function()
  variableTypes: ['global_variable_declaration', 'local_variable_declaration'],
  
  // Field mappings
  nameField: 'name',
  bodyField: 'body',
  paramsField: 'parameters',
  
  // Zig 特有的提取逻辑
  getSignature: (node, source) => {
    if (node.type !== 'function_declaration') return undefined;
    
    const params = getChildByField(node, 'parameters');
    const returnType = node.namedChildren.find(c => 
      c.type === 'primitive_type' || 
      c.type === 'type_identifier' ||
      c.type === ' ERROR'  // 错误联合类型
    );
    
    let sig = '';
    if (params) {
      sig = getNodeText(params, source);
    }
    if (returnType) {
      sig += ` ${returnType.type === 'primitive_type' ? '->' : '!'} ${getNodeText(returnType, source)}`;
    }
    return sig || undefined;
  },
  
  // Zig 所有导出都是 pub
  getVisibility: (node) => {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === 'visibility_modifier' || child?.text === 'pub') {
        return 'public';
      }
    }
    return 'private';  // 默认私有
  },
  
  isExported: (node) => {
    for (let i = 0; i < node.childCount; i++) {
      if (node.child(i)?.text === 'pub') {
        return true;
      }
    }
    return false;
  },
  
  isAsync: (node) => {
    // Zig 没有 async/await (已移除)
    return false;
  },
  
  // Zig 没有 static 关键字，但可以用文件级变量模拟
  isStatic: () => false,
  
  // 特殊处理 @import 导入
  extractImport: (node, source) => {
    if (node.type !== 'import_builtin') return null;
    
    // @import("module_name") 格式
    const stringNode = node.namedChildren.find(c => 
      c.type === 'interpreted_string_literal' || 
      c.type === 'string_literal'
    );
    
    if (stringNode) {
      const moduleName = getNodeText(stringNode, source).replace(/['"]/g, '');
      return {
        moduleName,
        signature: getNodeText(node, source),
      };
    }
    return null;
  },
  
  // 识别方法 receiver (Go 风格: func (s *Struct) method() ...)
  getReceiverType: (node, source) => {
    // Zig 方法通过第一个参数 self: *T 或 self: T 识别
    const params = getChildByField(node, 'parameters');
    if (!params || params.namedChildCount === 0) return undefined;
    
    const firstParam = params.namedChild(0);
    if (!firstParam) return undefined;
    
    const nameNode = getChildByField(firstParam, 'name');
    if (nameNode && getNodeText(nameNode, source) === 'self') {
      // 查找类型注解
      const typeNode = firstParam.namedChildren.find(c => 
        c.type === 'pointer_type' || 
        c.type === 'type_identifier' ||
        c.type === 'primitive_type'
      );
      if (typeNode) {
        return getNodeText(typeNode, source).replace(/^\*\s*/, '');  // 去除 *
      }
    }
    return undefined;
  },
};
```

#### 步骤 4: 创建 Objective-C 提取器 (`src/extraction/languages/objective-c.ts`)

```typescript
/**
 * Objective-C Language Extractor
 * 
 * Covers both .m (Objective-C) and .mm (Objective-C++)
 * 
 * References:
 * - tree-sitter-objc: https://github.com/tree-sitter/tree-sitter-objc
 */

import type { Node as SyntaxNode } from 'web-tree-sitter';
import { getNodeText, getChildByField } from '../tree-sitter-helpers';
import type { LanguageExtractor } from '../tree-sitter-types';

export const objectiveCExtractor: LanguageExtractor = {
  functionTypes: ['function_definition'],           // C 风格函数
  classTypes: [
    'class_declaration',           // @interface MyClass : NSObject
    'category_declaration',        // @interface MyClass (Category)
    'class_extension',             // @interface MyClass ()
  ],
  methodTypes: [
    'method_definition',           // - (void)methodName { ... }
    'classmethod_definition',    // + (void)classMethod { ... }
  ],
  interfaceTypes: ['protocol_declaration'],         // @protocol MyProtocol
  structTypes: ['struct_declaration'],            // struct { ... }
  enumTypes: ['enum_declaration'],                // enum { ... }
  enumMemberTypes: ['enumerator'],                 // enum 成员
  typeAliasTypes: ['typedef_declaration'],        // typedef ...
  importTypes: ['import_declaration'],            // #import <...> 或 #import "..."
  callTypes: [
    'message_expression',            // [obj methodName]
    'call_expression',             // function()
  ],
  variableTypes: [
    'property_declaration',        // @property (nonatomic, strong) ...
    'variable_declaration',        // 局部变量
  ],
  propertyTypes: ['property_declaration'],        // @property
  
  nameField: 'name',
  bodyField: 'body',
  paramsField: 'parameters',
  
  // Objective-C 特有的提取逻辑
  getSignature: (node, source) => {
    if (node.type === 'method_definition' || node.type === 'classmethod_definition') {
      // 方法签名: - (ReturnType)methodName:(ParamType)paramName
      const returnType = node.namedChildren.find(c => 
        c.type === 'type_identifier' ||
        c.type === 'primitive_type' ||
        c.type === 'pointer_type'
      );
      const selector = getChildByField(node, 'name');
      
      let sig = '';
      if (returnType) {
        sig = `(${getNodeText(returnType, source)}) `;
      }
      if (selector) {
        sig += getNodeText(selector, source);
      }
      return sig || undefined;
    }
    
    if (node.type === 'function_definition') {
      // C 风格函数
      const params = getChildByField(node, 'parameters');
      const returnType = node.namedChildren.find(c => 
        c.type === 'type_identifier' || c.type === 'primitive_type'
      );
      
      let sig = '';
      if (returnType) {
        sig = `${getNodeText(returnType, source)} `;
      }
      if (params) {
        sig += getNodeText(params, source);
      }
      return sig || undefined;
    }
    return undefined;
  },
  
  getVisibility: (node) => {
    // Objective-C 没有传统 public/private，用 @public/@private 标记
    // 默认所有方法都是 public (接口在头文件声明)
    if (node.type === 'method_definition' || node.type === 'classmethod_definition') {
      // 检查是否有 - 或 + 前缀 (实例方法 vs 类方法)
      return 'public';
    }
    return undefined;
  },
  
  isStatic: (node) => {
    // + 开头的是类方法 (静态方法)
    if (node.type === 'classmethod_definition') {
      return true;
    }
    return false;
  },
  
  isAsync: () => false,  // Objective-C 使用回调/block，不是 async/await
  
  // 处理 #import
  extractImport: (node, source) => {
    if (node.type !== 'import_declaration') return null;
    
    const pathNode = node.namedChildren.find(c => 
      c.type === 'string_literal' ||
      c.type === 'system_lib_string'  // <...> 格式的系统库
    );
    
    if (pathNode) {
      const importPath = getNodeText(pathNode, source);
      const moduleName = importPath.replace(/[<">]/g, '');  // 去除 < > "
      return {
        moduleName,
        signature: getNodeText(node, source),
      };
    }
    return null;
  },
  
  // 特殊处理消息发送 [obj methodName]
  extractBareCall: (node, source) => {
    if (node.type === 'message_expression') {
      // 提取 receiver 和 selector
      const receiver = node.namedChildren.find(c => 
        c.type === 'identifier' ||
        c.type === 'self' ||
        c.type === 'super'
      );
      const selector = node.namedChildren.find(c => c.type === 'selector');
      
      if (receiver && selector) {
        return `${getNodeText(receiver, source)} ${getNodeText(selector, source)}`;
      }
    }
    return undefined;
  },
  
  // 区分方法定义和声明
  classifyClassNode: (node) => {
    // 检查是否有 @implementation 或 @interface
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.text === '@implementation') return 'class';  // 实现
      if (child?.text === '@interface') return 'interface';   // 接口
    }
    return 'class';
  },
};

// Objective-C++ 提取器可以共用同一配置，或根据 .mm 扩展名特别处理 C++ 语法
export const objectiveCppExtractor = objectiveCExtractor;
```

#### 步骤 5: 注册提取器 (`src/extraction/languages/index.ts`)

```typescript
// 在文件顶部导入
import { zigExtractor } from './zig';
import { objectiveCExtractor, objectiveCppExtractor } from './objective-c';

// 在 EXTRACTORS 对象中注册
export const EXTRACTORS: Partial<Record<Language, LanguageExtractor>> = {
  ...existing mappings...
  zig: zigExtractor,
  objective_c: objectiveCExtractor,
  objective_cpp: objectiveCppExtractor,
};
```

#### 步骤 6: 添加显示名称 (`src/extraction/grammars.ts`)

在 `getLanguageDisplayName()` 函数 (`src/extraction/grammars.ts:266-290`) 中添加:

```typescript
export function getLanguageDisplayName(language: Language): string {
  const names: Record<Language, string> = {
    ...existing names...
    zig: 'Zig',
    objective_c: 'Objective-C',
    objective_cpp: 'Objective-C++',
    unknown: 'Unknown',
  };
  return names[language] || language;
}
```

#### 步骤 7: 添加测试 (`__tests__/extraction.test.ts`)

添加 Zig 和 Objective-C 的测试用例，参考其他语言的测试结构。

### 3.3 关键注意事项

1. **WASM 文件可用性**: 
   - 确认 `tree-sitter-wasms` 包中是否存在 `tree-sitter-zig.wasm`
   - 如果不存在，需要手动编译并放入 `src/extraction/wasm/`

2. **tree-sitter 语法版本**:
   - 不同版本的 tree-sitter 生成的 AST 节点类型可能不同
   - 建议查看目标语言的 `node-types.json` 确认节点类型名称

3. **Objective-C++ 的特殊性**:
   - `.mm` 文件可能同时包含 Objective-C 和 C++ 语法
   - 可能需要结合 `tree-sitter-cpp` 的语法来处理 C++ 部分

4. **Zig 的 comptime**:
   - Zig 使用 `comptime` 进行编译时代码生成，这增加了静态分析的复杂度
   - 当前版本可以只处理运行时可见的结构

---

## 问题 4: 给 OpenCode 添加 CodeGraph MCP

### 4.1 OpenCode 与 Claude Code 的 MCP 配置差异

| 特性 | Claude Code | OpenCode |
|------|-------------|----------|
| 配置文件 | `~/.claude.json` | `~/.config/opencode/opencode.json` 或项目级 `opencode.json` |
| 配置格式 | JSON | JSON / JSONC (带注释) |
| MCP 服务器类型 | `stdio` | `local` (本地命令) 或 `remote` (远程 URL) |
| 自动权限 | 通过 `~/.claude/settings.json` | 通过 `tools` 配置或 `permissions` 配置 |

### 4.2 配置方法

#### 方法 1: 项目级配置 (推荐)

在项目根目录创建 `opencode.json`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "codegraph": {
      "type": "local",
      "command": ["npx", "@colbymchenry/codegraph", "serve", "--mcp"],
      "enabled": true
    }
  }
}
```

如果 CodeGraph 已全局安装:
```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "codegraph": {
      "type": "local",
      "command": ["codegraph", "serve", "--mcp"],
      "enabled": true
    }
  }
}
```

#### 方法 2: 全局配置

编辑 `~/.config/opencode/opencode.json`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "codegraph": {
      "type": "local",
      "command": ["codegraph", "serve", "--mcp"],
      "enabled": true,
      // 可选: 环境变量
      "environment": {
        "CODEGRAPH_LOG_LEVEL": "info"
      },
      // 可选: 超时设置 (默认 5000ms)
      "timeout": 10000
    }
  }
}
```

### 4.3 完整前置步骤

#### 步骤 1: 安装 CodeGraph CLI

```bash
# 全局安装 (推荐)
npm install -g @colbymchenry/codegraph

# 或在项目中安装
npm install --save-dev @colbymchenry/codegraph
```

#### 步骤 2: 在目标项目中初始化 CodeGraph 索引

```bash
cd your-project

# 交互式初始化 + 索引
codegraph init -i

# 或仅初始化 (不索引)
codegraph init

# 手动触发完整索引
codegraph index
```

这会创建:
- `.codegraph/codegraph.db` — SQLite 数据库
- `.codegraph/config.json` — 项目配置

#### 步骤 3: 配置 MCP 服务器

创建 `opencode.json` (项目级) 或编辑 `~/.config/opencode/opencode.json` (全局):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "codegraph": {
      "type": "local",
      "command": ["codegraph", "serve", "--mcp"],
      "enabled": true
    }
  },
  // 可选: 配置工具权限
  "tools": {
    // 启用 CodeGraph 工具
    "codegraph*": true,
    // 或单独控制
    "codegraph_search": true,
    "codegraph_context": true,
    "codegraph_explore": true
  }
}
```

#### 步骤 4: 重启 OpenCode

```bash
# 在 TUI 中完全退出后重新进入
opencode
```

或使用 CLI 模式测试:
```bash
opencode run "List the files in this project using codegraph_files tool"
```

### 4.4 可选高级配置

#### 配置 1: 限制工具集 (按 Agent)

如果希望在特定 Agent 中限制 CodeGraph 工具:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "codegraph": {
      "type": "local",
      "command": ["codegraph", "serve", "--mcp"],
      "enabled": true
    }
  },
  // 全局禁用 CodeGraph
  "tools": {
    "codegraph*": false
  },
  // 在特定 Agent 中启用
  "agent": {
    "explore": {
      "description": "Code exploration agent",
      "prompt": "You are a code exploration specialist...",
      "tools": {
        "codegraph*": true  // 仅此 agent 可使用
      }
    }
  }
}
```

#### 配置 2: 添加 AGENTS.md 使用指引

在项目根目录 `AGENTS.md` 中添加:

```markdown
## CodeGraph MCP 使用指南

本项目已配置 CodeGraph MCP。当 .codegraph/ 目录存在时:

### 可用工具
- `codegraph_search` — 按名称搜索符号 (函数、类、类型)
- `codegraph_explore` — 深度探索，单次调用返回完整上下文
- `codegraph_context` — 为任务构建相关代码上下文
- `codegraph_callers` — 查找调用者
- `codegraph_callees` — 查找被调用者
- `codegraph_impact` — 分析变更影响范围
- `codegraph_node` — 获取符号详情和源码
- `codegraph_files` — 获取项目文件结构
- `codegraph_status` — 检查索引状态

### 最佳实践
1. **优先使用** `codegraph_explore` 代替多次 grep/glob/read
2. **入口点查找** — 先用 `codegraph_search` 找到关键符号名
3. **深度理解** — 使用 `codegraph_explore` 配合具体符号名
4. **影响分析** — 修改前使用 `codegraph_impact` 检查依赖

### 示例用法
```
# 搜索 UserService 相关代码
使用 codegraph_search 工具查找 UserService

# 深度探索登录流程
使用 codegraph_explore 工具探索 "AuthService loginUser password"

# 检查修改影响
使用 codegraph_impact 工具分析修改 User.authenticate 方法的影响
```
```

#### 配置 3: 自定义快捷命令

在 `opencode.json` 中添加自定义命令:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "codegraph": {
      "type": "local",
      "command": ["codegraph", "serve", "--mcp"],
      "enabled": true
    }
  },
  "command": {
    "explore": {
      "template": "使用 codegraph_explore 工具深度探索: $ARGUMENTS",
      "description": "使用 CodeGraph 探索代码"
    },
    "search": {
      "template": "使用 codegraph_search 工具搜索符号: $ARGUMENTS",
      "description": "使用 CodeGraph 搜索符号"
    },
    "impact": {
      "template": "使用 codegraph_impact 工具分析 $ARGUMENTS 的变更影响",
      "description": "分析代码变更影响"
    }
  }
}
```

使用方式:
```
/explore "UserService login flow"
/search "UserService"
/impact "User.authenticate"
```

### 4.5 故障排查

#### 问题 1: MCP 服务器未连接

**症状**: 工具调用失败或提示工具不存在

**排查**:
```bash
# 1. 确认 codegraph 命令可用
which codegraph
codegraph --version

# 2. 手动测试 MCP 服务器
codegraph serve --mcp
# 应该看到 JSON-RPC 消息

# 3. 检查 OpenCode 日志
opencode debug config
```

**解决**:
- 确保全局安装: `npm install -g @colbymchenry/codegraph`
- 或使用完整路径: `command: ["/path/to/node_modules/.bin/codegraph", "serve", "--mcp"]`

#### 问题 2: CodeGraph 未初始化

**症状**: 错误提示 "CodeGraph not initialized"

**解决**:
```bash
cd your-project
codegraph init -i
```

#### 问题 3: 工具权限被拒绝

**症状**: OpenCode 提示需要用户确认每次工具调用

**解决**: 在配置中添加权限:
```jsonc
{
  "permissions": {
    "mcp__codegraph__codegraph_search": "auto",
    "mcp__codegraph__codegraph_explore": "auto",
    "mcp__codegraph__codegraph_context": "auto"
  }
}
```

或使用通配符:
```jsonc
{
  "tools": {
    "codegraph*": true
  }
}
```

### 4.6 配置优先级

OpenCode 配置按以下顺序合并 (后覆盖前):

1. 远程配置 (`.well-known/opencode`)
2. 全局配置 (`~/.config/opencode/opencode.json`)
3. 自定义路径 (`$OPENCODE_CONFIG` 指定的文件)
4. 项目配置 (`opencode.json`)
5. `.opencode/` 目录下的 agent/command 等
6. 环境变量 (`$OPENCODE_CONFIG_CONTENT`)
7. 托管配置 (`/Library/Application Support/opencode/`)

**建议**: 将 CodeGraph MCP 配置放在 **项目级** `opencode.json`，这样团队成员共享相同配置。

---

## 总结

1. **技术栈**: web-tree-sitter (WASM) + SQLite 关系型存储
2. **可视化增强**: 需要新增 `src/visualization/` 模块，扩展 formatter 和 MCP 工具
3. **新增语言**: 修改 5 个文件 + 新增 2 个提取器文件，关键是 tree-sitter WASM 的可用性
4. **OpenCode MCP**: 使用 `opencode.json` 配置 `type: "local"` 的 MCP 服务器
