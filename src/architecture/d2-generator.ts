import * as path from 'path';
import type { AggregationContext } from './aggregator';
import type { DetectionResult } from './types';

export interface D2GenerateOptions {
  scope?: string;
  entryPoint?: string;
  depth?: number;
  maxNodes?: number;
}

const LAYER_ORDER_HINTS: Record<string, number> = {
  shell: 0, ui: 0, view: 0, presentation: 0, page: 0, screen: 0, app: 0, cli: 0, bin: 0,
  protocol: 1, schema: 1, api: 1, contract: 1, types: 1, model: 1,
  builder: 2, service: 2, handler: 2, controller: 2, usecase: 2, feature: 2,
  layout: 3, engine: 3, core: 3, domain: 3, logic: 3, process: 3,
  shared: 4, common: 4, util: 4, lib: 4, helper: 4, infra: 4, infrastructure: 4,
  data: 5, repository: 5, store: 5, db: 5, persistence: 5, dal: 5,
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

function isDatabaseDep(name: string): boolean {
  const lower = name.toLowerCase();
  for (const pattern of DB_PACKAGE_NAMES) {
    if (lower === pattern || lower.startsWith(pattern + '-') || lower.startsWith(pattern + '/')) {
      return true;
    }
  }
  return false;
}

function d2Id(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+/, '').replace(/_+/g, '_');
}

function d2Label(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\$/g, '\\$')}"`;
}

function makeUniqueNodeId(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let i = 2;
  while (used.has(`${base}_${i}`)) i++;
  const id = `${base}_${i}`;
  used.add(id);
  return id;
}

function sortDirectoriesByLayer(dirs: string[]): string[] {
  return dirs.sort((a, b) => {
    const orderA = LAYER_ORDER_HINTS[a.toLowerCase()] ?? 99;
    const orderB = LAYER_ORDER_HINTS[b.toLowerCase()] ?? 99;
    return orderA - orderB;
  });
}

function getTopLevelDirs(ctx: AggregationContext, projectRoot: string, scopeDir: string): string[] {
  const allFiles = ctx.getAllFilePaths();
  const dirs = new Set<string>();
  for (const file of allFiles) {
    const abs = path.resolve(projectRoot, file);
    if (abs === scopeDir || abs.startsWith(scopeDir + path.sep)) {
      const rel = path.relative(scopeDir, abs);
      const parts = rel.split(path.sep);
      if (parts.length >= 2 && parts[0] !== '.') {
        dirs.add(parts[0]!);
      }
    }
  }
  return sortDirectoriesByLayer([...dirs]);
}

export function generateArchitectureD2(
  projectRoot: string,
  ctx: AggregationContext,
  detection: DetectionResult,
  options: D2GenerateOptions = {}
): string {
  const scope = options.scope ?? '.';
  const maxNodes = options.maxNodes ?? 12;
  const scopeDir = path.resolve(projectRoot, scope);

  const lines: string[] = [];
  lines.push('direction: down');
  lines.push('');

  const firstPkg = detection.packages[0];
  const systemName = firstPkg?.name || path.basename(projectRoot);

  const isProjectRoot = scope === '.' || scope === projectRoot;
  const topDirs = getTopLevelDirs(ctx, projectRoot, scopeDir);
  const moduleDirs = topDirs.filter(d => !d.startsWith('.') && d !== 'node_modules' && d !== 'dist' && d !== '__tests__' && d !== 'scripts');

  if (isProjectRoot || moduleDirs.length >= 3) {
    return generateDirectoryLevelD2(projectRoot, ctx, detection, scopeDir, systemName, isProjectRoot, moduleDirs, maxNodes);
  }

  return generateComponentDetailD2(projectRoot, ctx, scopeDir, maxNodes);
}

function generateDirectoryLevelD2(
  projectRoot: string,
  ctx: AggregationContext,
  detection: DetectionResult,
  scopeDir: string,
  systemName: string,
  isProjectRoot: boolean,
  moduleDirs: string[],
  maxNodes: number
): string {
  const lines: string[] = [];
  lines.push('direction: down');
  lines.push('');

  const limitedDirs = moduleDirs.slice(0, maxNodes);

  for (const dir of limitedDirs) {
    const dirId = d2Id(dir);
    const dirPath = path.join(scopeDir, dir);
    const nodeCount = countNodesInDir(ctx, projectRoot, dirPath);

    const codeKinds = ['class', 'interface', 'struct', 'enum'];
    let hasDb = false;
    for (const kind of codeKinds) {
      const nodes = ctx.getNodesByKind(kind);
      for (const n of nodes) {
        const abs = path.resolve(projectRoot, n.filePath);
        if (abs.startsWith(dirPath + path.sep)) {
          if (n.name.toLowerCase().includes('database') || n.name.toLowerCase().includes('repository') || n.name.toLowerCase().includes('store')) {
            hasDb = true;
          }
        }
      }
    }

    if (hasDb) {
      lines.push(`${dirId}: ${d2Label(`${dir} (${nodeCount} nodes)`)} {`);
      lines.push('  shape: cylinder');
      lines.push('}');
    } else {
      lines.push(`${dirId}: ${d2Label(dir)}`);
    }
  }
  lines.push('');

  if (isProjectRoot) {
    const externalDeps = extractExternalDeps(detection);
    for (const ext of externalDeps) {
      const extId = d2Id(`ext_${ext.name}`);
      if (ext.isDb) {
        lines.push(`${extId}: {`);
        lines.push('  shape: cylinder');
        lines.push(`  label: ${d2Label(ext.name)}`);
        lines.push('}');
      } else {
        lines.push(`${extId}: ${d2Label(ext.name)}`);
        lines.push(`${extId}.style.stroke-dash: 3`);
      }
    }
    if (externalDeps.length > 0) lines.push('');

    const systemId = d2Id(systemName);
    for (const ext of externalDeps) {
      const extId = d2Id(`ext_${ext.name}`);
      const dirUsingIt = findDirUsingDep(ctx, projectRoot, scopeDir, ext.name, limitedDirs);
      const sourceId = dirUsingIt ? d2Id(dirUsingIt) : systemId;
      lines.push(`${sourceId} -> ${extId}: uses`);
    }

    if (detection.frameworks.some(f => f.role === 'api_server')) {
      lines.push('api_user: {');
      lines.push('  shape: person');
      lines.push('  label: "API User"');
      lines.push('}');
      lines.push(`${systemId} -> api_user: uses`);
      lines.push('');
    }
  }

  const scopedFiles = ctx.getAllFilePaths().filter(f => {
    const abs = path.resolve(projectRoot, f);
    return abs === scopeDir || abs.startsWith(scopeDir + path.sep);
  });
  const dirDeps = computeDirectoryDependencies(ctx, projectRoot, scopedFiles, scopeDir);
  const seen = new Set<string>();
  for (const dep of dirDeps) {
    const srcDir = dep.source.split(path.sep)[0] || dep.source;
    const tgtDir = dep.target.split(path.sep)[0] || dep.target;
    if (srcDir === tgtDir) continue;
    const srcId = d2Id(srcDir);
    const tgtId = d2Id(tgtDir);
    const key = `${srcId}->${tgtId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(`${srcId} -> ${tgtId}: ${d2Label(dep.label)}`);
  }

  return lines.join('\n');
}

function generateComponentDetailD2(
  projectRoot: string,
  ctx: AggregationContext,
  scopeDir: string,
  maxNodes: number
): string {
  const lines: string[] = [];
  lines.push('direction: down');
  lines.push('');

  const usedIds = new Set<string>();
  const nodeEntries: Array<{
    d2Id: string;
    name: string;
    kind: string;
    filePath: string;
    qualifiedName: string;
    isExported?: boolean;
    originalId?: string;
  }> = [];

  const classKinds = ['class', 'interface', 'struct', 'enum'];
  for (const kind of classKinds) {
    for (const n of ctx.getNodesByKind(kind)) {
      const abs = path.resolve(projectRoot, n.filePath);
      if (!abs.startsWith(scopeDir + path.sep)) continue;
      const children = ctx.getChildren(n.id);
      const hasMethods = children.some(c => c.kind === 'method');
      if (kind === 'interface' && !hasMethods) continue;
      if (nodeEntries.length >= maxNodes) break;
      const id = makeUniqueNodeId(d2Id(n.name), usedIds);
      nodeEntries.push({
        d2Id: id, name: n.name, kind: n.kind,
        filePath: n.filePath, qualifiedName: n.qualifiedName,
        isExported: n.isExported, originalId: n.id,
      });
    }
  }

  if (nodeEntries.length === 0) {
    const exportedFunctions = ctx.getNodesByKind('function').filter(n => {
      const abs = path.resolve(projectRoot, n.filePath);
      return abs.startsWith(scopeDir + path.sep) && n.isExported;
    }).slice(0, maxNodes);
    for (const n of exportedFunctions) {
      const id = makeUniqueNodeId(d2Id(n.name), usedIds);
      nodeEntries.push({
        d2Id: id, name: n.name, kind: 'function',
        filePath: n.filePath, qualifiedName: n.qualifiedName,
        isExported: true, originalId: n.id,
      });
    }
  }

  for (const n of nodeEntries) {
    const fileBase = path.basename(n.filePath);
    const kindTag = n.kind === 'interface' ? 'I: ' : n.kind === 'enum' ? 'E: ' : '';
    const exportMark = n.isExported ? ' +' : '';
    lines.push(`${n.d2Id}: ${d2Label(`${kindTag}${n.name}${exportMark} (${fileBase})`)}`);
    if (n.kind === 'function') {
      lines.push(`${n.d2Id}.shape: hexagon`);
    }
  }
  lines.push('');

  const qnToD2Id = new Map<string, string>();
  for (const n of nodeEntries) qnToD2Id.set(n.qualifiedName, n.d2Id);

  const seenEdges = new Set<string>();
  for (const n of nodeEntries) {
    if (!n.originalId) continue;

    const startIds: string[] = [];
    if (n.kind === 'function') {
      startIds.push(n.originalId);
    } else {
      const children = ctx.getChildren(n.originalId);
      for (const c of children) {
        if (c.kind === 'method') startIds.push(c.id);
      }
    }
    if (startIds.length === 0) continue;

    for (const startId of startIds) {
      const bfsResult = ctx.traverseBFS(startId, { maxDepth: 1, limit: 30 });
      for (const edge of bfsResult.edges) {
        if (edge.kind !== 'calls' && !['extends', 'implements'].includes(edge.kind)) continue;
        const srcNode = bfsResult.nodes.get(edge.source);
        const tgtNode = bfsResult.nodes.get(edge.target);
        if (!srcNode || !tgtNode) continue;

        const srcClass = findParentClassQn(srcNode.qualifiedName, qnToD2Id);
        const tgtClass = findParentClassQn(tgtNode.qualifiedName, qnToD2Id);
        if (!srcClass || !tgtClass || srcClass === tgtClass) continue;

        const edgeKey = `${srcClass}->${tgtClass}`;
        if (seenEdges.has(edgeKey)) continue;
        seenEdges.add(edgeKey);

        const isStructural = ['extends', 'implements'].includes(edge.kind);
        lines.push(`${srcClass} -> ${tgtClass}: ${isStructural ? edge.kind : 'uses'}`);
      }
    }
  }

  return lines.join('\n');
}

function findParentClassQn(
  qualifiedName: string,
  qnToD2Id: Map<string, string>
): string | null {
  const parts = qualifiedName.split('::');
  for (let i = parts.length - 1; i >= 1; i--) {
    const parentQn = parts.slice(0, i).join('::');
    if (qnToD2Id.has(parentQn)) return qnToD2Id.get(parentQn)!;
  }
  return qnToD2Id.get(qualifiedName) || null;
}

function countNodesInDir(ctx: AggregationContext, projectRoot: string, dir: string): number {
  const allFiles = ctx.getAllFilePaths();
  let count = 0;
  for (const file of allFiles) {
    const abs = path.resolve(projectRoot, file);
    if (abs === dir || abs.startsWith(dir + path.sep)) {
      count += ctx.getNodesInFile(file).length;
    }
  }
  return count;
}

function extractExternalDeps(detection: DetectionResult): Array<{ name: string; isDb: boolean }> {
  const deps: Array<{ name: string; isDb: boolean }> = [];
  for (const pkg of detection.packages) {
    for (const dep of pkg.dependencies) {
      if (dep.isInternal || dep.kind !== 'runtime') continue;
      const isDb = isDatabaseDep(dep.name);
      if (!deps.some(e => e.name === dep.name)) {
        deps.push({ name: dep.name, isDb });
      }
    }
  }
  return deps;
}

function findDirUsingDep(
  ctx: AggregationContext,
  projectRoot: string,
  scopeDir: string,
  depName: string,
  dirs: string[]
): string | null {
  for (const dir of dirs) {
    const dirPath = path.join(scopeDir, dir);
    const allFiles = ctx.getAllFilePaths();
    for (const file of allFiles) {
      const abs = path.resolve(projectRoot, file);
      if (!abs.startsWith(dirPath + path.sep)) continue;
      const fileDeps = ctx.getFileDependencies(file);
      for (const dep of fileDeps) {
        if (dep.includes(depName) || dep.includes(depName.replace('/', path.sep))) {
          return dir;
        }
      }
    }
  }
  return null;
}

interface DirDep {
  source: string;
  target: string;
  label: string;
}

function computeDirectoryDependencies(
  ctx: AggregationContext,
  projectRoot: string,
  files: string[],
  scopeDir: string
): DirDep[] {
  const deps: DirDep[] = [];
  const seen = new Set<string>();

  for (const file of files) {
    const abs = path.resolve(projectRoot, file);
    const rel = path.relative(scopeDir, abs);
    const parts = rel.split(path.sep);
    if (parts.length < 2) continue;
    const srcDir = parts[0]!;

    const fileDeps = ctx.getFileDependencies(file);
    for (const depFile of fileDeps) {
      const depAbs = path.resolve(projectRoot, depFile);
      const depRel = path.relative(scopeDir, depAbs);
      if (depRel.startsWith('..')) continue;
      const depParts = depRel.split(path.sep);
      if (depParts.length < 2) continue;
      const tgtDir = depParts[0]!;

      if (srcDir === tgtDir) continue;
      const key = `${srcDir}->${tgtDir}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deps.push({ source: srcDir, target: tgtDir, label: 'depends on' });
    }
  }

  return deps;
}

export function generateFlowD2(
  _projectRoot: string,
  ctx: AggregationContext,
  options: D2GenerateOptions = {}
): string {
  const entryPoint = options.entryPoint ?? '';
  const depth = options.depth ?? 5;
  const maxNodes = options.maxNodes ?? 20;

  const entryNodes = ctx.getNodesByKind('function')
    .concat(ctx.getNodesByKind('method'))
    .filter(n => n.name === entryPoint || n.qualifiedName.includes(entryPoint));

  if (entryNodes.length === 0) {
    return `# No entry point found: ${entryPoint}`;
  }

  const startId = entryNodes[0]!.id;
  const bfsResult = ctx.traverseBFS(startId, {
    maxDepth: depth,
    edgeKinds: ['calls'],
    direction: 'outgoing',
    limit: maxNodes,
  });

  const lines: string[] = [];
  lines.push('direction: down');
  lines.push('');

  const allNodes: Array<{ id: string; name: string; kind: string; filePath: string; dist: number }> = [];
  const usedIds = new Set<string>();

  const entryNode = bfsResult.nodes.get(startId);
  if (entryNode) {
    const nodeId = makeUniqueNodeId(d2Id(entryNode.name), usedIds);
    allNodes.push({ id: nodeId, name: entryNode.name, kind: entryNode.kind, filePath: entryNode.filePath, dist: 0 });
  }

  const perLayerCount = new Map<number, number>();
  perLayerCount.set(0, 1);

  const nodeOriginalId = new Map<string, string>();

  for (const edge of bfsResult.edges) {
    if (edge.kind !== 'calls') continue;
    if (allNodes.some(n => nodeOriginalId.get(n.id) === edge.target || n.id === edge.target)) continue;
    const targetNode = bfsResult.nodes.get(edge.target);
    if (!targetNode) continue;
    const srcDist = getNodeDistance(bfsResult, startId, edge.source);
    const targetDist = srcDist + 1;
    const layerCount = perLayerCount.get(targetDist) ?? 0;
    if (layerCount >= 4) continue;
    perLayerCount.set(targetDist, layerCount + 1);
    const nodeId = makeUniqueNodeId(d2Id(targetNode.name), usedIds);
    nodeOriginalId.set(nodeId, edge.target);
    allNodes.push({
      id: nodeId,
      name: targetNode.name,
      kind: targetNode.kind,
      filePath: targetNode.filePath,
      dist: targetDist,
    });
  }

  const idMap = new Map<string, string>();
  for (const n of allNodes) {
    const origId = nodeOriginalId.get(n.id) || startId;
    idMap.set(origId, n.id);
    if (origId === startId && n.id !== startId) {
      idMap.set(startId, n.id);
    }
  }

  for (const node of allNodes) {
    const fileBase = path.basename(node.filePath);
    const label = node.dist === 0
      ? `★ ${node.name} (${fileBase})`
      : `${node.name} (${fileBase})`;
    lines.push(`${node.id}: ${d2Label(label)}`);
    if (node.dist === 0) {
      lines.push(`${node.id}.style.fill: "#FF6B35"`);
      lines.push(`${node.id}.style.font-color: "#fff"`);
    }
  }
  lines.push('');

  const seenEdges = new Set<string>();
  for (const edge of bfsResult.edges) {
    if (edge.kind !== 'calls') continue;
    const srcId = idMap.get(edge.source);
    const tgtId = idMap.get(edge.target);
    if (!srcId || !tgtId) continue;
    const edgeKey = `${srcId}->${tgtId}`;
    if (seenEdges.has(edgeKey)) continue;
    seenEdges.add(edgeKey);
    lines.push(`${srcId} -> ${tgtId}: calls`);
  }

  return lines.join('\n');
}

function getNodeDistance(
  bfsResult: { nodes: Map<string, any>; edges: Array<{ source: string; target: string; kind: string }>; roots: string[] },
  startId: string,
  nodeId: string
): number {
  if (nodeId === startId) return 0;
  let dist = 0;
  let current = nodeId;
  const visited = new Set<string>();
  while (current && !visited.has(current)) {
    visited.add(current);
    for (const edge of bfsResult.edges) {
      if (edge.target === current && edge.kind === 'calls') {
        current = edge.source;
        dist++;
        if (current === startId) return dist;
        break;
      }
    }
  }
  return dist;
}

export function generateSequenceD2(
  _projectRoot: string,
  ctx: AggregationContext,
  options: D2GenerateOptions = {}
): string {
  const entryPoint = options.entryPoint ?? '';
  const depth = options.depth ?? 5;
  const maxNodes = options.maxNodes ?? 50;

  const entryNodes = ctx.getNodesByKind('function')
    .concat(ctx.getNodesByKind('method'))
    .filter(n => n.name === entryPoint || n.qualifiedName.includes(entryPoint));

  if (entryNodes.length === 0) {
    return `# No entry point found: ${entryPoint}`;
  }

  const startId = entryNodes[0]!.id;
  const bfsResult = ctx.traverseBFS(startId, {
    maxDepth: depth,
    edgeKinds: ['calls'],
    direction: 'outgoing',
    limit: maxNodes,
  });

  const lines: string[] = [];
  lines.push('shape: sequence_diagram');
  lines.push('');

  const nodeToParticipant = new Map<string, string>();

  for (const [nodeId, node] of bfsResult.nodes) {
    const qParts = (node.qualifiedName || '').split('::');
    let participantName: string;
    if (qParts.length >= 2) {
      participantName = qParts[qParts.length - 2]!;
    } else {
      participantName = path.basename(path.dirname(node.filePath));
    }
    const participantId = d2Id(participantName);
    nodeToParticipant.set(nodeId, participantId);
  }

  let order = 0;
  const seenEdges = new Set<string>();
  for (const edge of bfsResult.edges) {
    if (edge.kind !== 'calls') continue;
    const fromP = nodeToParticipant.get(edge.source);
    const toP = nodeToParticipant.get(edge.target);
    if (!fromP || !toP) continue;

    const targetNode = bfsResult.nodes.get(edge.target);
    const label = targetNode?.name || 'call';
    const edgeKey = `${fromP}->${toP}:${label}:${order}`;
    if (seenEdges.has(edgeKey)) continue;
    seenEdges.add(edgeKey);

    lines.push(`${fromP} -> ${toP}: ${d2Label(label)}`);
    order++;
  }

  return lines.join('\n');
}
