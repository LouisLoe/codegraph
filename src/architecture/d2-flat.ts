import type {
  ArchitectureModel,
  ExternalNode,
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
        `${compId}: ${this.d2Label(`${comp.label} (${comp.nodeCount})`)}`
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
      const label = edge.label || edge.kind;
      lines.push(`${srcId} -> ${tgtId}: ${this.d2Label(label)}`);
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
