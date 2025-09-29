export interface NestLevel {
  name: string;              // Parameter name (e.g., 'algorithm')
  values: any[];             // Possible values ['full', 'pam']
  lineNumber: number;        // Source line for navigation
  filePath: string;          // Source file path
  depth: number;             // Nesting depth (0-based)
  controlKey: string;        // Key in control dict (e.g., 'algorithm')
  labelFunction?: string;    // Optional label function (e.g., 'lambda c: ...')
  isConditional?: boolean;   // Whether this level is conditionally added
  poppedAt?: number;         // Line number where this level is popped
  scopeEnd?: number;         // Line where this variable goes out of scope
  isActive?: boolean;        // Whether this level is currently in scope
  parent?: string;           // Parent level name
  children?: string[];       // Child level names
  implicitlyRemoved?: boolean; // True if removed due to parent pop
}

export interface NestTarget {
  name: string;              // Target name
  decorator: string;         // @nest.add_target decorator
  lineNumber: number;
  dependencies: string[];    // Other targets it depends on
  usedVariables: string[];   // Variables from control dict used
  withEnvironment?: boolean; // Whether uses @nest.add_target_with_env
  nestingDepth?: number;     // At which depth this target was defined
  parentLevels?: string[];   // Names of parent nest levels when defined
  scopeContext?: Map<string, any>; // Variables in scope when defined
}

export interface AggregationPoint {
  lineNumber: number;
  targetName: string;
  aggregatedTargets: string[];
}

export interface NestAggregate {
  name: string;              // Aggregate name
  type: string;              // Type (list, dict, etc.)
  lineNumber: number;
}

export interface PopOperation {
  variableName: string;      // Variable being popped
  lineNumber: number;        // Line where pop occurs
  remainingDepth: number;    // How many levels remain after pop
}

export interface NestlyStructure {
  levels: NestLevel[];
  targets: NestTarget[];
  aggregations: AggregationPoint[];
  aggregates?: NestAggregate[];  // nest.add_aggregate calls
  popOperations?: PopOperation[];  // Track all pop operations
  filePath: string;
  combinations: ParameterCombination[];
  nestType?: 'simple' | 'scons_wrap';  // Type of nest initialization
}

export interface ParameterCombination {
  path: string;              // e.g., "algorithm=full/tree=tree1/k=1"
  variables: Map<string, any>; // Complete control dict at this point
}