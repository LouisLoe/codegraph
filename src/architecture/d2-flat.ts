import type {
  ArchitectureModel,
  ArchitectureComponent,
  ArchitectureFlow,
  ExternalNode,
  ImportantSymbol,
} from './model';

/**
 * Flat D2 renderer - produces non-hierarchical D2 DSL without containers.
 *
 * Suitable for ascii output where nested containers cause duplicate nodes
 * and unreadable layouts.
 */
export class FlatD2Renderer {
  render(model: ArchitectureModel, maxNodes: number = 12): string {
    const lines: string[] = [];
    lines.push('direction: down');
    lines.push('');

    // Limit components to maxNodes
    const components = model.components.slice(0, maxNodes);

    // Render components as flat nodes
    for (const comp of components) {
      const compId = this.d2Id(comp.id);
      lines.push(
        `${compId}: ${this.d2Label(this.componentLabel(comp, model.symbols))}`
      );
    }

    // Render external nodes
    for (const ext of model.externalNodes) {
      this.renderExternalNode(lines, ext);
    }

    if (components.length > 0 || model.externalNodes.length > 0) {
      lines.push('');
    }

    // Render edges only between nodes that were actually rendered
    const validIds = new Set<string>();
    for (const comp of components) {
      validIds.add(this.d2Id(comp.id));
    }
    for (const ext of model.externalNodes) {
      validIds.add(this.d2Id(ext.id));
    }

    const seen = new Set<string>();
    const flowLabels = this.buildFlowLabels(model.flows);
    for (const edge of model.edges) {
      const srcId = this.d2Id(edge.source);
      const tgtId = this.d2Id(edge.target);
      if (!validIds.has(srcId) || !validIds.has(tgtId)) {
        continue;
      }
      const key = `${srcId}->${tgtId}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const flowLabel = flowLabels.get(`${edge.source}->${edge.target}`);
      const label = flowLabel || edge.label || edge.kind;
      this.renderEdge(lines, srcId, tgtId, label, Boolean(flowLabel || edge.highlighted));
    }

    for (const flow of model.flows) {
      for (let i = 0; i < flow.path.length - 1; i++) {
        const srcId = this.d2Id(flow.path[i]!);
        const tgtId = this.d2Id(flow.path[i + 1]!);
        if (!validIds.has(srcId) || !validIds.has(tgtId)) continue;
        const key = `${srcId}->${tgtId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        this.renderEdge(lines, srcId, tgtId, this.flowLabel(flow), true);
      }
    }

    return lines.join('\n');
  }

  private renderExternalNode(lines: string[], ext: ExternalNode): void {
    const extId = this.d2Id(ext.id);
    if (ext.kind === 'database') {
      lines.push(`${extId}: {`);
      lines.push('  shape: cylinder');
      lines.push(`  label: ${this.d2Label(ext.label)}`);
      lines.push('}');
    } else if (ext.kind === 'user') {
      lines.push(`${extId}: {`);
      lines.push('  shape: person');
      lines.push(`  label: ${this.d2Label(ext.label)}`);
      lines.push('}');
    } else {
      lines.push(`${extId}: ${this.d2Label(ext.label)}`);
      lines.push(`${extId}.style.stroke-dash: 3`);
    }
  }

  private renderEdge(lines: string[], srcId: string, tgtId: string, label: string, highlighted: boolean): void {
    if (!highlighted) {
      lines.push(`${srcId} -> ${tgtId}: ${this.d2Label(label)}`);
      return;
    }
    lines.push(`${srcId} -> ${tgtId}: ${this.d2Label(label)} {`);
    lines.push('  style.stroke: "#d97706"');
    lines.push('  style.stroke-width: 3');
    lines.push('}');
  }

  private componentLabel(comp: ArchitectureComponent, symbols: ImportantSymbol[]): string {
    const symbolNames = symbols
      .filter(symbol => symbol.componentId === comp.id)
      .slice(0, 2)
      .map(symbol => this.truncate(symbol.name, 18));
    const group = comp.groupId ? ` [${comp.groupId.replace(/_/g, ' ')}]` : '';
    const suffix = symbolNames.length > 0 ? ` | ${symbolNames.join(', ')}` : '';
    return this.truncate(`${comp.label}${group} (${comp.nodeCount})${suffix}`, 72);
  }

  private truncate(value: string, maxLength: number): string {
    if (value.length <= maxLength) return value;
    return value.slice(0, maxLength - 3) + '...';
  }

  private buildFlowLabels(flows: ArchitectureFlow[]): Map<string, string> {
    const labels = new Map<string, string>();
    for (const flow of flows) {
      for (let i = 0; i < flow.path.length - 1; i++) {
        labels.set(`${flow.path[i]}->${flow.path[i + 1]}`, this.flowLabel(flow));
      }
    }
    return labels;
  }

  private flowLabel(flow: ArchitectureFlow): string {
    return flow.kind.replace(/_/g, ' ');
  }

  private d2Id(raw: string): string {
    return raw
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .replace(/^_+/, '')
      .replace(/_+/g, '_');
  }

  private d2Label(text: string): string {
    return `"${text
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\$/g, '\\$')}"`;
  }
}
