import { NestlyParser } from '../parser/nestlyParser';
import * as path from 'path';

async function testNewFeatures() {
  const parser = new NestlyParser();

  console.log('Testing New Features...\n');

  // Test file with commented values
  const testFile = path.join(__dirname, '../../test/example_sconscript.scons');

  try {
    const result = await parser.parseFile(testFile);

    console.log('=== Filtering Commented Values ===');
    const filterLevel = result.levels.find(l => l.name === 'filter_value');
    if (filterLevel) {
      console.log(`✓ filter_value has ${filterLevel.values.length} values`);
      console.log(`  Values: ${filterLevel.values.join(', ')}`);
      console.log(`  Should NOT contain: # "easy_undergrad"`);

      // Check that commented value is filtered
      const hasCommented = filterLevel.values.some(v =>
        typeof v === 'string' && (v.includes('#') || v.includes('easy_undergrad'))
      );
      console.log(`  Commented values filtered: ${!hasCommented ? '✅' : '❌'}`);
    }

    console.log('\n=== Pop Operation Tracking ===');
    if (result.popOperations && result.popOperations.length > 0) {
      console.log(`✓ Found ${result.popOperations.length} pop operations:`);
      result.popOperations.slice(0, 5).forEach(pop => {
        console.log(`  - Line ${pop.lineNumber}: popped '${pop.variableName}' (${pop.remainingDepth} levels remaining)`);
      });
    }

    // Check for popped levels
    const poppedLevels = result.levels.filter(l => l.poppedAt !== undefined);
    if (poppedLevels.length > 0) {
      console.log(`\n✓ ${poppedLevels.length} levels marked as popped:`);
      poppedLevels.forEach(level => {
        console.log(`  - ${level.name}: popped at line ${level.poppedAt}, active=${level.isActive}`);
      });
    }

    console.log('\n=== Target Nesting Context ===');
    const targetsWithContext = result.targets.filter(t => t.parentLevels && t.parentLevels.length > 0);
    console.log(`✓ ${targetsWithContext.length} targets have nesting context`);
    targetsWithContext.slice(0, 3).forEach(target => {
      console.log(`  - ${target.name} at depth ${target.nestingDepth}: [${target.parentLevels?.join(' → ')}]`);
    });

    console.log('\n=== Summary ===');
    console.log(`Total levels: ${result.levels.length}`);
    console.log(`Active levels: ${result.levels.filter(l => l.isActive !== false).length}`);
    console.log(`Popped levels: ${result.levels.filter(l => l.isActive === false).length}`);
    console.log(`Targets: ${result.targets.length}`);
    console.log(`Pop operations: ${result.popOperations?.length || 0}`);

  } catch (error) {
    console.error('Error:', error);
  }
}

// Run test
testNewFeatures().catch(console.error);