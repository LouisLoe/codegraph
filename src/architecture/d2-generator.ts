import * as path from 'path';
import type { ArchitectureModel } from './model';
import { NestedD2Renderer } from './d2-nested';
import { FlatD2Renderer } from './d2-flat';
import type { ArchitectureContext } from './context';

export interface D2GenerateOptions {
  scope?: string;
  entryPoint?: string;
  depth?: number;
  maxNodes?: number;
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

// ============================================================================
// Architecture D2 Generation (Model-based)
// ============================================================================

/**
 * Generate D2 DSL from an ArchitectureModel.
 *
 * - ascii: uses flat renderer (no nested containers, suitable for terminal)
 * - d2/svg/png/json: uses nested renderer (hierarchical containers)
 */
export function generateArchitectureD2(
  model: ArchitectureModel,
  options: { format: 'd2' | 'ascii' | 'svg' | 'png' | 'json' }
): string {
  const format = options.format ?? 'd2';

  if (format === 'ascii') {
    const renderer = new FlatD2Renderer();
    return renderer.render(model, 12);
  }

  const renderer = new NestedD2Renderer();
  return renderer.render(model);
}

// ============================================================================
// Flow D2 Generation (Preserved)
// ============================================================================

export function generateFlowD2(
  _projectRoot: string,
  ctx: ArchitectureContext,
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
  const bfsResult = ctx.traverseBFS([startId], {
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

// ============================================================================
// Sequence D2 Generation (Preserved)
// ============================================================================

export function generateSequenceD2(
  _projectRoot: string,
  ctx: ArchitectureContext,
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
  const bfsResult = ctx.traverseBFS([startId], {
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

// ============================================================================
// Renderer Exports
// ============================================================================

export { NestedD2Renderer } from './d2-nested';
export { FlatD2Renderer } from './d2-flat';
