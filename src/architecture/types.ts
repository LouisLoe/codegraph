export type C4ViewLevel = 'context' | 'container' | 'component' | 'code';
export type C4SupplementaryView = 'flow' | 'sequence';
export type C4ExtendedView = 'layered';
export type C4View = C4ViewLevel | C4SupplementaryView | C4ExtendedView;

export type C4ElementKind =
  | 'person'
  | 'external_system'
  | 'system'
  | 'container'
  | 'component'
  | 'code_element';

export interface C4Model {
  level: C4ViewLevel;
  title: string;
  elements: C4Element[];
  relationships: C4Relationship[];
  metadata: C4Metadata;
  detection?: DetectionResult;
}

export interface C4Element {
  id: string;
  name: string;
  kind: C4ElementKind;
  description: string;
  technology?: string;
  path?: string;
  nodeCount?: number;
  publicAPI?: string[];
  layer?: string;
  layerOrder?: number;
  subSteps?: string[];
  output?: string;
}

export interface C4Relationship {
  source: string;
  target: string;
  label: string;
  weight: number;
  connectorLabel?: string;
}

export interface C4Metadata {
  projectRoot: string;
  totalNodes: number;
  totalEdges: number;
  generatedAt: number;
}

export interface FlowModel {
  entryPoint: string;
  steps: FlowStep[];
}

export interface FlowStep {
  id: string;
  name: string;
  kind: string;
  filePath: string;
  calls: string[];
}

export interface SequenceModel {
  participants: SequenceParticipant[];
  messages: SequenceMessage[];
}

export interface SequenceParticipant {
  id: string;
  name: string;
  kind: 'module' | 'class';
  path: string;
}

export interface SequenceMessage {
  from: string;
  to: string;
  label: string;
  order: number;
}

export interface LayeredModel {
  title: string;
  layers: LayerInfo[];
  layerRelationships: LayerRelationship[];
  metadata: C4Metadata;
}

export interface LayerInfo {
  name: string;
  technology?: string;
  elements: LayerElement[];
  output?: string;
}

export interface LayerElement {
  name: string;
  items: string[];
}

export interface LayerRelationship {
  fromLayer: string;
  toLayer: string;
  label: string;
  connectorLabel?: string;
}

export interface ArchitectureOptions {
  view: C4View;
  scope?: string;
  entryPoint?: string;
  depth?: number;
  maxNodes?: number;
  format?: 'mermaid' | 'json' | 'ascii';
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
