import * as fs from 'fs';
import { NestLevel, NestlyStructure, NestTarget, ParameterCombination, NestAggregate } from './types';

export class NestlyParser {
  private patterns = {
    nestAdd: /nest\.add\s*\(\s*['"](\w+)['"]\s*,\s*(.+?)\)/g,
    nestAddTarget: /@nest\.add_target(?:_with_env)?\s*\(/g,
    nestPop: /nest\.pop\s*\(\s*['"](\w+)['"]\s*\)/g,
    nestAddAggregate: /nest\.add_aggregate\s*\(\s*['"](\w+)['"]\s*,\s*(.+?)\)/g,
    controlDict: /\bc\[['"](\w+)['"]\]/g,
    formatString: /\{(\w+)\}/g,
    sconsWrap: /SConsWrap\s*\(\s*Nest\s*\(\s*\)/g
  };

  // Track which lines have been processed to avoid duplicates
  private processedLines = new Set<number>();

  async parseFile(filePath: string): Promise<NestlyStructure> {
    const content = await fs.promises.readFile(filePath, 'utf-8');
    const lines = content.split('\n');

    // Clear processed lines for new file
    this.processedLines.clear();

    const structure: NestlyStructure = {
      levels: [],
      targets: [],
      aggregations: [],
      aggregates: [],
      filePath,
      combinations: [],
      nestType: this.detectNestType(content),
      popOperations: []
    };

    // Parse multi-line constructs first
    this.parseMultilineConstructs(content, structure, filePath);

    // Parse single-line constructs as fallback
    lines.forEach((line, index) => {
      // Skip if already processed
      if (this.processedLines.has(index)) {
        return;
      }

      // Parse simple single-line nest.add() calls
      const addMatch = line.match(/nest\.add\s*\(\s*['"](\w+)['"]\s*,\s*(.+?)\)$/);
      if (addMatch) {
        // Find parent (the most recent active level)
        const activeLevels = structure.levels.filter(l => l.isActive !== false);
        const parent = activeLevels.length > 0 ? activeLevels[activeLevels.length - 1] : null;

        const level: NestLevel = {
          name: addMatch[1],
          values: this.parseValues(addMatch[2]),
          lineNumber: index,
          filePath,
          depth: activeLevels.length,  // Use active levels count for proper depth
          controlKey: addMatch[1],
          isActive: true,
          parent: parent?.name,
          children: []
        };

        // Update parent's children list
        if (parent) {
          if (!parent.children) parent.children = [];
          parent.children.push(level.name);
        }

        structure.levels.push(level);
        this.processedLines.add(index); // Mark as processed
      }

      // Parse nest.add_aggregate() calls
      const aggMatch = line.match(/nest\.add_aggregate\s*\(\s*['"](\w+)['"]\s*,\s*(.+?)\)/);
      if (aggMatch && structure.aggregates) {
        structure.aggregates.push({
          name: aggMatch[1],
          type: aggMatch[2].trim(),
          lineNumber: index
        });
        this.processedLines.add(index); // Mark as processed
      }

      // Parse @nest.add_target and @nest.add_target_with_env decorators
      if (line.match(/@nest\.add_target(?:_with_env)?/)) {
        const withEnv = line.includes('add_target_with_env');
        const nextLine = lines[index + 1];
        const funcMatch = nextLine?.match(/def\s+(\w+)/);
        if (funcMatch) {
          // Calculate nesting depth based on active levels
          const activeLevels = structure.levels.filter(l =>
            l.isActive !== false &&
            l.lineNumber < index &&
            (!l.poppedAt || l.poppedAt > index)
          );

          const target: NestTarget = {
            name: funcMatch[1],
            decorator: line.trim(),
            lineNumber: index,
            dependencies: [],
            usedVariables: this.extractUsedVariablesImproved(lines, index),
            withEnvironment: withEnv,
            nestingDepth: activeLevels.length,
            parentLevels: activeLevels.map(l => l.name)
          };
          structure.targets.push(target);
          this.processedLines.add(index); // Mark decorator line as processed
          if (index + 1 < lines.length) {
            this.processedLines.add(index + 1); // Mark def line as processed
          }
        }
      }

      // Parse nest.pop() for aggregation points and track pop operations
      const popMatch = line.match(/nest\.pop\s*\(\s*['"](\w+)['"]\s*\)/);
      if (popMatch) {
        const poppedVar = popMatch[1];

        // Find the popped level
        const poppedLevel = structure.levels.find(l => l.name === poppedVar);

        if (poppedLevel) {
          const poppedDepth = poppedLevel.depth;

          // Mark this level and ALL deeper levels as popped
          structure.levels.forEach(level => {
            if (level.depth >= poppedDepth && level.isActive !== false) {
              if (level.name === poppedVar) {
                // This is the explicitly popped level
                level.poppedAt = index;
                level.scopeEnd = index;
                level.isActive = false;
              } else if (level.depth > poppedDepth) {
                // These are implicitly removed due to parent pop
                level.poppedAt = index;
                level.scopeEnd = index;
                level.isActive = false;
                level.implicitlyRemoved = true;
              }
            }
          });
        }

        // Track pop operation
        if (structure.popOperations) {
          structure.popOperations.push({
            variableName: poppedVar,
            lineNumber: index,
            remainingDepth: this.calculateRemainingDepth(structure.levels, poppedVar)
          });
        }

        structure.aggregations.push({
          lineNumber: index,
          targetName: poppedVar,
          aggregatedTargets: []
        });
        this.processedLines.add(index); // Mark as processed
      }
    });

    // Generate parameter combinations
    structure.combinations = this.generateCombinations(structure.levels);
    
    return structure;
  }

  private parseValues(valueString: string): any[] {
    // Handle different value formats
    // Lists: [1, 2, 3] or ['a', 'b', 'c']
    // Glob patterns: glob('*.txt')
    // Functions: compute_values()

    valueString = valueString.trim();

    if (valueString.startsWith('[')) {
      // Parse list literal and filter out commented values
      try {
        const parsed = JSON.parse(valueString.replace(/'/g, '"'));
        return parsed.filter((value: any) => {
          // Filter out values starting with #
          if (typeof value === 'string') {
            return !value.trim().startsWith('#');
          }
          return true;
        });
      } catch {
        return ['<dynamic>'];
      }
    } else if (valueString.includes('glob')) {
      // Handle glob patterns
      const globMatch = valueString.match(/glob\s*\(\s*['"](.+?)['"]\s*\)/);
      if (globMatch) {
        return [`glob:${globMatch[1]}`];
      }
    } else if (valueString.includes('(')) {
      // Function call - mark as dynamic
      return ['<computed>'];
    } else {
      // Single value - check if it's commented
      const value = valueString.replace(/['"]/g, '');
      if (!value.trim().startsWith('#')) {
        return [value];
      }
      return [];
    }

    return ['<unknown>'];
  }


  private detectNestType(content: string): 'simple' | 'scons_wrap' {
    return content.includes('SConsWrap') ? 'scons_wrap' : 'simple';
  }

  private parseMultilineConstructs(content: string, structure: NestlyStructure, filePath: string): void {
    // Pattern for multi-line nest.add calls with optional label_func
    const multilineAddPattern = /nest\.add\s*\(\s*['"](\w+)['"]\s*,\s*([\s\S]*?)(?:,\s*label_func\s*=\s*(.*?))?\s*\)/gm;

    let match;
    while ((match = multilineAddPattern.exec(content)) !== null) {
      const [fullMatch, name, valuesStr, labelFunc] = match;
      const startLine = content.substring(0, match.index).split('\n').length - 1;
      const endLine = content.substring(0, match.index + fullMatch.length).split('\n').length - 1;

      // Mark all lines in this construct as processed
      for (let i = startLine; i <= endLine; i++) {
        this.processedLines.add(i);
      }

      // Parse the values - handle multi-line lists and lambdas
      const cleanedValues = valuesStr.replace(/\s+/g, ' ').trim();
      const values = this.parseComplexValues(cleanedValues);

      // Find parent (the most recent active level)
      const activeLevels = structure.levels.filter(l => l.isActive !== false);
      const parent = activeLevels.length > 0 ? activeLevels[activeLevels.length - 1] : null;

      const level: NestLevel = {
        name,
        values,
        lineNumber: startLine,
        filePath,
        depth: activeLevels.length,  // Use active levels count for proper depth
        controlKey: name,
        labelFunction: labelFunc?.trim(),
        isActive: true,
        parent: parent?.name,
        children: []
      };

      // Update parent's children list
      if (parent) {
        if (!parent.children) parent.children = [];
        parent.children.push(level.name);
      }

      structure.levels.push(level);
    }

    // Pattern for conditional nest.add with lambda
    const conditionalAddPattern = /nest\.add\s*\(\s*['"](\w+)['"]\s*,\s*lambda\s+c:\s*([\s\S]*?)\)/gm;
    while ((match = conditionalAddPattern.exec(content)) !== null) {
      const [fullMatch, name, lambdaBody] = match;
      const startLine = content.substring(0, match.index).split('\n').length - 1;
      const endLine = content.substring(0, match.index + fullMatch.length).split('\n').length - 1;

      // Check if already processed
      if (this.processedLines.has(startLine)) continue;

      // Mark all lines as processed
      for (let i = startLine; i <= endLine; i++) {
        this.processedLines.add(i);
      }

      // Find parent (the most recent active level)
      const activeLevels = structure.levels.filter(l => l.isActive !== false);
      const parent = activeLevels.length > 0 ? activeLevels[activeLevels.length - 1] : null;

      const level: NestLevel = {
        name,
        values: ['<conditional>'],
        lineNumber: startLine,
        filePath,
        depth: activeLevels.length,  // Use active levels count for proper depth
        controlKey: name,
        isConditional: true,
        labelFunction: `lambda c: ${lambdaBody.trim()}`,
        isActive: true,
        parent: parent?.name,
        children: []
      };

      // Update parent's children list
      if (parent) {
        if (!parent.children) parent.children = [];
        parent.children.push(level.name);
      }

      structure.levels.push(level);
    }

    // Pattern for nest.add_aggregate calls
    const aggregatePattern = /nest\.add_aggregate\s*\(\s*['"](\w+)['"]\s*,\s*([\s\S]*?)\)/gm;
    while ((match = aggregatePattern.exec(content)) !== null) {
      const [fullMatch, name, typeStr] = match;
      const startLine = content.substring(0, match.index).split('\n').length - 1;
      const endLine = content.substring(0, match.index + fullMatch.length).split('\n').length - 1;

      // Mark all lines as processed
      for (let i = startLine; i <= endLine; i++) {
        this.processedLines.add(i);
      }

      if (structure.aggregates) {
        structure.aggregates.push({
          name,
          type: typeStr.trim(),
          lineNumber: startLine
        });
      }
    }
  }

  private parseComplexValues(valuesStr: string): any[] {
    const trimmed = valuesStr.trim();

    // Handle list literals with multiple lines
    if (trimmed.startsWith('[')) {
      // Extract content between brackets
      const listContent = trimmed.match(/\[([\s\S]*?)\]/);
      if (listContent) {
        const items = listContent[1]
          .split(',')
          .map(item => item.trim())
          .filter(item => {
            // Filter out empty items and commented lines
            if (item.length === 0) return false;
            // Check if line starts with # (commented)
            if (item.startsWith('#')) return false;
            return true;
          })
          .map(item => {
            // Remove quotes if present
            if ((item.startsWith('"') && item.endsWith('"')) ||
                (item.startsWith("'") && item.endsWith("'"))) {
              return item.slice(1, -1);
            }
            // Try to parse as number
            const num = Number(item);
            return isNaN(num) ? item : num;
          })
          .filter(value => {
            // Additional filter for values that become # after quote removal
            if (typeof value === 'string') {
              return !value.trim().startsWith('#');
            }
            return true;
          });
        return items;
      }
    }

    // Handle lambda expressions
    if (trimmed.includes('lambda')) {
      return ['<lambda>'];
    }

    // Handle range expressions
    if (trimmed.includes('range(')) {
      const rangeMatch = trimmed.match(/range\s*\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\)/);
      if (rangeMatch) {
        const start = rangeMatch[2] ? parseInt(rangeMatch[1]) : 0;
        const end = rangeMatch[2] ? parseInt(rangeMatch[2]) : parseInt(rangeMatch[1]);
        return Array.from({length: end - start}, (_, i) => start + i);
      }
    }

    // Fall back to original parsing
    return this.parseValues(trimmed);
  }

  private extractUsedVariablesImproved(lines: string[], startIndex: number): string[] {
    const variables = new Set<string>();
    let inFunction = false;
    let parenCount = 0;

    for (let i = startIndex; i < Math.min(startIndex + 100, lines.length); i++) {
      const line = lines[i];

      if (line.includes('def ')) {
        inFunction = true;
      }

      if (inFunction) {
        // Track parentheses for better function boundary detection
        parenCount += (line.match(/\(/g) || []).length;
        parenCount -= (line.match(/\)/g) || []).length;

        // Extract c['variable'] patterns
        const controlMatches = line.matchAll(/\bc\[['"](\w+)['"]\]/g);
        for (const match of controlMatches) {
          variables.add(match[1]);
        }

        // Extract {variable} format string patterns
        const formatMatches = line.matchAll(/\{(\w+)\}/g);
        for (const match of formatMatches) {
          variables.add(match[1]);
        }

        // Extract c.variable patterns
        const dotMatches = line.matchAll(/\bc\.(\w+)/g);
        for (const match of dotMatches) {
          variables.add(match[1]);
        }

        // Check for function end - improved detection
        const hasReturn = line.includes('return');
        const isBlankLine = line.trim() === '';
        const nextLineIsDef = i + 1 < lines.length && lines[i + 1].includes('def ');
        const nextLineIsDecorator = i + 1 < lines.length && lines[i + 1].trim().startsWith('@');

        if (hasReturn || (inFunction && parenCount === 0 && (isBlankLine || nextLineIsDef || nextLineIsDecorator))) {
          break;
        }
      }
    }

    return Array.from(variables);
  }

  private calculateRemainingDepth(levels: NestLevel[], poppedVar: string): number {
    // Find the index of the popped variable
    const poppedIndex = levels.findIndex(l => l.name === poppedVar);
    if (poppedIndex === -1) return levels.length;

    // Count active levels after the popped one
    return levels.slice(poppedIndex + 1).filter(l => l.isActive !== false).length;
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