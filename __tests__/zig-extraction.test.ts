import { describe, it, expect, beforeAll } from 'vitest';
import { extractFromSource } from '../src/extraction';
import { initGrammars, loadGrammarsForLanguages } from '../src/extraction/grammars';

beforeAll(async () => {
  await initGrammars();
  await loadGrammarsForLanguages(['zig']);
});

describe('Zig Extraction Modeling', () => {
  it('should scope real AgentHarness-style test blocks and model Zig references', () => {
    const code = `
const std = @import("std");
const RuleTemplate = @import("rule_templates.zig").RuleTemplate;

test "完整 episode -> reward -> writeback 流程" {
    const allocator = std.testing.allocator;
    var baseline = Baseline{
        .episode_kind = .tool_call,
    };
    baseline.update();
}
`;
    const result = extractFromSource('src/episodes/episodes_test.zig', code);

    const file = result.nodes.find((n) => n.kind === 'file');
    const testBlock = result.nodes.find((n) => n.kind === 'test_block');
    const allocator = result.nodes.find((n) => n.kind === 'local_const' && n.name === 'allocator');
    const baseline = result.nodes.find((n) => n.kind === 'local_variable' && n.name === 'baseline');

    expect(testBlock?.name).toBe('完整 episode -> reward -> writeback 流程');
    expect(result.edges.some((e) => e.source === testBlock?.id && e.target === allocator?.id && e.kind === 'contains')).toBe(true);
    expect(result.edges.some((e) => e.source === testBlock?.id && e.target === baseline?.id && e.kind === 'contains')).toBe(true);
    expect(result.edges.some((e) => e.source === file?.id && e.target === baseline?.id && e.kind === 'contains')).toBe(false);
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'instantiates' && r.referenceName === 'Baseline')).toBe(true);
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'references' && r.referenceName === 'tool_call')).toBe(true);
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'references' && r.referenceName === 'RuleTemplate')).toBe(true);
  });

  it('should model Zig c imports and comptime blocks', () => {
    const code = `
pub fn readPid() void {
    const c = @cImport({ @cInclude("unistd.h"); });
    comptime { const x = 1; }
    _ = c;
}
`;
    const result = extractFromSource('src/ipc/server.zig', code);

    const cImport = result.nodes.find((n) => n.kind === 'c_import' && n.name === 'c');
    const header = result.nodes.find((n) => n.kind === 'c_header' && n.name === 'unistd.h');
    const comptime = result.nodes.find((n) => n.kind === 'comptime_block');
    const x = result.nodes.find((n) => n.kind === 'local_const' && n.name === 'x');

    expect(cImport).toBeDefined();
    expect(header).toBeDefined();
    expect(result.edges.some((e) => e.source === cImport?.id && e.target === header?.id && e.kind === 'c_include')).toBe(true);
    expect(result.edges.some((e) => e.source === comptime?.id && e.target === x?.id && e.kind === 'contains')).toBe(true);
  });

  it('should keep std chains external and unknown receiver calls unresolved', () => {
    const code = `
const std = @import("std");

pub fn run(writer: anytype) !void {
    std.log.info("hello", .{});
    try writer.flush();
}
`;
    const result = extractFromSource('src/logging.zig', code);

    const run = result.nodes.find((n) => n.kind === 'function' && n.name === 'run');
    const std = result.nodes.find((n) => n.kind === 'external_module' && n.name === 'std');

    expect(std?.id).toBe('external_module:std');
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'calls' && r.referenceName === 'info')).toBe(false);
    expect(result.edges.some((e) => e.source === run?.id && e.target === std?.id && e.kind === 'external_call')).toBe(true);
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'calls_unresolved' && r.referenceName === 'writer.flush')).toBe(true);
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'references_unresolved' && r.referenceName === 'writer.flush')).toBe(true);
  });
});
