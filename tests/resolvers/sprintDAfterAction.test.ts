import { test, expect, describe, beforeEach, vi } from 'vitest';
import { recordMissionOutcome, getMissionOutcome } from '../../src/resolvers/afterActionLog';

// Mock storage client
const mockStorage = {
  get: vi.fn(),
  set: vi.fn()
};

// Mock decisionStorage to return our mock storage client
vi.mock('../../src/resolvers/decisionStorage.js', () => ({
  getStorageClient: vi.fn().mockImplementation(() => mockStorage)
}));

describe('Sprint D - After-Action Review System', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('accuracy-delta computation works correctly', async () => {
    const payload = {
      workOrderId: 'TEST-WO-001',
      predictedPeakDepthM: 0.450,
      actualObservedDepthM: 0.425,
      deploymentMinutes: 45,
      outcomeRating: 'EFFECTIVE',
      crewFeedback: 'Operation completed successfully',
      lessonsLearned: 'Better site preparation needed'
    };

    mockStorage.set.mockResolvedValue(undefined);
    
    const result = await recordMissionOutcome(payload, null, { accountId: 'test-account-123' });
    
    // Check that the function succeeded
    expect(result.success).toBe(true);
    
    // Check that delta was computed correctly in the returned data
    expect(result.data.depthPredictionDeltaM).toBe(-0.025); // 0.425 - 0.450 = -0.025
    
    // Check that the data was saved correctly
    expect(mockStorage.set).toHaveBeenCalled();
    const savedData = JSON.parse(mockStorage.set.mock.calls[0][1]);
    expect(savedData.depthPredictionDeltaM).toBe(-0.025);
  });

  test('KVS save/load round-trip works', async () => {
    const payload = {
      workOrderId: 'TEST-WO-002',
      predictedPeakDepthM: 0.300,
      actualObservedDepthM: 0.350,
      deploymentMinutes: 30,
      outcomeRating: 'PARTIALLY_EFFECTIVE',
      crewFeedback: 'Some delays encountered',
      lessonsLearned: 'Need backup equipment on site'
    };

    // Mock the storage operations
    mockStorage.set.mockResolvedValue(undefined);
    mockStorage.get.mockResolvedValue(JSON.stringify({
      ...payload,
      depthPredictionDeltaM: 0.050, // 0.350 - 0.300 = 0.050
      recordedAt: new Date().toISOString(),
      recordedBy: 'test-account-123'
    }));

    // Save the mission outcome
    const saveResult = await recordMissionOutcome(payload, null, { accountId: 'test-account-123' });
    expect(saveResult.success).toBe(true);

    // Load the mission outcome
    const loadResult = await getMissionOutcome('TEST-WO-002', null);
    expect(loadResult.success).toBe(true);
    expect(loadResult.data.workOrderId).toBe('TEST-WO-002');
    expect(loadResult.data.predictedPeakDepthM).toBe(0.300);
    expect(loadResult.data.actualObservedDepthM).toBe(0.350);
    expect(loadResult.data.depthPredictionDeltaM).toBe(0.050); // 0.350 - 0.300 = 0.050
  });

  test('unauthenticated write rejection works', async () => {
    const payload = {
      workOrderId: 'TEST-WO-003',
      predictedPeakDepthM: 0.400,
      actualObservedDepthM: 0.400,
      deploymentMinutes: 60,
      outcomeRating: 'EFFECTIVE',
      crewFeedback: '',
      lessonsLearned: ''
    };

    // Try to save without auth context (should fail)
    const result1 = await recordMissionOutcome(payload, null, undefined);
    expect(result1.success).toBe(false);
    expect(result1.error).toContain('Authentication required');

    // Try to save with invalid auth context (should fail)
    const result2 = await recordMissionOutcome(payload, null, {});
    expect(result2.success).toBe(false);
    expect(result2.error).toContain('Authentication required');
  });

  test('invalid rating validation works', async () => {
    const payload = {
      workOrderId: 'TEST-WO-004',
      predictedPeakDepthM: 0.250,
      actualObservedDepthM: 0.260,
      deploymentMinutes: 20,
      outcomeRating: 'INVALID_RATING', // Invalid rating
      crewFeedback: '',
      lessonsLearned: ''
    };

    const result = await recordMissionOutcome(payload, null, { accountId: 'test-account-123' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('outcomeRating must be one of');
  });

  test('invalid depth validation works', async () => {
    const payload = {
      workOrderId: 'TEST-WO-005',
      predictedPeakDepthM: -0.100, // Negative depth is invalid
      actualObservedDepthM: 0.200,
      deploymentMinutes: 25,
      outcomeRating: 'EFFECTIVE',
      crewFeedback: '',
      lessonsLearned: ''
    };

    const result = await recordMissionOutcome(payload, null, { accountId: 'test-account-123' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('predictedPeakDepthM must be a valid non-negative number');
  });
});