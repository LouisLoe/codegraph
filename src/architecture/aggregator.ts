import * as path from 'path';
import type {
  C4Model,
  C4Element,
  C4Relationship,
  C4Metadata,
  FlowModel,
  FlowStep,
  SequenceModel,
  SequenceParticipant,
  SequenceMessage,
  DetectionResult,
  PackageManifest,
  FrameworkInfo,
  ContainerRole,
  LayeredModel,
  LayerInfo,
  LayerElement,
  LayerRelationship,
} from './types';

export interface AggregationContext {
  getNodesByKind(kind: string): Array<{ id: string; name: string; kind: string; filePath: string; qualifiedName: string; isExported?: boolean; signature?: string; startLine?: number }>;
  getNodesInFile(filePath: string): Array<{ id: string; name: string; kind: string; filePath: string; qualifiedName: string; isExported?: boolean; signature?: string }>;
  getModuleStructure(): Map<string, string[]>;
  getFileDependencies(filePath: string): string[];
  getFileDependents(filePath: string): string[];
  getExportedSymbols(filePath: string): Array<{ name: string; kind: string; qualifiedName: string; isExported?: boolean }>;
  getAllFilePaths(): string[];
  getStats(): { nodeCount: number; edgeCount: number; fileCount: number };
  traverseBFS(startId: string, options?: { maxDepth?: number; edgeKinds?: string[]; direction?: string; limit?: number }): { nodes: Map<string, any>; edges: Array<{ source: string; target: string; kind: string }>; roots: string[] };
  getTypeHierarchy(nodeId: string): { nodes: Map<string, any>; edges: Array<{ source: string; target: string; kind: string }>; roots: string[] };
  getChildren(nodeId: string): Array<{ id: string; name: string; kind: string; filePath: string; signature?: string }>;
  findRelevantContext(query: string, options?: any): Promise<{ nodes: Map<string, any>; edges: Array<any>; roots: string[] }>;
  getCode(nodeId: string): Promise<string | null>;
}

const ECOSYSTEM_TECH: Record<string, string> = {
  cargo: 'Rust',
  npm: 'Node.js',
  pypi: 'Python',
  zig: 'Zig',
  spm: 'Swift',
  gradle: 'Kotlin/JVM',
  cmake: 'C/C++',
  bazel: 'Multi-language',
  cocoapods: 'Objective-C/Swift',
};

const DB_PACKAGE_NAMES = new Set([
  'postgresql', 'pg', 'mysql', 'mysql2', 'sqlite', 'sqlite3', 'better-sqlite3',
  'mongodb', 'mongoose', 'redis', 'ioredis', 'prisma', 'drizzle', 'knex',
  'sqlalchemy', 'diesel', 'sea-orm', 'sqlx', 'typeorm', 'sequelize', 'bookshelf',
  'objection', 'waterline', 'massive', 'slab', 'sled', 'rusqlite', 'tokio-postgres',
  'refinery', 'alembic', 'cassandra', 'cassandracpp', 'couchdb', 'nano',
  'pouchdb', 'dynamodb', 'aws-sdk-dynamodb', 'firestore', 'firebase-admin',
  'supabase', 'planetscale', 'cockroachdb', 'timescaledb',
]);

function depNameToId(name: string): string {
  return `ext_${name.replace(/[^a-zA-Z0-9]/g, '_')}`;
}

function isDatabaseDep(name: string): boolean {
  const lower = name.toLowerCase();
  for (const pattern of DB_PACKAGE_NAMES) {
    if (lower === pattern || lower.startsWith(pattern + '-') || lower.startsWith(pattern + '/')) {
      return true;
    }
  }
  return false;
}

function isDatabaseDependency(name: string): boolean {
  return isDatabaseDep(name);
}

export class Aggregator {
  constructor(
    private projectRoot: string,
    private ctx: AggregationContext
  ) {}

  buildContextView(detection: DetectionResult): C4Model {
    const elements: C4Element[] = [];
    const relationships: C4Relationship[] = [];

    const firstPkg = detection.packages[0];
    const systemName = firstPkg && firstPkg.name
      ? firstPkg.name
      : path.basename(this.projectRoot);

    elements.push({
      id: 'system',
      name: systemName,
      kind: 'system',
      description: 'The software system',
    });

    const externalCounts = new Map<string, number>();
    for (const pkg of detection.packages) {
      for (const dep of pkg.dependencies) {
        if (dep.isInternal || dep.kind !== 'runtime') continue;
        const id = depNameToId(dep.name);
        if (!elements.some(e => e.id === id)) {
          const isDb = isDatabaseDependency(dep.name);
          elements.push({
            id,
            name: dep.name,
            kind: 'external_system',
            description: isDb ? 'Database' : 'External system',
            technology: isDb ? 'Database' : undefined,
          });
        }
        externalCounts.set(id, (externalCounts.get(id) || 0) + 1);
      }
    }

    const routeNodes = this.ctx.getNodesByKind('route');
    if (routeNodes.length > 0) {
      elements.push({
        id: 'person_api_user',
        name: 'API User',
        kind: 'person',
        description: 'A user of the API',
      });
      relationships.push({
        source: 'person_api_user',
        target: 'system',
        label: 'uses',
        weight: 1,
      });
    }

    for (const [extId, count] of externalCounts) {
      relationships.push({
        source: 'system',
        target: extId,
        label: 'uses',
        weight: count,
      });
    }

    const stats = this.ctx.getStats();
    const metadata: C4Metadata = {
      projectRoot: this.projectRoot,
      totalNodes: stats.nodeCount,
      totalEdges: stats.edgeCount,
      generatedAt: Date.now(),
    };

    return {
      level: 'context',
      title: `${systemName} - System Context`,
      elements,
      relationships,
      metadata,
      detection,
    };
  }

  buildContainerView(detection: DetectionResult): C4Model {
    const elements: C4Element[] = [];
    const relationships: C4Relationship[] = [];

    const firstPkg = detection.packages[0];
    const systemName = firstPkg && firstPkg.name
      ? firstPkg.name
      : path.basename(this.projectRoot);

    elements.push({
      id: 'system',
      name: systemName,
      kind: 'system',
      description: 'The software system',
    });

    const containers: Array<{ id: string; pkg: PackageManifest; role: ContainerRole }> = [];

    if (detection.monorepo) {
      for (const pkg of detection.packages) {
        if (pkg.rootDir === detection.monorepo.rootDir && pkg.isMonorepoRoot) continue;
        const role = this.inferContainerRole(pkg, detection.frameworks);
        const id = `container_${pkg.name.replace(/[^a-zA-Z0-9]/g, '_')}`;
        const nodeCount = this.countNodesInDir(pkg.rootDir);
        elements.push({
          id,
          name: pkg.name,
          kind: 'container',
          description: this.roleDescription(role),
          technology: ECOSYSTEM_TECH[pkg.ecosystem] || pkg.ecosystem,
          path: pkg.rootDir,
          nodeCount,
        });
        containers.push({ id, pkg, role });
      }
    } else {
      const roleGroups = new Map<ContainerRole, PackageManifest[]>();
      for (const pkg of detection.packages) {
        const role = this.inferContainerRole(pkg, detection.frameworks);
        const group = roleGroups.get(role);
        if (group) {
          group.push(pkg);
        } else {
          roleGroups.set(role, [pkg]);
        }
      }

      for (const [role, pkgs] of roleGroups) {
        const id = `container_${role}`;
        const primaryPkg = pkgs[0]!;
        const nodeCount = pkgs.reduce((sum, p) => sum + this.countNodesInDir(p.rootDir), 0);
        elements.push({
          id,
          name: this.roleLabel(role),
          kind: 'container',
          description: this.roleDescription(role),
          technology: ECOSYSTEM_TECH[primaryPkg.ecosystem] || primaryPkg.ecosystem,
          path: primaryPkg.rootDir,
          nodeCount,
        });
        for (const pkg of pkgs) {
          containers.push({ id, pkg, role });
        }
      }
    }

    const seenDbs = new Set<string>();
    for (const pkg of detection.packages) {
      for (const dep of pkg.dependencies) {
        if (dep.isInternal || dep.kind !== 'runtime') continue;
        if (!isDatabaseDependency(dep.name)) continue;
        if (seenDbs.has(dep.name)) continue;
        seenDbs.add(dep.name);
        const id = depNameToId(dep.name);
        elements.push({
          id,
          name: dep.name,
          kind: 'container',
          description: 'Database',
          technology: dep.name,
        });
      }
    }

    const containerByRootDir = new Map<string, string>();
    for (const c of containers) {
      containerByRootDir.set(c.pkg.rootDir, c.id);
    }

    for (const pkg of detection.packages) {
      const sourceId = containerByRootDir.get(pkg.rootDir);
      if (!sourceId) continue;
      for (const dep of pkg.dependencies) {
        if (!dep.isInternal || !dep.targetPackageDir) continue;
        const targetId = containerByRootDir.get(dep.targetPackageDir);
        if (!targetId || targetId === sourceId) continue;
        const relKey = `${sourceId}->${targetId}`;
        if (!relationships.some(r => `${r.source}->${r.target}` === relKey)) {
          relationships.push({
            source: sourceId,
            target: targetId,
            label: 'depends on',
            weight: 1,
          });
        }
      }
    }

    for (const c of containers) {
      const hasDb = c.pkg.dependencies.some(d => !d.isInternal && d.kind === 'runtime' && isDatabaseDependency(d.name));
      if (hasDb) {
        for (const dep of c.pkg.dependencies) {
          if (dep.isInternal || dep.kind !== 'runtime') continue;
          if (!isDatabaseDependency(dep.name)) continue;
          const dbId = depNameToId(dep.name);
          const relKey = `${c.id}->${dbId}`;
          if (!relationships.some(r => `${r.source}->${r.target}` === relKey)) {
            relationships.push({
              source: c.id,
              target: dbId,
              label: 'reads/writes',
              weight: 1,
            });
          }
        }
      }
    }

    const stats = this.ctx.getStats();
    return {
      level: 'container',
      title: `${systemName} - Containers`,
      elements,
      relationships,
      metadata: {
        projectRoot: this.projectRoot,
        totalNodes: stats.nodeCount,
        totalEdges: stats.edgeCount,
        generatedAt: Date.now(),
      },
      detection,
    };
  }

  buildComponentView(scope: string, maxNodes: number, detection: DetectionResult): C4Model {
    const elements: C4Element[] = [];
    const relationships: C4Relationship[] = [];

    const scopeDir = path.resolve(this.projectRoot, scope);
    const allFiles = this.ctx.getAllFilePaths();
    const scopedFiles = allFiles.filter(f => {
      const abs = path.resolve(this.projectRoot, f);
      return abs === scopeDir || abs.startsWith(scopeDir + path.sep);
    });

    const componentMap = new Map<string, { files: string[]; publicAPI: string[] }>();
    for (const file of scopedFiles) {
      const rel = path.relative(scopeDir, path.resolve(this.projectRoot, file));
      const parts = rel.split(path.sep);
      const componentDir = parts.length > 1 ? parts[0]! : '.';
      const existing = componentMap.get(componentDir);
      if (existing) {
        existing.files.push(file);
      } else {
        componentMap.set(componentDir, { files: [file], publicAPI: [] });
      }
      const exports = this.ctx.getExportedSymbols(file);
      for (const exp of exports) {
        if (exp.isExported) {
          const data = componentMap.get(componentDir);
          if (data) {
            data.publicAPI.push(exp.name);
          }
        }
      }
    }

    let nodeCount = 0;
    for (const [dir, data] of componentMap) {
      if (nodeCount >= maxNodes) break;
      const id = `component_${dir.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const count = data.files.reduce((sum, f) => sum + this.ctx.getNodesInFile(f).length, 0);
      elements.push({
        id,
        name: dir === '.' ? path.basename(scopeDir) : dir,
        kind: 'component',
        description: `Component in ${scope}`,
        path: path.join(scopeDir, dir),
        nodeCount: count,
        publicAPI: data.publicAPI,
      });
      nodeCount++;
    }

    const dirToElementId = new Map<string, string>();
    for (const e of elements) {
      if (e.path) {
        const dir = path.relative(scopeDir, e.path);
        dirToElementId.set(dir, e.id);
      }
    }

    const seenRels = new Set<string>();
    for (const [dir, data] of componentMap) {
      const sourceId = dirToElementId.get(dir);
      if (!sourceId) continue;
      for (const file of data.files) {
        const deps = this.ctx.getFileDependencies(file);
        for (const depFile of deps) {
          const depAbs = path.resolve(this.projectRoot, depFile);
          const depRel = path.relative(scopeDir, depAbs);
          const depParts = depRel.split(path.sep);
          const depDir = depParts.length > 1 ? depParts[0]! : '.';
          if (depDir === dir) continue;
          const targetId = dirToElementId.get(depDir);
          if (!targetId) continue;
          const relKey = `${sourceId}->${targetId}`;
          if (seenRels.has(relKey)) continue;
          seenRels.add(relKey);
          relationships.push({
            source: sourceId,
            target: targetId,
            label: 'depends on',
            weight: 1,
          });
        }
      }
    }

    const stats = this.ctx.getStats();
    return {
      level: 'component',
      title: `Components in ${scope}`,
      elements,
      relationships,
      metadata: {
        projectRoot: this.projectRoot,
        totalNodes: stats.nodeCount,
        totalEdges: stats.edgeCount,
        generatedAt: Date.now(),
      },
      detection,
    };
  }

  buildCodeView(scope: string, maxNodes: number, detection: DetectionResult): C4Model {
    const elements: C4Element[] = [];
    const relationships: C4Relationship[] = [];

    const scopeDir = path.resolve(this.projectRoot, scope);
    const codeKinds = ['class', 'interface', 'struct', 'enum'];

    const allNodes: Array<{ id: string; name: string; kind: string; filePath: string; qualifiedName: string; isExported?: boolean; signature?: string; startLine?: number }> = [];
    for (const kind of codeKinds) {
      const nodes = this.ctx.getNodesByKind(kind);
      for (const node of nodes) {
        const abs = path.resolve(this.projectRoot, node.filePath);
        if (abs === scopeDir || abs.startsWith(scopeDir + path.sep)) {
          allNodes.push(node);
        }
      }
    }

    const capped = allNodes.slice(0, maxNodes);
    const nodeIds = new Set(capped.map(n => n.id));

    for (const node of capped) {
      const hierarchy = this.ctx.getTypeHierarchy(node.id);

      elements.push({
        id: node.id,
        name: node.name,
        kind: 'code_element',
        description: `${node.kind}: ${node.qualifiedName}`,
        technology: node.signature,
        path: node.filePath,
      });

      for (const edge of hierarchy.edges) {
        if (edge.kind === 'extends' || edge.kind === 'implements') {
          if (nodeIds.has(edge.source) && nodeIds.has(edge.target)) {
            const relKey = `${edge.source}->${edge.target}`;
            if (!relationships.some(r => `${r.source}->${r.target}` === relKey)) {
              relationships.push({
                source: edge.source,
                target: edge.target,
                label: edge.kind,
                weight: 1,
              });
            }
          }
        }
      }
    }

    const stats = this.ctx.getStats();
    return {
      level: 'code',
      title: `Code Elements in ${scope}`,
      elements,
      relationships,
      metadata: {
        projectRoot: this.projectRoot,
        totalNodes: stats.nodeCount,
        totalEdges: stats.edgeCount,
        generatedAt: Date.now(),
      },
      detection,
    };
  }

  buildFlowView(entryPoint: string, depth: number, maxNodes: number): FlowModel {
    const entryNodes = this.ctx.getNodesByKind('function')
      .concat(this.ctx.getNodesByKind('method'))
      .filter(n => n.name === entryPoint || n.qualifiedName.includes(entryPoint));

    if (entryNodes.length === 0) {
      return { entryPoint, steps: [] };
    }

    const startId = entryNodes[0]!.id;
    const bfsResult = this.ctx.traverseBFS(startId, {
      maxDepth: depth,
      edgeKinds: ['calls'],
      direction: 'outgoing',
      limit: maxNodes,
    });

    const steps: FlowStep[] = [];
    for (const [nodeId, node] of bfsResult.nodes) {
      const calls: string[] = [];
      for (const edge of bfsResult.edges) {
        if (edge.source === nodeId && edge.kind === 'calls') {
          const target = bfsResult.nodes.get(edge.target);
          if (target) {
            calls.push(target.name);
          }
        }
      }
      steps.push({
        id: nodeId,
        name: node.name,
        kind: node.kind,
        filePath: node.filePath,
        calls,
      });
    }

    return {
      entryPoint: startId,
      steps,
    };
  }

  buildSequenceView(entryPoint: string, depth: number, maxNodes: number): SequenceModel {
    const entryNodes = this.ctx.getNodesByKind('function')
      .concat(this.ctx.getNodesByKind('method'))
      .filter(n => n.name === entryPoint || n.qualifiedName.includes(entryPoint));

    if (entryNodes.length === 0) {
      return { participants: [], messages: [] };
    }

    const startId = entryNodes[0]!.id;
    const bfsResult = this.ctx.traverseBFS(startId, {
      maxDepth: depth,
      edgeKinds: ['calls'],
      direction: 'outgoing',
      limit: maxNodes,
    });

    const nodeToParticipant = new Map<string, string>();
    const participants: SequenceParticipant[] = [];
    const participantIds = new Set<string>();

    for (const [nodeId, node] of bfsResult.nodes) {
      const dir = path.dirname(node.filePath);
      const participantId = `module_${dir.replace(/[^a-zA-Z0-9]/g, '_')}`;
      nodeToParticipant.set(nodeId, participantId);

      if (!participantIds.has(participantId)) {
        participantIds.add(participantId);
        participants.push({
          id: participantId,
          name: path.basename(dir) || dir,
          kind: 'module',
          path: dir,
        });
      }
    }

    const messages: SequenceMessage[] = [];
    let order = 0;
    for (const edge of bfsResult.edges) {
      if (edge.kind !== 'calls') continue;
      const fromParticipant = nodeToParticipant.get(edge.source);
      const toParticipant = nodeToParticipant.get(edge.target);
      if (!fromParticipant || !toParticipant || fromParticipant === toParticipant) continue;

      const targetNode = bfsResult.nodes.get(edge.target);

      messages.push({
        from: fromParticipant,
        to: toParticipant,
        label: targetNode?.name || 'call',
        order: order++,
      });
    }

    return { participants, messages };
  }

  buildLayeredView(scope: string, _maxNodes: number, _detection: DetectionResult): LayeredModel {
    const scopeDir = path.resolve(this.projectRoot, scope);
    const allFiles = this.ctx.getAllFilePaths();
    const scopedFiles = allFiles.filter(f => {
      const abs = path.resolve(this.projectRoot, f);
      return abs === scopeDir || abs.startsWith(scopeDir + path.sep);
    });

    const layerMap = new Map<string, Map<string, string[]>>();
    for (const file of scopedFiles) {
      const rel = path.relative(scopeDir, path.resolve(this.projectRoot, file));
      const parts = rel.split(path.sep);
      if (parts.length < 2) continue;
      const layerName = parts[0]!;
      const componentName = parts.length > 2 ? parts[1]! : path.basename(file, path.extname(file));
      if (!layerMap.has(layerName)) {
        layerMap.set(layerName, new Map());
      }
      const compMap = layerMap.get(layerName)!;
      const exports = this.ctx.getExportedSymbols(file);
      const names = exports.filter(e => e.isExported).map(e => e.name);
      if (names.length > 0) {
        if (!compMap.has(componentName)) {
          compMap.set(componentName, []);
        }
        const items = compMap.get(componentName)!;
        for (const n of names) {
          if (items.length < 8) items.push(n);
        }
      }
    }

    const dirDeps = new Map<string, Set<string>>();
    for (const file of scopedFiles) {
      const rel = path.relative(scopeDir, path.resolve(this.projectRoot, file));
      const parts = rel.split(path.sep);
      if (parts.length < 2) continue;
      const srcLayer = parts[0]!;
      const deps = this.ctx.getFileDependencies(file);
      for (const dep of deps) {
        const depAbs = path.resolve(this.projectRoot, dep);
        const depRel = path.relative(scopeDir, depAbs);
        const depParts = depRel.split(path.sep);
        if (depParts.length < 2) continue;
        const tgtLayer = depParts[0]!;
        if (tgtLayer === srcLayer) continue;
        if (!dirDeps.has(srcLayer)) {
          dirDeps.set(srcLayer, new Set());
        }
        dirDeps.get(srcLayer)!.add(tgtLayer);
      }
    }

    const LAYER_ORDER_HINTS: Record<string, number> = {
      shell: 0, ui: 0, view: 0, presentation: 0, page: 0, screen: 0, app: 0,
      protocol: 1, schema: 1, api: 1, contract: 1, types: 1, model: 1,
      builder: 2, service: 2, handler: 2, controller: 2, usecase: 2, feature: 2,
      layout: 3, engine: 3, core: 3, domain: 3, logic: 3, process: 3,
      shared: 4, common: 4, util: 4, lib: 4, helper: 4, infra: 4, infrastructure: 4,
      data: 5, repository: 5, store: 5, db: 5, persistence: 5, dal: 5,
    };

    const layers: LayerInfo[] = [];
    const sortedLayerNames = [...layerMap.keys()].sort((a, b) => {
      const orderA = LAYER_ORDER_HINTS[a.toLowerCase()] ?? 99;
      const orderB = LAYER_ORDER_HINTS[b.toLowerCase()] ?? 99;
      return orderA - orderB;
    });

    for (const layerName of sortedLayerNames) {
      const compMap = layerMap.get(layerName)!;
      const elements: LayerElement[] = [];
      for (const [compName, items] of compMap) {
        elements.push({ name: compName, items });
      }
      const techSet = new Set<string>();
      for (const file of scopedFiles) {
        const rel = path.relative(scopeDir, path.resolve(this.projectRoot, file));
        const parts = rel.split(path.sep);
        if (parts[0] === layerName) {
          const ext = path.extname(file);
          if (ext === '.ts' || ext === '.tsx') techSet.add('TypeScript');
          else if (ext === '.js' || ext === '.jsx') techSet.add('JavaScript');
          else if (ext === '.zig') techSet.add('Zig');
          else if (ext === '.rs') techSet.add('Rust');
          else if (ext === '.py') techSet.add('Python');
          else if (ext === '.swift') techSet.add('Swift');
          else if (ext === '.kt') techSet.add('Kotlin');
        }
      }
      layers.push({
        name: layerName,
        technology: techSet.size > 0 ? [...techSet].join(', ') : undefined,
        elements,
      });
    }

    const layerRelationships: LayerRelationship[] = [];
    const seenRels = new Set<string>();
    for (const [srcLayer, tgtLayers] of dirDeps) {
      for (const tgtLayer of tgtLayers) {
        const key = `${srcLayer}->${tgtLayer}`;
        if (seenRels.has(key)) continue;
        seenRels.add(key);
        layerRelationships.push({
          fromLayer: srcLayer,
          toLayer: tgtLayer,
          label: 'depends on',
        });
      }
    }

    const stats = this.ctx.getStats();
    return {
      title: `Layered Architecture - ${path.basename(scopeDir)}`,
      layers,
      layerRelationships,
      metadata: {
        projectRoot: this.projectRoot,
        totalNodes: stats.nodeCount,
        totalEdges: stats.edgeCount,
        generatedAt: Date.now(),
      },
    };
  }

  private inferContainerRole(pkg: PackageManifest, frameworks: FrameworkInfo[]): ContainerRole {
    for (const fw of frameworks) {
      for (const dep of pkg.dependencies) {
        if (dep.name.toLowerCase().includes(fw.name.toLowerCase())) {
          return fw.role;
        }
      }
    }

    for (const ep of pkg.entryPoints) {
      const lower = ep.toLowerCase();
      if (lower.includes('server') || lower.includes('app') || lower.includes('main')) {
        return 'api_server';
      }
      if (lower.includes('cli') || lower.includes('bin')) {
        return 'cli_tool';
      }
    }

    return 'library';
  }

  private roleLabel(role: ContainerRole): string {
    const labels: Record<ContainerRole, string> = {
      web_frontend: 'Web Frontend',
      api_server: 'API Server',
      background_worker: 'Background Worker',
      database: 'Database',
      message_queue: 'Message Queue',
      cli_tool: 'CLI Tool',
      library: 'Library',
      mobile_app: 'Mobile App',
    };
    return labels[role] || role;
  }

  private roleDescription(role: ContainerRole): string {
    const descs: Record<ContainerRole, string> = {
      web_frontend: 'Provides the user interface',
      api_server: 'Serves API requests',
      background_worker: 'Processes background jobs',
      database: 'Stores data',
      message_queue: 'Routes messages between services',
      cli_tool: 'Command-line interface',
      library: 'Shared library',
      mobile_app: 'Mobile application',
    };
    return descs[role] || role;
  }

  private countNodesInDir(dir: string): number {
    const allFiles = this.ctx.getAllFilePaths();
    let count = 0;
    for (const file of allFiles) {
      const abs = path.resolve(this.projectRoot, file);
      if (abs === dir || abs.startsWith(dir + path.sep)) {
        count += this.ctx.getNodesInFile(file).length;
      }
    }
    return count;
  }
}
