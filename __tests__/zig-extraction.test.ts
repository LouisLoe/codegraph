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
    const externalCall = result.edges.find((e) => e.source === run?.id && e.target === std?.id && e.kind === 'external_call');
    expect(externalCall).toBeDefined();
    expect(externalCall?.metadata).toMatchObject({
      name: 'std.log.info',
      root: 'std',
      member_path: 'log.info',
    });
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'calls_unresolved' && r.referenceName === 'writer.flush')).toBe(true);
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'references_unresolved' && r.referenceName === 'writer.flush')).toBe(true);
    expect(result.edges.some((e) => e.source === run?.id && e.kind === 'member_call' && e.metadata?.name === 'writer.flush')).toBe(true);
  });

  it('should model Zig builtins as builtin_call edges', () => {
    const code = `
pub fn describe(value: anytype) []const u8 {
    return @tagName(value);
}
`;
    const result = extractFromSource('src/tags.zig', code);

    const describe = result.nodes.find((n) => n.kind === 'function' && n.name === 'describe');
    const builtin = result.nodes.find((n) => n.kind === 'external_module' && n.name === 'zig_builtin');
    const edge = result.edges.find((e) => e.source === describe?.id && e.target === builtin?.id && e.kind === 'builtin_call');

    expect(edge).toBeDefined();
    expect(edge?.metadata).toMatchObject({
      name: '@tagName',
      root: 'zig_builtin',
      member_path: 'tagName',
    });
  });

  it('should let Zig parameters and locals shadow global symbols', () => {
    const code = `
const std = @import("std");

pub fn init() void {}

pub fn main(init: std.process.Init) !void {
    const io = init.io;
    _ = io;
}
`;
    const result = extractFromSource('src/main.zig', code);
    const main = result.nodes.find((n) => n.kind === 'function' && n.name === 'main');

    expect(main).toBeDefined();
    expect(result.unresolvedReferences.some((r) => r.fromNodeId === main?.id && r.referenceName === 'init')).toBe(false);
    expect(result.unresolvedReferences.some((r) => r.fromNodeId === main?.id && r.referenceKind === 'references_unresolved' && r.referenceName === 'init.io')).toBe(true);
  });

  it('should keep import alias member references resolvable and infer local receiver types', () => {
    const code = `
const cli = @import("cli/cli.zig");
const sqlite_store = @import("storage/sqlite_store.zig");

pub fn main() !void {
    try cli.run();
    var store = sqlite_store.SqliteGraphStore.init();
    try store.findNeurons();
}
`;
    const result = extractFromSource('src/main.zig', code);

    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'calls' && r.referenceName === 'cli.run')).toBe(true);
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'references' && r.referenceName === 'cli.run')).toBe(true);
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'calls' && r.referenceName === 'sqlite_store.SqliteGraphStore.init')).toBe(true);

    const storeCall = result.unresolvedReferences.find((r) => r.referenceKind === 'calls' && r.referenceName === 'store.findNeurons');
    expect(storeCall?.candidates).toContain('SqliteGraphStore.findNeurons');
    expect(storeCall?.candidates).toContain('SqliteGraphStore::findNeurons');
  });

  it('should model Zig capture variables as local symbols', () => {
    const code = `
pub fn parse(confirm_val: Value, maybe: ?Value) void {
    for (confirm_val.array.items, 0..) |item, i| {
        if (maybe) |value| {
            _ = item;
            _ = i;
            _ = value;
        }
    }
    while (next()) |entry| { _ = entry; }
    read() catch |err| { _ = err; };
}
`;
    const result = extractFromSource('src/captures.zig', code);

    for (const name of ['item', 'i', 'value', 'entry', 'err']) {
      expect(result.nodes.some((n) => n.kind === 'local_variable' && n.name === name && n.signature === 'capture')).toBe(true);
    }
  });

  it('should model local Zig structs and their methods', () => {
    const code = `
pub fn activate() void {
    const QueueItem = struct { id: u64 };
    const S = struct {
        fn lessThan(_: void, a: S, b: S) bool { return a.id < b.id; }
    };
    _ = QueueItem;
    _ = S;
}
`;
    const result = extractFromSource('src/neuron/activation.zig', code);

    const activate = result.nodes.find((n) => n.kind === 'function' && n.name === 'activate');
    const queueItem = result.nodes.find((n) => n.kind === 'struct' && n.name === 'QueueItem');
    const s = result.nodes.find((n) => n.kind === 'struct' && n.name === 'S');
    const lessThan = result.nodes.find((n) => n.kind === 'method' && n.name === 'lessThan');

    expect(result.edges.some((e) => e.source === activate?.id && e.target === queueItem?.id && e.kind === 'contains')).toBe(true);
    expect(result.edges.some((e) => e.source === activate?.id && e.target === s?.id && e.kind === 'contains')).toBe(true);
    expect(result.edges.some((e) => e.source === s?.id && e.target === lessThan?.id && e.kind === 'contains')).toBe(true);
    expect(queueItem?.qualifiedName).toBe('src/neuron/activation.zig::activate::QueueItem');
    expect(lessThan?.qualifiedName).toBe('src/neuron/activation.zig::S::lessThan');
  });

  it('should keep inline Zig @import member references resolvable', () => {
    const code = `
pub fn main() void {
    @import("cli.zig").run();
    const value = @import("types.zig").Thing{};
    _ = value;
}
`;
    const result = extractFromSource('src/main.zig', code);

    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'calls' && r.referenceName === '@import("cli.zig").run')).toBe(true);
    expect(result.unresolvedReferences.some((r) => r.referenceKind === 'references' && r.referenceName === '@import("types.zig").Thing')).toBe(true);
  });

  it('should distinguish Zig import aliases, type aliases, namespace aliases, and constants', () => {
    const code = `
const std = @import("std");
const findings = @import("findings.zig");
const RuleTemplate = @import("rule_templates.zig").RuleTemplate;
const AnalyzerFinding = findings.AnalyzerFinding;
const mem = std.mem;
const LIMIT: u32 = 42;
`;
    const result = extractFromSource('src/analyzers/analyzer.zig', code);

    expect(result.nodes.some((n) => n.kind === 'import_alias' && n.name === 'std')).toBe(true);
    expect(result.nodes.some((n) => n.kind === 'import_alias' && n.name === 'findings')).toBe(true);
    expect(result.nodes.some((n) => n.kind === 'type_alias' && n.name === 'RuleTemplate')).toBe(true);
    expect(result.nodes.some((n) => n.kind === 'type_alias' && n.name === 'AnalyzerFinding')).toBe(true);
    expect(result.nodes.some((n) => n.kind === 'namespace_alias' && n.name === 'mem')).toBe(true);
    expect(result.nodes.some((n) => n.kind === 'constant' && n.name === 'LIMIT')).toBe(true);
  });
});
