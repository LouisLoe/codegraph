// 类型
export type { ArchitectureOptions, FlowOptions, SequenceOptions } from './model';
export type { ArchitectureModel } from './model';
export type { ArchitectureContext } from './context';

// 类
export { ArchitectureModelBuilder } from './model-builder';
export { GroupDetector } from './group-detector';
export { FlowSummarizer } from './flow-summarizer';
export { SymbolSelector } from './symbol-selector';
export { NestedD2Renderer } from './d2-nested';
export { FlatD2Renderer } from './d2-flat';
export { ArchitectureDetector } from './detector';

// 渲染器
export {
  generateArchitectureD2,
  generateFlowD2,
  generateSequenceD2,
} from './d2-generator';

export { renderD2, type D2OutputFormat } from './d2-renderer';

// 上下文
export { ArchitectureContextImpl } from './context-impl';
