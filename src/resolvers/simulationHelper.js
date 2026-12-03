/**
 * Helper functions for the simulate-what-if Rovo action
 * Executes real 2D diffusive-wave hydraulic solver with user-supplied parameters
 */

import fs from 'fs';
import path from 'path';
import { createHydraulicState, stepHydraulics } from './hydraulicSolver.js';

/**
 * Load catchment data from JSON file
 */
function loadCatchmentData() {
  // Try to load from the src/data directory
  const dataPath = path.join(__dirname, '..', 'data', 'bostonLongwoodCatchment.json');
  
  if (fs.existsSync(dataPath)) {
    return JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  }
  
  // If that doesn't exist, try alternative paths
  const altPaths = [
    path.join(__dirname, '..', 'src', 'data', 'bostonLongwoodCatchment.json'),
    path.join(__dirname, '..', '..', 'data', 'bostonLongwoodCatchment.json'),
    path.join(process.cwd(), 'src', 'data', 'bostonLongwoodCatchment.json'),
    path.join(process.cwd(), 'data', 'bostonLongwoodCatchment.json')
  ];
  
  for (const altPath of altPaths) {
    if (fs.existsSync(altPath)) {
      return JSON.parse(fs.readFileSync(altPath, 'utf8'));
    }
  }
  
  throw new Error(`Could not find bostonLongwoodCatchment.json in any expected location`);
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
    const config = {
      nx: nx,
      ny: ny,
      dx: dx,
      dy: dy,
      elevation: elevationArray,
      manningN: modifiedCatchment.metadata?.manningN || 0.025,
      infiltrationRate: null, // Not available in this dataset
      drainageInlets: modifiedCatchment.modelledDrainageInlets || [],
      openBoundaryIndices: [] // Not available in this dataset
    };
    
    // Create initial hydraulic state
    const initialState = createHydraulicState(config);
    
    // Set rainfall rate based on scale factor
    // Base rainfall rate is derived from the catchment data or a default value
    const baseRainfallRate = modifiedCatchment.baseRainfallRateMmPerHour || 50.0; // Default 50 mm/hr
    const scaledRainfallRate = baseRainfallRate * rainfallScale;
    
    // Run simulation for a fixed duration (1800 seconds = 30 minutes)
    const simulationDuration = 1800; // seconds
    
    // Execute the simulation
    const finalState = stepHydraulics(initialState, {
      dtMacroSeconds: simulationDuration,
      rainfallRateMmPerHour: scaledRainfallRate,
      maxSubStepSeconds: 0.5
    });
    
    // Extract key results
    const results = {
      rainfallScale: rainfallScale,
      blockagePercentage: blockagePercentage,
      scaledRainfallRateMmPerHour: scaledRainfallRate,
      simulationDurationSeconds: simulationDuration,
      initialStorageM3: finalState.accounting.initialStorageM3,
      currentStorageM3: finalState.accounting.currentStorageM3,
      maxWaterDepthM: Math.max(...finalState.waterDepth),
      cumulativeRainfallM3: finalState.accounting.cumulativeRainfallM3,
      cumulativeDrainageM3: finalState.accounting.cumulativeDrainageM3,
      massBalanceErrorM3: finalState.accounting.massBalanceErrorM3,
      relativeMassBalanceError: finalState.accounting.relativeError,
      drainageByInletId: finalState.accounting.drainageByInletId || {}
    };
    
    // Add hospital corridor passability assessment
    // This would typically check specific cells in the grid that represent hospital access routes
    // For now, we'll use a simplified approach based on water depth
    results.hospitalCorridorPassability = results.maxWaterDepthM < 0.30; // Passable if depth < 30cm
    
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