import { executeMultiScenarioEvaluationAsync } from '../src/simulation/interventionEngine.js';

// Simple profiler to identify bottlenecks
async function profileSolver() {
  console.log('Starting profiler...');
  
  // Start overall timer
  const start = performance.now();
  
  try {
    // Run the multi-scenario evaluation
    console.log('Running multi-scenario evaluation...');
    await executeMultiScenarioEvaluationAsync();
    console.log('Multi-scenario evaluation completed');
  } catch (error) {
    console.error('Error during execution:', error);
  }
  
  // End overall timer
  const end = performance.now();
  const totalTime = end - start;
  console.log(`Total execution time: ${totalTime.toFixed(2)} ms`);
  console.log(`Total execution time: ${(totalTime/1000).toFixed(2)} seconds`);
}

profileSolver();