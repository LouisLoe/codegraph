import type {
  C4Model,
  C4Element,
  C4ElementKind,
  FlowModel,
  FlowStep,
  SequenceModel,
  LayeredModel,
} from './types';

const KIND_ICON: Record<C4ElementKind, string> = {
  person: '\u263A',
  external_system: '\u25A3',
  system: '\u2588',
  container: '\u2593',
  component: '\u2592',
  code_element: '\u2591',
};

const KIND_LABEL: Record<C4ElementKind, string> = {
  person: 'Person',
  external_system: 'External',
  system: 'System',
  container: 'Container',
  component: 'Component',
  code_element: 'Code',
};

function isDatastore(el: C4Element): boolean {
  const lower = el.description.toLowerCase();
  return lower.includes('data store') || lower.includes('database');
}

function strLen(s: string): number {
  let len = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if ((cp >= 0x2500 && cp <= 0x257F) || (cp >= 0x2580 && cp <= 0x259F) ||
        (cp >= 0x25A0 && cp <= 0x25FF) || (cp >= 0x2800 && cp <= 0x28FF) ||
        (cp >= 0x2190 && cp <= 0x21FF) || (cp >= 0x2600 && cp <= 0x26FF)) {
      len += 1;
      continue;
    }
    len += 1;
  }
  return len;
}

function padRight(s: string, width: number): string {
  const pad = Math.max(0, width - strLen(s));
  return s + ' '.repeat(pad);
}

function centerPad(s: string, width: number): string {
  const pad = Math.max(0, width - strLen(s));
  const left = Math.floor(pad / 2);
  const right = pad - left;
  return ' '.repeat(left) + s + ' '.repeat(right);
}

function truncate(text: string, maxLen: number): string {
  if (strLen(text) <= maxLen) return text;
  let len = 0;
  let result = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const isBox = (cp >= 0x2500 && cp <= 0x257F) || (cp >= 0x2580 && cp <= 0x259F) ||
                  (cp >= 0x25A0 && cp <= 0x25FF) || (cp >= 0x2800 && cp <= 0x28FF) ||
                  (cp >= 0x2190 && cp <= 0x21FF) || (cp >= 0x2600 && cp <= 0x26FF);
    if (!isBox) len += 1;
    if (len > maxLen - 2) { result += '..'; break; }
    result += ch;
  }
  return result;
}

function box(lines: string[], minW = 16): string[] {
  const w = Math.max(lines.reduce((m, l) => Math.max(m, strLen(l)), 0), minW);
  const result: string[] = [];
  result.push(`\u250C${'\u2500'.repeat(w + 2)}\u2510`);
  for (const line of lines) {
    result.push(`\u2502 ${padRight(line, w + 1)}\u2502`);
  }
  result.push(`\u2514${'\u2500'.repeat(w + 2)}\u2518`);
  return result;
}

function boxWidth(b: string[]): number {
  return b.length > 0 ? strLen(b[0]!) : 0;
}

function doubleBox(lines: string[], minW = 16): string[] {
  const w = Math.max(lines.reduce((m, l) => Math.max(m, strLen(l)), 0), minW);
  const result: string[] = [];
  result.push(`\u2554${'\u2550'.repeat(w + 2)}\u2557`);
  for (const line of lines) {
    result.push(`\u2551 ${padRight(line, w + 1)}\u2551`);
  }
  result.push(`\u255A${'\u2550'.repeat(w + 2)}\u255D`);
  return result;
}

function dashedBox(lines: string[], minW = 16): string[] {
  const w = Math.max(lines.reduce((m, l) => Math.max(m, strLen(l)), 0), minW);
  const result: string[] = [];
  result.push(`\u250C${'\u2504'.repeat(w + 2)}\u2510`);
  for (const line of lines) {
    result.push(`\u2502 ${padRight(line, w + 1)}\u2502`);
  }
  result.push(`\u2514${'\u2504'.repeat(w + 2)}\u2518`);
  return result;
}

function cylinder(name: string, minW = 16): string[] {
  const w = Math.max(strLen(name), minW);
  const result: string[] = [];
  result.push(`  ${'\u2500'.repeat(w + 4)}`);
  result.push(` / ${padRight('', w)} \\`);
  result.push(`|  ${centerPad(name, w)}  |`);
  result.push(` \\ ${padRight('', w)} /`);
  result.push(`  ${'\u2500'.repeat(w + 4)}`);
  return result;
}

function sideBySide(boxes: string[][], gap = 4): string[] {
  if (boxes.length === 0) return [];
  const maxH = Math.max(...boxes.map(b => b.length));
  const widths = boxes.map(b => b.length > 0 ? strLen(b[0]!) : 0);
  const result: string[] = [];
  for (let row = 0; row < maxH; row++) {
    let line = '';
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]!;
      const w = widths[i]!;
      const rowStr = row < b.length ? b[row]! : ' '.repeat(w);
      line += padRight(rowStr, w) + ' '.repeat(gap);
    }
    result.push(line.replace(/ +$/, ''));
  }
  return result;
}

function layeredBox(
  title: string,
  subGroups: Array<{ name: string; items: string[] }>,
  totalWidth: number,
  tech?: string,
  output?: string
): string[] {
  const innerW = totalWidth - 4;
  const lines: string[] = [];

  lines.push(`\u250C${'\u2500'.repeat(innerW + 2)}\u2510`);

  const titleLine = tech ? `${title} (${tech})` : title;
  lines.push(`\u2502 ${padRight(titleLine, innerW + 1)}\u2502`);
  lines.push(`\u251C${'\u2500'.repeat(innerW + 2)}\u2524`);

  if (subGroups.length === 0) {
    lines.push(`\u2502 ${padRight('(empty layer)', innerW + 1)}\u2502`);
  } else {
    const GAP = 2;
    const groupBoxes: string[][] = [];
    for (const g of subGroups) {
      const maxItemLen = Math.max(
        strLen(g.name) + 2,
        ...g.items.slice(0, 5).map(it => strLen(truncate(it, 28))),
        g.items.length > 5 ? strLen(`+${g.items.length - 5} more`) : 0,
      );
      const boxInnerW = Math.max(maxItemLen, 8);
      const b = box(
        [truncate(g.name, boxInnerW)]
          .concat(g.items.slice(0, 5).map(it => truncate(it, boxInnerW)))
          .concat(g.items.length > 5 ? [`+${g.items.length - 5} more`] : []),
        boxInnerW
      );
      groupBoxes.push(b);
    }

    const boxWidths = groupBoxes.map(b => b.length > 0 ? strLen(b[0]!) : 0);
    const totalBoxesW = boxWidths.reduce((s, w) => s + w, 0) + (groupBoxes.length - 1) * GAP;

    if (totalBoxesW <= innerW) {
      const maxH = Math.max(...groupBoxes.map(b => b.length));
      for (let row = 0; row < maxH; row++) {
        let line = '';
        for (let i = 0; i < groupBoxes.length; i++) {
          const gb = groupBoxes[i]!;
          const w = boxWidths[i]!;
          const rowStr = row < gb.length ? gb[row]! : ' '.repeat(w);
          line += padRight(rowStr, w) + ' '.repeat(GAP);
        }
        lines.push(`\u2502 ${padRight(line.slice(0, innerW), innerW + 1)}\u2502`);
      }
    } else {
      const maxPerRow = Math.max(1, Math.floor((innerW + GAP) / (Math.max(...boxWidths) + GAP)));
      const rows: string[][][] = [];
      for (let i = 0; i < groupBoxes.length; i += maxPerRow) {
        rows.push(groupBoxes.slice(i, i + maxPerRow));
      }
      for (const rowBoxes of rows) {
        const rowWidths = rowBoxes.map(b => b.length > 0 ? strLen(b[0]!) : 0);
        const maxH = Math.max(...rowBoxes.map(b => b.length));
        for (let row = 0; row < maxH; row++) {
          let line = '';
          for (let i = 0; i < rowBoxes.length; i++) {
            const gb = rowBoxes[i]!;
            const w = rowWidths[i]!;
            const rowStr = row < gb.length ? gb[row]! : ' '.repeat(w);
            line += padRight(rowStr, w) + ' '.repeat(GAP);
          }
          lines.push(`\u2502 ${padRight(line.slice(0, innerW), innerW + 1)}\u2502`);
        }
      }
    }
  }

  if (output) {
    lines.push(`\u251C${'\u2500'.repeat(innerW + 2)}\u2524`);
    lines.push(`\u2502 \u2192 ${padRight(output, innerW - 2)}\u2502`);
  }

  lines.push(`\u2514${'\u2500'.repeat(innerW + 2)}\u2518`);
  return lines;
}

function verticalConnector(labels: string[], width: number): string[] {
  const lines: string[] = [];
  const centerX = Math.floor(width / 2);

  for (const label of labels) {
    const leftLabel = label.length > 0 ? ` ${label} ` : '';
    const labelEnd = centerX - 1;
    const labelStart = Math.max(0, labelEnd - leftLabel.length);
    const paddedLine = ' '.repeat(width);
    const result = [...paddedLine];
    for (let i = 0; i < leftLabel.length && labelStart + i < centerX; i++) {
      result[labelStart + i] = leftLabel[i]!;
    }
    result[centerX] = '\u2502';
    lines.push(result.join(''));
  }

  if (labels.length === 0) {
    const line = ' '.repeat(width);
    const chars = [...line];
    chars[centerX] = '\u2502';
    lines.push(chars.join(''));
  }

  const arrowLine = ' '.repeat(width);
  const arrowChars = [...arrowLine];
  arrowChars[centerX] = '\u25BC';
  lines.push(arrowChars.join(''));

  return lines;
}

export function renderAscii(model: C4Model | FlowModel | SequenceModel | LayeredModel): string {
  if ('layers' in model) return renderLayeredAscii(model);
  if ('level' in model) return renderC4Ascii(model);
  if ('entryPoint' in model) return renderFlowAscii(model);
  if ('participants' in model) return renderSequenceAscii(model);
  throw new Error('Unknown model type');
}

function renderC4Ascii(model: C4Model): string {
  switch (model.level) {
    case 'context':
      return renderContextAscii(model);
    case 'container':
      return renderContainerAscii(model);
    case 'component':
      return renderComponentAscii(model);
    case 'code':
      return renderCodeAscii(model);
  }
}

function renderContextAscii(model: C4Model): string {
  const lines: string[] = [];
  lines.push(`\u2550\u2550\u2550 ${model.title} \u2550\u2550\u2550`);
  lines.push('');

  const system = model.elements.filter(e => e.kind === 'system');
  const externals = model.elements.filter(e => e.kind === 'external_system');
  const persons = model.elements.filter(e => e.kind === 'person');
  const sysName = system.length > 0 ? system[0]!.name : model.title;

  const sysBox = doubleBox([`\u2588 ${sysName}`], 24);
  for (const l of sysBox) lines.push(centerPad(l, 80));
  lines.push('');

  if (persons.length > 0) {
    for (const p of persons) {
      const rel = model.relationships.find(r => r.source === p.id);
      const label = rel?.label ?? 'uses';
      lines.push(centerPad(`\u263A ${p.name} \u2500\u2500${label}\u2500\u2500\u25B6 ${sysName}`, 80));
    }
    lines.push('');
  }

  if (externals.length > 0) {
    lines.push(centerPad('\u2502', 40));
    lines.push(centerPad('\u25BC', 40));
    lines.push('');

    const extBoxW = 22;
    const maxPerRow = Math.max(1, Math.floor(72 / (extBoxW + 4)));
    const rows: C4Element[][] = [];
    for (let i = 0; i < externals.length; i += maxPerRow) {
      rows.push(externals.slice(i, i + maxPerRow));
    }

    for (const row of rows) {
      const extBoxes: string[][] = [];
      for (const ext of row) {
        const name = truncate(`\u25A3 ${ext.name}`, extBoxW - 2);
        extBoxes.push(dashedBox([centerPad(name, extBoxW - 4)], extBoxW - 4));
      }
      for (const l of sideBySide(extBoxes, 4)) lines.push(`  ${l}`);
      lines.push('');
    }
  }

  if (model.relationships.length > 0) {
    lines.push('  Relationships:');
    for (const rel of model.relationships) {
      const src = model.elements.find(e => e.id === rel.source);
      const tgt = model.elements.find(e => e.id === rel.target);
      const srcName = src?.name ?? rel.source;
      const tgtName = tgt?.name ?? rel.target;
      const w = rel.weight > 1 ? ` (x${rel.weight})` : '';
      lines.push(`  ${srcName} \u2500\u2500${rel.label}\u2500\u2500\u25B6 ${tgtName}${w}`);
    }
    lines.push('');
  }

  lines.push(buildC4Legend(model));
  return lines.join('\n');
}

function renderContainerAscii(model: C4Model): string {
  const lines: string[] = [];
  lines.push(`\u2550\u2550\u2550 ${model.title} \u2550\u2550\u2550`);
  lines.push('');

  const systems = model.elements.filter(e => e.kind === 'system');
  const containers = model.elements.filter(e => e.kind === 'container' && !isDatastore(e));
  const datastores = model.elements.filter(e => e.kind === 'container' && isDatastore(e));
  const externals = model.elements.filter(e => e.kind === 'external_system');
  const sysName = systems.length > 0 ? systems[0]!.name : model.title;

  const innerBoxes: string[][] = [];
  for (const c of containers) {
    const tech = c.technology ? ` [${c.technology}]` : '';
    innerBoxes.push(box([`\u2593 ${c.name}${tech}`], 18));
  }
  for (const ds of datastores) {
    innerBoxes.push(cylinder(ds.name, 14));
  }

  if (innerBoxes.length === 0) {
    innerBoxes.push(box(['(no containers)'], 18));
  }

  const gap = 4;
  const innerWidths = innerBoxes.map(b => b.length > 0 ? strLen(b[0]!) : 0);
  const totalInnerW = innerWidths.reduce((s, w) => s + w, 0) + (innerBoxes.length - 1) * gap;
  const borderW = Math.max(totalInnerW + 4, strLen(sysName) + 4, 30);
  const innerStartX = Math.max(2, Math.floor((borderW - totalInnerW) / 2));

  lines.push(`\u2554${'\u2550'.repeat(borderW - 2)}\u2557`);
  lines.push(`\u2551 ${centerPad(`\u2588 ${sysName}`, borderW - 4)} \u2551`);
  lines.push(`\u2560${'\u2550'.repeat(borderW - 2)}\u2563`);

  const maxH = Math.max(...innerBoxes.map(b => b.length));
  for (let row = 0; row < maxH; row++) {
    let inner = ' '.repeat(innerStartX);
    for (let i = 0; i < innerBoxes.length; i++) {
      const b = innerBoxes[i]!;
      const w = innerWidths[i]!;
      const rowStr = row < b.length ? b[row]! : ' '.repeat(w);
      inner += padRight(rowStr, w) + ' '.repeat(gap);
    }
    inner = inner.slice(0, borderW - 3);
    lines.push(`\u2551 ${padRight(inner, borderW - 4)} \u2551`);
  }

  lines.push(`\u255A${'\u2550'.repeat(borderW - 2)}\u255D`);

  if (externals.length > 0) {
    lines.push('');
    lines.push('  External:');
    const extBoxes = externals.map(ext => dashedBox([`\u25A3 ${ext.name}`]));
    for (const row of sideBySide(extBoxes)) lines.push(`  ${row}`);
  }

  if (model.relationships.length > 0) {
    lines.push('');
    lines.push('  Relationships:');
    for (const rel of model.relationships) {
      const src = model.elements.find(e => e.id === rel.source);
      const tgt = model.elements.find(e => e.id === rel.target);
      const srcName = src?.name ?? rel.source;
      const tgtName = tgt?.name ?? rel.target;
      const w = rel.weight > 1 ? ` (x${rel.weight})` : '';
      lines.push(`  ${srcName} \u2500\u2500${rel.label}\u2500\u2500\u25B6 ${tgtName}${w}`);
    }
  }

  lines.push('');
  lines.push(buildC4Legend(model));
  return lines.join('\n');
}

function renderComponentAscii(model: C4Model): string {
  const lines: string[] = [];
  lines.push(`\u2550\u2550\u2550 ${model.title} \u2550\u2550\u2550`);
  lines.push('');

  const elNameMap = new Map<string, string>();
  for (const el of model.elements) elNameMap.set(el.id, el.name);

  const elBoxes: string[][] = [];
  const elWidths: number[] = [];
  for (const el of model.elements) {
    const content: string[] = [];
    content.push(`\u2592 ${el.name}`);
    if (el.technology) content.push(`  tech: ${truncate(el.technology, 24)}`);
    if (el.publicAPI && el.publicAPI.length > 0) {
      const apis = el.publicAPI.length > 3
        ? el.publicAPI.slice(0, 3).concat([`+${el.publicAPI.length - 3} more`])
        : el.publicAPI;
      for (const api of apis) content.push(`  + ${truncate(api, 24)}`);
    }
    const b = box(content, 18);
    elBoxes.push(b);
    elWidths.push(boxWidth(b));
  }

  const gap = 4;
  const maxPerRow = Math.max(1, Math.floor(72 / (Math.max(...elWidths) + gap)));
  const rows: number[][] = [];
  for (let i = 0; i < model.elements.length; i += maxPerRow) {
    rows.push(Array.from({ length: Math.min(maxPerRow, model.elements.length - i) }, (_, j) => i + j));
  }

  for (const rowIdxs of rows) {
    const rowBoxes = rowIdxs.map(i => elBoxes[i]!);
    for (const l of sideBySide(rowBoxes, gap)) lines.push(`  ${l}`);
    lines.push('');

    if (model.relationships.length > 0) {
      const rowIds = new Set(rowIdxs.map(i => model.elements[i]!.id));
      const rowRels = model.relationships.filter(r => rowIds.has(r.source) && rowIds.has(r.target));
      for (const rel of rowRels) {
        const srcName = elNameMap.get(rel.source) ?? rel.source;
        const tgtName = elNameMap.get(rel.target) ?? rel.target;
        lines.push(`  ${srcName} \u2500\u2500${rel.label}\u2500\u2500\u25B6 ${tgtName}`);
      }
    }
  }

  if (model.relationships.length > 0) {
    const shownRels = new Set<string>();
    for (const rel of model.relationships) {
      const key = `${rel.source}->${rel.target}`;
      if (shownRels.has(key)) continue;
      shownRels.add(key);
      const srcName = elNameMap.get(rel.source) ?? rel.source;
      const tgtName = elNameMap.get(rel.target) ?? rel.target;
      const w = rel.weight > 1 ? ` (x${rel.weight})` : '';
      lines.push(`  ${srcName} \u2500\u2500${rel.label}\u2500\u2500\u25B6 ${tgtName}${w}`);
    }
    lines.push('');
  }

  lines.push(buildC4Legend(model));
  return lines.join('\n');
}

function renderCodeAscii(model: C4Model): string {
  const lines: string[] = [];
  lines.push(`\u2550\u2550\u2550 ${model.title} \u2550\u2550\u2550`);
  lines.push('');

  const nameMap = new Map<string, string>();
  for (const el of model.elements) nameMap.set(el.id, el.name);

  const elBoxes: string[][] = [];
  for (const el of model.elements) {
    const content: string[] = [];
    content.push(`${el.kind}: ${el.name}`);
    if (el.publicAPI && el.publicAPI.length > 0) {
      const apis = el.publicAPI.length > 4
        ? el.publicAPI.slice(0, 4).concat([`+${el.publicAPI.length - 4} more`])
        : el.publicAPI;
      for (const m of apis) content.push(`  + ${truncate(m, 28)}`);
    }
    elBoxes.push(box(content, 18));
  }

  const gap = 4;
  const maxPerRow = Math.max(1, Math.floor(72 / (28 + gap)));
  for (let i = 0; i < model.elements.length; i += maxPerRow) {
    const rowBoxes = elBoxes.slice(i, i + maxPerRow);
    for (const l of sideBySide(rowBoxes, gap)) lines.push(`  ${l}`);
    lines.push('');
  }

  if (model.relationships.length > 0) {
    lines.push('  Relationships:');
    for (const rel of model.relationships) {
      const srcName = nameMap.get(rel.source) ?? rel.source;
      const tgtName = nameMap.get(rel.target) ?? rel.target;
      const arrow = rel.label.toLowerCase() === 'extends'
        ? '\u2500\u2500\u2500extends\u2500\u2500\u25B2'
        : rel.label.toLowerCase() === 'implements'
          ? '- - implements - -\u25B2'
          : `\u2500\u2500${rel.label}\u2500\u2500\u25B6`;
      lines.push(`  ${srcName} ${arrow} ${tgtName}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function renderFlowAscii(model: FlowModel): string {
  const lines: string[] = [];
  lines.push('\u2550\u2550\u2550 Call Flow \u2550\u2550\u2550');
  lines.push('');

  if (model.steps.length === 0) {
    lines.push('  (no call flow found)');
    return lines.join('\n');
  }

  const stepMap = new Map<string, FlowStep>();
  const nameToStep = new Map<string, FlowStep>();
  for (const step of model.steps) {
    stepMap.set(step.id, step);
    nameToStep.set(step.name, step);
  }

  const entryStep = stepMap.get(model.entryPoint);
  if (!entryStep) {
    lines.push('  (entry point not found)');
    return lines.join('\n');
  }

  interface TreeNode {
    step: FlowStep;
    children: TreeNode[];
  }

  function buildTree(step: FlowStep, seen: Set<string>): TreeNode | null {
    if (seen.has(step.id)) return null;
    seen.add(step.id);
    const children: TreeNode[] = [];
    for (const callName of step.calls) {
      const child = nameToStep.get(callName) || stepMap.get(callName);
      if (child) {
        const t = buildTree(child, new Set(seen));
        if (t) children.push(t);
      }
    }
    return { step, children };
  }

  const tree = buildTree(entryStep, new Set());
  if (!tree) {
    lines.push('  (empty tree)');
    return lines.join('\n');
  }

  function renderNode(node: TreeNode, prefix: string, isLast: boolean, isRoot: boolean): void {
    const connector = isRoot ? '' : (isLast ? '\u2514\u2500\u2500 ' : '\u251C\u2500\u2500 ');
    const name = truncate(node.step.name, 24);
    const loc = truncate(node.step.filePath, 30);
    const kind = node.step.kind;
    const marker = isRoot ? '\u2605' : '\u25CB';

    const childPrefix = isRoot ? '' : (isLast ? '   ' : '\u2502  ');

    const nodeLine = `${prefix}${connector}${marker} ${name}`;
    const detailLine = `${prefix}${childPrefix}  ${kind}: ${loc}`;

    lines.push(nodeLine);
    lines.push(detailLine);

    if (node.children.length > 0) {
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i]!;
        const childIsLast = i === node.children.length - 1;
        renderNode(child, prefix + childPrefix, childIsLast, false);
      }
    }
  }

  renderNode(tree, '', true, true);

  lines.push('');
  return lines.join('\n');
}

function renderSequenceAscii(model: SequenceModel): string {
  const lines: string[] = [];
  lines.push('\u2550\u2550\u2550 Sequence \u2550\u2550\u2550');
  lines.push('');

  if (model.participants.length === 0) {
    lines.push('  (no participants found)');
    return lines.join('\n');
  }

  const pNameMap = new Map<string, string>();
  for (const p of model.participants) {
    pNameMap.set(p.id, truncate(p.name, 10));
  }

  const colW = Math.max(...[...pNameMap.values()].map(n => strLen(n)), 6) + 2;

  const headerLine = model.participants
    .map(p => centerPad(pNameMap.get(p.id)!, colW))
    .join('');
  lines.push(`  ${headerLine}`);

  const sepLine = model.participants
    .map(() => '\u2500'.repeat(colW))
    .join('');
  lines.push(`  ${sepLine}`);

  if (model.messages.length === 0) {
    const lifeline = model.participants.map(() => centerPad('\u2502', colW)).join('');
    for (let i = 0; i < 3; i++) lines.push(`  ${lifeline}`);
    lines.push(`  ${sepLine}`);
    return lines.join('\n');
  }

  const pIdToIndex = new Map<string, number>();
  model.participants.forEach((p, i) => pIdToIndex.set(p.id, i));

  const sorted = [...model.messages].sort((a, b) => a.order - b.order);

  for (const msg of sorted) {
    const fromIdx = pIdToIndex.get(msg.from);
    const toIdx = pIdToIndex.get(msg.to);
    if (fromIdx === undefined || toIdx === undefined) continue;

    const lifeline = model.participants.map(() => centerPad('\u2502', colW)).join('');
    lines.push(`  ${lifeline}`);

    const forward = fromIdx < toIdx;
    const leftIdx = Math.min(fromIdx, toIdx);
    const rightIdx = Math.max(fromIdx, toIdx);

    if (fromIdx === toIdx) {
      const parts = model.participants.map((_, i) => {
        if (i === fromIdx) return centerPad(`${truncate(msg.label, colW - 2)}()`, colW);
        return ' '.repeat(colW);
      });
      lines.push(`  ${parts.join('')}`);
      continue;
    }

    const span = rightIdx - leftIdx;
    const totalSpanW = span * colW;
    const label = truncate(msg.label, totalSpanW - 4);
    const arrowHead = forward ? '\u25B6' : '\u25C0';
    const dashW = Math.max(1, totalSpanW - strLen(label) - 4);

    const arrowStr = forward
      ? `\u2500 ${label} ${'\u2500'.repeat(dashW)}${arrowHead}`
      : `${arrowHead}${'\u2500'.repeat(dashW)} ${label} \u2500`;

    const row: string[] = model.participants.map(() => ' '.repeat(colW));
    for (let i = leftIdx; i <= rightIdx; i++) {
      const offset = (i - leftIdx) * colW;
      row[i] = padRight(arrowStr.slice(offset, offset + colW), colW);
    }

    lines.push(`  ${row.join('')}`);
  }

  lines.push(`  ${sepLine}`);
  const lifeline = model.participants.map(() => centerPad('\u2502', colW)).join('');
  lines.push(`  ${lifeline}`);
  lines.push(`  ${sepLine}`);

  lines.push('');
  lines.push('  Participants:');
  for (const p of model.participants) {
    const icon = p.kind === 'class' ? '\u25C6' : '\u25C7';
    lines.push(`  ${icon} ${p.name} (${p.path})`);
  }

  return lines.join('\n');
}

function renderLayeredAscii(model: LayeredModel): string {
  const lines: string[] = [];
  lines.push(`\u2550\u2550\u2550 ${model.title} \u2550\u2550\u2550`);
  lines.push('');

  if (model.layers.length === 0) {
    lines.push('  (no layers detected)');
    return lines.join('\n');
  }

  const TOTAL_WIDTH = 72;

  for (let i = 0; i < model.layers.length; i++) {
    const layer = model.layers[i]!;
    const layerBox = layeredBox(
      layer.name,
      layer.elements,
      TOTAL_WIDTH,
      layer.technology,
      layer.output
    );
    for (const l of layerBox) lines.push(l);

    if (i < model.layers.length - 1) {
      lines.push('');
      const rels = model.layerRelationships.filter(r => r.fromLayer === layer.name);
      const connectorLabels: string[] = [];
      for (const rel of rels) {
        const label = rel.connectorLabel || rel.label;
        connectorLabels.push(label);
      }
      if (connectorLabels.length > 0) {
        for (const cl of verticalConnector(connectorLabels, TOTAL_WIDTH)) lines.push(cl);
      } else {
        for (const cl of verticalConnector([], TOTAL_WIDTH)) lines.push(cl);
      }
      lines.push('');
    }
  }

  if (model.layerRelationships.length > 0) {
    lines.push('');
    lines.push('  Layer Dependencies:');
    for (const rel of model.layerRelationships) {
      const arrow = rel.connectorLabel
        ? `\u2500\u2500${rel.connectorLabel}\u2500\u2500\u25B6`
        : `\u2500\u2500${rel.label}\u2500\u2500\u25B6`;
      lines.push(`  ${rel.fromLayer} ${arrow} ${rel.toLayer}`);
    }
  }

  return lines.join('\n');
}

function buildC4Legend(model: C4Model): string {
  const seenKinds = new Set<C4ElementKind>();
  for (const el of model.elements) seenKinds.add(el.kind);

  const items: string[] = [];
  for (const kind of seenKinds) items.push(`${KIND_ICON[kind]} ${KIND_LABEL[kind]}`);
  if (model.elements.some(e => isDatastore(e))) items.push('\u25C9 Data Store');

  const b = box([`Legend: ${items.join('  ')}`], 20);
  return b.join('\n');
}
