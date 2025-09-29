import * as vscode from 'vscode';
import { NestlyStructure, NestLevel, NestTarget } from '../parser/types';

export class NestlyWebViewProvider {
  public static currentPanel: vscode.WebviewPanel | undefined;

  public static createOrShow(extensionUri: vscode.Uri, structure: NestlyStructure) {
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn
      : undefined;

    // If we already have a panel, reveal it
    if (NestlyWebViewProvider.currentPanel) {
      NestlyWebViewProvider.currentPanel.reveal(column);
      NestlyWebViewProvider.currentPanel.webview.html = NestlyWebViewProvider.getWebviewContent(structure);
      return;
    }

    // Create a new panel
    const panel = vscode.window.createWebviewPanel(
      'nestlyVisualization',
      'Nestly Structure Visualization',
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    NestlyWebViewProvider.currentPanel = panel;

    // Set HTML content
    panel.webview.html = NestlyWebViewProvider.getWebviewContent(structure);

    // Handle messages from the webview
    panel.webview.onDidReceiveMessage(
      message => {
        switch (message.command) {
          case 'navigate':
            // Open file at specific line
            vscode.workspace.openTextDocument(vscode.Uri.file(structure.filePath)).then(doc => {
              vscode.window.showTextDocument(doc, {
                selection: new vscode.Range(message.line, 0, message.line, 0)
              });
            });
            return;
        }
      },
      undefined,
      []
    );

    // Reset when panel is closed
    panel.onDidDispose(
      () => {
        NestlyWebViewProvider.currentPanel = undefined;
      },
      null,
      []
    );
  }

  private static getWebviewContent(structure: NestlyStructure): string {
    return `<!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Nestly Structure</title>
      <style>
        body {
          font-family: var(--vscode-font-family);
          color: var(--vscode-foreground);
          background-color: var(--vscode-editor-background);
          padding: 20px;
          line-height: 1.6;
        }

        h1, h2, h3 {
          color: var(--vscode-titleBar-activeForeground);
        }

        .container {
          display: flex;
          gap: 20px;
        }

        .section {
          flex: 1;
          background: var(--vscode-editor-background);
          border: 1px solid var(--vscode-panel-border);
          border-radius: 4px;
          padding: 15px;
          margin-bottom: 20px;
        }

        .tree-node {
          margin-left: 20px;
          padding: 4px 0;
          cursor: pointer;
          transition: background-color 0.2s;
        }

        .tree-node:hover {
          background-color: var(--vscode-list-hoverBackground);
        }

        .nested-tree {
          font-family: monospace;
          line-height: 1.8;
          width: 100%;
          height: 400px;
          overflow-y: scroll;
          overflow-x: auto;
          padding: 10px;
          background: var(--vscode-editor-background);
          border: 1px solid var(--vscode-panel-border);
          border-radius: 4px;
        }

        .nest-add {
          color: var(--vscode-gitDecoration-addedResourceForeground);
        }

        .nest-pop {
          color: var(--vscode-gitDecoration-deletedResourceForeground);
          font-weight: bold;
        }

        .nest-target {
          color: var(--vscode-symbolIcon-functionForeground);
          font-style: italic;
        }

        .tree-item {
          padding: 4px 8px;
          margin: 2px 0;
          transition: background-color 0.2s;
          cursor: pointer;
          white-space: nowrap;
        }

        .tree-item:hover {
          background-color: var(--vscode-list-hoverBackground);
        }

        .tree-item.explicitly-popped {
          /* No strikethrough - user doesn't want it */
        }

        .tree-icon {
          display: inline-block;
          width: 20px;
          text-align: center;
        }

        .tree-name {
          font-weight: bold;
          color: var(--vscode-symbolIcon-variableForeground);
        }

        .tree-values {
          color: var(--vscode-descriptionForeground);
          margin-left: 10px;
          font-size: 0.9em;
        }

        .tree-children {
          margin-left: 24px;
        }

        .target-item {
          padding: 6px;
          margin: 3px 0;
          border-left: 2px solid var(--vscode-gitDecoration-modifiedResourceForeground);
          background: var(--vscode-editor-selectionBackground);
        }

        .value-badge {
          display: inline-block;
          padding: 2px 8px;
          margin: 2px;
          background: var(--vscode-badge-background);
          color: var(--vscode-badge-foreground);
          border-radius: 3px;
          font-size: 0.9em;
        }

        .pop-indicator {
          color: var(--vscode-errorForeground);
          margin-left: 10px;
          font-size: 0.9em;
        }

        .code-link {
          color: var(--vscode-textLink-foreground);
          text-decoration: underline;
          cursor: pointer;
        }

        .timeline-event {
          padding: 6px 0;
          border-bottom: 1px solid var(--vscode-panel-border);
        }

        .timeline-add {
          color: var(--vscode-gitDecoration-addedResourceForeground);
        }

        .timeline-pop {
          color: var(--vscode-gitDecoration-deletedResourceForeground);
        }

        .timeline-stack {
          font-family: monospace;
          background: var(--vscode-editor-inactiveSelectionBackground);
          padding: 4px 8px;
          margin-top: 4px;
          border-radius: 3px;
        }

        .collapsible {
          cursor: pointer;
          user-select: none;
        }

        .collapsible:before {
          content: '▼ ';
          display: inline-block;
          transition: transform 0.2s;
        }

        .collapsible.collapsed:before {
          transform: rotate(-90deg);
        }

        .content {
          display: block;
        }

        .content.hidden {
          display: none;
        }
      </style>
    </head>
    <body>
      <h1>Nestly Structure Visualization</h1>

      <div class="container">
        <div class="section">
          <h2>Nested Structure</h2>
          <div class="nested-tree">
            ${this.renderNestedTree(structure)}
          </div>
        </div>

        <div class="section">
          <h2>Stack Timeline</h2>
          ${this.renderStackTimeline(structure)}
        </div>
      </div>

      <!--
      <div class="section">
        <h2>Targets by Nesting Level</h2>
        ${this.renderTargetsByLevel(structure)}
      </div>

      <div class="section">
        <h2>Pop Operations</h2>
        ${this.renderPopOperations(structure)}
      </div>
      -->

      <script>
        const vscode = acquireVsCodeApi();

        function navigate(line) {
          vscode.postMessage({
            command: 'navigate',
            line: line
          });
        }

        document.querySelectorAll('.collapsible').forEach(elem => {
          elem.addEventListener('click', function() {
            this.classList.toggle('collapsed');
            const content = this.nextElementSibling;
            if (content) {
              content.classList.toggle('hidden');
            }
          });
        });
      </script>
    </body>
    </html>`;
  }

  private static renderNestedTree(structure: NestlyStructure): string {
    // Create chronological event list
    type Event = {
      type: 'add' | 'pop' | 'target';
      line: number;
      name: string;
      level?: NestLevel;
      target?: NestTarget;
      depth: number;
    };

    const events: Event[] = [];
    const levelMap = new Map<string, NestLevel>();
    structure.levels.forEach(level => levelMap.set(level.name, level));

    // Add all nest.add events
    structure.levels.forEach(level => {
      events.push({
        type: 'add',
        line: level.lineNumber,
        name: level.name,
        level,
        depth: level.depth
      });
    });

    // Add all pop events from popOperations
    if (structure.popOperations) {
      structure.popOperations.forEach(pop => {
        const level = levelMap.get(pop.variableName);
        if (level) {
          events.push({
            type: 'pop',
            line: pop.lineNumber,
            name: pop.variableName,
            depth: level.depth
          });
        }
      });
    }

    // Add all target events
    structure.targets.forEach(target => {
      events.push({
        type: 'target',
        line: target.lineNumber,
        name: target.name,
        target,
        depth: target.nestingDepth || 0
      });
    });

    // Sort events by line number
    events.sort((a, b) => a.line - b.line);

    // Render events in chronological order
    const currentStack: string[] = [];
    const output: string[] = [];

    events.forEach(event => {
      if (event.type === 'add') {
        const level = event.level!;
        const values = level.values.filter(v => typeof v !== 'string' || !v.startsWith('#'));
        currentStack.push(level.name);

        output.push(`
          <div style="margin-left: ${level.depth * 20}px; padding: 2px 0;">
            <span class="nest-add">➕</span>
            <span class="tree-name">${level.name}</span>
            <span class="tree-values">[${values.slice(0, 3).join(', ')}${values.length > 3 ? '...' : ''}]</span>
            <span class="code-link" onclick="navigate(${level.lineNumber})" style="margin-left: 10px;">line ${level.lineNumber}</span>
          </div>
        `);
      } else if (event.type === 'pop') {
        // Remove from stack
        const index = currentStack.indexOf(event.name);
        if (index !== -1) {
          // Remove this and all deeper levels
          currentStack.length = index;
        }

        output.push(`
          <div style="margin-left: ${event.depth * 20}px; padding: 2px 0;">
            <span class="nest-pop">➖ pop(${event.name})</span>
            <span class="code-link" onclick="navigate(${event.line})" style="margin-left: 10px;">line ${event.line}</span>
          </div>
        `);
      } else if (event.type === 'target') {
        const target = event.target!;
        output.push(`
          <div style="margin-left: ${(event.depth + 1) * 20}px; padding: 2px 0;">
            <span class="nest-target">🎯 ${target.name}()${target.withEnvironment ? ' (with env)' : ''}</span>
            <span class="code-link" onclick="navigate(${target.lineNumber})" style="margin-left: 10px;">line ${target.lineNumber}</span>
          </div>
        `);
      }
    });

    return output.join('') || '<p>No nested structure found</p>';
  }

  private static renderStackTimeline(structure: NestlyStructure): string {
    const timeline: string[] = [];
    const events: Array<{
      line: number,
      type: 'add' | 'pop',
      name: string,
      depth: number,
      implicitlyRemoved?: string[]
    }> = [];

    // Build map for quick lookup
    const levelMap = new Map<string, NestLevel>();
    structure.levels.forEach(level => levelMap.set(level.name, level));

    // Collect all events
    structure.levels.forEach(level => {
      events.push({line: level.lineNumber, type: 'add', name: level.name, depth: level.depth});

      // Only add pop events for explicitly popped items (not implicitly removed ones)
      if (level.poppedAt !== undefined && !level.implicitlyRemoved) {
        // When popping, find all children that will be implicitly removed
        const implicitlyRemoved: string[] = [];
        structure.levels.forEach(otherLevel => {
          if (otherLevel.depth > level.depth &&
              otherLevel.poppedAt === level.poppedAt &&
              otherLevel.implicitlyRemoved) {
            implicitlyRemoved.push(otherLevel.name);
          }
        });

        events.push({
          line: level.poppedAt,
          type: 'pop',
          name: level.name,
          depth: level.depth,
          implicitlyRemoved
        });
      }
    });

    // Sort by line number
    events.sort((a, b) => a.line - b.line);

    // Build timeline with actual stack tracking
    let currentStack: {name: string, depth: number}[] = [];

    events.forEach(event => {
      if (event.type === 'add') {
        currentStack.push({name: event.name, depth: event.depth});
        timeline.push(`
          <div class="timeline-event">
            <span class="timeline-add">➕ Line ${event.line}: Added <strong>${event.name}</strong></span>
            <div class="timeline-stack">Stack: [${currentStack.map(s => s.name).join(' → ')}]</div>
          </div>
        `);
      } else {
        // Remove the popped variable and all deeper levels
        const poppedDepth = event.depth;
        const removedVars: string[] = [];

        // Filter out the popped variable and all deeper levels
        const newStack = currentStack.filter(item => {
          if (item.name === event.name || item.depth > poppedDepth) {
            removedVars.push(item.name);
            return false;
          }
          return true;
        });

        currentStack = newStack;

        timeline.push(`
          <div class="timeline-event">
            <span class="timeline-pop">➖ Line ${event.line}: Popped <strong>${event.name}</strong></span>
            ${removedVars.length > 1 ?
              `<div style="margin-left: 20px; font-size: 0.9em; opacity: 0.8;">
                Also removed: ${removedVars.filter(n => n !== event.name).join(', ')}
              </div>` : ''}
            <div class="timeline-stack">Stack: [${currentStack.map(s => s.name).join(' → ')}]</div>
          </div>
        `);
      }
    });

    return timeline.join('') || '<p>No timeline events</p>';
  }

  private static renderTargetsByLevel(structure: NestlyStructure): string {
    const maxDepth = Math.max(...structure.levels.map(l => l.depth), -1);
    const result: string[] = [];

    for (let depth = 0; depth <= maxDepth + 1; depth++) {
      const targetsAtDepth = structure.targets.filter(t => t.nestingDepth === depth);

      if (targetsAtDepth.length > 0) {
        // Use the parent levels from the first target at this depth
        const parentLevels = depth > 0 && targetsAtDepth[0].parentLevels ?
          targetsAtDepth[0].parentLevels.join(' → ') :
          'seed';

        result.push(`
          <div class="level-item">
            <h4>Depth ${depth} (${parentLevels})</h4>
            ${targetsAtDepth.map(target => `
              <div class="target-item">
                <strong>${target.name}</strong>
                ${target.withEnvironment ? ' (with env)' : ''}
                <br>
                <small>Uses: ${target.usedVariables.length > 0 ? target.usedVariables.join(', ') : 'no variables'}</small>
                <br>
                <span class="code-link" onclick="navigate(${target.lineNumber})">
                  📍 Line ${target.lineNumber}
                </span>
              </div>
            `).join('')}
          </div>
        `);
      }
    }

    return result.join('') || '<p>No targets defined</p>';
  }

  private static renderPopOperations(structure: NestlyStructure): string {
    if (!structure.popOperations || structure.popOperations.length === 0) {
      return '<p>No pop operations detected</p>';
    }

    return structure.popOperations.map(pop => `
      <div class="tree-node">
        <span class="code-link" onclick="navigate(${pop.lineNumber})">
          Line ${pop.lineNumber}
        </span>:
        Popped <strong>${pop.variableName}</strong>
        (${pop.remainingDepth} levels remaining in scope)
      </div>
    `).join('');
  }
}