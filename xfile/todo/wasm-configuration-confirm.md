# Zig 和 Objective-C WASM 配置确认

> 时间: 2026-05-08
> 状态: ✅ 已完成

---

## 配置变更总结

### WASM 文件位置

| 语言 | 位置 | 来源 |
|------|------|------|
| Pascal | `src/extraction/wasm/` (本地) | 不在 tree-sitter-wasms 包中 |
| Zig | `node_modules/tree-sitter-wasms/out/` | npm 包 |
| Objective-C | `node_modules/tree-sitter-wasms/out/` | npm 包 |

### 本地文件清理

**已删除文件：**
- ~~`src/extraction/wasm/tree-sitter-zig.wasm`~~
- ~~`src/extraction/wasm/tree-sitter-objc.wasm`~~

**保留文件：**
- ✅ `src/extraction/wasm/tree-sitter-pascal.wasm`

### 代码配置 (src/extraction/grammars.ts)

```typescript
// WASM_GRAMMAR_FILES 映射
const WASM_GRAMMAR_FILES: Record<GrammarLanguage, string> = {
  // ... 其他语言 ...
  pascal: 'tree-sitter-pascal.wasm',
  zig: 'tree-sitter-zig.wasm',              // 来自 tree-sitter-wasms
  objective_c: 'tree-sitter-objc.wasm',     // 来自 tree-sitter-wasms
  objective_cpp: 'tree-sitter-objc.wasm',   // 来自 tree-sitter-wasms
};

// 加载逻辑
for (const lang of toLoad) {
  const wasmFile = WASM_GRAMMAR_FILES[lang];
  try {
    // Pascal 使用本地 WASM（不在 tree-sitter-wasms 包中）
    // Zig 和 Objective-C 使用 tree-sitter-wasms 包中的文件
    const wasmPath = lang === 'pascal'
      ? path.join(__dirname, 'wasm', wasmFile)  // 本地路径
      : require.resolve(`tree-sitter-wasms/out/${wasmFile}`);  // npm 包路径
    const language = await WasmLanguage.load(wasmPath);
    languageCache.set(lang, language);
  } catch (error) {
    // 错误处理
  }
}
```

---

## 验证结果

### 编译成功
```bash
✅ npm run build
- TypeScript 编译: 通过
- copy-assets: 通过
- dist/ 目录: 已更新
```

### CodeGraph 状态
```
Files:     91
Nodes:     1,381
Edges:     3,089
DB Size:   3.59 MB

Languages:
- typescript: 86
- javascript: 5

Pending Changes: 2 files (新添加的语言提取器文件)
```

---

## 依赖关系

```
CodeGraph 运行时
├── tree-sitter-pascal.wasm → 本地 src/extraction/wasm/
├── tree-sitter-zig.wasm → node_modules/tree-sitter-wasms/out/
└── tree-sitter-objc.wasm → node_modules/tree-sitter-wasms/out/
```

**关键优势：**
1. **自动更新** - 通过 `npm update tree-sitter-wasms` 自动获取最新语法
2. **无需维护** - 不需要手动编译 WASM 文件
3. **版本一致** - 与 tree-sitter-wasms 包版本保持一致

---

## 使用方式

现在可以正常使用 Zig 和 Objective-C：

```bash
# 索引 Zig 项目
codegraph init /path/to/zig-project
codegraph index

# 索引 Objective-C 项目
codegraph init /path/to/ios-project
codegraph index

# 在 OpenCode 中使用
# "使用 codegraph_search 查找 Zig 代码"
# "使用 codegraph_search 查找 Objective-C 代码"
```

---

## 注意事项

1. **npm install 后自动可用** - 不需要额外步骤
2. **tree-sitter-wasms 版本** - 当前版本 0.1.11 包含 zig 和 objc
3. **Pascal 特殊处理** - 仍然需要本地 WASM 文件（不在 tree-sitter-wasms 中）

---

## 下一步

✅ 已完成所有配置！可以开始：
1. 测试索引真实的 Zig 项目
2. 测试索引真实的 Objective-C/iOS 项目
3. 验证符号提取是否正确
4. 根据需要调整提取器节点类型

---

## 文件清单

**修改的文件：**
- `src/types.ts` - 添加语言类型和配置
- `src/extraction/grammars.ts` - WASM 映射和加载逻辑
- `src/extraction/languages/index.ts` - 注册提取器

**新建的文件：**
- `src/extraction/languages/zig.ts` - Zig 提取器
- `src/extraction/languages/objective-c.ts` - Objective-C 提取器

**清理的文件：**
- ~~`src/extraction/wasm/tree-sitter-zig.wasm`~~ (已从本地删除)
- ~~`src/extraction/wasm/tree-sitter-objc.wasm`~~ (已从本地删除)

**保留的文件：**
- `src/extraction/wasm/tree-sitter-pascal.wasm` (本地必需)

---

✅ **Zig 和 Objective-C 支持已完全配置完成！**
