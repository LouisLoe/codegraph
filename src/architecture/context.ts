/**
 * Architecture Context - Data access layer for model building
 * 
 * This interface defines all data access capabilities needed by the
 * ArchitectureModelBuilder. It abstracts the underlying CodeGraph database
 * and provides convenient methods for querying nodes, edges, dependencies,
 * and metrics.
 */

// ArchitectureContext interface definitions - no runtime imports needed

// ============================================================================
// Node Information
// ============================================================================

export interface NodeInfo {
  id: string;
  name: string;
  kind: string;
  filePath: string;
  qualifiedName: string;
  isExported?: boolean;
  signature?: string;
  startLine?: number;
  endLine?: number;
  language?: string;
}

export interface SymbolInfo {
  name: string;
  kind: string;
  qualifiedName: string;
  isExported?: boolean;
}

export interface NodeMetrics {
  /** Number of incoming edges (callers/references) */
  fanIn: number;
  
  /** Number of outgoing edges (callees/dependencies) */
  fanOut: number;
  
  /** Number of calls made from this node */
  callCount: number;
  
  /** Number of callers to this node */
  callerCount: number;
  
  /** Number of child nodes (for containers) */
  childCount: number;
  
  /** Nesting depth in containment hierarchy */
  depth: number;
}

// ============================================================================
// Edge Information
// ============================================================================

export interface EdgeInfo {
  source: string;
  target: string;
  kind: string;
  label?: string;
  line?: number;
}

// ============================================================================
// Module Structure
// ============================================================================

export interface ModuleStructure {
  /** Module ID (usually directory path) */
  id: string;
  
  /** Module label */
  label: string;
  
  /** Child modules/directories */
  children: string[];
  
  /** Files in this module */
  files: string[];
}

export interface ArchitectureFileRecord {
  path: string;
  language: string;
  nodeCount: number;
  size?: number;
}

// ============================================================================
// BFS Traversal Results
// ============================================================================

export interface TraversalResult {
  /** Map of node ID to node info */
  nodes: Map<string, NodeInfo>;
  
  /** Edges traversed */
  edges: EdgeInfo[];
  
  /** Root node IDs where traversal started */
  roots: string[];
}

// ============================================================================
// Architecture Context Interface
// ============================================================================

/**
 * Context providing data access for architecture model building
 * 
 * This interface is implemented by wrapping the CodeGraph database
 * queries and graph traversal capabilities.
 */
export interface ArchitectureContext {
  // ========================================================================
  // Node Queries
  // ========================================================================
  
  /**
   * Get all nodes of a specific kind
   */
  getNodesByKind(kind: string): NodeInfo[];
  
  /**
   * Get all nodes in a specific file
   */
  getNodesInFile(filePath: string): NodeInfo[];
  
  /**
   * Get all nodes in the project
   */
  getAllNodes(): NodeInfo[];
  
  /**
   * Get a specific node by ID
   */
  getNodeById(nodeId: string): NodeInfo | undefined;
  
  /**
   * Search for nodes by name pattern
   */
  searchNodes(pattern: string, options?: { limit?: number; kinds?: string[] }): NodeInfo[];
  
  // ========================================================================
  // Edge Queries
  // ========================================================================
  
  /**
   * Get outgoing edges from a node
   */
  getOutgoingEdges(nodeId: string): EdgeInfo[];
  
  /**
   * Get incoming edges to a node
   */
  getIncomingEdges(nodeId: string): EdgeInfo[];
  
  /**
   * Get all edges of a specific kind
   */
  getEdgesByKind(kind: string): EdgeInfo[];
  
  // ========================================================================
  // Module & File Structure
  // ========================================================================
  
  /**
   * Get the hierarchical module structure
   * Returns a map of module ID to child module IDs
   */
  getModuleStructure(): Map<string, string[]>;
  
  /**
   * Get top-level directories under a scope
   */
  getTopLevelDirs(scopeDir: string): string[];
  
  /**
   * Get all file paths in the project
   */
  getAllFilePaths(): string[];

  /**
   * Get indexed file records with metadata. This reuses CodeGraph's existing
   * project structure index instead of deriving file trees from the filesystem.
   */
  getFileRecords(): ArchitectureFileRecord[];
  
  /**
   * Get all files under a directory
   */
  getFilesInDir(dirPath: string): string[];
  
  /**
   * Get dependencies of a file (files it imports/depends on)
   */
  getFileDependencies(filePath: string): string[];
  
  /**
   * Get dependents of a file (files that import/depend on it)
   */
  getFileDependents(filePath: string): string[];
  
  /**
   * Get exported symbols from a file
   */
  getExportedSymbols(filePath: string): SymbolInfo[];
  
  /**
   * Get imported symbols in a file
   */
  getImportedSymbols(filePath: string): SymbolInfo[];
  
  // ========================================================================
  // Traversal & Hierarchy
  // ========================================================================
  
  /**
   * Breadth-first search traversal from start nodes
   */
  traverseBFS(
    startIds: string[],
    options?: {
      maxDepth?: number;
      edgeKinds?: string[];
      direction?: 'outgoing' | 'incoming' | 'both';
      limit?: number;
    }
  ): TraversalResult;
  
  /**
   * Get children of a container node (class, namespace, etc.)
   */
  getChildren(nodeId: string): NodeInfo[];
  
  /**
   * Get parent of a node
   */
  getParent(nodeId: string): NodeInfo | undefined;
  
  /**
   * Get type hierarchy (inheritance relationships)
   */
  getTypeHierarchy(nodeId: string): TraversalResult;
  
  /**
   * Get call chain from an entry point
   */
  getCallChain(entryPointId: string, maxDepth?: number): TraversalResult;
  
  // ========================================================================
  // Metrics & Analysis
  // ========================================================================
  
  /**
   * Get metrics for a node (fan-in, fan-out, etc.)
   */
  getNodeMetrics(nodeId: string): NodeMetrics;
  
  /**
   * Get metrics for multiple nodes
   */
  getNodesMetrics(nodeIds: string[]): Map<string, NodeMetrics>;
  
  /**
   * Calculate fan-in (number of incoming references) for a node
   */
  calculateFanIn(nodeId: string): number;
  
  /**
   * Calculate fan-out (number of outgoing references) for a node
   */
  calculateFanOut(nodeId: string): number;
  
  /**
   * Count nodes in a directory
   */
  countNodesInDir(dirPath: string): number;
  
  /**
   * Get the total node count in the project
   */
  getTotalNodeCount(): number;
  
  // ========================================================================
  // Project Info
  // ========================================================================
  
  /**
   * Get project root path
   */
  getProjectRoot(): string;
  
  /**
   * Get project statistics
   */
  getStats(): {
    nodeCount: number;
    edgeCount: number;
    fileCount: number;
    nodesByKind: Record<string, number>;
    filesByLanguage: Record<string, number>;
  };
  
  /**
   * Detect frameworks used in the project
   */
  detectFrameworks(): Array<{
    name: string;
    role: string;
    evidence: string[];
  }>;
  
  /**
   * Get package manifests (package.json, Cargo.toml, etc.)
   */
  getPackageManifests(): Array<{
    ecosystem: string;
    name: string;
    version?: string;
    rootDir: string;
    dependencies: Array<{
      name: string;
      isInternal: boolean;
      kind: string;
    }>;
  }>;
}
