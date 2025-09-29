import * as path from 'path';
import * as vscode from 'vscode';
import { NestlyParser } from './parser/nestlyParser';
import { NestlyTreeProvider } from './providers/treeProvider';
import { NestlyWebViewProvider } from './providers/webViewProvider';

export function activate(context: vscode.ExtensionContext) {
  console.log('SCons Nestly Navigator is now active!');

  const parser = new NestlyParser();
  const treeProvider = new NestlyTreeProvider();
  
  // Register TreeView
  const treeView = vscode.window.createTreeView('nestlyStructure', {
    treeDataProvider: treeProvider,
    showCollapseAll: true
  });

  // Store current structure for WebView
  let currentStructure: any = null;

  // Function to parse a file (with optional force flag)
  async function parseFile(filePath: string, force: boolean = false) {
    const fileName = path.basename(filePath);

    // Check if it's a SCons file (unless forced)
    if (!force && !fileName.match(/SConstruct|SConscript|.*\.scons$/)) {
      return false;
    }

    try {
      const structure = await parser.parseFile(filePath);
      currentStructure = structure;
      treeProvider.refresh(structure);

      // Update status bar
      vscode.window.setStatusBarMessage(
        `📊 Nestly: ${structure.levels.length} levels, ${structure.targets.length} targets, ${structure.combinations.length} combinations`,
        5000
      );
      return true;
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to parse nestly structure: ${error}`);
      return false;
    }
  }

  // Function to parse active file
  async function parseActiveFile() {
    const activeEditor = vscode.window.activeTextEditor;
    if (!activeEditor) return;

    await parseFile(activeEditor.document.fileName);
  }

  // Register commands
  const refreshCommand = vscode.commands.registerCommand('nestlyNavigator.refresh', () => {
    parseActiveFile();
  });

  const expandAllCommand = vscode.commands.registerCommand('nestlyNavigator.expandAll', () => {
    // TreeView doesn't have built-in expand all, would need custom implementation
    vscode.window.showInformationMessage('Expanding all nodes...');
  });

  const collapseAllCommand = vscode.commands.registerCommand('nestlyNavigator.collapseAll', () => {
    vscode.window.showInformationMessage('Collapsing all nodes...');
  });

  // Parse any file command
  const parseFileCommand = vscode.commands.registerCommand('nestlyNavigator.parseFile', async () => {
    const activeEditor = vscode.window.activeTextEditor;
    if (!activeEditor) {
      vscode.window.showErrorMessage('No active file to parse');
      return;
    }

    const result = await parseFile(activeEditor.document.fileName, true);
    if (result) {
      vscode.window.showInformationMessage(
        `Successfully parsed Nestly structure: ${currentStructure.levels.length} levels found`
      );
    }
  });

  // Open in WebView command
  const openInWindowCommand = vscode.commands.registerCommand('nestlyNavigator.openInWindow', () => {
    if (!currentStructure) {
      vscode.window.showErrorMessage('No Nestly structure to display. Parse a file first.');
      return;
    }
    NestlyWebViewProvider.createOrShow(context.extensionUri, currentStructure);
  });

  // Set up file watcher
  const watcher = vscode.workspace.createFileSystemWatcher('**/{SConstruct,SConscript,*.scons}');
  
  watcher.onDidChange(uri => {
    if (vscode.window.activeTextEditor?.document.uri.toString() === uri.toString()) {
      parseActiveFile();
    }
  });

  // Parse on activation and editor change
  parseActiveFile();
  
  const onDidChangeActiveEditor = vscode.window.onDidChangeActiveTextEditor(() => {
    parseActiveFile();
  });

  // Register hover provider for showing variable values
  const hoverProvider = vscode.languages.registerHoverProvider(
    { scheme: 'file', pattern: '**/{SConstruct,SConscript,*.scons}' },
    {
      provideHover(document, position, token) {
        const range = document.getWordRangeAtPosition(position);
        const word = document.getText(range);
        
        // Check if hovering over c['variable']
        const line = document.lineAt(position.line).text;
        const varMatch = line.match(/c\[['"](\w+)['"]\]/);
        
        if (varMatch && varMatch[1] === word) {
          return new vscode.Hover([
            `**Nestly Variable**: \`${word}\``,
            'This variable is available in the control dictionary at this nesting level.'
          ]);
        }
        
        return null;
      }
    }
  );

  // Clean up
  context.subscriptions.push(
    treeView,
    refreshCommand,
    expandAllCommand,
    collapseAllCommand,
    parseFileCommand,
    openInWindowCommand,
    watcher,
    onDidChangeActiveEditor,
    hoverProvider
  );
}

export function deactivate() {}