# SCons Nestly Navigator

A VSCode extension that visualizes nestly structures in SCons build files, making it easier to understand and navigate complex parameter combinations.

## Features

- **Chronological Visualization**: View nest levels, targets, and pop operations in the order they appear in your file
- **WebView Panel**: Rich visualization with nested structure, stack timeline, and inline targets
- **Navigate to Code**: Click on any item to jump directly to its location in the source file
- **Auto-Refresh**: Automatically updates when you edit and save SCons files
- **Stack Tracking**: See how variables are added and removed from the nesting stack
- **Target Integration**: Targets appear inline at their definition points with proper nesting depth
- **Label Functions**: Supports custom label functions for nest levels
- **Rich Decorators**: Handles both `@nest.add_target` and `@nest.add_target_with_env` decorators
- **Pop Operations**: Tracks `nest.pop()` calls and shows which variables are removed

## Usage

1. Open any SCons file (`.scons`, `SConstruct`, `SConscript`)
2. Run command: "Nestly: Visualize Structure" or "Nestly: Parse Arbitrary File"
3. View the chronological structure showing nest levels, targets, and pop operations
4. Click on line numbers to navigate to code definitions

## Example

Given this SCons file:
```python
nest = SConsWrap(Nest(), 'build', alias_environment=env)

nest.add('algorithm', ['full', 'pam'])
nest.add('k', [1, 2, 3])

@nest.add_target()
def run_clustering(env, c):
    cmd = f"cluster --method {c['algorithm']} --k {c['k']}"
    return env.Command(...)
```

The extension displays:
```
Nested Structure:
  + algorithm [full, pam] line 27
    + k [1, 2, 3] line 28
      target: run_clustering() (with env) line 30

Stack Timeline:
  Line 27: Added algorithm
  Stack: [algorithm]

  Line 28: Added k
  Stack: [algorithm → k]
```

## Supported Patterns

- `nest.add()` - Basic parameter levels
- `nest.add_aggregate()` - Aggregate collections
- `@nest.add_target()` - Target functions
- `@nest.add_target_with_env()` - Environment-aware targets
- `nest.pop()` - Aggregation points
- Lambda functions and dynamic values
- Multi-line constructs

## Requirements

- VSCode 1.85.0 or higher (compatible with Cursor editor)
- SCons files using the nestly library

## Commands

This extension provides the following commands:

- `Nestly: Visualize Structure` - Open visualization panel for the current SCons file
- `Nestly: Parse Arbitrary File` - Parse and visualize any specified file


## Known Issues

- Glob patterns show as `<glob:pattern>` rather than expanded file lists
- Dynamic values computed at runtime show as `<computed>` or `<conditional>`
- Comment filtering only works for values prefixed with `#` in list literals

## Release Notes

### 0.1.0

- Initial release
- Chronological visualization of nest levels, targets, and pop operations
- WebView panel with nested structure and stack timeline
- Click-to-navigate for all items with line numbers
- Support for `nest.add()`, `nest.add_aggregate()`, and `nest.pop()`
- Decorator support: `@nest.add_target` and `@nest.add_target_with_env`
- Parent-child relationship tracking in nested structures
- Inline target display at proper nesting depths
- Comment filtering for list values starting with `#`
- Both regex and AST parsing strategies with automatic buffer management

## Contributing

Found a bug or have a feature request? Please open an issue on [GitHub](https://github.com/patrickvossler18/scons-nestly-navigator).

## License

MIT