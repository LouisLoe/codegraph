import type { C4Model, FlowModel, SequenceModel, LayeredModel, ArchitectureOptions } from './types';
import { ArchitectureDetector } from './detector';
import { Aggregator, AggregationContext } from './aggregator';
import { renderMermaid } from './mermaid';
import { renderAscii } from './ascii';

export class ArchitectureBuilder {
  private detector: ArchitectureDetector;
  private aggregator: Aggregator;

  constructor(
    projectRoot: string,
    ctx: AggregationContext,
    detectedFrameworks: string[]
  ) {
    this.detector = new ArchitectureDetector(projectRoot, detectedFrameworks);
    this.aggregator = new Aggregator(projectRoot, ctx);
  }

  build(options: ArchitectureOptions): C4Model | FlowModel | SequenceModel | LayeredModel {
    const scope = options.scope ?? '.';
    const depth = options.depth ?? 3;
    const maxNodes = options.maxNodes ?? 50;
    const entryPoint = options.entryPoint ?? '';

    switch (options.view) {
      case 'context': {
        const detection = this.detector.detect();
        const model = this.aggregator.buildContextView(detection);
        model.detection = detection;
        return model;
      }
      case 'container': {
        const detection = this.detector.detect();
        const model = this.aggregator.buildContainerView(detection);
        model.detection = detection;
        return model;
      }
      case 'component': {
        const detection = this.detector.detect();
        const model = this.aggregator.buildComponentView(scope, maxNodes, detection);
        model.detection = detection;
        return model;
      }
      case 'code': {
        const detection = this.detector.detect();
        const model = this.aggregator.buildCodeView(scope, maxNodes, detection);
        model.detection = detection;
        return model;
      }
      case 'flow':
        return this.aggregator.buildFlowView(entryPoint, depth, maxNodes);
      case 'sequence':
        return this.aggregator.buildSequenceView(entryPoint, depth, maxNodes);
      case 'layered': {
        const detection = this.detector.detect();
        return this.aggregator.buildLayeredView(scope, maxNodes, detection);
      }
    }
  }
}

export function formatArchitectureOutput(
  model: C4Model | FlowModel | SequenceModel | LayeredModel,
  format: 'mermaid' | 'json' | 'ascii'
): string {
  if (format === 'json') return JSON.stringify(model, null, 2);
  if (format === 'ascii') return renderAscii(model);
  return renderMermaid(model);
}

export type * from './types';

export { AggregationContext } from './aggregator';
