# CodeGraph 本地开发配置指南

> 配置时间: 2026-05-08
> 配置方式: npm link (方案 A - 快速迭代)

---

## ✅ 配置完成状态

| 步骤 | 状态 | 说明 |
|------|------|------|
| 依赖安装 | ✅ | `npm install` 完成 |
| TypeScript 编译 | ✅ | `npm run build` 成功 |
| npm link | ✅ | 全局 link 创建成功 |
| 项目索引 | ✅ | 89 文件, 1,367 节点, 3,461 边 |
| OpenCode 配置 | ✅ | `opencode.json` 已创建 |
| AGENTS.md 更新 | ✅ | CodeGraph 使用指南已添加 |

---

## 🔧 开发迭代工作流

每次修改代码后，只需执行：

```bash
# 在 codegraph 项目目录
npm run build          # 重新编译（约 5-10 秒）

# 无需重新 link，全局 codegraph 已指向最新版本
```

**完整测试流程**:
```bash
# 1. 修改代码
# ...

# 2. 重新编译
npm run build

# 3. 验证编译成功
ls -la dist/

# 4. 测试功能
./dist/bin/codegraph.js --version
codegraph status       # 查看当前状态

# 5. 在 OpenCode 中使用
# 重启 OpenCode 或新建会话
```

---

## 📁 关键文件位置

| 文件/目录 | 说明 |
|-----------|------|
| `dist/` | 编译输出目录（由 `npm run build` 生成） |
| `dist/bin/codegraph.js` | CLI 入口点 |
| `.codegraph/codegraph.db` | SQLite 数据库（已索引） |
| `opencode.json` | OpenCode 项目级配置 |
| `AGENTS.md` | 使用指南（已更新 CodeGraph 部分） |

---

## 🔍 验证配置

### 1. 检查全局 link
```bash
npm list -g --depth=0 | grep codegraph
# 输出: @colbymchenry/codegraph@0.7.2 -> ./../../../../../Documents/Workspace/TurboQuant/codegraph

which codegraph
# 输出: /Users/luyi/.nvm/versions/node/v24.9.0/bin/codegraph
```

### 2. 检查 OpenCode 配置
```bash
cat opencode.json
```

### 3. 测试 CodeGraph 功能
```bash
# 查看状态
codegraph status

# 搜索符号
codegraph query "ExtractionOrchestrator"

# 启动 MCP 服务器（测试）
codegraph serve --mcp
# 按 Ctrl+C 退出
```

---

## ⚡ 快速测试修改

修改后立即验证：

```bash
# 方式 1: 直接运行编译后的文件
node dist/bin/codegraph.js status

# 方式 2: 使用全局命令（推荐）
codegraph status

# 方式 3: 在 OpenCode 中使用
# 输入: "使用 codegraph_status 检查索引状态"
```

---

## 🔄 撤销/恢复配置

### 如果需要恢复到原版 CodeGraph
```bash
# 1. 取消 link
npm unlink -g @colbymchenry/codegraph

# 2. 重新安装原版
npm install -g @colbymchenry/codegraph

# 3. 重新索引项目
codegraph init -i
```

### 如果 link 失效
```bash
# 重新创建 link
cd /Users/luyi/Documents/Workspace/TurboQuant/codegraph
npm link
```

---

## 📝 修改后的提交流程

修改代码后，记得提交到 Git：

```bash
# 1. 查看修改
git status
git diff

# 2. 添加修改的文件
git add src/... 

# 3. 提交（需要人工确认）
git commit -m "feat: xxx 功能描述"

# 4. 推送
git push
```

**注意**: 根据 AGENTS.md 禁令，禁止自动提交 Git，需要人工确认。

---

## 🎯 下一步建议

### 立即可以尝试
1. **修改一个小的功能** → 重新 build → 在 OpenCode 中测试
2. **添加新语言支持**（如之前讨论的 Zig 或 Objective-C）
3. **增强可视化输出**（UML/Mermaid 图表）

### 推荐的第一个实验
修改 `src/context/formatter.ts`，尝试添加简单的 Mermaid 输出支持：

```typescript
// 在 formatContextAsMarkdown 中尝试添加
// 或新建一个 formatContextAsMermaid 函数
```

修改后：
```bash
npm run build
codegraph status  # 确认工作正常
# 在 OpenCode 中测试
```

---

## 📞 故障排查

| 问题 | 解决 |
|------|------|
| `codegraph: command not found` | 运行 `npm link` 重新创建 link |
| 修改后未生效 | 必须执行 `npm run build` 重新编译 |
| 编译失败 | 检查 `npm install` 是否完成，查看错误信息 |
| OpenCode 无法使用 MCP | 重启 OpenCode，检查 `opencode.json` 配置 |
| 索引过期 | 运行 `codegraph sync` 或 `codegraph init -i` |

---

## 💡 提示

- **编译很快**: `npm run build` 通常只需 5-10 秒
- **无需重启 OpenCode**: 修改代码后只需重新 build，OpenCode 会自动使用新版本
- **数据库不受影响**: 编译不会删除 `.codegraph/` 目录，索引数据保留
- **可以同时使用原版**: 如果需要，可以取消 link 安装原版，之后再 link 回来

---

配置完成！现在可以开始修改 CodeGraph 代码并快速迭代测试了 🚀
