# Changelog

All notable changes to CodeGraph are documented here. Each entry also ships as
a [GitHub Release](https://github.com/colbymchenry/codegraph/releases) tagged
`vX.Y.Z`, which is where most people will look.

This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- **BREAKING**: CLI `architecture` 命令删除 `--view` 参数，改为统一架构图
- **BREAKING**: MCP 工具 `codegraph_architecture` 删除 `view` 参数
- **NEW**: 拆分为三个独立 CLI 命令：`architecture`, `flow`, `sequence`
- **NEW**: 拆分为三个独立 MCP 工具：`codegraph_architecture`, `codegraph_flow`, `codegraph_sequence`
- **NEW**: Architecture 工具使用统一中间模型 (ArchitectureModel)
- **NEW**: 支持功能域分组、重要符号标注、核心流程高亮
- **NEW**: ASCII 输出使用扁平布局避免嵌套容器问题

### Migration Guide
旧命令：`codegraph architecture -v context`
新命令：`codegraph architecture`

旧命令：`codegraph architecture -v flow -e main`
新命令：`codegraph flow --entry-point main`

## [0.7.6] - 2026-05-13

### Fixed
- `codegraph` CLI failing with `zsh: permission denied: codegraph` after a fresh
  global install. The published 0.7.5 tarball shipped `dist/bin/codegraph.js`
  without the executable bit, so the shell refused to run it through the npm
  symlink. The build now `chmod +x`'s the binary before packing.

  Already on 0.7.5? Either upgrade to 0.7.6, or unblock yourself in place:
  ```bash
  chmod +x "$(npm root -g)/@colbymchenry/codegraph/dist/bin/codegraph.js"
  ```

[0.7.6]: https://github.com/colbymchenry/codegraph/releases/tag/v0.7.6
