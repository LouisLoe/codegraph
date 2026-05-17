/**
 * Symbol resolution logic shared between CLI and MCP.
 * Extracts fuzzy and exact symbol matching from the MCP tools layer.
 */

import CodeGraph from '../index';
import type { Node } from '../types';

export function matchesSymbol(node: Node, symbol: string): boolean {
  if (node.id === symbol) return true;
  if (node.name === symbol) return true;
  if (node.qualifiedName === symbol) return true;
  if (node.kind === 'file' && node.name.replace(/\.[^.]+$/, '') === symbol) return true;
  if (symbol.includes('::')) {
    const [filePart, symbolPart] = splitFileQualifiedSymbol(symbol);
    if (filePart && symbolPart) {
      const fileMatches = node.filePath === filePart || node.filePath.endsWith(`/${filePart}`);
      const symbolMatches = node.name === symbolPart || node.qualifiedName === symbolPart || node.qualifiedName.endsWith(`::${symbolPart}`);
      if (fileMatches && symbolMatches) return true;
    }
  }
  if (symbol.includes('.') && !symbol.includes('/')) {
    const parts = symbol.split('.');
    const qualifiedSuffix = parts.join('::');
    if (node.qualifiedName === qualifiedSuffix || node.qualifiedName.endsWith(`::${qualifiedSuffix}`)) return true;
  }
  return false;
}

function searchTermForSymbol(symbol: string): string {
  const [, symbolPart] = splitFileQualifiedSymbol(symbol);
  if (symbolPart) return symbolPart.split('.').pop() ?? symbolPart;
  if (symbol.includes('.') && !symbol.includes('/')) return symbol.split('.').pop() ?? symbol;
  return symbol;
}

function splitFileQualifiedSymbol(symbol: string): [string | undefined, string | undefined] {
  const idx = symbol.lastIndexOf('::');
  if (idx <= 0) return [undefined, undefined];
  return [symbol.slice(0, idx), symbol.slice(idx + 2)];
}

export function findSymbol(cg: CodeGraph, symbol: string): { node: Node; note: string } | null {
  const limit = symbol.includes('.') || symbol.includes('::') ? 50 : 10;
  const results = cg.searchNodes(searchTermForSymbol(symbol), { limit });
  if (results.length === 0 || !results[0]) {
    return null;
  }
  const exactMatches = results.filter(r => matchesSymbol(r.node, symbol));
  if (exactMatches.length === 1) {
    return { node: exactMatches[0]!.node, note: '' };
  }
  if (exactMatches.length > 1) {
    const picked = exactMatches[0]!.node;
    const others = exactMatches.slice(1).map(r =>
      `${r.node.name} (${r.node.kind}) at ${r.node.filePath}:${r.node.startLine}`
    );
    const note = `\n\n> **Note:** ${exactMatches.length} symbols named "${symbol}". Showing results for \`${picked.filePath}:${picked.startLine}\`. Others: ${others.join(', ')}`;
    return { node: picked, note };
  }
  return { node: results[0]!.node, note: '' };
}

export function findAllSymbols(cg: CodeGraph, symbol: string): { nodes: Node[]; note: string } {
  const results = cg.searchNodes(searchTermForSymbol(symbol), { limit: 50 });
  if (results.length === 0) {
    return { nodes: [], note: '' };
  }
  const exactMatches = results.filter(r => matchesSymbol(r.node, symbol));
  if (exactMatches.length <= 1) {
    const node = exactMatches[0]?.node ?? results[0]!.node;
    return { nodes: [node], note: '' };
  }
  const locations = exactMatches.map(r =>
    `${r.node.kind} at ${r.node.filePath}:${r.node.startLine}`
  );
  const note = `\n\n> **Note:** Aggregated results across ${exactMatches.length} symbols named "${symbol}": ${locations.join(', ')}`;
  return { nodes: exactMatches.map(r => r.node), note };
}
