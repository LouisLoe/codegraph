/**
 * ArchitectureContext Implementation
 *
 * Data access layer implementation wrapping CodeGraph database queries
 * and graph traversal capabilities.
 */

import * as path from 'path';
import type { Node, Edge, EdgeKind, NodeKind } from '../types';
import { QueryBuilder } from '../db/queries';
import { GraphTraverser } from '../graph/traversal';
import { GraphQueryManager } from '../graph/queries';
import { PACKAGE_PARSERS } from './parsers';
import type {
  ArchitectureContext,
  NodeInfo,
  EdgeInfo,
  SymbolInfo,
  NodeMetrics,
  TraversalResult,
} from './context';

function nodeToInfo(node: Node): NodeInfo {
  return {
    id: node.id,
    name: node.name,
    kind: node.kind,
    filePath: node.filePath,
    qualifiedName: node.qualifiedName,
    isExported: node.isExported,
    signature: node.signature,
    startLine: node.startLine,
    endLine: node.endLine,
    language: node.language,
  };
}

function edgeToInfo(edge: Edge): EdgeInfo {
  return {
    source: edge.source,
    target: edge.target,
    kind: edge.kind,
    label: typeof edge.metadata?.label === 'string' ? edge.metadata.label : undefined,
    line: edge.line,
  };
}

function subgraphToResult(subgraph: { nodes: Map<string, Node>; edges: Edge[]; roots: string[] }): TraversalResult {
  const nodes = new Map<string, NodeInfo>();
  for (const [id, node] of subgraph.nodes) {
    nodes.set(id, nodeToInfo(node));
  }
  return {
    nodes,
    edges: subgraph.edges.map(edgeToInfo),
    roots: subgraph.roots,
  };
}

export class ArchitectureContextImpl implements ArchitectureContext {
  constructor(
    private projectRoot: string,
    private queries: QueryBuilder,
    private traverser: GraphTraverser,
    private graphManager: GraphQueryManager,
  ) {}

  // ========================================================================
  // Node Queries
  // ========================================================================

  getNodesByKind(kind: string): NodeInfo[] {
    return this.queries.getNodesByKind(kind as NodeKind).map(nodeToInfo);
  }

  getNodesInFile(filePath: string): NodeInfo[] {
    return this.queries.getNodesByFile(filePath).map(nodeToInfo);
  }

  getAllNodes(): NodeInfo[] {
    return this.queries.getAllNodes().map(nodeToInfo);
  }

  getNodeById(nodeId: string): NodeInfo | undefined {
    const node = this.queries.getNodeById(nodeId);
    return node ? nodeToInfo(node) : undefined;
  }

  searchNodes(pattern: string, options?: { limit?: number; kinds?: string[] }): NodeInfo[] {
    const results = this.queries.searchNodes(pattern, {
      limit: options?.limit,
      kinds: options?.kinds as NodeKind[] | undefined,
    });
    return results.map(r => nodeToInfo(r.node));
  }

  // ========================================================================
  // Edge Queries
  // ========================================================================

  getOutgoingEdges(nodeId: string): EdgeInfo[] {
    return this.queries.getOutgoingEdges(nodeId).map(edgeToInfo);
  }

  getIncomingEdges(nodeId: string): EdgeInfo[] {
    return this.queries.getIncomingEdges(nodeId).map(edgeToInfo);
  }

  getEdgesByKind(kind: string): EdgeInfo[] {
    const edges: EdgeInfo[] = [];
    const nodes = this.queries.getAllNodes();
    for (const node of nodes) {
      const outgoing = this.queries.getOutgoingEdges(node.id, [kind as EdgeKind]);
      for (const edge of outgoing) {
        edges.push(edgeToInfo(edge));
      }
    }
    return edges;
  }

  // ========================================================================
  // Module & File Structure
  // ========================================================================

  getModuleStructure(): Map<string, string[]> {
    return this.graphManager.getModuleStructure();
  }

  getTopLevelDirs(scopeDir: string): string[] {
    // Normalize absolute paths to relative paths from project root
    let effectiveScopeDir = scopeDir;
    if (path.isAbsolute(scopeDir)) {
      effectiveScopeDir = path.relative(this.projectRoot, scopeDir);
      if (effectiveScopeDir === '') effectiveScopeDir = '.';
    }

    const files = this.queries.getAllFilePaths();
    const dirs = new Set<string>();
    const scopePrefix = effectiveScopeDir === '.' ? '' : effectiveScopeDir + '/';
    for (const filePath of files) {
      if (effectiveScopeDir !== '.' && !filePath.startsWith(scopePrefix)) {
        continue;
      }
      const relative = effectiveScopeDir === '.' ? filePath : filePath.slice(scopePrefix.length);
      const firstPart = relative.split('/')[0];
      if (firstPart && !firstPart.startsWith('.') && firstPart !== '') {
        dirs.add(firstPart);
      }
    }
    return Array.from(dirs).sort();
  }

  getAllFilePaths(): string[] {
    return this.queries.getAllFilePaths();
  }

  getFileRecords() {
    return this.queries.getAllFiles().map(file => ({
      path: file.path,
      language: file.language,
      nodeCount: file.nodeCount,
      size: file.size,
    }));
  }

  getFilesInDir(dirPath: string): string[] {
    // Normalize absolute paths to relative paths from project root
    let effectiveDir = dirPath;
    if (path.isAbsolute(dirPath)) {
      effectiveDir = path.relative(this.projectRoot, dirPath);
      if (effectiveDir === '') effectiveDir = '.';
    }

    const prefix = effectiveDir === '.' ? '' : effectiveDir + '/';
    return this.queries.getAllFilePaths().filter(f => {
      if (effectiveDir === '.') {
        return !f.includes('/');
      }
      return f.startsWith(prefix) || f === effectiveDir;
    });
  }

  getFileDependencies(filePath: string): string[] {
    return this.graphManager.getFileDependencies(filePath);
  }

  getFileDependents(filePath: string): string[] {
    return this.graphManager.getFileDependents(filePath);
  }

  getExportedSymbols(filePath: string): SymbolInfo[] {
    const nodes = this.graphManager.getExportedSymbols(filePath);
    return nodes.map(n => ({
      name: n.name,
      kind: n.kind,
      qualifiedName: n.qualifiedName,
      isExported: n.isExported,
    }));
  }

  getImportedSymbols(filePath: string): SymbolInfo[] {
    const nodes = this.queries.getNodesByFile(filePath);
    const fileNode = nodes.find(n => n.kind === 'file');
    if (!fileNode) return [];

    const symbols: SymbolInfo[] = [];
    const seen = new Set<string>();

    const importEdges = this.queries.getOutgoingEdges(fileNode.id, ['imports']);
    for (const edge of importEdges) {
      const target = this.queries.getNodeById(edge.target);
      if (target && !seen.has(target.id)) {
        seen.add(target.id);
        symbols.push({
          name: target.name,
          kind: target.kind,
          qualifiedName: target.qualifiedName,
        });
      }
    }

    return symbols;
  }

  // ========================================================================
  // Traversal & Hierarchy
  // ========================================================================

  traverseBFS(
    startIds: string[],
    options?: {
      maxDepth?: number;
      edgeKinds?: string[];
      direction?: 'outgoing' | 'incoming' | 'both';
      limit?: number;
    }
  ): TraversalResult {
    const result: TraversalResult = { nodes: new Map(), edges: [], roots: startIds };
    for (const startId of startIds) {
      const sg = this.traverser.traverseBFS(startId, {
        maxDepth: options?.maxDepth,
        edgeKinds: options?.edgeKinds as EdgeKind[] | undefined,
        direction: options?.direction,
        limit: options?.limit,
      });
      for (const [id, node] of sg.nodes) {
        result.nodes.set(id, nodeToInfo(node));
      }
      for (const edge of sg.edges) {
        result.edges.push(edgeToInfo(edge));
      }
    }
    return result;
  }

  getChildren(nodeId: string): NodeInfo[] {
    return this.traverser.getChildren(nodeId).map(nodeToInfo);
  }

  getParent(nodeId: string): NodeInfo | undefined {
    const edges = this.queries.getIncomingEdges(nodeId, ['contains']);
    const firstEdge = edges[0];
    if (!firstEdge) return undefined;
    const parent = this.queries.getNodeById(firstEdge.source);
    return parent ? nodeToInfo(parent) : undefined;
  }

  getTypeHierarchy(nodeId: string): TraversalResult {
    return subgraphToResult(this.traverser.getTypeHierarchy(nodeId));
  }

  getCallChain(entryPointId: string, maxDepth?: number): TraversalResult {
    return subgraphToResult(this.traverser.getCallGraph(entryPointId, maxDepth ?? 3));
  }

  // ========================================================================
  // Metrics & Analysis
  // ========================================================================

  getNodeMetrics(nodeId: string): NodeMetrics {
    const incoming = this.queries.getIncomingEdges(nodeId);
    const outgoing = this.queries.getOutgoingEdges(nodeId);
    const children = this.traverser.getChildren(nodeId);
    const ancestors = this.traverser.getAncestors(nodeId);
    return {
      fanIn: incoming.length,
      fanOut: outgoing.length,
      callCount: outgoing.filter(e => e.kind === 'calls').length,
      callerCount: incoming.filter(e => e.kind === 'calls').length,
      childCount: children.length,
      depth: ancestors.length,
    };
  }

  getNodesMetrics(nodeIds: string[]): Map<string, NodeMetrics> {
    const map = new Map<string, NodeMetrics>();
    for (const id of nodeIds) {
      map.set(id, this.getNodeMetrics(id));
    }
    return map;
  }

  calculateFanIn(nodeId: string): number {
    return this.queries.getIncomingEdges(nodeId).length;
  }

  calculateFanOut(nodeId: string): number {
    return this.queries.getOutgoingEdges(nodeId).length;
  }

  countNodesInDir(dirPath: string): number {
    // Normalize absolute paths to relative paths from project root
    let effectiveDir = dirPath;
    if (path.isAbsolute(dirPath)) {
      effectiveDir = path.relative(this.projectRoot, dirPath);
      if (effectiveDir === '') effectiveDir = '.';
    }

    const prefix = effectiveDir === '.' ? '' : effectiveDir + '/';
    const nodes = this.queries.getAllNodes();
    let count = 0;
    for (const node of nodes) {
      if (effectiveDir === '.') {
        if (!node.filePath.includes('/')) count++;
      } else if (node.filePath.startsWith(prefix) || node.filePath === effectiveDir) {
        count++;
      }
    }
    return count;
  }

  getTotalNodeCount(): number {
    return this.queries.getStats().nodeCount;
  }

  // ========================================================================
  // Project Info
  // ========================================================================

  getProjectRoot(): string {
    return this.projectRoot;
  }

  getStats(): {
    nodeCount: number;
    edgeCount: number;
    fileCount: number;
    nodesByKind: Record<string, number>;
    filesByLanguage: Record<string, number>;
  } {
    const stats = this.queries.getStats();
    return {
      nodeCount: stats.nodeCount,
      edgeCount: stats.edgeCount,
      fileCount: stats.fileCount,
      nodesByKind: stats.nodesByKind as Record<string, number>,
      filesByLanguage: stats.filesByLanguage as Record<string, number>,
    };
  }

  detectFrameworks(): Array<{
    name: string;
    role: string;
    evidence: string[];
  }> {
    const roleMap: Record<string, string> = {
      react: 'web_frontend',
      next: 'web_frontend',
      svelte: 'web_frontend',
      vue: 'web_frontend',
      express: 'api_server',
      fastify: 'api_server',
      koa: 'api_server',
      hapi: 'api_server',
      django: 'api_server',
      flask: 'api_server',
      fastapi: 'api_server',
      spring: 'api_server',
      rails: 'api_server',
      celery: 'background_worker',
      bull: 'background_worker',
      sidekiq: 'background_worker',
    };

    const frameworks = new Map<string, string>();
    const manifests = this.getPackageManifests();

    for (const manifest of manifests) {
      for (const dep of manifest.dependencies) {
        const role = roleMap[dep.name];
        if (role) {
          frameworks.set(dep.name, role);
        }
      }
    }

    return Array.from(frameworks.entries()).map(([name, role]) => ({
      name,
      role,
      evidence: [`detected framework: ${name}`],
    }));
  }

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
  }> {
    const allManifests: Array<{
      ecosystem: string;
      name: string;
      version?: string;
      rootDir: string;
      dependencies: Array<{
        name: string;
        isInternal: boolean;
        kind: string;
      }>;
    }> = [];

    const seen = new Set<string>();

    for (const parser of PACKAGE_PARSERS) {
      try {
        const results = parser.detectAndParse(this.projectRoot);
        for (const pkg of results) {
          const key = `${pkg.rootDir}::${pkg.ecosystem}`;
          if (seen.has(key)) continue;
          seen.add(key);
          allManifests.push({
            ecosystem: pkg.ecosystem,
            name: pkg.name,
            version: pkg.version,
            rootDir: pkg.rootDir,
            dependencies: pkg.dependencies.map(d => ({
              name: d.name,
              isInternal: d.isInternal,
              kind: d.kind,
            })),
          });
        }
      } catch {
        continue;
      }
    }

    return allManifests;
  }
}
