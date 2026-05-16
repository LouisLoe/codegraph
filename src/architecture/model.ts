/**
 * Architecture Model - Unified intermediate representation for architecture views
 * 
 * This is the single source of truth for architecture visualization.
 * All analysis happens first, then results are stored in ArchitectureModel,
 * then renderers convert the model to D2 DSL or other formats.
 */

// ============================================================================
// Options & Configuration
// ============================================================================

export interface ArchitectureOptions {
  /** Component/directory path. When specified, generates scoped component boundary view */
  scope?: string;

  /** Output format */
  format?: 'd2' | 'ascii' | 'svg' | 'png' | 'json';

  /** Maximum nodes in diagram, default 50 */
  maxNodes?: number;

  /** Internal submodule depth, default 2 */
  maxDepth?: number;

  /** Symbol display mode, default 'important' */
  symbols?: 'none' | 'important' | 'all';

  /** Project path for cross-project queries */
  projectPath?: string;

  /** View type: context|container|component|code|layered|flow|sequence */
  view?: 'context' | 'container' | 'component' | 'code' | 'layered' | 'flow' | 'sequence';

  /** Entry point symbol name for flow/sequence views */
  entryPoint?: string;

  /** Traversal depth for flow/sequence views, default 5 */
  depth?: number;
}

export interface FlowOptions {
  /** Entry point symbol name (required) */
  entryPoint: string;
  
  /** Output format */
  format?: 'd2' | 'ascii' | 'svg' | 'png' | 'json';
  
  /** Traversal depth, default 5 */
  maxDepth?: number;
  
  /** Maximum nodes, default 50 */
  maxNodes?: number;
  
  /** Project path */
  projectPath?: string;
}

export interface SequenceOptions {
  /** Entry point symbol name (required) */
  entryPoint: string;
  
  /** Output format */
  format?: 'd2' | 'ascii' | 'svg' | 'png' | 'json';
  
  /** Traversal depth, default 5 */
  maxDepth?: number;
  
  /** Maximum nodes, default 50 */
  maxNodes?: number;
  
  /** Project path */
  projectPath?: string;
}

// ============================================================================
// Core Model
// ============================================================================

/**
 * The unified architecture model - single IR for all architecture views
 */
export interface ArchitectureModel {
  /** Root boundary of the architecture (project or scoped component) */
  root: ArchitectureBoundary;
  
  /** Functional/capability domain groups */
  groups: ArchitectureGroup[];
  
  /** Internal components with submodules (max 2 levels) */
  components: ArchitectureComponent[];
  
  /** External dependencies and callers */
  externalNodes: ExternalNode[];
  
  /** Structural and control flow edges */
  edges: ArchitectureEdge[];
  
  /** Highlighted core control/data flows */
  flows: ArchitectureFlow[];
  
  /** Important symbols for annotation */
  symbols: ImportantSymbol[];
}

/**
 * Root boundary - project or scoped component
 */
export interface ArchitectureBoundary {
  id: string;
  label: string;
  path: string;
  kind: 'project' | 'component' | 'module';
  nodeCount: number;
}

// ============================================================================
// Groups (Functional/Capability Domains)
// ============================================================================

/**
 * Functional/capability domain grouping
 */
export interface ArchitectureGroup {
  id: string;
  label: string;
  
  /**
   * Group kind based on functional domain
   * - entry: CLI, API, routes, IPC handlers
   * - interface: protocols, contracts, types
   * - domain: core business logic
   * - feature: specific features
   * - policy: safety, security, validation
   * - analysis: analyzers, linters, rules
   * - storage: databases, repositories, caches
   * - foundation: utilities, core, config
   * - external: third-party dependencies
   * - unknown: unclassified
   */
  kind: GroupKind;
  
  /** IDs of components belonging to this group */
  componentIds: string[];
  
  /** Confidence score (0-1) for grouping accuracy */
  confidence: number;
}

export type GroupKind = 
  | 'entry' 
  | 'interface' 
  | 'domain' 
  | 'feature' 
  | 'policy' 
  | 'analysis' 
  | 'storage' 
  | 'foundation' 
  | 'external' 
  | 'unknown';

// ============================================================================
// Components & Submodules
// ============================================================================

/**
 * Internal component - module or directory with architectural significance
 */
export interface ArchitectureComponent {
  id: string;
  label: string;
  
  /** Filesystem path relative to project root */
  path: string;
  
  /** Architectural role (e.g., 'entry_point', 'storage', 'core_logic') */
  role: string;
  
  /** Total code nodes in this component */
  nodeCount: number;
  
  /** Group this component belongs to */
  groupId?: string;
  
  /** Submodules (max 1 level deep, components + submodules = max 2 levels) */
  subcomponents: ArchitectureSubcomponent[];
}

/**
 * Subcomponent - subdirectory within a component
 */
export interface ArchitectureSubcomponent {
  id: string;
  label: string;
  path: string;
  nodeCount: number;
}

// ============================================================================
// External Nodes
// ============================================================================

/**
 * External dependencies or callers outside the scope
 */
export interface ExternalNode {
  id: string;
  label: string;
  kind: ExternalNodeKind;
  
  /** Package name for dependencies */
  packageName?: string;
  
  /** External path or identifier */
  externalPath?: string;
  
  /** Is this a database dependency */
  isDatabase?: boolean;
}

export type ExternalNodeKind = 
  | 'external_dependency'  // Third-party packages
  | 'external_caller'      // External modules calling into scope
  | 'database'             // Database systems
  | 'service'              // External services
  | 'user';                // End users/systems

// ============================================================================
// Edges & Flows
// ============================================================================

/**
 * Edge between architecture elements
 */
export interface ArchitectureEdge {
  source: string;
  target: string;
  kind: EdgeKind;
  
  /** Edge weight/strength (call frequency, dependency strength) */
  weight: number;
  
  /** Optional label explaining the relationship */
  label?: string;
  
  /** Whether this is a highlighted core flow edge */
  highlighted?: boolean;
}

export type EdgeKind = 
  | 'depends_on'      // Structural dependency
  | 'calls'           // Function/method call
  | 'imports'         // Import/require
  | 'uses_external'   // Uses external dependency
  | 'data_flow'       // Data movement
  | 'control_flow';   // Control/command flow

/**
 * Highlighted core control/data flow
 */
export interface ArchitectureFlow {
  id: string;
  label: string;
  
  /** Ordered list of component/group IDs forming the flow */
  path: string[];
  
  /** Flow description */
  description: string;
  
  /** Flow type */
  kind: 'command_flow' | 'data_flow' | 'request_flow' | 'event_flow';
}

// ============================================================================
// Important Symbols
// ============================================================================

/**
 * Important symbols to annotate in architecture diagram
 */
export interface ImportantSymbol {
  name: string;
  kind: string;
  filePath: string;
  line?: number;
  
  /** Component this symbol belongs to */
  componentId: string;
  
  /** Why this symbol is important */
  reason: SymbolReason;
  
  /** Fan-in (incoming references) for ranking */
  fanIn?: number;
  
  /** Fan-out (outgoing references) for ranking */
  fanOut?: number;
}

export type SymbolReason = 
  | 'entry_point'      // main, CLI handlers, API endpoints
  | 'exported_api'     // Publicly exported functions/types
  | 'high_fan_in'      // Highly referenced (many callers)
  | 'high_fan_out'     // Calls many other components
  | 'public_type';     // Public structs, classes, interfaces

// ============================================================================
// Symbol Selection Options
// ============================================================================

export interface SymbolSelectionOptions {
  /** Selection mode */
  mode: 'none' | 'important' | 'all';
  
  /** Max symbols per component (default 4) */
  maxPerComponent?: number;
  
  /** Min fan-in to be considered high_fan_in (default 5) */
  highFanInThreshold?: number;
  
  /** Min fan-out to be considered high_fan_out (default 5) */
  highFanOutThreshold?: number;
}

// ============================================================================
// Group Detection Hints
// ============================================================================

/**
 * Hints for group detection from various sources
 */
export interface GroupDetectionHints {
  /** Directory name patterns → group kind mapping */
  directoryPatterns: Map<string, GroupKind>;
  
  /** Framework → group kind mapping */
  frameworkPatterns: Map<string, GroupKind>;
  
  /** Comment patterns that hint at groups (e.g., "// Phase 6: Rule Engine") */
  commentHints: RegExp[];
}

/**
 * Default directory patterns for group detection
 */
export const DEFAULT_DIRECTORY_PATTERNS: Map<string, GroupKind> = new Map([
  // Entry/Interface
  ['cli', 'entry'],
  ['cmd', 'entry'],
  ['commands', 'entry'],
  ['api', 'entry'],
  ['routes', 'entry'],
  ['router', 'entry'],
  ['handlers', 'entry'],
  ['ipc', 'entry'],
  ['server', 'entry'],
  ['app', 'entry'],
  ['main', 'entry'],
  ['bin', 'entry'],
  
  // Interface/Contracts
  ['protocol', 'interface'],
  ['schema', 'interface'],
  ['types', 'interface'],
  ['contracts', 'interface'],
  ['interfaces', 'interface'],
  ['dto', 'interface'],
  ['models', 'domain'],
  
  // Domain/Feature
  ['domain', 'domain'],
  ['features', 'feature'],
  ['feature', 'feature'],
  ['service', 'domain'],
  ['services', 'domain'],
  ['usecase', 'domain'],
  ['usecases', 'domain'],
  ['logic', 'domain'],
  ['engine', 'domain'],
  ['core', 'foundation'],
  
  // Policy/Safety
  ['safety', 'policy'],
  ['security', 'policy'],
  ['validation', 'policy'],
  ['policy', 'policy'],
  ['rules', 'policy'],
  ['auth', 'policy'],
  ['permission', 'policy'],
  
  // Analysis
  ['analyzers', 'analysis'],
  ['analyzer', 'analysis'],
  ['lint', 'analysis'],
  ['linter', 'analysis'],
  ['check', 'analysis'],
  ['audit', 'analysis'],
  
  // Storage
  ['storage', 'storage'],
  ['db', 'storage'],
  ['database', 'storage'],
  ['repository', 'storage'],
  ['repositories', 'storage'],
  ['store', 'storage'],
  ['cache', 'storage'],
  ['data', 'storage'],
  ['persist', 'storage'],
  ['dal', 'storage'],
  ['dao', 'storage'],
  
  // Foundation/Infrastructure
  ['config', 'foundation'],
  ['configuration', 'foundation'],
  ['util', 'foundation'],
  ['utils', 'foundation'],
  ['utility', 'foundation'],
  ['helper', 'foundation'],
  ['helpers', 'foundation'],
  ['common', 'foundation'],
  ['shared', 'foundation'],
  ['lib', 'foundation'],
  ['libs', 'foundation'],
  ['infra', 'foundation'],
  ['infrastructure', 'foundation'],
  ['internal', 'foundation'],
]);

/**
 * Default framework patterns for group detection
 */
export const DEFAULT_FRAMEWORK_PATTERNS: Map<string, GroupKind> = new Map([
  ['express', 'entry'],
  ['fastify', 'entry'],
  ['koa', 'entry'],
  ['hapi', 'entry'],
  ['nest', 'entry'],
  ['next', 'entry'],
  ['react', 'entry'],
  ['vue', 'entry'],
  ['svelte', 'entry'],
  ['angular', 'entry'],
  
  ['prisma', 'storage'],
  ['typeorm', 'storage'],
  ['sequelize', 'storage'],
  ['mongoose', 'storage'],
  ['redis', 'storage'],
  ['postgresql', 'storage'],
  ['sqlite', 'storage'],
  ['mongodb', 'storage'],
  
  ['jest', 'analysis'],
  ['vitest', 'analysis'],
  ['mocha', 'analysis'],
  ['eslint', 'analysis'],
  ['prettier', 'analysis'],
]);

// ============================================================================
// Flow Detection Options
// ============================================================================

export interface FlowDetectionOptions {
  /** Max flows to detect (default 8) */
  maxFlows?: number;
  
  /** Infrastructure components to filter from flows */
  infrastructureFilters?: string[];
  
  /** Entry point patterns */
  entryPointPatterns?: RegExp[];
}

/**
 * Default infrastructure filters for flow detection
 */
export const DEFAULT_INFRASTRUCTURE_FILTERS = [
  'core',
  'config',
  'configuration',
  'storage',
  'util',
  'utils',
  'helper',
  'helpers',
  'common',
  'shared',
  'internal',
  'foundation',
  'infra',
];

/**
 * Default entry point patterns
 */
export const DEFAULT_ENTRY_PATTERNS = [
  /^main$/,
  /^run$/,
  /^start$/,
  /^execute$/,
  /^handle$/,
  /^process$/,
  /^command$/,
  /^route$/,
  /^middleware$/,
  /^handler$/,
  /^.*Handler$/,
  /^.*Command$/,
  /^.*Route$/,
  /^.*Controller$/,
];
