/**
 * Explore Codebase
 *
 * Extracts the explore logic from MCP tools so it can be shared between CLI and MCP.
 * Produces a rich markdown report of relevant source code for a given query.
 */

import CodeGraph from '../index';
import type { Node } from '../types';
import { validatePathWithinRoot, clamp } from '../utils';
import { existsSync, readFileSync } from 'fs';
import { getExploreBudget } from '../mcp/tools';

export interface ExploreOptions {
  maxFiles?: number;
  maxOutputChars?: number;
}

export async function exploreCodebase(cg: CodeGraph, query: string, options?: ExploreOptions): Promise<string> {
  const maxFiles = clamp(options?.maxFiles ?? 50, 1, 50);
  const maxOutputChars = options?.maxOutputChars ?? 50000;
  const projectRoot = cg.getProjectRoot();

  const subgraph = await cg.findRelevantContext(query, {
    searchLimit: 8,
    traversalDepth: 3,
    maxNodes: 200,
    minScore: 0.2,
  });

  if (subgraph.nodes.size === 0) {
    return `No relevant code found for "${query}"`;
  }

  const fileGroups = new Map<string, { nodes: Node[]; score: number }>();
  const entryNodeIds = new Set(subgraph.roots);

  const connectedToEntry = new Set<string>();
  for (const edge of subgraph.edges) {
    if (entryNodeIds.has(edge.source)) connectedToEntry.add(edge.target);
    if (entryNodeIds.has(edge.target)) connectedToEntry.add(edge.source);
  }

  for (const node of subgraph.nodes.values()) {
    if (node.kind === 'import' || node.kind === 'export') continue;
    const group = fileGroups.get(node.filePath) || { nodes: [], score: 0 };
    group.nodes.push(node);
    if (entryNodeIds.has(node.id)) {
      group.score += 10;
    } else if (connectedToEntry.has(node.id)) {
      group.score += 3;
    } else {
      group.score += 1;
    }
    fileGroups.set(node.filePath, group);
  }

  const relevantFiles = [...fileGroups.entries()].filter(([, group]) => group.score >= 3);

  const queryTerms = query.toLowerCase().split(/\s+/).filter(t => t.length >= 3);

  const sortedFiles = relevantFiles.sort((a, b) => {
    const aPath = a[0].toLowerCase();
    const bPath = b[0].toLowerCase();

    const hasQueryRelevance = (filePath: string, nodes: Node[]) => {
      const fp = filePath.toLowerCase();
      if (queryTerms.some(t => fp.includes(t))) return true;
      return nodes.some(n => queryTerms.some(t => n.name.toLowerCase().includes(t)));
    };

    const aRelevant = hasQueryRelevance(aPath, a[1].nodes);
    const bRelevant = hasQueryRelevance(bPath, b[1].nodes);
    if (aRelevant !== bRelevant) return aRelevant ? -1 : 1;

    const isLowValue = (p: string) =>
      /\/(tests?|__tests?__|spec)\//i.test(p) ||
      /\bicons?\b/i.test(p) ||
      /\bi18n\b/i.test(p);
    const aLow = isLowValue(aPath);
    const bLow = isLowValue(bPath);
    if (aLow !== bLow) return aLow ? 1 : -1;

    if (a[1].score !== b[1].score) return b[1].score - a[1].score;
    return b[1].nodes.length - a[1].nodes.length;
  });

  const lines: string[] = [
    `## Exploration: ${query}`,
    '',
    `Found ${subgraph.nodes.size} symbols across ${fileGroups.size} files.`,
    '',
  ];

  const significantEdges = subgraph.edges.filter(e =>
    e.kind !== 'contains'
  );

  if (significantEdges.length > 0) {
    lines.push('### Relationships');
    lines.push('');

    const byKind = new Map<string, Array<{ source: string; target: string }>>();
    for (const edge of significantEdges) {
      const sourceNode = subgraph.nodes.get(edge.source);
      const targetNode = subgraph.nodes.get(edge.target);
      if (!sourceNode || !targetNode) continue;

      const group = byKind.get(edge.kind) || [];
      group.push({ source: sourceNode.name, target: targetNode.name });
      byKind.set(edge.kind, group);
    }

    for (const [kind, edges] of byKind) {
      const shown = edges.slice(0, 15);
      lines.push(`**${kind}:**`);
      for (const e of shown) {
        lines.push(`- ${e.source} → ${e.target}`);
      }
      if (edges.length > 15) {
        lines.push(`- ... and ${edges.length - 15} more`);
      }
      lines.push('');
    }
  }

  lines.push('### Source Code');
  lines.push('');

  let totalChars = lines.join('\n').length;
  let filesIncluded = 0;

  for (const [filePath, group] of sortedFiles) {
    if (filesIncluded >= maxFiles) break;
    if (totalChars > maxOutputChars * 0.9) break;

    const absPath = validatePathWithinRoot(projectRoot, filePath);
    if (!absPath || !existsSync(absPath)) continue;

    let fileContent: string;
    try {
      fileContent = readFileSync(absPath, 'utf-8');
    } catch {
      continue;
    }

    const fileLines = fileContent.split('\n');
    const lang = group.nodes[0]?.language || '';

    const ranges: Array<{ start: number; end: number; name: string; kind: string }> = group.nodes
      .filter(n => n.startLine > 0 && n.endLine > 0)
      .filter(n => !(n.kind === 'component' && n.startLine === 1 && n.endLine >= fileLines.length - 1))
      .map(n => ({ start: n.startLine, end: n.endLine, name: n.name, kind: n.kind }));

    const edgeLines = new Set<string>();
    for (const node of group.nodes) {
      const outgoing = cg.getOutgoingEdges(node.id);
      for (const edge of outgoing) {
        if (!edge.line || edge.line <= 0 || edge.kind === 'contains') continue;
        const key = `${edge.line}:${edge.target}`;
        if (edgeLines.has(key)) continue;
        edgeLines.add(key);
        const targetNode = subgraph.nodes.get(edge.target);
        const targetName = targetNode?.name ?? edge.kind;
        ranges.push({ start: edge.line, end: edge.line, name: targetName, kind: edge.kind });
      }
    }

    ranges.sort((a, b) => a.start - b.start);

    if (ranges.length === 0) continue;

    const GAP_THRESHOLD = 15;
    const clusters: Array<{ start: number; end: number; symbols: string[] }> = [];
    let current = { start: ranges[0]!.start, end: ranges[0]!.end, symbols: [`${ranges[0]!.name}(${ranges[0]!.kind})`] };

    for (let i = 1; i < ranges.length; i++) {
      const r = ranges[i]!;
      if (r.start <= current.end + GAP_THRESHOLD) {
        current.end = Math.max(current.end, r.end);
        current.symbols.push(`${r.name}(${r.kind})`);
      } else {
        clusters.push(current);
        current = { start: r.start, end: r.end, symbols: [`${r.name}(${r.kind})`] };
      }
    }
    clusters.push(current);

    const contextPadding = 3;
    let fileSection = '';
    const allSymbols: string[] = [];

    for (const cluster of clusters) {
      const startIdx = Math.max(0, cluster.start - 1 - contextPadding);
      const endIdx = Math.min(fileLines.length, cluster.end + contextPadding);
      const section = fileLines.slice(startIdx, endIdx).join('\n');

      if (fileSection.length > 0) {
        fileSection += '\n\n// ... (gap) ...\n\n';
      }
      fileSection += section;
      allSymbols.push(...cluster.symbols);
    }

    if (totalChars + fileSection.length + 200 > maxOutputChars) {
      const budget = maxOutputChars - totalChars - 200;
      if (budget < 500) break;
      const trimmed = fileSection.slice(0, budget) + '\n// ... trimmed ...';

      lines.push(`#### ${filePath} — ${allSymbols.join(', ')}`);
      lines.push('');
      lines.push('```' + lang);
      lines.push(trimmed);
      lines.push('```');
      lines.push('');
      totalChars += trimmed.length + 200;
      filesIncluded++;
      break;
    }

    lines.push(`#### ${filePath} — ${allSymbols.join(', ')}`);
    lines.push('');
    lines.push('```' + lang);
    lines.push(fileSection);
    lines.push('```');
    lines.push('');

    totalChars += fileSection.length + 200;
    filesIncluded++;
  }

  const remainingRelevant = sortedFiles.slice(filesIncluded);
  const peripheralFiles = [...fileGroups.entries()]
    .filter(([, group]) => group.score < 3)
    .sort((a, b) => b[1].score - a[1].score);
  const remainingFiles = [...remainingRelevant, ...peripheralFiles];
  if (remainingFiles.length > 0) {
    lines.push('### Additional relevant files (not shown)');
    lines.push('');
    for (const [filePath, group] of remainingFiles.slice(0, 10)) {
      const symbols = group.nodes.map(n => `${n.name}:${n.startLine}`).join(', ');
      lines.push(`- ${filePath}: ${symbols}`);
    }
    if (remainingFiles.length > 10) {
      lines.push(`- ... and ${remainingFiles.length - 10} more files`);
    }
  }

  lines.push('');
  lines.push('---');
  lines.push(`> **Complete source code is included above for ${filesIncluded} files.** You do NOT need to re-read these files — the relevant sections are already shown in full. Only use Read/Grep for files listed under "Additional relevant files" if you need more detail.`);

  try {
    const stats = cg.getStats();
    const budget = getExploreBudget(stats.fileCount);
    lines.push('');
    lines.push(`> **Explore budget: ${budget} calls max for this project (${stats.fileCount.toLocaleString()} files indexed).** Stop exploring and synthesize your answer once you've used ${budget} calls — do NOT make additional explore calls beyond this budget.`);
  } catch {
    // Stats unavailable — skip budget note
  }

  return lines.join('\n');
}
