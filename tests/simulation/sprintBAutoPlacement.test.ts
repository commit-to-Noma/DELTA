import { describe, it, expect } from 'vitest';
import { computeOptimalSandboxPlacements, executeCustomSandboxAsync } from '../../src/simulation/customSandbox';
import { loadBostonCatchment, type BostonCatchmentDataset } from '../../src/data/catchmentLoader';
import { AUTHORITATIVE_DISRUPTIONS } from '../../src/simulation/disruptionEngine';
import { AUTHORITATIVE_STRESS_PROFILES, createPeakBurstScreeningProfile } from '../../src/simulation/interventionEngine';

// Mock Boston dataset for testing
const mockBostonDataset: BostonCatchmentDataset = {
  metadata: {
    id: 'boston-longwood',
    name: 'Boston Longwood Medical Area',
    crs: 'EPSG:2249',
    grid: {
      nx: 64,
      ny: 64,
      dx: 25,
      dy: 25
    }
  },
  elevationMatrix: Array(64).fill(null).map((_, r) => 
    Array(64).fill(null).map((_, c) => {
      // Create a simple elevation model with a depression in the center
      const centerX = 32;
      const centerY = 32;
      const distance = Math.sqrt(Math.pow(r - centerY, 2) + Math.pow(c - centerX, 2));
      // Higher elevations at edges, lower in center
      return 10 + distance * 0.1;
    })
  ),
  criticalInlets: [
    { inletId: 'inlet-1', gridCell: [30, 30] },
    { inletId: 'inlet-2', gridCell: [35, 35] }
  ],
  criticalRoads: [
    {
      id: 'road-1',
      name: 'Main Street',
      gridCells: [[30, 30], [30, 31], [30, 32]]
    }
  ],
  criticalFacilities: [
    { facilityId: 'FAC-01-BWH', gridCell: [25, 25], accessArteries: ['Main Street'] }
  ]
};

// Mock Cedar Creek dataset (smaller grid)
const mockCedarCreekDataset = {
  metadata: {
    id: 'cedar-creek-demo',
    name: 'Cedar Creek Demonstration Grid',
    crs: 'EPSG:2249',
    grid: {
      nx: 8,
      ny: 8,
      dx: 25,
      dy: 25
    }
  },
  elevationMatrix: Array(8).fill(null).map((_, r) => 
    Array(8).fill(null).map((_, c) => 5 + r + c * 0.1)
  ),
  criticalInlets: [
    { inletId: 'inlet-1', gridCell: [3, 3] },
    { inletId: 'inlet-2', gridCell: [4, 4] }
  ],
  criticalRoads: [
    {
      id: 'road-1',
      name: 'Demo Road',
      gridCells: [[3, 3], [3, 4]]
    }
  ],
  criticalFacilities: [
    { facilityId: 'FAC-01-DEMO', gridCell: [1, 1], accessArteries: ['Demo Road'] }
  ]
};

describe('Sprint B - Auto Placement Functionality', () => {
  it('should dynamically shift pump placement based on water depth', () => {
    // Create water depth arrays with different peak locations
    const waterDepth1 = new Float64Array(64 * 64);
    const waterDepth2 = new Float64Array(64 * 64);
    
    // Set peak flooding at different locations
    waterDepth1[30 * 64 + 30] = 0.5; // Peak at [30, 30]
    waterDepth2[40 * 64 + 40] = 0.7; // Peak at [40, 40]
    
    // Compute placements for both scenarios
    const placements1 = computeOptimalSandboxPlacements(
      mockBostonDataset,
      waterDepth1,
      []
    );
    
    const placements2 = computeOptimalSandboxPlacements(
      mockBostonDataset,
      waterDepth2,
      []
    );
    
    // Find pump placements
    const pump1 = placements1.find(p => p.type === 'PUMP');
    const pump2 = placements2.find(p => p.type === 'PUMP');
    
    // Verify that the pump locations are different
    expect(pump1).toBeDefined();
    expect(pump2).toBeDefined();
    expect(pump1?.row).toBe(30);
    expect(pump1?.col).toBe(30);
    expect(pump2?.row).toBe(40);
    expect(pump2?.col).toBe(40);
  });

  it('should work on both Boston Longwood (64×64) and Cedar Creek (8×8)', () => {
    const waterDepthBoston = new Float64Array(64 * 64);
    const waterDepthCedar = new Float64Array(8 * 8);
    
    // Set some water depth values
    waterDepthBoston[32 * 64 + 32] = 0.4;
    waterDepthCedar[4 * 8 + 4] = 0.3;
    
    // Compute placements for both datasets
    const bostonPlacements = computeOptimalSandboxPlacements(
      mockBostonDataset,
      waterDepthBoston,
      []
    );
    
    const cedarPlacements = computeOptimalSandboxPlacements(
      mockCedarCreekDataset as any, // Type assertion for mock
      waterDepthCedar,
      []
    );
    
    // Both should return valid placements
    expect(bostonPlacements.length).toBeGreaterThanOrEqual(1);
    expect(cedarPlacements.length).toBeGreaterThanOrEqual(1);
    
    // Verify the placements are within bounds
    for (const placement of bostonPlacements) {
      expect(placement.row).toBeGreaterThanOrEqual(0);
      expect(placement.row).toBeLessThan(64);
      expect(placement.col).toBeGreaterThanOrEqual(0);
      expect(placement.col).toBeLessThan(64);
    }
    
    for (const placement of cedarPlacements) {
      expect(placement.row).toBeGreaterThanOrEqual(0);
      expect(placement.row).toBeLessThan(8);
      expect(placement.col).toBeGreaterThanOrEqual(0);
      expect(placement.col).toBeLessThan(8);
    }
  });

  it('never suggests a BLOCKAGE as a mitigation even when drainage disruptions are active', () => {
    const waterDepth = new Float64Array(64 * 64);
    waterDepth[30 * 64 + 30] = 0.3;
    
    const disruptions = [
      { ...AUTHORITATIVE_DISRUPTIONS[0], gridCell: [30, 30], blockageRatio: 0.8 },
      { ...AUTHORITATIVE_DISRUPTIONS[1], gridCell: [35, 35], blockageRatio: 0.6 }
    ];
    
    const placements = computeOptimalSandboxPlacements(
      mockBostonDataset,
      waterDepth,
      disruptions as any
    );
    
    expect(placements.some(p => p.type === 'BLOCKAGE')).toBe(false);
    expect(placements.every(p => p.type === 'PUMP' || p.type === 'BARRIER')).toBe(true);
    expect(placements.some(p => p.type === 'PUMP')).toBe(true);
  });

  it('should target highest-depth flooded road cell closest to hospital for BARRIER placement', () => {
    const waterDepth = new Float64Array(64 * 64);
    
    // Set higher water depth on the road closer to the hospital
    waterDepth[30 * 64 + 30] = 0.4; // On road, closer to hospital
    waterDepth[30 * 64 + 32] = 0.2; // On road, farther from hospital
    
    const placements = computeOptimalSandboxPlacements(
      mockBostonDataset,
      waterDepth,
      []
    );
    
    // Should have a BARRIER placement
    const barrierPlacement = placements.find(p => p.type === 'BARRIER');
    expect(barrierPlacement).toBeDefined();
    
    // Should target the road cell with higher water depth that's closer to hospital
    expect(barrierPlacement?.row).toBe(30);
    expect(barrierPlacement?.col).toBe(30);
  });

  it('Plan Custom evaluated on Step 2 1,800s peak-burst window keeps avoidedVolumeM3 <= baselineStorageM3', async () => {
    const boston = loadBostonCatchment();
    const peakProfile = createPeakBurstScreeningProfile(AUTHORITATIVE_STRESS_PROFILES['reference-noaa-50yr']);
    const result = await executeCustomSandboxAsync(
      boston,
      peakProfile,
      ['DISRUPTION-01-CULVERT-DEBRIS'],
      [
        { id: 'auto-pump-38-14', row: 38, col: 14, type: 'PUMP', strength: 4 },
        { id: 'auto-barrier-21-16', row: 21, col: 16, type: 'BARRIER', strength: 1 }
      ],
      1
    );

    expect(peakProfile.durationSeconds).toBe(1800);
    expect(result.delta.avoidedVolumeM3).toBeLessThanOrEqual(result.baseline.currentStorageM3);
    expect(result.custom.currentStorageM3).toBeGreaterThanOrEqual(0);
  });
});