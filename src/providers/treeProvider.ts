import * as vscode from 'vscode';
import { NestlyStructure } from '../parser/types';

export class NestlyTreeProvider implements vscode.TreeDataProvider<NestlyItem> {
  private _onDidChangeTreeData: vscode.EventEmitter<NestlyItem | undefined | null | void> = 
    new vscode.EventEmitter<NestlyItem | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<NestlyItem | undefined | null | void> = 
    this._onDidChangeTreeData.event;

  private structure: NestlyStructure | undefined;

  constructor() {}

  refresh(structure: NestlyStructure): void {
    this.structure = structure;
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: NestlyItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: NestlyItem): Thenable<NestlyItem[]> {
    if (!this.structure) {
      return Promise.resolve([]);
    }

    if (!element) {
      // Root level items
      const items: NestlyItem[] = [];
      
      // Add Nest Levels section
      if (this.structure.levels.length > 0) {
        items.push(new NestlyItem(
          'Nest Levels',
          `${this.structure.levels.length} levels`,
          vscode.TreeItemCollapsibleState.Expanded,
          'section',
          undefined,
          'layers'
        ));
      }

      // Add Targets section
      if (this.structure.targets.length > 0) {
        items.push(new NestlyItem(
          'Targets',
          `${this.structure.targets.length} targets`,
          vscode.TreeItemCollapsibleState.Collapsed,
          'section',
          undefined,
          'target'
        ));
      }

      // Add Combinations section
      if (this.structure.combinations.length > 0) {
        items.push(new NestlyItem(
          'Parameter Combinations',
          `${this.structure.combinations.length} combinations`,
          vscode.TreeItemCollapsibleState.Collapsed,
          'section',
          undefined,
          'list-tree'
        ));
      }

      return Promise.resolve(items);
    }

    // Handle section expansion
    if (element.contextValue === 'section') {
      switch (element.label) {
        case 'Nest Levels':
          return Promise.resolve(this.getNestLevelItems());
        case 'Targets':
          return Promise.resolve(this.getTargetItems());
        case 'Parameter Combinations':
          return Promise.resolve(this.getCombinationItems());
      }
    }

    // Handle nest level expansion (show values and targets)
    if (element.contextValue === 'nestLevel') {
      const level = this.structure.levels.find(l => l.name === element.label);
      if (level) {
        const items: NestlyItem[] = [];

        // Add values
        level.values.forEach(value => {
          items.push(new NestlyItem(
            String(value),
            `c['${level.controlKey}'] = ${JSON.stringify(value)}`,
            vscode.TreeItemCollapsibleState.None,
            'parameterValue',
            {
              command: 'vscode.open',
              title: 'Open',
              arguments: [vscode.Uri.file(level.filePath), {
                selection: new vscode.Range(level.lineNumber, 0, level.lineNumber, 0)
              }]
            },
            'symbol-variable'
          ));
        });

        // Add targets defined at this level
        const targetsAtLevel = this.structure.targets.filter(t =>
          t.parentLevels &&
          t.parentLevels.includes(level.name) &&
          t.nestingDepth === level.depth + 1
        );

        if (targetsAtLevel.length > 0) {
          // Add a separator or group indicator
          items.push(new NestlyItem(
            '🎯 Targets at this level',
            `${targetsAtLevel.length} target(s)`,
            vscode.TreeItemCollapsibleState.Collapsed,
            'targetGroup',
            undefined,
            'target'
          ));
        }

        return Promise.resolve(items);
      }
    }

    // Handle target group expansion
    if (element.contextValue === 'targetGroup') {
      // Find parent level from the tree hierarchy
      const parentLabel = element.label?.replace('🎯 Targets at this level', '').trim();
      const level = this.structure.levels.find(l => element.parent?.label === l.name);

      if (level) {
        const targetsAtLevel = this.structure.targets.filter(t =>
          t.parentLevels &&
          t.parentLevels.includes(level.name) &&
          t.nestingDepth === level.depth + 1
        );

        return Promise.resolve(targetsAtLevel.map(target =>
          new NestlyItem(
            target.name,
            `Uses: ${target.usedVariables.join(', ') || 'none'}`,
            vscode.TreeItemCollapsibleState.None,
            'target',
            {
              command: 'vscode.open',
              title: 'Open',
              arguments: [vscode.Uri.file(this.structure!.filePath), {
                selection: new vscode.Range(target.lineNumber, 0, target.lineNumber, 0)
              }]
            },
            'symbol-function'
          )
        ));
      }
    }

    // Handle combination expansion (show variables)
    if (element.contextValue === 'combination') {
      const combo = this.structure.combinations.find(c => c.path === element.label);
      if (combo) {
        return Promise.resolve(Array.from(combo.variables.entries()).map(([key, value]) =>
          new NestlyItem(
            key,
            String(value),
            vscode.TreeItemCollapsibleState.None,
            'variable',
            undefined,
            'symbol-constant'
          )
        ));
      }
    }

    return Promise.resolve([]);
  }

  private getNestLevelItems(): NestlyItem[] {
    if (!this.structure) return [];

    return this.structure.levels.map(level => {
      // Count targets at this level
      const targetsAtLevel = this.structure!.targets.filter(t =>
        t.parentLevels &&
        t.parentLevels.includes(level.name) &&
        t.nestingDepth === level.depth + 1
      ).length;

      // Create description including pop status
      let description = `Level ${level.depth}: ${level.values.length} values`;
      if (targetsAtLevel > 0) {
        description += ` | ${targetsAtLevel} targets`;
      }
      if (level.poppedAt !== undefined) {
        description += ` | ❌ popped at line ${level.poppedAt}`;
      }

      const item = new NestlyItem(
        level.name,
        description,
        vscode.TreeItemCollapsibleState.Collapsed,
        'nestLevel',
        {
          command: 'vscode.open',
          title: 'Open',
          arguments: [vscode.Uri.file(level.filePath), {
            selection: new vscode.Range(level.lineNumber, 0, level.lineNumber, 0)
          }]
        },
        level.isActive === false ? 'symbol-null' : 'symbol-parameter'
      );

      // Add depth indicator and active status
      item.description = `Depth ${level.depth}`;
      if (level.isActive === false) {
        item.tooltip = `Popped at line ${level.poppedAt} - no longer in scope`;
      }

      return item;
    });
  }

  private getTargetItems(): NestlyItem[] {
    if (!this.structure) return [];
    
    return this.structure.targets.map(target => {
      const item = new NestlyItem(
        target.name,
        `Uses: ${target.usedVariables.join(', ') || 'none'}`,
        vscode.TreeItemCollapsibleState.None,
        'target',
        {
          command: 'vscode.open',
          title: 'Open',
          arguments: [vscode.Uri.file(this.structure!.filePath), {
            selection: new vscode.Range(target.lineNumber, 0, target.lineNumber, 0)
          }]
        },
        'target'
      );
      
      return item;
    });
  }

  private getCombinationItems(): NestlyItem[] {
    if (!this.structure) return [];
    
    // Limit to first 100 combinations for performance
    const maxCombos = 100;
    const combinations = this.structure.combinations.slice(0, maxCombos);
    
    const items = combinations.map(combo => 
      new NestlyItem(
        combo.path,
        `${combo.variables.size} variables`,
        vscode.TreeItemCollapsibleState.Collapsed,
        'combination',
        undefined,
        'folder'
      )
    );

    if (this.structure.combinations.length > maxCombos) {
      items.push(new NestlyItem(
        `... and ${this.structure.combinations.length - maxCombos} more`,
        'Too many to display',
        vscode.TreeItemCollapsibleState.None,
        'info',
        undefined,
        'info'
      ));
    }

    return items;
  }
}

class NestlyItem extends vscode.TreeItem {
  public parent?: NestlyItem;

  constructor(
    public readonly label: string,
    private readonly desc: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly contextValue: string,
    public readonly command?: vscode.Command,
    iconName?: string
  ) {
    super(label, collapsibleState);

    this.tooltip = `${this.label}: ${this.desc}`;
    this.description = this.desc;

    if (iconName) {
      this.iconPath = new vscode.ThemeIcon(iconName);
    }
  }
}