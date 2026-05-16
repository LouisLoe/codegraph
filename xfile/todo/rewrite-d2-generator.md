# 重写 D2 Generator 整合渲染器

> ✅ **已完成** - 2026-05-16

## 任务

- [x] 读取现有代码和契约文件
- [x] 创建 d2-nested.ts（NestedD2Renderer）
- [x] 创建 d2-flat.ts（FlatD2Renderer）
- [x] 重写 d2-generator.ts
- [x] 更新 src/architecture/index.ts（ArchitectureBuilder 适配新 API）
- [x] 更新 src/index.ts（提供 ArchitectureContext）
- [x] 编译验证（tsc --noEmit 通过）
- [x] 测试验证（architecture-mcp tests 通过，全量 527 passed）

## 关键决策

- `generateFlowD2`/`generateSequenceD2` 保留原有 `AggregationContext` 签名和内部实现，不做修改
- `ArchitectureBuilder` 同时接收 `AggregationContext` 和 `ArchitectureContext`，分别用于 flow/sequence 和 architecture
- ASCII 输出使用 flat renderer（无容器），d2/svg/png/json 使用 nested renderer（有容器）
