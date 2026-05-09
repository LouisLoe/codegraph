export type C4View = 'context' | 'container' | 'component' | 'code' | 'flow' | 'sequence' | 'layered';

export interface ArchitectureOptions {
  view: C4View;
  scope?: string;
  entryPoint?: string;
  depth?: number;
  maxNodes?: number;
  format?: 'ascii' | 'd2' | 'svg' | 'png' | 'json';
}

export type PackageEcosystem =
  | 'cargo'
  | 'npm'
  | 'pypi'
  | 'zig'
  | 'spm'
  | 'gradle'
  | 'cmake'
  | 'bazel'
  | 'cocoapods';

export interface PackageManifest {
  ecosystem: PackageEcosystem;
  name: string;
  version?: string;
  rootDir: string;
  manifestFile: string;
  entryPoints: string[];
  sourceDirs: string[];
  dependencies: PackageDependency[];
  isMonorepoRoot: boolean;
  monorepoTool?: string;
  confidence: number;
}

export interface PackageDependency {
  name: string;
  versionConstraint?: string;
  isInternal: boolean;
  targetPackageDir?: string;
  kind: 'runtime' | 'dev' | 'peer' | 'build';
}

export interface DetectionResult {
  packages: PackageManifest[];
  monorepo: MonorepoInfo | null;
  frameworks: FrameworkInfo[];
  architecturePattern: ArchitecturePattern;
  confidence: number;
}

export interface MonorepoInfo {
  tool: string;
  rootDir: string;
  memberGlobs: string[];
  memberDirs: string[];
}

export interface FrameworkInfo {
  name: string;
  role: ContainerRole;
  evidence: string[];
}

export type ContainerRole =
  | 'web_frontend'
  | 'api_server'
  | 'background_worker'
  | 'database'
  | 'message_queue'
  | 'cli_tool'
  | 'library'
  | 'mobile_app';

export type ArchitecturePattern =
  | 'monorepo'
  | 'monolith'
  | 'microservices'
  | 'fullstack_spa'
  | 'unknown';
