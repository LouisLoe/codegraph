/**
 * Zig Language Extractor
 *
 * References:
 * - tree-sitter-wasms (WASM grammar used at runtime):
 *   node_modules/tree-sitter-wasms/out/tree-sitter-zig.wasm
 * - The WASM grammar uses conventional node type names:
 *   function_declaration, call_expression, struct_declaration, enum_declaration,
 *   variable_declaration, builtin_function, field_expression, container_field, etc.
 * - NOTE: maxxnino/tree-sitter-zig (archived) uses completely different node names
 *   (SuffixExpr, FieldOrFnCall, FnProto, etc.) — do NOT reference that grammar.
 *
 * Key Zig AST quirks (WASM grammar):
 * - struct_declaration / enum_declaration have NO 'body' field name; children are direct
 * - function_declaration's 'parameters' has NO field name; must use namedChildren
 * - @import parses as builtin_function (not import_builtin)
 * - Method calls use field_expression with 'object' and 'member' fields
 */

import { getNodeText, getChildByField } from '../tree-sitter-helpers';
import type { ExtractorContext, LanguageExtractor } from '../tree-sitter-types';
import type { Node as SyntaxNode } from 'web-tree-sitter';

const ZIG_BUILTIN_TYPES = new Set([
  'bool', 'void', 'noreturn', 'type', 'anyerror', 'comptime_int', 'comptime_float',
  'usize', 'isize', 'u8', 'u16', 'u32', 'u64', 'u128', 'i8', 'i16', 'i32', 'i64', 'i128',
  'f16', 'f32', 'f64', 'f80', 'f128', 'c_int', 'c_uint', 'c_long', 'c_ulong',
]);

const ZIG_EXTERNAL_ROOTS = new Set(['std', 'builtin', 'c']);

function summarizeInitializer(node: SyntaxNode, source: string): string | undefined {
  const text = getNodeText(node, source);
  const eqIndex = text.indexOf('=');
  if (eqIndex < 0) return undefined;

  const init = text.slice(eqIndex + 1).replace(/[;\s]+$/g, '').trim();
  if (!init) return undefined;
  const summary = init.slice(0, 100);
  return `= ${summary}${init.length > 100 ? '...' : ''}`;
}

function stringContent(node: SyntaxNode, source: string): string | undefined {
  const content = node.namedChildren.find(c => c.type === 'string_content');
  return content ? getNodeText(content, source) : getNodeText(node, source).replace(/['"]/g, '');
}

function findBuiltinName(node: SyntaxNode): string | undefined {
  if (node.type !== 'builtin_function') return undefined;
  return node.namedChildren.find(c => c.type === 'builtin_identifier')?.text;
}

function findBuiltinStringArg(node: SyntaxNode, source: string): string | undefined {
  const args = node.namedChildren.find(c => c.type === 'arguments');
  const stringNode = args?.namedChildren.find(c => c.type === 'string' || c.type === 'string_literal');
  return stringNode ? stringContent(stringNode, source) : undefined;
}

function firstIdentifier(node: SyntaxNode): SyntaxNode | undefined {
  return node.namedChildren.find(c => c.type === 'identifier' || c.type === 'type_identifier');
}

function declarationName(node: SyntaxNode, source: string): string | undefined {
  const nameNode = firstIdentifier(node);
  return nameNode ? getNodeText(nameNode, source) : undefined;
}

function initializerText(node: SyntaxNode, source: string): string {
  const text = getNodeText(node, source);
  const eqIndex = text.indexOf('=');
  if (eqIndex < 0) return '';
  return text.slice(eqIndex + 1).replace(/[;\s]+$/g, '').trim();
}

function isUppercaseName(name: string): boolean {
  return /^[A-Z]/.test(name);
}

function dottedRoot(text: string): string | undefined {
  const match = text.match(/^([A-Za-z_][A-Za-z0-9_]*)\b/);
  return match?.[1];
}

function externalMetadata(rootName: string, fullPath: string): Record<string, unknown> {
  const memberPath = fullPath.startsWith(rootName + '.') ? fullPath.slice(rootName.length + 1) : '';
  return {
    name: fullPath,
    root: rootName,
    member_path: memberPath,
  };
}

function isImportAlias(name: string, source: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b(?:const|var)\\s+${escaped}\\s*=\\s*@import\\s*\\(`).test(source);
}

function isPayloadContainer(node: SyntaxNode): boolean {
  return (
    node.type === 'for_statement' ||
    node.type === 'if_statement' ||
    node.type === 'while_statement' ||
    node.type === 'catch_expression'
  );
}

function registerPayloadCaptures(node: SyntaxNode, source: string, ctx: ExtractorContext): void {
  if (!isPayloadContainer(node)) return;
  const payload = node.namedChildren.find(c => c.type === 'payload');
  if (!payload) return;

  for (const capture of payload.namedChildren.filter(c => c.type === 'identifier')) {
    const name = getNodeText(capture, source);
    if (!name || name === '_') continue;
    ctx.setLocalName(name);
    ctx.createNode('local_variable', name, capture, { signature: 'capture' });
  }
}

function registerParameters(node: SyntaxNode, source: string, ctx: ExtractorContext): void {
  const params = getChildByField(node, 'parameters') ?? node.namedChildren.find(c => c.type === 'parameters');
  if (!params) return;

  for (const param of params.namedChildren.filter(c => c.type === 'parameter')) {
    const nameNode = firstIdentifier(param);
    if (!nameNode) continue;

    const name = getNodeText(nameNode, source);
    ctx.setLocalName(name);

    const typeName = inferDeclType(param, source);
    if (typeName) {
      ctx.setLocalType(name, typeName);
      ctx.addUnresolvedReference({
        fromNodeId: ctx.nodeStack[ctx.nodeStack.length - 1]!,
        referenceName: typeName,
        referenceKind: 'references',
        line: param.startPosition.row + 1,
        column: param.startPosition.column,
      });
    }
  }
}

function receiverTypeName(typeText: string): string | undefined {
  const cleaned = typeText
    .replace(/^[*?]+/, '')
    .replace(/^const\s+/, '')
    .replace(/^volatile\s+/, '')
    .trim();
  if (cleaned.startsWith('std.') || cleaned.startsWith('builtin.')) return undefined;
  const match = cleaned.match(/(?:^|\.)([A-Z][A-Za-z0-9_]*)\b/);
  const name = match?.[1];
  return name && !ZIG_BUILTIN_TYPES.has(name) ? name : undefined;
}

function inferDeclType(node: SyntaxNode, source: string): string | undefined {
  const text = getNodeText(node, source);

  const explicitType = text.match(/:\s*([*?]*(?:const\s+|volatile\s+)?[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)\b/);
  if (explicitType?.[1]) {
    const name = receiverTypeName(explicitType[1]);
    if (name) return name;
  }

  const initCall = text.match(/=\s*(?:try\s+)?(?:[A-Za-z_][A-Za-z0-9_]*\.)*([A-Z][A-Za-z0-9_]*)\.init\s*\(/);
  if (initCall?.[1]) return initCall[1];

  if (/=\s*(?:try\s+)?[A-Za-z_][A-Za-z0-9_.]*\.prepareStatement\s*\(/.test(text)) {
    return 'Statement';
  }

  const structLiteral = text.match(/=\s*(?:try\s+)?([A-Z][A-Za-z0-9_]*)\s*\{/);
  if (structLiteral?.[1]) return structLiteral[1];

  const initializer = node.namedChildren.find(c => c.type === 'struct_initializer');
  const typeNode = initializer ? firstIdentifier(initializer) : undefined;
  return typeNode ? receiverTypeName(getNodeText(typeNode, source)) : undefined;
}

function collectCIncludes(node: SyntaxNode, source: string, out: Array<{ name: string; node: SyntaxNode }>): void {
  if (findBuiltinName(node) === '@cInclude') {
    const name = findBuiltinStringArg(node, source);
    if (name) out.push({ name, node });
  }
  for (let i = 0; i < node.namedChildCount; i++) {
    const child = node.namedChild(i);
    if (child) collectCIncludes(child, source, out);
  }
}

export const zigExtractor: LanguageExtractor = {
  functionTypes: ['function_declaration'],

  classTypes: [],

  methodTypes: ['function_declaration'],

  interfaceTypes: [],

  structTypes: ['struct_declaration'],

  enumTypes: ['enum_declaration', 'union_declaration'],

  enumMemberTypes: ['container_field'],

  typeAliasTypes: ['variable_declaration'],

  importTypes: ['builtin_function'],

  callTypes: ['call_expression'],

  variableTypes: ['variable_declaration'],

  nameField: 'name',
  bodyField: 'body',
  paramsField: 'parameters',
  returnField: 'return_type',

  getSignature: (node, source) => {
    if (node.type !== 'function_declaration') return undefined;

    const params = getChildByField(node, 'parameters')
      ?? node.namedChildren.find(c => c.type === 'parameters');
    if (!params) return undefined;

    let sig = getNodeText(params, source);

    const returnType = node.namedChildren.find(
      c =>
        c.type === 'builtin_type' ||
        c.type === 'type_identifier' ||
        c.type === 'pointer_type' ||
        c.type === 'array_type' ||
        c.type === 'optional_type' ||
        c.type === 'error_union_type'
    );

    if (returnType) {
      sig += ' ' + getNodeText(returnType, source);
    }

    return sig;
  },

  getVisibility: (node) => {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === 'visibility_modifier' || child?.text === 'pub') {
        return 'public';
      }
    }
    return 'private';
  },

  isExported: (node, _source) => {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === 'visibility_modifier' || child?.text === 'pub') {
        return true;
      }
    }
    return false;
  },

  isAsync: () => false,

  isStatic: () => false,

  isConst: (node) => {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.text === 'const') return true;
      if (child?.text === 'var') return false;
    }
    return false;
  },

  visitNode: (node, ctx) => {
    const source = ctx.source;
    const fromNodeId = ctx.nodeStack[ctx.nodeStack.length - 1];

    registerPayloadCaptures(node, source, ctx);

    const addRef = (referenceName: string, referenceKind: 'references' | 'instantiates' | 'external_reference' | 'references_unresolved', posNode: SyntaxNode, candidates?: string[]) => {
      if (!fromNodeId || !referenceName || ZIG_BUILTIN_TYPES.has(referenceName)) return;
      ctx.addUnresolvedReference({
        fromNodeId,
        referenceName,
        referenceKind,
        line: posNode.startPosition.row + 1,
        column: posNode.startPosition.column,
        candidates,
      });
    };

    const addExternalEdge = (rootName: string, kind: 'external_call' | 'external_reference', posNode: SyntaxNode, fullPath = rootName) => {
      if (!fromNodeId) return;
      const external = ctx.createNode('external_module', rootName, posNode);
      if (!external) return;
      ctx.addEdge({
        source: fromNodeId,
        target: external.id,
        kind,
        line: posNode.startPosition.row + 1,
        column: posNode.startPosition.column,
        metadata: externalMetadata(rootName, fullPath),
      });
    };

    const addBuiltinCallEdge = (builtinName: string, posNode: SyntaxNode) => {
      if (!fromNodeId) return;
      const external = ctx.createNode('external_module', 'zig_builtin', posNode);
      if (!external) return;
      ctx.addEdge({
        source: fromNodeId,
        target: external.id,
        kind: 'builtin_call',
        line: posNode.startPosition.row + 1,
        column: posNode.startPosition.column,
        metadata: {
          name: builtinName,
          root: 'zig_builtin',
          member_path: builtinName.replace(/^@/, ''),
        },
      });
    };

    if (node.type === 'test_declaration') {
      const nameNode = node.namedChildren.find(c => c.type === 'string' || c.type === 'string_literal');
      const name = nameNode ? stringContent(nameNode, source) ?? '<anonymous test>' : '<anonymous test>';
      const testNode = ctx.createNode('test_block', name, node, { signature: getNodeText(node, source).split('{')[0]?.trim() });
      if (!testNode) return true;
      const block = node.namedChildren.find(c => c.type === 'block');
      ctx.pushScope(testNode.id);
      if (block) {
        ctx.visitFunctionBody(block, testNode.id);
      }
      ctx.popScope();
      return true;
    }

    if (node.type === 'comptime_statement') {
      const name = `comptime@${node.startPosition.row + 1}`;
      const comptimeNode = ctx.createNode('comptime_block', name, node, { signature: 'comptime' });
      if (!comptimeNode) return true;
      const block = node.namedChildren.find(c => c.type === 'block');
      ctx.pushScope(comptimeNode.id);
      if (block) {
        ctx.visitFunctionBody(block, comptimeNode.id);
      }
      ctx.popScope();
      return true;
    }

    if (node.type === 'builtin_function') {
      const builtinName = findBuiltinName(node);
      if (builtinName === '@cImport') {
        const alias = node.parent?.type === 'variable_declaration'
          ? firstIdentifier(node.parent)
          : undefined;
        const cImportNode = ctx.createNode('c_import', alias ? getNodeText(alias, source) : '@cImport', node, {
          signature: getNodeText(node, source).trim(),
        });
        if (!cImportNode) return true;
        const includes: Array<{ name: string; node: SyntaxNode }> = [];
        collectCIncludes(node, source, includes);
        ctx.pushScope(cImportNode.id);
        for (const include of includes) {
          const headerNode = ctx.createNode('c_header', include.name, include.node);
          if (headerNode) {
            ctx.addEdge({
              source: cImportNode.id,
              target: headerNode.id,
              kind: 'c_include',
              line: include.node.startPosition.row + 1,
              column: include.node.startPosition.column,
            });
          }
        }
        ctx.popScope();
        return true;
      }

      if (builtinName === '@import') {
        const moduleName = findBuiltinStringArg(node, source);
        if (moduleName && ZIG_EXTERNAL_ROOTS.has(moduleName)) {
          const external = ctx.createNode('external_module', moduleName, node, { signature: getNodeText(node, source).trim() });
          if (external && fromNodeId) {
            ctx.addEdge({
              source: fromNodeId,
              target: external.id,
              kind: 'imports',
              line: node.startPosition.row + 1,
              column: node.startPosition.column,
            });
          }
        }
      } else if (builtinName && builtinName !== '@cInclude') {
        addBuiltinCallEdge(builtinName, node);
      }
    }

    if (node.type === 'variable_declaration') {
      const nameNode = firstIdentifier(node);
      if (nameNode) {
        ctx.setLocalName(getNodeText(nameNode, source));
      }
      const typeName = inferDeclType(node, source);
      if (nameNode && typeName) {
        ctx.setLocalType(getNodeText(nameNode, source), typeName);
        addRef(typeName, 'references', node);
      }

      const selectorImport = node.namedChildren.find(c => c.type === 'field_expression')
        ?.namedChildren.find(c => c.type === 'builtin_function' && findBuiltinName(c) === '@import')
        ?.parent;
      if (selectorImport?.type === 'field_expression') {
        const selected = selectorImport.namedChildren[1];
        if (selected) addRef(getNodeText(selected, source), 'references', selected);
      }

      return false;
    }

    if (node.type === 'struct_initializer') {
      const typeNode = firstIdentifier(node);
      if (typeNode) {
        const typeName = getNodeText(typeNode, source);
        addRef(typeName, 'references', typeNode);
        addRef(typeName, 'instantiates', typeNode);
      }
      return false;
    }

    if (node.type === 'field_expression') {
      const text = getNodeText(node, source);
      const member = node.namedChildren[node.namedChildren.length - 1];
      const receiver = node.namedChildren[0];
      if (receiver?.type === 'builtin_function' && findBuiltinName(receiver) === '@import' && member?.type === 'identifier') {
        addRef(text, 'references', member);
        return false;
      }
      if (text.startsWith('.') && member) {
        addRef(getNodeText(member, source), 'references', member);
        return false;
      }

      const rootName = dottedRoot(text);
      if (rootName && ZIG_EXTERNAL_ROOTS.has(rootName)) {
        addExternalEdge(rootName, 'external_reference', node, text);
        return false;
      }

      if (receiver?.type === 'identifier' && member?.type === 'identifier') {
        const receiverName = getNodeText(receiver, source);
        const memberName = getNodeText(member, source);
        const receiverType = ctx.getLocalType(receiverName);
        const receiverIsImportAlias = isImportAlias(receiverName, source);
        if (!ctx.isLocalName(receiverName) || receiverIsImportAlias) {
          addRef(receiverName, 'references', receiver);
        }
        addRef(`${receiverName}.${memberName}`, receiverType || receiverIsImportAlias ? 'references' : 'references_unresolved', member, receiverType ? [
          `${receiverType}.${memberName}`,
          `${receiverType}::${memberName}`,
        ] : undefined);
      }
      return false;
    }

    return false;
  },

  enterFunctionScope: (node, source, ctx) => {
    if (node.type === 'function_declaration') {
      registerParameters(node, source, ctx);
    }
  },

  extractVariables: (node, source) => {
    if (node.type !== 'variable_declaration') return [];

    const nameNode = node.namedChildren.find(c => c.type === 'identifier');
    if (!nameNode) return [];

    const isConst = zigExtractor.isConst?.(node) ?? false;
    return [{
      name: getNodeText(nameNode, source),
      kind: isConst ? 'local_const' : 'local_variable',
      signature: summarizeInitializer(node, source),
      positionNode: nameNode,
    }];
  },

  extractImport: (node, source) => {
    if (node.type !== 'builtin_function') return null;

    const builtinId = node.namedChildren.find(c => c.type === 'builtin_identifier');
    if (!builtinId) return null;
    const name = builtinId.text;
    if (name !== '@import') return null;

    const args = node.namedChildren.find(c => c.type === 'arguments');
    if (!args) return null;
    const stringNode = args.namedChildren.find(
      c => c.type === 'string' || c.type === 'string_literal'
    );
    if (stringNode) {
      const importText = source.substring(node.startIndex, node.endIndex).trim();
      const content = stringNode.namedChildren.find(c => c.type === 'string_content');
      const moduleName = content
        ? getNodeText(content, source)
        : getNodeText(stringNode, source).replace(/['"]/g, '');
      return { moduleName, signature: importText };
    }

    return null;
  },

  resolveTypeAliasKind: (node, _source) => {
    if (node.type !== 'variable_declaration') return undefined;

    for (let i = 0; i < node.namedChildCount; i++) {
      const child = node.namedChild(i);
      if (!child) continue;
      if (child.type === 'struct_declaration') return 'struct';
      if (child.type === 'enum_declaration') return 'enum';
      if (child.type === 'union_declaration') return 'struct';
    }

    const source = _source;
    const name = declarationName(node, source);
    if (!name) return undefined;

    const initText = initializerText(node, source);
    const isConst = zigExtractor.isConst?.(node) ?? false;

    if (/^@import\s*\([^)]*\)\s*\./.test(initText)) return 'type_alias';
    if (/^@import\s*\(/.test(initText)) return 'import_alias';
    if (/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)+$/.test(initText)) {
      return isUppercaseName(name) ? 'type_alias' : 'namespace_alias';
    }

    return isConst ? 'constant' : 'variable';
  },

  getReceiverType: (node, source) => {
    if (node.type !== 'function_declaration') return undefined;

    const parent = node.parent;
    if (parent?.type !== 'struct_declaration') return undefined;

    const varDecl = parent.parent;
    if (varDecl?.type !== 'variable_declaration') return undefined;

    const nameNode = varDecl.namedChildren.find(c => c.type === 'identifier');
    if (nameNode) {
      return getNodeText(nameNode, source);
    }

    return undefined;
  },

  resolveBody: (node, bodyField) => {
    const body = getChildByField(node, bodyField);
    if (body) return body;

    if (
      node.type === 'struct_declaration' ||
      node.type === 'enum_declaration' ||
      node.type === 'union_declaration'
    ) {
      return node;
    }

    if (node.type === 'function_declaration') {
      return node.namedChildren.find(c => c.type === 'block') ?? null;
    }

    return null;
  },
};
