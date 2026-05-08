# Package/Module Boundary Detection Reference

Comprehensive reference for detecting package boundaries across language ecosystems.
Target audience: implementing package manager detection in CodeGraph.

---

## 1. JavaScript / TypeScript

### Key Files

| File | Purpose |
|------|---------|
| `package.json` | **Primary** package definition |
| `pnpm-workspace.yaml` | pnpm monorepo workspace config |
| `lerna.json` | Lerna monorepo orchestrator |
| `nx.json` | Nx monorepo orchestrator |
| `turbo.json` | Turborepo monorepo orchestrator |

### package.json — Package Boundary Indicator

**Presence of `package.json` = this directory is a package.**

Key fields:
```
name                    → package name (e.g., "@scope/my-package")
version                 → semantic version
main                    → CJS entry point
module                  → ESM entry point
exports                 → modern entry point map (Node 12.7+)
types / typings         → TypeScript type declaration entry
dependencies            → runtime dependencies
devDependencies         → dev-only dependencies
peerDependencies        → host-provided dependencies
optionalDependencies    → optional dependencies
workspaces              → yarn/npm workspaces (array of globs)
scripts                 → lifecycle scripts
```

### Monorepo Detection

**Yarn/npm workspaces** (in root `package.json`):
```json
{
  "workspaces": ["packages/*", "apps/*"]
}
```

**pnpm** (`pnpm-workspace.yaml`):
```yaml
packages:
  - 'packages/*'
  - 'apps/*'
```

**Lerna** (`lerna.json`):
```json
{
  "packages": ["packages/*"],
  "version": "1.0.0"
}
```

**Nx** (`nx.json` — presence indicates monorepo):
```json
{
  "affected": { "defaultBase": "main" }
}
```

**Turborepo** (`turbo.json` — presence indicates monorepo):
```json
{
  "pipeline": { "build": { "dependsOn": ["^build"] } }
}
```

### Detection Algorithm
1. Find all `package.json` files (exclude `node_modules/`)
2. Root `package.json` with `workspaces` field → monorepo root
3. `pnpm-workspace.yaml` exists → pnpm monorepo
4. `lerna.json` exists → Lerna monorepo
5. Each sub-`package.json` with `name` field → individual package
6. Package name from `name` field; dependencies from `dependencies` + `devDependencies`
7. Entry points: `exports` > `module` > `main`

---

## 2. Python

### Key Files

| File | Purpose |
|------|---------|
| `pyproject.toml` | **Modern** project definition (PEP 517/518/621) |
| `setup.py` | Legacy project definition (setuptools) |
| `setup.cfg` | Legacy declarative config (setuptools) |
| `requirements.txt` | Pip dependency list (no metadata) |
| `Pipfile` | Pipenv dependency management |
| `pdm.lock` | PDM lockfile (indicates PDM usage) |
| `uv.lock` | uv lockfile (indicates uv usage) |
| `pants.toml` | Pants build system (monorepo) |
| `BUILD` / `BUILD.bazel` | Bazel build files (monorepo) |

### pyproject.toml — Package Boundary Indicator

**Presence of `pyproject.toml` with `[project]` table = this directory is a package.**

Key fields:
```toml
[project]
name = "my-package"                    # package name
version = "1.0.0"                      # version
requires-python = ">=3.8"              # python version constraint
dependencies = ["requests>=2.0"]        # runtime dependencies
optional-dependencies.dev = ["pytest"]  # optional dependency groups

[project.scripts]                       # CLI entry points
my-cli = "my_package.main:main"

[build-system]
requires = ["setuptools>=61.0"]        # build backend
build-backend = "setuptools.build_meta"
```

Legacy setuptools in pyproject.toml:
```toml
[tool.setuptools.packages.find]
where = ["src"]
include = ["my_package*"]
```

### setup.py — Legacy Package Indicator
```python
setup(
    name="my-package",
    version="1.0.0",
    packages=find_packages(where="src"),
    install_requires=["requests>=2.0"],
    entry_points={"console_scripts": ["my-cli=my_package.main:main"]},
)
```

### Monorepo Detection

**Pants** (`pants.toml`):
```toml
[GLOBAL]
pants_version = "2.18.0"
backend_packages = ["pants.backend.python"]

[python]
interpreter_constraints = [">=3.8"]
```
Each Python package has a `BUILD` file with `python_sources()` target.

**Bazel** (`WORKSPACE`/`MODULE.bazel` + `BUILD` files):
```python
# BUILD
py_library(name = "my_package", srcs = glob(["**/*.py"]), deps = ["//other:lib"])
```

### Detection Algorithm
1. Find all `pyproject.toml` files with `[project]` table → Python packages
2. Fallback: find `setup.py` files with `setup()` call → Python packages
3. Package name from `[project].name` or `setup(name=...)`
4. Dependencies from `[project].dependencies` or `install_requires`
5. Entry points from `[project.scripts]` or `entry_points`
6. `pants.toml` in root → Pants monorepo; `WORKSPACE`/`MODULE.bazel` → Bazel monorepo
7. A single root `pyproject.toml` is typical; sub-packages may just be directories with `__init__.py`

**Important nuance**: Python has no 1:1 mapping between directories and packages.
A single `pyproject.toml` at root can define multiple packages via `packages.find`.
The `__init__.py` file makes a directory an importable Python package, but not an installable distribution package.
Only `pyproject.toml`/`setup.py` defines installable distribution packages.

---

## 3. Go

### Key Files

| File | Purpose |
|------|---------|
| `go.mod` | **Primary** module definition |
| `go.sum` | Dependency checksums (lockfile) |

### go.mod — Module Boundary Indicator

**Presence of `go.mod` = this directory is a Go module.**

```go
module github.com/org/repo          // module name (import path)

go 1.21                             // Go version

require (
    github.com/gin-gonic/gin v1.9.0 // direct dependency
)

require (
    golang.org/x/text v0.3.0        // indirect dependency
)
```

Key fields:
- `module` → module path (serves as both name and import prefix)
- `go` → minimum Go version
- `require` → dependencies (direct + indirect)
- `replace` → local replacements (common in monorepos)
- `exclude` → excluded versions
- `retract` → retracted versions

### Directory-to-Module Mapping

Go has **strict** directory-to-package mapping:
- Each directory = exactly one Go package (all `.go` files share `package` declaration)
- Package name = `package` declaration in `.go` files (defaults to directory name)
- Import path = module path + relative directory path
- Exception: `internal/` directories are unexported; `cmd/` directories produce binaries

### Multi-Module Repos (Monorepo Equivalent)

Multiple `go.mod` files in subdirectories = multi-module repo.

```
repo/
├── go.mod                    # root module: github.com/org/repo
├── pkg/
│   └── utils/
│       └── utils.go
├── services/
│   ├── api/
│   │   └── go.mod            # submodule: github.com/org/repo/services/api
│   └── worker/
│       └── go.mod            # submodule: github.com/org/repo/services/worker
```

`replace` directives link submodules:
```go
// in services/api/go.mod
replace github.com/org/repo => ../../
```

### Detection Algorithm
1. Find all `go.mod` files (exclude vendor directories)
2. Each `go.mod` = one Go module
3. Module name from `module` directive
4. Dependencies from `require` block (skip `// indirect`)
5. Multiple `go.mod` files → multi-module repo
6. `replace` directives with local paths → inter-module references
7. Go packages are inferred from directory structure + `package` declarations

---

## 4. Rust

### Key Files

| File | Purpose |
|------|---------|
| `Cargo.toml` | **Primary** crate/workspace definition |
| `Cargo.lock` | Dependency lockfile |

### Cargo.toml — Crate Boundary Indicator

**Presence of `Cargo.toml` = this directory is a Rust crate or workspace root.**

Single crate:
```toml
[package]
name = "my-crate"
version = "0.1.0"
edition = "2021"

[dependencies]
serde = { version = "1.0", features = ["derive"] }
tokio = "1.0"

[lib]
path = "src/lib.rs"         # library target (default)

[[bin]]
name = "my-bin"
path = "src/main.rs"         # binary target
```

Workspace root:
```toml
[workspace]
members = ["crates/*", "apps/*"]
exclude = ["examples/legacy"]

[workspace.dependencies]     # shared dependency versions
serde = "1.0"
```

Key fields:
- `[package].name` → crate name
- `[package].version` → version
- `[package].edition` → Rust edition (2015/2018/2021/2024)
- `[dependencies]` → runtime dependencies
- `[dev-dependencies]` → dev-only dependencies
- `[build-dependencies]` → build script dependencies
- `[lib]` → library target definition
- `[[bin]]` → binary target definitions
- `[workspace]` → workspace members (monorepo indicator)
- `[workspace.dependencies]` → shared dependency versions

### Monorepo Detection

**`[workspace]` table in a `Cargo.toml` = Cargo workspace (monorepo).**

Member crates inherit workspace dependencies with `workspace = true`:
```toml
# crates/my-crate/Cargo.toml
[package]
name = "my-crate"
version.workspace = true

[dependencies]
serde.workspace = true       # inherits from workspace.dependencies
```

### Detection Algorithm
1. Find all `Cargo.toml` files
2. If `Cargo.toml` has `[workspace]` → workspace root
3. Workspace members from `members` globs → enumerate member crates
4. Each member `Cargo.toml` with `[package]` → individual crate
5. Crate name from `[package].name`
6. Dependencies from `[dependencies]`; mark `workspace = true` as inherited
7. Entry points: `[lib]` and `[[bin]]` targets
8. Non-workspace `Cargo.toml` with `[package]` → standalone crate

---

## 5. Java / Kotlin

### Key Files

| File | Purpose |
|------|---------|
| `pom.xml` | Maven project definition |
| `build.gradle` | Gradle project definition (Groovy DSL) |
| `build.gradle.kts` | Gradle project definition (Kotlin DSL) |
| `settings.gradle` | Gradle settings (multi-project) |
| `settings.gradle.kts` | Gradle settings (Kotlin DSL) |

### pom.xml — Maven Module Indicator

**Presence of `pom.xml` = this directory is a Maven project/module.**

```xml
<project>
  <groupId>com.example</groupId>
  <artifactId>my-module</artifactId>
  <version>1.0.0</version>
  <packaging>jar</packaging>

  <parent>
    <groupId>com.example</groupId>
    <artifactId>parent</artifactId>
    <version>1.0.0</version>
  </parent>

  <modules>
    <module>sub-module-a</module>
    <module>sub-module-b</module>
  </modules>

  <dependencies>
    <dependency>
      <groupId>org.springframework</groupId>
      <artifactId>spring-core</artifactId>
    </dependency>
  </dependencies>
</project>
```

Key fields:
- `groupId` + `artifactId` + `version` (GAV) → unique module identity
- `packaging` → jar/war/ear/pom
- `parent` → parent POM reference (inheritance)
- `modules` → sub-modules (multi-module indicator)
- `dependencies` → runtime dependencies
- `dependencyManagement` → centralized version management

### build.gradle(.kts) — Gradle Project Indicator

**Presence of `build.gradle` or `build.gradle.kts` = this directory is a Gradle subproject.**

```kotlin
// build.gradle.kts
plugins {
    kotlin("jvm") version "1.9.0"
    `java-library`
}

group = "com.example"
version = "1.0.0"

dependencies {
    implementation("org.springframework:spring-core:5.3.0")
    testImplementation(kotlin("test"))
}
```

### Monorepo Detection

**Maven**: `pom.xml` with `<modules>` → multi-module project

**Gradle**: `settings.gradle(.kts)` with `include` → multi-project build
```groovy
// settings.gradle
rootProject.name = 'my-project'
include 'app'
include 'lib'
include 'feature:auth'
```

### Detection Algorithm
1. Find all `pom.xml` files
   - `pom.xml` with `<modules>` → Maven multi-module root
   - `pom.xml` with `<parent>` → child module (follow to find root)
   - GAV coordinates from `groupId` + `artifactId` + `version`
2. Find `settings.gradle(.kts)` → Gradle multi-project root
   - `include` directives list subprojects
   - Each subproject dir has `build.gradle(.kts)`
3. `group` + project name (from dir or `settings.gradle`) → Gradle project identity
4. Dependencies from `<dependencies>` or `dependencies { }` block

---

## 6. C# / .NET

### Key Files

| File | Purpose |
|------|---------|
| `*.csproj` | **Primary** project definition |
| `*.sln` | Solution file (groups projects) |
| `Directory.Build.props` | Shared MSBuild properties |
| `Directory.Build.targets` | Shared MSBuild targets |
| `global.json` | .NET SDK version / workspace config |
| `nuget.config` | NuGet source configuration |

### *.csproj — Project Boundary Indicator

**Presence of `*.csproj` = this directory is a .NET project.**

SDK-style (modern):
```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
    <PackageId>My.Library</PackageId>
    <Version>1.0.0</Version>
    <OutputType>Library</OutputType>
    <RootNamespace>My.Library</RootNamespace>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Serilog" Version="3.0.0" />
    <ProjectReference Include="..\Core\Core.csproj" />
  </ItemGroup>
</Project>
```

Key fields:
- `TargetFramework` / `TargetFrameworks` → target framework(s)
- `PackageId` → NuGet package name (defaults to assembly name)
- `Version` → package version
- `OutputType` → Library/Exe/WinExe
- `RootNamespace` → C# namespace root
- `PackageReference` → NuGet dependencies
- `ProjectReference` → references to other .csproj (internal dependencies)

### *.sln — Solution (Monorepo) Indicator

**Presence of `*.sln` = solution grouping multiple projects.**

```
Microsoft Visual Studio Solution File
Project("{FAE04EC0-...}") = "MyApp", "src\MyApp\MyApp.csproj", "{GUID1}"
Project("{FAE04EC0-...}") = "MyLib", "src\MyLib\MyLib.csproj", "{GUID2}"
Global
    GlobalSection(SolutionConfigurationPlatforms) = ...
EndGlobal
```

### Monorepo Detection

- `*.sln` with multiple project entries → solution with multiple projects
- `Directory.Build.props` at root → shared properties across projects
- `global.json` with solution-level SDK config

### Detection Algorithm
1. Find all `*.csproj` files → .NET projects
2. Project name from `PackageId` or file name (without extension)
3. Dependencies from `PackageReference` (NuGet) and `ProjectReference` (internal)
4. Find all `*.sln` files → parse project entries
5. `ProjectReference` items establish inter-project dependency graph
6. `Directory.Build.props` propagation: MSBuild walks up directories

---

## 7. Ruby

### Key Files

| File | Purpose |
|------|---------|
| `*.gemspec` | **Primary** gem definition |
| `Gemfile` | Bundler dependency manifest |
| `Gemfile.lock` | Bundler lockfile |
| `*.gemspec` | Gem specification |

### *.gemspec — Gem Boundary Indicator

**Presence of `*.gemspec` = this directory is a Ruby gem.**

```ruby
Gem::Specification.new do |spec|
  spec.name          = "my-gem"
  spec.version       = "1.0.0"
  spec.summary       = "A Ruby gem"
  spec.executables   = ["my-cli"]           # entry point binaries
  spec.files         = Dir["lib/**/*.rb"]    # included files
  spec.require_paths = ["lib"]               # load paths
  spec.add_dependency "rails", "~> 7.0"      # runtime dependency
  spec.add_development_dependency "rspec"    # dev dependency
end
```

Key fields:
- `name` → gem name
- `version` → gem version
- `executables` → CLI entry points (from `bin/`)
- `files` → included file patterns
- `require_paths` → load paths (default: `["lib"]`)
- `add_dependency` → runtime dependencies
- `add_development_dependency` → dev dependencies

### Gemfile — Application Dependencies

```ruby
source "https://rubygems.org"
gem "rails", "~> 7.0"
gem "pg"

group :development do
  gem "rspec"
end
```

### Monorepo Detection

Ruby lacks a built-in monorepo tool. Common patterns:
- Multiple `*.gemspec` files in subdirectories
- A root `Gemfile` referencing local gemspecs with `path:`:
  ```ruby
  gem "my-engine", path: "engines/my-engine"
  ```
- Rails engines: each engine has its own `*.gemspec`

### Detection Algorithm
1. Find all `*.gemspec` files → Ruby gems
2. Gem name from `spec.name`
3. Dependencies from `spec.add_dependency`
4. Entry points from `spec.executables` and `spec.require_paths`
5. `Gemfile` at root → application dependency manifest
6. Multiple `*.gemspec` files → potential monorepo
7. `Gemfile` with `path:` references → local gem dependencies

---

## 8. PHP

### Key Files

| File | Purpose |
|------|---------|
| `composer.json` | **Primary** package definition |
| `composer.lock` | Dependency lockfile |

### composer.json — Package Boundary Indicator

**Presence of `composer.json` = this directory is a PHP package.**

```json
{
    "name": "vendor/my-package",
    "description": "A PHP package",
    "type": "library",
    "require": {
        "php": "^8.1",
        "laravel/framework": "^10.0"
    },
    "require-dev": {
        "phpunit/phpunit": "^10.0"
    },
    "autoload": {
        "psr-4": {
            "Vendor\\MyPackage\\": "src/"
        }
    },
    "autoload-dev": {
        "psr-4": {
            "Vendor\\MyPackage\\Tests\\": "tests/"
        }
    },
    "bin": ["bin/my-tool"],
    "repositories": [
        { "type": "path", "url": "../other-package" }
    ]
}
```

Key fields:
- `name` → package name (vendor/package format)
- `type` → project type (library, project, composer-plugin, etc.)
- `require` → runtime dependencies
- `require-dev` → dev dependencies
- `autoload` → autoloading rules (PSR-4, PSR-0, classmap, files)
- `autoload.psr-4` → namespace → directory mapping (**critical for code navigation**)
- `bin` → CLI entry points
- `repositories` → custom package sources (local path repos for monorepo)
- `replace` → package replacement (monorepo: root replaces sub-packages)
- `extra` → framework-specific metadata

### Monorepo Detection

PHP has no native monorepo tool. Patterns:
- Multiple `composer.json` files in subdirectories
- Root `composer.json` with `repositories` using `path` type:
  ```json
  { "type": "path", "url": "./packages/*" }
  ```
- Root `composer.json` with `replace` entries for sub-packages
- Symfony flexibility: each bundle has own `composer.json`
- Laravel packages: each package has own `composer.json`

### Detection Algorithm
1. Find all `composer.json` files (exclude `vendor/`)
2. Package name from `name` field (vendor/package)
3. Dependencies from `require` (skip `php` platform requirement)
4. Namespace mapping from `autoload.psr-4` — essential for resolving class references
5. Entry points from `bin` field
6. Multiple `composer.json` → potential monorepo
7. `repositories` with `type: "path"` → local package links
8. `replace` entries → root replaces sub-packages (monorepo pattern)

---

## 9. Cross-Cutting: Polyglot Monorepo Build Systems

Large organizations use language-agnostic build systems:

| Tool | Used By | Config File | Key Feature |
|------|---------|-------------|-------------|
| **Bazel** | Google, Databricks, Stripe | `WORKSPACE`/`MODULE.bazel` + `BUILD` | Hermetic builds, remote cache |
| **Buck** | Meta | `BUCK` / `.buckconfig` | Derived from Bazel, Android focus |
| **Buck2** | Meta | `BUCK` / `.buckconfig` | Buck rewrite in Rust |
| **Pants** | Toolchain, Monzo | `pants.toml` + `BUILD` | Python-first, multi-language |
| **Please** | ThoughtWorks | `BUILD` / `.plzconfig` | Go-based, simple syntax |
| **Nx** | Nrwl, community | `nx.json` + `project.json` | JS/TS-first, computation cache |
| **Turborepo** | Vercel | `turbo.json` | JS/TS, pipeline-based |
| **Lerna** | Community | `lerna.json` | JS/TS, legacy, now Nx-powered |

### Bazel Detection
- `WORKSPACE` or `MODULE.bazel` at root → Bazel workspace
- `BUILD` or `BUILD.bazel` files → build targets
- Targets define package boundaries: `go_library`, `java_library`, `py_binary`, etc.
- Each directory with a `BUILD` file is a Bazel "package"

### Buck/Buck2 Detection
- `.buckconfig` at root → Buck workspace
- `BUCK` files → build targets
- Similar to Bazel but with different rule names

### Pants Detection
- `pants.toml` at root → Pants workspace
- `BUILD` files → build targets
- Backend packages determine language support

---

## 10. Summary: Detection Priority Table

For each language, the primary file that screams "I am a package":

| Ecosystem | Primary File | "I am a package" Signal | Monorepo Signal |
|-----------|-------------|------------------------|-----------------|
| JS/TS | `package.json` | File exists + `name` field | `workspaces` field / `pnpm-workspace.yaml` / `lerna.json` / `nx.json` / `turbo.json` |
| Python | `pyproject.toml` | `[project]` table with `name` | `pants.toml` / `WORKSPACE` (Bazel) |
| Python (legacy) | `setup.py` | `setup()` call with `name` | Same as above |
| Go | `go.mod` | File exists + `module` directive | Multiple `go.mod` files |
| Rust | `Cargo.toml` | `[package]` table with `name` | `[workspace]` table with `members` |
| Java/Kotlin (Maven) | `pom.xml` | `<artifactId>` element | `<modules>` element |
| Java/Kotlin (Gradle) | `build.gradle(.kts)` | File exists | `settings.gradle(.kts)` with `include` |
| C# | `*.csproj` | `<Project>` with `TargetFramework` | `*.sln` with multiple projects |
| Ruby | `*.gemspec` | `spec.name` assignment | Multiple `*.gemspec` files / `Gemfile` with `path:` |
| PHP | `composer.json` | `name` field | Multiple `composer.json` / `repositories` with `path` type |

---

## 11. Common Extraction Patterns

### Package Name Extraction

| Ecosystem | Source | Pattern |
|-----------|--------|---------|
| JS/TS | `package.json` | `JSON.parse(content).name` |
| Python | `pyproject.toml` | Parse TOML → `[project].name` |
| Go | `go.mod` | Regex: `^module\s+(.+)$` (first match) |
| Rust | `Cargo.toml` | Parse TOML → `[package].name` |
| Java/Maven | `pom.xml` | XML: `/*/groupId` + `/*/artifactId` |
| Java/Gradle | `build.gradle(.kts)` | Regex: `group\s*=?\s*['"](.+)['"]` + dir name |
| C# | `*.csproj` | XML: `/*/PropertyGroup/PackageId` or filename |
| Ruby | `*.gemspec` | Regex: `spec\.name\s*=?\s*['"](.+)['"]` |
| PHP | `composer.json` | `JSON.parse(content).name` |

### Dependency Extraction

| Ecosystem | Source | Extract |
|-----------|--------|---------|
| JS/TS | `package.json` | `dependencies` + `devDependencies` + `peerDependencies` keys |
| Python | `pyproject.toml` | `[project].dependencies` array |
| Go | `go.mod` | `require` block entries (skip `// indirect`) |
| Rust | `Cargo.toml` | `[dependencies]` table keys |
| Java/Maven | `pom.xml` | `/*/dependencies/dependency/(groupId,artifactId)` |
| Java/Gradle | `build.gradle(.kts)` | Regex from `dependencies { }` block |
| C# | `*.csproj` | `PackageReference Include=Version` + `ProjectReference Include` |
| Ruby | `*.gemspec` | `spec.add_dependency "name"` patterns |
| PHP | `composer.json` | `require` object keys (skip `php`) |

### Entry Point Extraction

| Ecosystem | Source | Priority Order |
|-----------|--------|----------------|
| JS/TS | `package.json` | `exports` → `module` → `main` |
| Python | `pyproject.toml` | `[project.scripts]` → `[project.gui-scripts]` |
| Go | `go.mod` + dir structure | `cmd/` directories with `package main` |
| Rust | `Cargo.toml` | `[[bin]].name` → `[lib]` → default `src/lib.rs` |
| Java/Maven | `pom.xml` | `<packaging>`: jar with `Main-Class` in manifest |
| Java/Gradle | `build.gradle(.kts)` | `application.mainClass` / `mainClassName` |
| C# | `*.csproj` | `OutputType=Exe` → assembly name |
| Ruby | `*.gemspec` | `spec.executables` → bin/ directory |
| PHP | `composer.json` | `bin` array |

---

## 12. Real-World Large-Scale Patterns

### How Big Tech Organizes

| Company | Build System | Languages | Monorepo Strategy |
|---------|-------------|-----------|-------------------|
| Google | Bazel (Blaze internally) | Java, C++, Go, Python, TS | Single massive monorepo |
| Meta | Buck2 | Hack, Python, C++, Rust | Single massive monorepo |
| Microsoft | Various per-team | C#, TS, C++, Python | Per-product repos + some monorepos |
| Apple | Bazel + Xcode | Swift, Obj-C, C++ | Per-team repos |
| Stripe | Bazel | Ruby, Go, Java, Python | Monorepo with Bazel |
| Uber | Various | Go, Java, Python, TS | Polyrepo with some monorepos |
| Airbnb | Various | TS/JS, Ruby, Java | Monorepo for frontend, polyrepo for backend |
| Netflix | Various | Java, Python, TS | Mostly polyrepo |
| Shopify | Ruby, Go, Rust | Rails monolith + service repos | Monolith-first |
| Datadog | Bazel | Go, Python, Java, TS | Monorepo with Bazel |

### Common Monorepo Directory Structures

**JS/TS monorepo** (typical):
```
├── packages/
│   ├── ui/
│   │   └── package.json       (@org/ui)
│   ├── utils/
│   │   └── package.json       (@org/utils)
│   └── core/
│       └── package.json       (@org/core)
├── apps/
│   ├── web/
│   │   └── package.json       (@org/web)
│   └── api/
│       └── package.json       (@org/api)
├── package.json               (root, workspaces)
├── pnpm-workspace.yaml
├── turbo.json
└── tsconfig.json
```

**Go multi-module**:
```
├── go.mod                     (github.com/org/repo)
├── cmd/
│   └── server/
│       └── main.go
├── internal/
│   └── auth/
├── pkg/
│   └── utils/
└── services/
    ├── api/
    │   └── go.mod             (github.com/org/repo/services/api)
    └── worker/
        └── go.mod             (github.com/org/repo/services/worker)
```

**Rust workspace**:
```
├── Cargo.toml                 ([workspace] members = ["crates/*"])
├── crates/
│   ├── core/
│   │   └── Cargo.toml         ([package] name = "my-core")
│   ├── utils/
│   │   └── Cargo.toml         ([package] name = "my-utils")
│   └── cli/
│       └── Cargo.toml         ([package] name = "my-cli")
└── apps/
    └── server/
        └── Cargo.toml         ([package] name = "my-server")
```

**Java/Kotlin Gradle multi-project**:
```
├── settings.gradle.kts        (include("app", "lib", "feature:auth"))
├── build.gradle.kts           (root build config)
├── app/
│   └── build.gradle.kts
├── lib/
│   └── build.gradle.kts
└── feature/
    └── auth/
        └── build.gradle.kts
```

**Python monorepo (Pants)**:
```
├── pants.toml
├── src/
│   ├── project_a/
│   │   ├── __init__.py
│   │   └── BUILD              (python_sources())
│   └── project_b/
│       ├── __init__.py
│       └── BUILD              (python_sources(dependencies=[":project_a"]))
└── pyproject.toml             (optional, for tooling config)
```

---

## 13. Implementation Recommendations for CodeGraph

### Phase 1: File Discovery
Glob for all package definition files:
```
**/package.json           (exclude node_modules/)
**/pyproject.toml         (exclude .venv/, venv/, site-packages/)
**/setup.py               (exclude same as above)
**/go.mod                 (exclude vendor/)
**/Cargo.toml             (exclude target/)
**/pom.xml                (exclude .m2/)
**/build.gradle           (exclude .gradle/)
**/build.gradle.kts       (exclude .gradle/)
**/*.csproj
**/*.sln
**/*.gemspec              (exclude .bundle/)
**/composer.json          (exclude vendor/)
```

### Phase 2: Parse & Extract
For each discovered file, parse and extract:
1. Package name
2. Dependencies (distinguish internal vs external)
3. Entry points
4. Source directory mapping (e.g., PSR-4 autoload, Python packages.find)

### Phase 3: Monorepo Detection
Heuristic: scan for monorepo indicator files:
```
pnpm-workspace.yaml, lerna.json, nx.json, turbo.json → JS/TS monorepo
pants.toml, WORKSPACE, MODULE.bazel → Polyglot monorepo
settings.gradle, settings.gradle.kts → Gradle multi-project
*.sln → .NET solution
```

### Phase 4: Build Package Graph
1. Each discovered package = node
2. Internal dependencies = edges (e.g., `ProjectReference`, `ProjectReference`, `workspace: true`, `replace` directives)
3. External dependencies = metadata (name + version constraint)

### Data Model Suggestion

```typescript
interface PackageManifest {
  ecosystem: 'npm' | 'pypi' | 'go' | 'cargo' | 'maven' | 'gradle' | 'nuget' | 'gem' | 'composer';
  name: string;
  version?: string;
  rootDir: string;           // directory containing the manifest file
  manifestFile: string;      // relative path to manifest file
  entryPoints: string[];     // relative paths
  sourceDirs: string[];      // directories containing source code
  dependencies: PackageDependency[];
  isMonorepoRoot: boolean;
  monorepoTool?: string;     // 'pnpm' | 'lerna' | 'nx' | 'turborepo' | 'bazel' | 'pants' | etc.
}

interface PackageDependency {
  name: string;
  versionConstraint?: string;
  isInternal: boolean;       // references another package in the same repo
  targetPackageDir?: string; // resolved if internal
  kind: 'runtime' | 'dev' | 'peer' | 'optional' | 'build';
}
```

### Priority for Implementation

Given CodeGraph's current language support:
1. **JS/TS** — highest impact, most common monorepo patterns
2. **Go** — simple `go.mod` parsing, high value
3. **Rust** — clean TOML parsing, workspace support
4. **Python** — complex (two formats), but high value
5. **Java/Kotlin** — two build systems, moderate complexity
6. **C#** — XML parsing, .sln parsing
7. **Ruby** — Ruby code evaluation needed for .gemspec
8. **PHP** — JSON parsing, PSR-4 mapping
