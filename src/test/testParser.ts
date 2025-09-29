import { NestlyParser } from '../parser/nestlyParser';
import * as path from 'path';

async function testParser() {
  const parser = new NestlyParser();

  console.log('Testing Nestly Parser with example files...\n');

  // Test with simple example
  console.log('=== Testing example.scons ===');
  try {
    const simpleResult = await parser.parseFile(path.join(__dirname, '../../test/example.scons'));
    console.log(`Nest Type: ${simpleResult.nestType}`);
    console.log(`Found ${simpleResult.levels.length} nest levels:`);
    simpleResult.levels.forEach(level => {
      console.log(`  - ${level.name}: ${level.values.length} values at depth ${level.depth}`);
    });
    console.log(`Found ${simpleResult.targets.length} targets`);
    console.log(`Found ${simpleResult.aggregations.length} aggregation points`);
    console.log(`Generated ${simpleResult.combinations.length} parameter combinations\n`);
  } catch (error) {
    console.error('Error parsing example.scons:', error);
  }

  // Test with complex example
  console.log('=== Testing example_sconscript ===');
  try {
    const complexResult = await parser.parseFile(path.join(__dirname, '../../test/example_sconscript'));
    console.log(`Nest Type: ${complexResult.nestType}`);
    console.log(`Found ${complexResult.levels.length} nest levels:`);
    complexResult.levels.forEach(level => {
      console.log(`  - ${level.name}: ${level.values.length} values at depth ${level.depth}`);
      if (level.labelFunction) {
        console.log(`    Label function: ${level.labelFunction.substring(0, 50)}...`);
      }
      if (level.isConditional) {
        console.log(`    (Conditional level)`);
      }
    });
    console.log(`Found ${complexResult.targets.length} targets:`);
    complexResult.targets.forEach(target => {
      console.log(`  - ${target.name}${target.withEnvironment ? ' (with env)' : ''}: uses ${target.usedVariables.join(', ') || 'no variables'}`);
    });
    if (complexResult.aggregates && complexResult.aggregates.length > 0) {
      console.log(`Found ${complexResult.aggregates.length} aggregates:`);
      complexResult.aggregates.forEach(agg => {
        console.log(`  - ${agg.name}: ${agg.type}`);
      });
    }
    console.log(`Found ${complexResult.aggregations.length} aggregation points`);

    // Don't print all combinations for complex example as there may be too many
    if (complexResult.combinations.length > 0) {
      console.log(`Generated ${complexResult.combinations.length} parameter combinations`);
      console.log(`First combination: ${complexResult.combinations[0].path}`);
    }
  } catch (error) {
    console.error('Error parsing example_sconscript:', error);
  }
}

// Run the test
testParser().catch(console.error);