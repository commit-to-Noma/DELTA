/**
 * Helper functions for the simulate-what-if Rovo action
 * Executes real 2D diffusive-wave hydraulic solver with user-supplied parameters
 */

import bostonCatchmentData from '../data/bostonLongwoodCatchment.json' with { type: 'json' };
import { createHydraulicState, stepHydraulics } from './hydraulicSolver.js';

/**
 * Return the bundled catchment data used by the Forge resolver.
 */
function loadCatchmentData() {
  return bostonCatchmentData;
}

/**
 * Apply blockage percentage to a specific culvert
 */
function applyBlockageToCatchment(catchmentData, blockagePercentage) {
  // Deep clone the catchment data to avoid modifying the original
  const modifiedCatchment = JSON.parse(JSON.stringify(catchmentData));
  
  // Find the Brookline culvert and apply blockage
  if (modifiedCatchment.modelledDrainageInlets) {
    for (const inlet of modifiedCatchment.modelledDrainageInlets) {
      if (inlet.inletId === 'CULVERT-01-BROOKLINE') {
        // Convert percentage (0-100) to ratio (0.0-1.0)
        inlet.blockageRatio = blockagePercentage / 100.0;
        break;
      }
    }
  }
  
  return modifiedCatchment;
}

/**
 * Execute a what-if simulation with the given parameters
 */
function executeWhatIfSimulation(rainfallScale, blockagePercentage) {
  try {
    // Load the base catchment data
    const baseCatchment = loadCatchmentData();
    
    // Apply blockage modifications
    const modifiedCatchment = applyBlockageToCatchment(baseCatchment, blockagePercentage);
    
    // Handle different catchment data structures
    let nx, ny, dx, dy, elevationArray;
    
    // Check if it's the Boston catchment with nested structure
    if (modifiedCatchment.metadata && modifiedCatchment.metadata.grid) {
      const grid = modifiedCatchment.metadata.grid;
      nx = grid.nx;
      ny = grid.ny;
      dx = grid.dx;
      dy = grid.dy;
      
      // Flatten the 2D elevation matrix to 1D
      if (Array.isArray(modifiedCatchment.elevationMatrix) && Array.isArray(modifiedCatchment.elevationMatrix[0])) {
        const flattened = [];
        for (let i = 0; i < modifiedCatchment.elevationMatrix.length; i++) {
          flattened.push(...modifiedCatchment.elevationMatrix[i]);
        }
        elevationArray = new Float64Array(flattened);
      } else {
        elevationArray = Array.isArray(modifiedCatchment.elevationMatrix) 
          ? new Float64Array(modifiedCatchment.elevationMatrix)
          : modifiedCatchment.elevationMatrix;
      }
    } else {
      // Handle the sample catchment preset structure
      nx = modifiedCatchment.nx;
      ny = modifiedCatchment.ny;
      dx = modifiedCatchment.dx;
      dy = modifiedCatchment.dy;
      
      // Flatten the 2D elevation matrix to 1D
      if (Array.isArray(modifiedCatchment.elevationMatrix) && Array.isArray(modifiedCatchment.elevationMatrix[0])) {
        const flattened = [];
        for (let i = 0; i < modifiedCatchment.elevationMatrix.length; i++) {
          flattened.push(...modifiedCatchment.elevationMatrix[i]);
        }
        elevationArray = new Float64Array(flattened);
      } else {
        elevationArray = Array.isArray(modifiedCatchment.elevationMatrix) 
          ? new Float64Array(modifiedCatchment.elevationMatrix)
          : modifiedCatchment.elevationMatrix;
      }
    }
    
    // Debug output for test
    if (typeof process !== 'undefined' && process.env.DEBUG_TEST) {
      console.log('DEBUG: nx=', nx, 'ny=', ny, 'dx=', dx, 'dy=', dy);
      console.log('DEBUG: elevationArray length=', elevationArray.length);
      console.log('DEBUG: elevationArray first 10 values=', elevationArray.slice(0, 10));
    }
    
    // Prepare the hydraulic configuration
    const numCells = nx * ny;
    const defaultInfilMmPerHour = modifiedCatchment.metadata?.infiltrationRateMmPerHour ?? 2.0;
    const infiltrationRate = new Float64Array(numCells);
    infiltrationRate.fill((defaultInfilMmPerHour / 1000) / 3600);

    const drainageInlets = (modifiedCatchment.modelledDrainageInlets || []).map((inlet) => ({
      index: inlet.gridIndex ?? inlet.index,
      capacityM3PerSec: inlet.designCapacityM3PerSec ?? inlet.capacityM3PerSec ?? 0,
      blockageRatio: inlet.inletId === 'CULVERT-01-BROOKLINE'
        ? blockagePercentage / 100.0
        : (inlet.blockageRatio ?? inlet.defaultBlockageRatio ?? 0),
      inletId: inlet.inletId
    }));

    const config = {
      nx: nx,
      ny: ny,
      dx: dx,
      dy: dy,
      elevation: elevationArray,
      manningN: modifiedCatchment.metadata?.manningN || 0.025,
      infiltrationRate,
      drainageInlets,
      openBoundaryIndices: [] // Not available in this dataset
    };
    
    // Create initial hydraulic state
    const initialState = createHydraulicState(config);
    
    // Set rainfall rate based on scale factor
    // Base rainfall rate is derived from the catchment data or a default value
    const baseRainfallRate = modifiedCatchment.baseRainfallRateMmPerHour || 50.0; // Default 50 mm/hr
    const scaledRainfallRate = baseRainfallRate * rainfallScale;
    
    // Run simulation for a faster 600-second (10-minute) peak-intensity screening burst
    // This is optimized for Forge Lambda performance while still capturing peak conditions
    const simulationDuration = 600; // seconds (reduced from 1800 to 600)
    const windowLabel = "10-minute peak-intensity screening burst";
    const scopeNote = "Note: Step 1 models up to 6 hours and Step 2 compares plans over a 30-minute peak burst";
    
    // Execute the simulation with optimized parameters for Forge performance
    const finalState = stepHydraulics(initialState, {
      dtMacroSeconds: simulationDuration,
      rainfallRateMmPerHour: scaledRainfallRate,
      maxSubStepSeconds: 4.0 // Increased from 0.5 to 4.0 for stability with larger steps
    });
    
    // Extract key results
    const results = {
      rainfallScale: rainfallScale,
      blockagePercentage: blockagePercentage,
      scaledRainfallRateMmPerHour: scaledRainfallRate,
      simulationDurationSeconds: simulationDuration,
      windowLabel: windowLabel,
      scopeNote: scopeNote,
      initialStorageM3: finalState.accounting.initialStorageM3,
      currentStorageM3: finalState.accounting.currentStorageM3,
      maxWaterDepthM: Math.max(...finalState.waterDepth),
      cumulativeRainfallM3: finalState.accounting.cumulativeRainfallM3,
      cumulativeDrainageM3: finalState.accounting.cumulativeDrainageM3,
      massBalanceErrorM3: finalState.accounting.massBalanceErrorM3,
      relativeMassBalanceError: finalState.accounting.relativeError,
      drainageByInletId: finalState.accounting.drainageByInletId || {}
    };
    
    const hospitalCells = Array.isArray(modifiedCatchment.hospitalCells)
      ? modifiedCatchment.hospitalCells.filter((index) =>
        Number.isInteger(index) && index >= 0 && index < finalState.waterDepth.length)
      : [];

    if (hospitalCells.length === 0) {
      results.hospitalCellScreening = {
        status: 'UNAVAILABLE',
        reason: 'Catchment data does not provide hospital cell locations.'
      };
    } else {
      const maxDepthM = hospitalCells.reduce(
        (maximum, index) => Math.max(maximum, finalState.waterDepth[index]),
        0
      );
      results.hospitalCellScreening = {
        status: 'SCREENED',
        maxDepthM,
        thresholdM: 0.30,
        belowThreshold: maxDepthM < 0.30
      };
    }
    
    return {
      success: true,
      results: results
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: error.message,
        stack: error.stack
      }
    };
  }
}

export { executeWhatIfSimulation };