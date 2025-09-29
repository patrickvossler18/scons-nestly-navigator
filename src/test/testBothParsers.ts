import { NestlyParser } from '../parser/nestlyParser';
import { AstNestlyParser } from '../parser/astNestlyParser';
import * as path from 'path';

async function testBothParsers() {
  const regexParser = new NestlyParser();
  const astParser = new AstNestlyParser();

  console.log('Testing Both Parsers with example files...\n');

  // Test with simple example
  console.log('=== Testing example.scons ===');
  console.log('--- Regex Parser (with deduplication) ---');
  try {
    const startTime = Date.now();
    const regexResult = await regexParser.parseFile(path.join(__dirname, '../../test/example.scons'));
    const regexTime = Date.now() - startTime;

    console.log(`Nest Type: ${regexResult.nestType}`);
    console.log(`Found ${regexResult.levels.length} nest levels`);
    console.log(`Found ${regexResult.targets.length} targets`);
    console.log(`Generated ${regexResult.combinations.length} parameter combinations`);
    console.log(`Parse time: ${regexTime}ms\n`);
  } catch (error) {
    console.error('Error with regex parser:', error);
  }

  console.log('--- AST Parser ---');
  try {
    const startTime = Date.now();
    const astResult = await astParser.parseFile(path.join(__dirname, '../../test/example.scons'));
    const astTime = Date.now() - startTime;

    console.log(`Nest Type: ${astResult.nestType}`);
    console.log(`Found ${astResult.levels.length} nest levels`);
    console.log(`Found ${astResult.targets.length} targets`);
    console.log(`Generated ${astResult.combinations.length} parameter combinations`);
    console.log(`Parse time: ${astTime}ms\n`);
  } catch (error) {
    console.error('Error with AST parser:', error);
  }

  // Test with real-world example
  console.log('=== Testing example_sconscript (Real-world 38KB file) ===');

  let regexResult: any;
  let astResult: any;

  console.log('--- Regex Parser (with deduplication) ---');
  try {
    const startTime = Date.now();
    regexResult = await regexParser.parseFile(path.join(__dirname, '../../test/example_sconscript'));
    const regexTime = Date.now() - startTime;

    console.log(`✓ Parse successful!`);
    console.log(`  Nest Type: ${regexResult.nestType}`);
    console.log(`  Found ${regexResult.levels.length} nest levels`);
    console.log(`  Found ${regexResult.targets.length} targets`);
    console.log(`  Found ${regexResult.aggregates?.length || 0} aggregates`);
    console.log(`  Parse time: ${regexTime}ms\n`);

    // Show first few levels for comparison
    console.log('  First 5 levels:');
    regexResult.levels.slice(0, 5).forEach((level: any) => {
      console.log(`    - ${level.name}: ${level.values.length} values at depth ${level.depth}`);
    });
    console.log();
  } catch (error) {
    console.error('✗ Error with regex parser:', error);
  }

  console.log('--- AST Parser (with buffer size fix) ---');
  try {
    const startTime = Date.now();
    astResult = await astParser.parseFile(path.join(__dirname, '../../test/example_sconscript'));
    const astTime = Date.now() - startTime;

    console.log(`✓ Parse successful!`);
    console.log(`  Nest Type: ${astResult.nestType}`);
    console.log(`  Found ${astResult.levels.length} nest levels`);
    console.log(`  Found ${astResult.targets.length} targets`);
    console.log(`  Found ${astResult.aggregates?.length || 0} aggregates`);
    console.log(`  Parse time: ${astTime}ms\n`);

    // Show first few levels for comparison
    console.log('  First 5 levels:');
    astResult.levels.slice(0, 5).forEach((level: any) => {
      console.log(`    - ${level.name}: ${level.values.length} values at depth ${level.depth}`);
    });
    console.log();
  } catch (error: any) {
    console.error(`✗ Error with AST parser: ${error.message}`);
  }

  // Compare results if both parsers succeeded
  if (regexResult && astResult) {
    console.log('=== Comparison Summary ===');
    const levelMatch = regexResult.levels.length === astResult.levels.length;
    const targetMatch = regexResult.targets.length === astResult.targets.length;
    const aggregateMatch = (regexResult.aggregates?.length || 0) === (astResult.aggregates?.length || 0);

    console.log(`  Levels match: ${levelMatch ? '✓' : '✗'} (Regex: ${regexResult.levels.length}, AST: ${astResult.levels.length})`);
    console.log(`  Targets match: ${targetMatch ? '✓' : '✗'} (Regex: ${regexResult.targets.length}, AST: ${astResult.targets.length})`);
    console.log(`  Aggregates match: ${aggregateMatch ? '✓' : '✗'} (Regex: ${regexResult.aggregates?.length || 0}, AST: ${astResult.aggregates?.length || 0})`);

    if (!levelMatch || !targetMatch || !aggregateMatch) {
      console.log('\n  ⚠ Parsers produced different results - investigation needed');
    } else {
      console.log('\n  ✓ Both parsers produced identical structural results');
    }
  }
}

// Run the test
testBothParsers().catch(console.error);