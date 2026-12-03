import { describe, it } from 'vitest';
import { loadBostonCatchment, createHydraulicConfigFromCatchment } from '../src/data/catchmentLoader';
import { executeMultiScenarioEvaluationAsync } from '../src/simulation/interventionEngine';

describe('Performance Tests', () => {
  it('should complete multi-scenario evaluation with low-intensity stress profile', async () => {
    const dataset = loadBostonCatchment();
    const config = createHydraulicConfigFromCatchment(dataset);
    
    // Log dataset information for profiling
    console.log(`Dataset grid size: ${dataset.metadata.grid.nx} x ${dataset.metadata.grid.ny}`);
    console.log(`Total cells: ${dataset.metadata.grid.nx * dataset.metadata.grid.ny}`);
    console.log(`Critical roads: ${dataset.criticalRoads.length}`);
    console.log(`Critical facilities: ${dataset.criticalFacilities.length}`);
    console.log(`Drainage inlets: ${config.drainageInlets?.length || 0}`);
    console.log(`Open boundaries: ${config.openBoundaryIndices?.length || 0}`);
    
    // Start timing
    const start = performance.now();
    
    try {
      // Run the evaluation with a moderate stress profile but optimized performance settings
      const result = await executeMultiScenarioEvaluationAsync(
        dataset,
        'synthetic-low-intensity', // Low intensity stress profile for faster execution
        15.0, // Low rainfall rate
        20.0, // Standard time step
        ['disruption-brookline-culvert'], // Standard disruptions
        { maxSubStepSeconds: 4.0 }, // Increase sub-step size to reduce computational load
        { skipGammaScenario: true, skipAlphaScenario: true } // Skip some scenarios to reduce load
      );
      
      const end = performance.now();
      const durationMs = end - start;
      
      console.log(`Multi-scenario evaluation completed in ${durationMs.toFixed(2)} ms`);
      
      // Log result info
      console.log(`Baseline max depth: ${result.baseline.maxWaterDepthM.toFixed(3)} m`);
      // Check if we have plan-beta in the differentials
      if (result.differentials && result.differentials['plan-beta']) {
        console.log(`Plan Beta avoided volume: ${result.differentials['plan-beta'].avoidedSurfaceVolumeM3.toFixed(1)} m³`);
      } else {
        console.log('No plan-beta differential found');
      }
      
      // Check that it completes in under 5 seconds
      if (durationMs >= 5000) {
        throw new Error(`Expected completion under 5000ms, but took ${durationMs.toFixed(2)}ms`);
      }
      
      // Verify result is valid
      if (!result || !result.baseline) {
        throw new Error('Invalid result structure');
      }
    } catch (error) {
      const end = performance.now();
      const durationMs = end - start;
      console.log(`Multi-scenario evaluation failed after ${durationMs.toFixed(2)} ms`);
      console.error('Error:', error);
      throw error;
    }
  }, 20000); // 20 second timeout
});