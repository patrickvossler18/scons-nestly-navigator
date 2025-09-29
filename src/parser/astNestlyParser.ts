import * as fs from 'fs';
import * as path from 'path';
const Parser = require('tree-sitter');
const Python = require('tree-sitter-python');
import { NestLevel, NestlyStructure, NestTarget, ParameterCombination, NestAggregate } from './types';

interface AstNode {
  type: string;
  text: string;
  startIndex: number;
  endIndex: number;
  startPosition: { row: number; column: number };
  endPosition: { row: number; column: number };
  children: AstNode[];
  namedChildren: AstNode[];
}

export interface AstParserOptions {
  bufferSize?: number;
  maxFileSize?: number;
  fallbackToRegex?: boolean;
}

export class AstNestlyParser {
  private parser: any;
  private content: string = '';
  private processedNodes = new Set<number>(); // Track processed node start indices
  private nodeCache = new Map<any, AstNode>(); // Cache converted nodes for performance

  constructor(private options: AstParserOptions = {}) {
    this.parser = new Parser();
    this.parser.setLanguage(Python);
  }

  async parseFile(filePath: string): Promise<NestlyStructure> {
    // Check file size limit if configured
    if (this.options.maxFileSize) {
      const stats = await fs.promises.stat(filePath);
      if (stats.size > this.options.maxFileSize) {
        throw new Error(`File exceeds maximum size limit of ${this.options.maxFileSize} bytes (actual: ${stats.size} bytes)`);
      }
    }

    this.content = await fs.promises.readFile(filePath, 'utf-8');
    this.processedNodes.clear();
    this.nodeCache.clear();

    // Tree-sitter might have issues with very large files or certain encodings
    // Let's ensure we're passing a clean string
    const cleanContent = this.content.replace(/\r\n/g, '\n');

    // Calculate appropriate buffer size
    const bufferSize = this.calculateBufferSize(cleanContent.length);

    let tree;
    try {
      tree = this.parser.parse(cleanContent, undefined, { bufferSize });
    } catch (error: any) {
      if (error.message === 'Invalid argument') {
        throw new Error(
          `File too large for tree-sitter buffer. File size: ${cleanContent.length} bytes. ` +
          `Buffer size: ${bufferSize} bytes. Try using the regex parser instead.`
        );
      }
      throw error;
    }

    if (!tree || !tree.rootNode) {
      throw new Error('Failed to parse file into AST: tree-sitter returned no AST');
    }

    const structure: NestlyStructure = {
      levels: [],
      targets: [],
      aggregations: [],
      aggregates: [],
      filePath,
      combinations: [],
      nestType: this.detectNestType(this.content)
    };

    // Walk the AST tree - convert tree-sitter node to our interface
    const rootNode = this.convertNode(tree.rootNode);
    this.walkTree(rootNode, structure, filePath);

    // Generate parameter combinations
    structure.combinations = this.generateCombinations(structure.levels);

    return structure;
  }

  private calculateBufferSize(contentLength: number): number {
    // Use custom buffer size if provided
    if (this.options.bufferSize) {
      return this.options.bufferSize;
    }

    // Otherwise use 2x the content size with a minimum of 256KB and maximum of 10MB
    const minBuffer = 256 * 1024;  // 256KB
    const maxBuffer = 10 * 1024 * 1024;  // 10MB
    const dynamicBuffer = contentLength * 2;

    return Math.min(Math.max(dynamicBuffer, minBuffer), maxBuffer);
  }

  private detectNestType(content: string): 'simple' | 'scons_wrap' {
    return content.includes('SConsWrap') ? 'scons_wrap' : 'simple';
  }

  private convertNode(node: any): AstNode {
    // Check cache first for performance
    if (this.nodeCache.has(node)) {
      return this.nodeCache.get(node)!;
    }

    const children: AstNode[] = [];
    const namedChildren: AstNode[] = [];

    // Get node text - handle different API versions
    let text = '';
    try {
      text = node.text || this.content.substring(node.startIndex, node.endIndex);
    } catch {
      text = '';
    }

    // Convert children
    if (node.children) {
      for (let i = 0; i < node.childCount; i++) {
        const child = node.child(i);
        if (child) {
          children.push(this.convertNode(child));
        }
      }
    }

    if (node.namedChildren) {
      for (let i = 0; i < node.namedChildCount; i++) {
        const child = node.namedChild(i);
        if (child) {
          namedChildren.push(this.convertNode(child));
        }
      }
    }

    const astNode: AstNode = {
      type: node.type,
      text,
      startIndex: node.startIndex,
      endIndex: node.endIndex,
      startPosition: node.startPosition,
      endPosition: node.endPosition,
      children,
      namedChildren
    };

    // Cache the converted node
    this.nodeCache.set(node, astNode);
    return astNode;
  }

  private walkTree(node: AstNode, structure: NestlyStructure, filePath: string): void {
    // Skip if already processed
    if (this.processedNodes.has(node.startIndex)) {
      return;
    }

    switch (node.type) {
      case 'call':
        this.handleCallExpression(node, structure, filePath);
        break;
      case 'decorated_definition':
        this.handleDecoratedDefinition(node, structure, filePath);
        break;
      case 'expression_statement':
        // Check for nest.pop() calls
        if (node.text.includes('nest.pop')) {
          this.handleNestPop(node, structure);
        }
        break;
    }

    // Recursively walk children
    for (const child of node.children) {
      this.walkTree(child, structure, filePath);
    }
  }

  private handleCallExpression(node: AstNode, structure: NestlyStructure, filePath: string): void {
    const callText = node.text;

    // Check for nest.add()
    if (callText.startsWith('nest.add(') || callText.includes('.add(')) {
      this.parseNestAdd(node, structure, filePath);
    }
    // Check for nest.add_aggregate()
    else if (callText.includes('nest.add_aggregate(') || callText.includes('.add_aggregate(')) {
      this.parseNestAddAggregate(node, structure);
    }
  }

  private parseNestAdd(node: AstNode, structure: NestlyStructure, filePath: string): void {
    // Mark as processed
    this.processedNodes.add(node.startIndex);

    // Find the arguments
    const args = this.extractArguments(node);
    if (args.length < 2) return;

    // Extract name (first argument)
    const nameArg = args[0];
    const name = this.extractStringValue(nameArg);
    if (!name) return;

    // Extract values (second argument)
    const valuesArg = args[1];
    const values = this.extractValues(valuesArg);

    // Extract label_func if present
    let labelFunction: string | undefined;
    const labelFuncArg = args.find(arg => arg.includes('label_func'));
    if (labelFuncArg) {
      const match = labelFuncArg.match(/label_func\s*=\s*(.+)/);
      if (match) {
        labelFunction = match[1].trim();
      }
    }

    const level: NestLevel = {
      name,
      values,
      lineNumber: node.startPosition.row,
      filePath,
      depth: structure.levels.length,
      controlKey: name,
      labelFunction,
      isConditional: valuesArg.includes('lambda')
    };

    structure.levels.push(level);
  }

  private parseNestAddAggregate(node: AstNode, structure: NestlyStructure): void {
    // Mark as processed
    this.processedNodes.add(node.startIndex);

    const args = this.extractArguments(node);
    if (args.length < 2) return;

    const name = this.extractStringValue(args[0]);
    const type = this.extractAggregateType(args[1]);

    if (name && structure.aggregates) {
      structure.aggregates.push({
        name,
        type,
        lineNumber: node.startPosition.row
      });
    }
  }

  private handleDecoratedDefinition(node: AstNode, structure: NestlyStructure, filePath: string): void {
    // Find decorator nodes
    const decorators = node.children.filter(child => child.type === 'decorator');

    for (const decorator of decorators) {
      const decoratorText = decorator.text;

      if (decoratorText.includes('@nest.add_target') || decoratorText.includes('@add_target')) {
        // Mark as processed
        this.processedNodes.add(node.startIndex);

        // Find the function definition
        const funcDef = node.children.find(child => child.type === 'function_definition');
        if (!funcDef) continue;

        // Get function name
        const nameNode = funcDef.children.find(child => child.type === 'identifier');
        if (!nameNode) continue;

        const target: NestTarget = {
          name: nameNode.text,
          decorator: decoratorText,
          lineNumber: node.startPosition.row,
          dependencies: [],
          usedVariables: this.extractUsedVariablesFromFunction(funcDef),
          withEnvironment: decoratorText.includes('with_env')
        };

        structure.targets.push(target);
      }
    }
  }

  private handleNestPop(node: AstNode, structure: NestlyStructure): void {
    // Mark as processed
    this.processedNodes.add(node.startIndex);

    const match = node.text.match(/nest\.pop\s*\(\s*['"](\w+)['"]\s*\)/);
    if (match) {
      structure.aggregations.push({
        lineNumber: node.startPosition.row,
        targetName: match[1],
        aggregatedTargets: []
      });
    }
  }

  private extractArguments(callNode: AstNode): string[] {
    const args: string[] = [];

    // Find argument_list node
    const argList = this.findNodeByType(callNode, 'argument_list');
    if (!argList) return args;

    let currentArg = '';
    let depth = 0;

    // Parse through the argument list text
    const text = argList.text.slice(1, -1); // Remove parentheses

    for (let i = 0; i < text.length; i++) {
      const char = text[i];

      if (char === '(' || char === '[' || char === '{') {
        depth++;
        currentArg += char;
      } else if (char === ')' || char === ']' || char === '}') {
        depth--;
        currentArg += char;
      } else if (char === ',' && depth === 0) {
        args.push(currentArg.trim());
        currentArg = '';
      } else {
        currentArg += char;
      }
    }

    if (currentArg.trim()) {
      args.push(currentArg.trim());
    }

    return args;
  }

  private extractStringValue(text: string): string | null {
    const match = text.match(/['"]([^'"]+)['"]/);
    return match ? match[1] : null;
  }

  private extractValues(text: string): any[] {
    const trimmed = text.trim();

    // Handle list literals
    if (trimmed.startsWith('[')) {
      try {
        // Extract list content
        const listContent = trimmed.slice(1, -1);
        const items = this.parseListItems(listContent);
        return items;
      } catch {
        return ['<dynamic>'];
      }
    }

    // Handle lambda expressions
    if (trimmed.includes('lambda')) {
      return ['<lambda>'];
    }

    // Handle function calls
    if (trimmed.includes('(')) {
      // Special case for glob
      if (trimmed.includes('glob')) {
        const globMatch = trimmed.match(/glob\s*\(\s*['"](.+?)['"]\s*\)/);
        if (globMatch) {
          return [`glob:${globMatch[1]}`];
        }
      }

      // Special case for range
      if (trimmed.includes('range')) {
        const rangeMatch = trimmed.match(/range\s*\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\)/);
        if (rangeMatch) {
          const start = rangeMatch[2] ? parseInt(rangeMatch[1]) : 0;
          const end = rangeMatch[2] ? parseInt(rangeMatch[2]) : parseInt(rangeMatch[1]);
          return Array.from({length: end - start}, (_, i) => start + i);
        }
      }

      return ['<computed>'];
    }

    // Handle single value
    const singleValue = this.extractStringValue(trimmed);
    if (singleValue) {
      return [singleValue];
    }

    // Try to parse as a variable reference
    if (trimmed.match(/^[A-Z_]+$/)) {
      return [trimmed];
    }

    return ['<unknown>'];
  }

  private parseListItems(listContent: string): any[] {
    const items: any[] = [];
    let currentItem = '';
    let depth = 0;
    let inString = false;
    let stringChar = '';

    for (let i = 0; i < listContent.length; i++) {
      const char = listContent[i];

      if (!inString && (char === '"' || char === "'")) {
        inString = true;
        stringChar = char;
        currentItem += char;
      } else if (inString && char === stringChar && listContent[i-1] !== '\\') {
        inString = false;
        currentItem += char;
      } else if (!inString) {
        if (char === '(' || char === '[' || char === '{') {
          depth++;
          currentItem += char;
        } else if (char === ')' || char === ']' || char === '}') {
          depth--;
          currentItem += char;
        } else if (char === ',' && depth === 0) {
          const item = this.parseListItem(currentItem.trim());
          if (item !== null) items.push(item);
          currentItem = '';
        } else {
          currentItem += char;
        }
      } else {
        currentItem += char;
      }
    }

    if (currentItem.trim()) {
      const item = this.parseListItem(currentItem.trim());
      if (item !== null) items.push(item);
    }

    return items;
  }

  private parseListItem(item: string): any {
    // String literal
    if ((item.startsWith('"') && item.endsWith('"')) ||
        (item.startsWith("'") && item.endsWith("'"))) {
      return item.slice(1, -1);
    }

    // Number literal
    const num = Number(item);
    if (!isNaN(num)) {
      return num;
    }

    // Variable or expression
    return item;
  }

  private extractAggregateType(text: string): string {
    // Common aggregate types
    if (text === 'list') return 'list';
    if (text === 'dict') return 'dict';
    if (text === 'set') return 'set';

    // Otherwise return as-is
    return text.trim();
  }

  private extractUsedVariablesFromFunction(funcNode: AstNode): string[] {
    const variables = new Set<string>();

    // Find all references to c['...'] or c.get('...')
    this.walkForVariables(funcNode, variables);

    return Array.from(variables);
  }

  private walkForVariables(node: AstNode, variables: Set<string>): void {
    const text = node.text;

    // Check for c['variable'] pattern
    const bracketMatches = text.matchAll(/\bc\[['"](\w+)['"]\]/g);
    for (const match of bracketMatches) {
      variables.add(match[1]);
    }

    // Check for {variable} in format strings
    const formatMatches = text.matchAll(/\{(\w+)\}/g);
    for (const match of formatMatches) {
      // Verify it's likely from the control dict
      if (text.includes(`c['${match[1]}']`) || text.includes(`c["${match[1]}"]`) ||
          text.includes(`c.get('${match[1]}'`) || text.includes(`c.get("${match[1]}"`)) {
        variables.add(match[1]);
      }
    }

    // Recursively check children
    for (const child of node.children) {
      this.walkForVariables(child, variables);
    }
  }

  private findNodeByType(node: AstNode, type: string): AstNode | null {
    if (node.type === type) {
      return node;
    }

    for (const child of node.children) {
      const found = this.findNodeByType(child, type);
      if (found) return found;
    }

    return null;
  }

  private generateCombinations(levels: NestLevel[]): ParameterCombination[] {
    if (levels.length === 0) return [];

    const combinations: ParameterCombination[] = [];

    function generateRecursive(
      levelIndex: number,
      currentPath: string[],
      currentVars: Map<string, any>
    ) {
      if (levelIndex >= levels.length) {
        combinations.push({
          path: currentPath.join('/'),
          variables: new Map(currentVars)
        });
        return;
      }

      const level = levels[levelIndex];
      for (const value of level.values) {
        const newPath = [...currentPath, `${level.name}=${value}`];
        const newVars = new Map(currentVars);
        newVars.set(level.controlKey, value);
        generateRecursive(levelIndex + 1, newPath, newVars);
      }
    }

    generateRecursive(0, [], new Map());
    return combinations;
  }
}