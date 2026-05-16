/**
 * Architecture Model Builder - Constructs the unified ArchitectureModel
 * 
 * Integrates all sub-modules to build complete architecture models:
 * - Component and submodule extraction (max 2 levels)
 * - Group detection via GroupDetector
 * - Flow summarization via FlowSummarizer  
 * - Symbol selection via SymbolSelector
 * - External dependency identification
 * - Edge generation
 */

import * as path from 'path';
import type {
  ArchitectureModel,
  ArchitectureOptions,
  ArchitectureBoundary,
  ArchitectureComponent,
  ArchitectureSubcomponent,
  ArchitectureGroup,
  ExternalNode,
  ArchitectureEdge,
  ArchitectureFlow,
} from './model';
import type { ArchitectureContext } from './context';
import type { DetectionResult } from './types';
import { ArchitectureDetector } from './detector';
import { GroupDetector } from './group-detector';
import { FlowSummarizer } from './flow-summarizer';
import { SymbolSelector } from './symbol-selector';
import { ArchitectureProjectStructure } from './project-structure';

// Database package names for identifying storage dependencies
const DB_PACKAGE_NAMES = new Set([
  'postgresql', 'pg', 'mysql', 'mysql2', 'sqlite', 'sqlite3', 'better-sqlite3',
  'mongodb', 'mongoose', 'redis', 'ioredis', 'prisma', 'drizzle', 'knex',
  'sqlalchemy', 'diesel', 'sea-orm', 'sqlx', 'tokio-postgres', 'refinery',
  'alembic', 'cassandra', 'couchdb', 'firestore', 'firebase-admin',
  'supabase', 'planetscale', 'cockroachdb', 'timescaledb', 'dynamodb',
]);

interface EdgeKey {
  source: string;
  target: string;
  kind: string;
}

/**
 * Builds unified ArchitectureModel from CodeGraph data
 */
export class ArchitectureModelBuilder {
  private groupDetector: GroupDetector;
  private flowSummarizer: FlowSummarizer;
  private symbolSelector: SymbolSelector;

  constructor(
    private projectRoot: string,
    private context: ArchitectureContext,
    private detector: ArchitectureDetector
  ) {
    this.groupDetector = new GroupDetector();
    this.flowSummarizer = new FlowSummarizer();
    this.symbolSelector = new SymbolSelector();
  }

  /**
   * Build complete architecture model
   * 
   * If scope is provided: builds scoped component boundary view
   * Otherwise: builds overall architecture view
   */
  buildModel(options: ArchitectureOptions): ArchitectureModel {
    const scope = options.scope;
    const maxNodes = options.maxNodes ?? 50;
    const maxDepth = options.maxDepth ?? 2;
    const symbols = options.symbols ?? 'important';

    if (scope) {
      return this.buildScopedModel(scope, maxNodes, maxDepth, symbols);
    } else {
      return this.buildOverallModel(maxNodes, maxDepth, symbols);
    }
  }

  // ============================================================================
  // Overall Architecture (No Scope)
  // ============================================================================

  private buildOverallModel(
    maxNodes: number,
    maxDepth: number,
    symbolsMode: 'none' | 'important' | 'all'
  ): ArchitectureModel {
    // Detect frameworks and packages
    const detection = this.detector.detect();

    // Build root boundary
    const root = this.buildRootBoundary();

    // Extract components from the most relevant source root. For typical
    // packages the architectural components live under src/core/src rather
    // than at repository root, where tests and helper scripts dominate.
    const projectStructure = new ArchitectureProjectStructure(
      this.projectRoot,
      this.context.getFileRecords(),
      detection
    );
    const componentBasePath = projectStructure.selectComponentBasePath();
    const components = this.extractComponents(componentBasePath, maxNodes, maxDepth, projectStructure, {
      allowFileComponents: false,
      excludeArchitectureNoise: true,
    });

    // Detect functional groups
    const groups = this.groupDetector.detectGroups(
      components.map(c => ({ id: c.id, path: c.path, role: c.role })),
      detection.frameworks,
      this.context
    );

    // Link components to groups
    this.assignComponentsToGroups(components, groups);

    // Build external nodes (dependencies)
    const externalNodes = this.buildExternalNodes(detection);

    // Generate edges between components and to external nodes
    const edges = this.generateOverallEdges(components, externalNodes, maxNodes * 2);

    // Identify entry components for flow detection
    const entryComponents = components.filter(c => 
      c.role === 'entry_point' || 
      groups.find(g => g.kind === 'entry' && g.componentIds.includes(c.id))
    );

    // Summarize core flows
    const detectedFlows = this.flowSummarizer.summarizeFlows(
      entryComponents,
      components,
      this.context,
      { maxFlows: 8 }
    );
    const flows = detectedFlows.length > 0
      ? detectedFlows
      : this.inferFlowsFromEdges(edges, 8);

    // Select important symbols
    const symbols = symbolsMode === 'none' 
      ? []
      : this.symbolSelector.selectAllSymbols(
          components,
          this.context,
          { mode: symbolsMode, maxPerComponent: 4 }
        );

    return {
      root,
      groups,
      components,
      externalNodes,
      edges,
      flows,
      symbols,
    };
  }

  // ============================================================================
  // Scoped Architecture (Component Boundary)
  // ============================================================================

  private buildScopedModel(
    scope: string,
    maxNodes: number,
    maxDepth: number,
    symbolsMode: 'none' | 'important' | 'all'
  ): ArchitectureModel {
    const scopePath = this.resolveScopePath(scope);
    const scopeId = path.basename(scope);

    // Detect frameworks
    const detection = this.detector.detect();

    // Build root boundary for the scoped component
    const root: ArchitectureBoundary = {
      id: scopeId,
      label: scopeId,
      path: path.resolve(this.projectRoot, scopePath),
      kind: 'component',
      nodeCount: this.context.countNodesInDir(scopePath),
    };

    // Extract internal components within the scope
    const projectStructure = new ArchitectureProjectStructure(
      this.projectRoot,
      this.context.getFileRecords(),
      detection
    );
    const components = this.extractComponents(scopePath, maxNodes, maxDepth, projectStructure, {
      allowFileComponents: true,
      excludeArchitectureNoise: false,
    });

    // Detect groups within the scope
    const groups = this.groupDetector.detectGroups(
      components.map(c => ({ id: c.id, path: c.path, role: c.role })),
      detection.frameworks,
      this.context
    );

    this.assignComponentsToGroups(components, groups);

    // Build external nodes:
    // - External callers (modules calling into scope)
    // - External dependencies (packages scope depends on)
    const externalNodes = this.buildScopedExternalNodes(scopePath, components, detection);

    // Generate edges:
    // - Internal structure edges
    // - Cross-boundary edges (highlighted)
    const edges = this.generateScopedEdges(scopePath, components, externalNodes, maxNodes * 2);

    // Identify entry components within scope
    const entryComponents = components.filter(c => 
      c.role === 'entry_point' ||
      groups.find(g => g.kind === 'entry' && g.componentIds.includes(c.id))
    );

    // Summarize flows through the scope boundary
    const detectedFlows = this.flowSummarizer.summarizeFlows(
      entryComponents,
      components,
      this.context,
      { maxFlows: 8 }
    );
    const flows = detectedFlows.length > 0
      ? detectedFlows
      : this.inferFlowsFromEdges(edges, 8);

    // Mark flows that cross the scope boundary as highlighted
    for (const flow of flows) {
      const hasExternal = flow.path.some(p => 
        externalNodes.some(e => e.id === p)
      );
      if (hasExternal) {
        // Mark related edges as highlighted
        for (const edge of edges) {
          if (this.flowContainsEdge(flow.path, edge.source, edge.target)) {
            edge.highlighted = true;
          }
        }
      }
    }

    // Select symbols within scope
    const symbols = symbolsMode === 'none'
      ? []
      : this.symbolSelector.selectAllSymbols(
          components,
          this.context,
          { mode: symbolsMode, maxPerComponent: 4 }
        );

    return {
      root,
      groups,
      components,
      externalNodes,
      edges,
      flows,
      symbols,
    };
  }

  // ============================================================================
  // Component Extraction
  // ============================================================================

  private extractComponents(
    basePath: string,
    maxNodes: number,
    maxDepth: number,
    projectStructure: ArchitectureProjectStructure,
    options: { allowFileComponents: boolean; excludeArchitectureNoise: boolean } = {
      allowFileComponents: false,
      excludeArchitectureNoise: true,
    }
  ): ArchitectureComponent[] {
    let topDirs = projectStructure.getComponentEntries(basePath, options);

    if (topDirs.length === 0 && options.allowFileComponents) {
      topDirs = [path.basename(basePath)];
      basePath = path.dirname(basePath);
    }

    const limitedDirs = topDirs.slice(0, maxNodes);

    return limitedDirs.map(dir => {
      const dirPath = path.join(basePath, dir);
      const nodeCount = this.context.countNodesInDir(dirPath);
      const role = this.inferComponentRole(dir);
      
      // Extract subcomponents (max 1 level deep, total 2 levels)
      const subcomponents = maxDepth > 1 
        ? this.extractSubcomponents(dir, dirPath, maxDepth - 1, projectStructure)
        : [];

      return {
        id: dir,
        label: dir,
        path: dirPath,
        role,
        nodeCount,
        subcomponents,
      };
    });
  }

  private extractSubcomponents(
    parentId: string,
    parentPath: string,
    remainingDepth: number,
    projectStructure: ArchitectureProjectStructure
  ): ArchitectureSubcomponent[] {
    if (remainingDepth <= 0) return [];

    const subDirs = projectStructure.getComponentEntries(parentPath, {
        allowFileComponents: false,
        excludeArchitectureNoise: true,
      });
    // Limit to 4 subcomponents per component
    return subDirs.slice(0, 4).map(subdir => {
      const subPath = path.join(parentPath, subdir);
      return {
        id: `${parentId}_${subdir}`,
        label: subdir,
        path: subPath,
        nodeCount: this.context.countNodesInDir(subPath),
      };
    });
  }

  private inferComponentRole(dirName: string): string {
    const lower = dirName.toLowerCase();
    
    // Entry points
    if (['cli', 'cmd', 'commands', 'api', 'routes', 'server', 'app', 'main', 'bin', 'handlers', 'ipc'].includes(lower)) {
      return 'entry_point';
    }
    
    // Storage
    if (['storage', 'db', 'database', 'repository', 'repositories', 'cache', 'data', 'dal', 'dao'].includes(lower)) {
      return 'storage';
    }
    
    // Core domain
    if (['core', 'domain', 'engine', 'logic', 'service', 'services'].includes(lower)) {
      return 'core_logic';
    }
    
    // Analysis
    if (['analyzers', 'analyzer', 'rules', 'lint', 'check', 'audit'].includes(lower)) {
      return 'analysis';
    }
    
    // Interface/Contracts
    if (['protocol', 'schema', 'types', 'contracts', 'interfaces', 'dto', 'models'].includes(lower)) {
      return 'interface';
    }
    
    // Foundation
    if (['config', 'util', 'utils', 'helper', 'helpers', 'common', 'shared', 'lib', 'infra'].includes(lower)) {
      return 'foundation';
    }
    
    return 'module';
  }

  // ============================================================================
  // Root & External Nodes
  // ============================================================================

  private buildRootBoundary(): ArchitectureBoundary {
    const stats = this.context.getStats();
    return {
      id: 'root',
      label: path.basename(this.projectRoot),
      path: this.projectRoot,
      kind: 'project',
      nodeCount: stats.nodeCount,
    };
  }

  private buildExternalNodes(detection: DetectionResult): ExternalNode[] {
    const nodes: ExternalNode[] = [];
    
    // Extract from package dependencies
    for (const pkg of detection.packages) {
      for (const dep of pkg.dependencies) {
        if (dep.isInternal) continue;
        
        const isDb = this.isDatabasePackage(dep.name);
        nodes.push({
          id: `ext_${this.sanitizeId(dep.name)}`,
          label: dep.name,
          kind: isDb ? 'database' : 'external_dependency',
          packageName: dep.name,
          isDatabase: isDb,
        });
      }
    }
    
    // Add API user if project has API server framework
    const hasApiServer = detection.frameworks.some(f => 
      f.role === 'api_server' || f.name.toLowerCase().includes('express') || f.name.toLowerCase().includes('fastify')
    );
    
    if (hasApiServer) {
      nodes.push({
        id: 'ext_user',
        label: 'API User',
        kind: 'user',
      });
    }
    
    return nodes;
  }

  private buildScopedExternalNodes(
    scopePath: string,
    internalComponents: ArchitectureComponent[],
    detection: DetectionResult
  ): ExternalNode[] {
    const nodes: ExternalNode[] = [];
    const internalIds = new Set(internalComponents.map(c => c.id));
    const scopeIsTestLike = this.isNoisePath(scopePath);
    const addNode = (node: ExternalNode) => {
      if (nodes.some(n => n.id === node.id)) return;
      nodes.push(node);
    };

    // Find external callers (files outside scope that depend on files inside scope)
    const allFiles = this.context.getAllFilePaths();
    for (const file of allFiles) {
      if (file === scopePath || file.startsWith(scopePath + '/')) continue; // Skip internal files
      if (!scopeIsTestLike && this.isNoisePath(file)) continue;
      
      const deps = this.context.getFileDependencies(file);
      for (const dep of deps) {
        if (dep === scopePath || dep.startsWith(scopePath + '/')) {
          // This external file depends on something in scope
          const callerDir = this.getExternalComponentPath(file);
          if (callerDir && !internalIds.has(callerDir)) {
            addNode({
              id: `caller_${this.sanitizeId(callerDir)}`,
              label: callerDir,
              kind: 'external_caller',
              externalPath: callerDir,
            });
          }
          break;
        }
      }
    }
    
    // Find external dependencies (files inside scope that depend on files outside)
    const scopeFiles = allFiles.filter(f => f === scopePath || f.startsWith(scopePath + '/'));
    
    const addedDeps = new Set<string>();
    for (const file of scopeFiles) {
      const deps = this.context.getFileDependencies(file);
      for (const dep of deps) {
        // Check if dependency is outside scope and not in internal components
        if (!(dep === scopePath || dep.startsWith(scopePath + '/'))) {
          if (!scopeIsTestLike && this.isNoisePath(dep)) continue;
          const depDir = this.getExternalComponentPath(dep);
          if (depDir && !internalIds.has(depDir) && !addedDeps.has(depDir)) {
            addedDeps.add(depDir);
            // Check if it's a package dependency or another module
            const isPackage = detection.packages.some(p => 
              p.dependencies.some(d => d.name === depDir || dep.startsWith(d.name))
            );
            
            addNode({
              id: `dep_${this.sanitizeId(depDir)}`,
              label: depDir,
              kind: isPackage ? 'external_dependency' : 'external_caller',
              externalPath: depDir,
            });
          }
        }
      }
    }
    
    return nodes;
  }

  // ============================================================================
  // Edge Generation
  // ============================================================================

  private generateOverallEdges(
    components: ArchitectureComponent[],
    externalNodes: ExternalNode[],
    maxEdges: number
  ): ArchitectureEdge[] {
    const edges: ArchitectureEdge[] = [];
    const seen = new Set<string>();
    
    const componentMap = new Map<string, ArchitectureComponent>();
    for (const comp of components) {
      componentMap.set(comp.id, comp);
      for (const sub of comp.subcomponents) {
        componentMap.set(sub.id, sub as any);
      }
    }
    
    // Generate edges from file dependencies
    const allFiles = this.context.getAllFilePaths();
    for (const file of allFiles) {
      const filePath = file;
      const sourceComp = this.findComponentForFile(filePath, components);
      if (!sourceComp) continue;
      
      const deps = this.context.getFileDependencies(file);
      for (const dep of deps) {
        const depPath = dep;
        const targetComp = this.findComponentForFile(depPath, components);
        
        if (targetComp && targetComp.id !== sourceComp.id) {
          const key: EdgeKey = {
            source: sourceComp.id,
            target: targetComp.id,
            kind: 'depends_on',
          };
          const keyStr = `${key.source}->${key.target}`;
          
          if (!seen.has(keyStr)) {
            seen.add(keyStr);
            edges.push({
              source: key.source,
              target: key.target,
              kind: 'depends_on',
              weight: 1,
              label: 'depends on',
            });
          }
        }
        
        // Check for external dependencies
        const extNode = externalNodes.find(e => 
          dep.includes(e.packageName || '') || 
          (e.externalPath && dep.includes(e.externalPath))
        );
        if (extNode) {
          const keyStr = `${sourceComp.id}->${extNode.id}`;
          if (!seen.has(keyStr)) {
            seen.add(keyStr);
            edges.push({
              source: sourceComp.id,
              target: extNode.id,
              kind: 'uses_external',
              weight: 1,
              label: 'uses',
            });
          }
        }
      }
      
      if (edges.length >= maxEdges) break;
    }
    
    return edges.slice(0, maxEdges);
  }

  private generateScopedEdges(
    scopePath: string,
    components: ArchitectureComponent[],
    externalNodes: ExternalNode[],
    maxEdges: number
  ): ArchitectureEdge[] {
    const edges: ArchitectureEdge[] = [];
    const seen = new Set<string>();
    
    const internalIds = new Set(components.map(c => c.id));
    for (const comp of components) {
      for (const sub of comp.subcomponents) {
        internalIds.add(sub.id);
      }
    }

    // Get all files in scope
    const scopeFiles = this.context.getAllFilePaths().filter(f => {
      return f === scopePath || f.startsWith(scopePath + '/');
    });
    
    for (const file of scopeFiles) {
      const filePath = file;
      const sourceComp = this.findComponentForFile(filePath, components);
      
      const deps = this.context.getFileDependencies(file);
      for (const dep of deps) {
        const depPath = dep;
        
        // Internal dependency
        if (depPath === scopePath || depPath.startsWith(scopePath + '/')) {
          const targetComp = this.findComponentForFile(depPath, components);
          if (targetComp && sourceComp && targetComp.id !== sourceComp.id) {
            const keyStr = `${sourceComp.id}->${targetComp.id}`;
            if (!seen.has(keyStr)) {
              seen.add(keyStr);
              edges.push({
                source: sourceComp.id,
                target: targetComp.id,
                kind: 'depends_on',
                weight: 1,
                label: 'depends on',
              });
            }
          }
        }
        
        // External dependency (outside scope)
        const extNode = externalNodes.find(e => 
          e.kind !== 'external_caller' && (
            dep.includes(e.packageName || '') ||
            (e.externalPath ? dep.includes(e.externalPath) : false) ||
            dep.includes(e.label)
          )
        );
        if (extNode && sourceComp) {
          const keyStr = `${sourceComp.id}->${extNode.id}`;
          if (!seen.has(keyStr)) {
            seen.add(keyStr);
            edges.push({
              source: sourceComp.id,
              target: extNode.id,
              kind: 'uses_external',
              weight: 1,
              label: 'uses',
              highlighted: extNode.kind === 'external_caller', // Highlight cross-boundary
            });
          }
        }
      }
      
      // Check for external callers (reverse dependencies)
      const dependents = this.context.getFileDependents(file);
      for (const dep of dependents) {
        const depPath = dep;
        if (!(depPath === scopePath || depPath.startsWith(scopePath + '/'))) {
          if (!this.isNoisePath(scopePath) && this.isNoisePath(depPath)) continue;
          // External file depends on scope
          const callerPath = this.getExternalComponentPath(depPath);
          const callerNode = externalNodes.find(e => e.kind === 'external_caller' && e.externalPath === callerPath);
          if (callerNode && sourceComp) {
            const keyStr = `${callerNode.id}->${sourceComp.id}`;
            if (!seen.has(keyStr)) {
              seen.add(keyStr);
              edges.push({
                source: callerNode.id,
                target: sourceComp.id,
                kind: 'calls',
                weight: 1,
                label: 'calls',
                highlighted: true,
              });
            }
          }
        }
      }
      
      if (edges.length >= maxEdges) break;
    }
    
    return edges.slice(0, maxEdges);
  }

  // ============================================================================
  // Helpers
  // ============================================================================

  private assignComponentsToGroups(
    components: ArchitectureComponent[],
    groups: ArchitectureGroup[]
  ): void {
    for (const comp of components) {
      for (const group of groups) {
        if (group.componentIds.includes(comp.id)) {
          comp.groupId = group.id;
          break;
        }
      }
    }
  }

  private inferFlowsFromEdges(edges: ArchitectureEdge[], maxFlows: number): ArchitectureFlow[] {
    const prioritized = [...edges]
      .filter(edge => edge.source !== edge.target)
      .filter(edge => edge.kind !== 'depends_on' && edge.kind !== 'imports')
      .sort((a, b) => {
        const highlightedDiff = Number(Boolean(b.highlighted)) - Number(Boolean(a.highlighted));
        if (highlightedDiff !== 0) return highlightedDiff;
        return b.weight - a.weight;
      });

    const flows: ArchitectureFlow[] = [];
    const seen = new Set<string>();

    for (const edge of prioritized) {
      if (flows.length >= maxFlows) break;
      const key = `${edge.source}->${edge.target}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const kind = this.edgeKindToFlowKind(edge.kind);
      const label = this.edgeToFlowLabel(edge.source, edge.target, kind);
      flows.push({
        id: `flow_${flows.length + 1}`,
        label,
        path: [edge.source, edge.target],
        description: `${this.humanize(edge.source)} flows to ${this.humanize(edge.target)} via ${edge.label ?? edge.kind}`,
        kind,
      });
    }

    return flows;
  }

  private flowContainsEdge(pathIds: string[], source: string, target: string): boolean {
    for (let i = 0; i < pathIds.length - 1; i++) {
      if (pathIds[i] === source && pathIds[i + 1] === target) {
        return true;
      }
    }
    return false;
  }

  private edgeKindToFlowKind(edgeKind: ArchitectureEdge['kind']): ArchitectureFlow['kind'] {
    if (edgeKind === 'calls' || edgeKind === 'control_flow') return 'command_flow';
    if (edgeKind === 'data_flow' || edgeKind === 'uses_external') return 'data_flow';
    return 'data_flow';
  }

  private edgeToFlowLabel(source: string, target: string, kind: ArchitectureFlow['kind']): string {
    const prefix = `${this.humanize(source)} to ${this.humanize(target)}`;
    switch (kind) {
      case 'command_flow':
        return `${prefix} Command Flow`;
      case 'request_flow':
        return `${prefix} Request Flow`;
      case 'event_flow':
        return `${prefix} Event Flow`;
      case 'data_flow':
      default:
        return `${prefix} Flow`;
    }
  }

  private humanize(value: string): string {
    return value
      .replace(/^ext_/, '')
      .replace(/^dep_/, '')
      .replace(/^caller_/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, char => char.toUpperCase());
  }

  private findComponentForFile(
    filePath: string,
    components: ArchitectureComponent[]
  ): ArchitectureComponent | undefined {
    for (const comp of components) {
      if (filePath.startsWith(comp.path)) {
        return comp;
      }
      for (const sub of comp.subcomponents) {
        if (filePath.startsWith(sub.path)) {
          return comp; // Return parent component for subcomponent files
        }
      }
    }
    return undefined;
  }

  private resolveScopePath(scope: string): string {
    const requested = this.normalizePath(scope);
    const files = this.context.getAllFilePaths().map(f => this.normalizePath(f));
    const existsInIndex = (candidate: string) => files.some(f => f === candidate || f.startsWith(candidate + '/'));

    if (existsInIndex(requested)) {
      return requested;
    }

    const prefixed = `src/${requested}`;
    if (!requested.startsWith('src/') && existsInIndex(prefixed)) {
      return prefixed;
    }

    const dirs = new Set<string>();
    for (const file of files) {
      const parts = file.split('/');
      for (let i = 1; i < parts.length; i++) {
        dirs.add(parts.slice(0, i).join('/'));
      }
      dirs.add(file);
    }

    const matches = [...dirs].filter(candidate => {
      return path.posix.basename(candidate) === requested || candidate.endsWith('/' + requested);
    }).filter(existsInIndex).sort();

    if (matches.length === 1) {
      return matches[0]!;
    }

    if (matches.length > 1) {
      throw new Error(`Ambiguous architecture scope "${scope}". Use one of: ${matches.slice(0, 10).join(', ')}${matches.length > 10 ? ', ...' : ''}`);
    }

    throw new Error(`Architecture scope "${scope}" was not found in the CodeGraph index. Use a path relative to the project root, for example "src/architecture".`);
  }

  private getExternalComponentPath(filePath: string): string | undefined {
    const relPath = this.normalizePath(filePath);
    const parts = relPath.split('/').filter(Boolean);
    if (parts.length === 0) return undefined;
    if (parts[0] === 'src' && parts.length >= 2) {
      return `${parts[0]}/${parts[1]}`;
    }
    return parts[0];
  }

  private isNoisePath(filePath: string): boolean {
    const normalized = this.normalizePath(filePath).toLowerCase();
    const parts = normalized.split('/');
    return parts.some(part => part === '__tests__' || part === 'test' || part === 'tests')
      || normalized.includes('.test.')
      || normalized.includes('.spec.')
      || normalized.startsWith('dist/')
      || normalized.startsWith('build/')
      || normalized.startsWith('coverage/');
  }

  private normalizePath(inputPath: string): string {
    const rel = path.isAbsolute(inputPath) ? path.relative(this.projectRoot, inputPath) : inputPath;
    return rel.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.\//, '').replace(/\/$/, '') || '.';
  }

  private isDatabasePackage(name: string): boolean {
    const lower = name.toLowerCase();
    for (const db of DB_PACKAGE_NAMES) {
      if (lower === db || lower.startsWith(db + '-') || lower.startsWith(db + '/')) {
        return true;
      }
    }
    return false;
  }

  private sanitizeId(name: string): string {
    return name.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+/, '');
  }
}
