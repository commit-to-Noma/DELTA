import api, { route } from '@forge/api';
import { getStorageClient } from './decisionStorage.js';

/**
 * DELTA Post-Incident Mission Outcome / After-Action Review System
 * 
 * Captures actual field results vs. predicted physics, computes accuracy deltas,
 * and records crew feedback and lessons learned for continuous operational improvement.
 */

/**
 * Record mission outcome data for a work order
 * @param {Object} payload - Mission outcome data
 * @param {string} payload.workOrderId - The work order ID
 * @param {number} payload.predictedPeakDepthM - Predicted peak depth in meters
 * @param {number} payload.actualObservedDepthM - Actual observed depth in meters
 * @param {number} payload.deploymentMinutes - Deployment time in minutes
 * @param {string} payload.outcomeRating - EFFECTIVE | PARTIALLY_EFFECTIVE | INEFFECTIVE
 * @param {string} payload.crewFeedback - Feedback from crew members
 * @param {string} payload.lessonsLearned - Lessons learned from the mission
 * @param {Object} storageOverride - Optional storage client override
 * @param {Object} authContext - Authentication context
 * @returns {Promise<Object>} Result object with success flag and data or error
 */
export async function recordMissionOutcome(payload, storageOverride, authContext) {
  try {
    // Require authenticated caller for write operations
    if (!authContext || !authContext.accountId) {
      throw new Error('Authentication required to record mission outcome');
    }

    // Validate required fields
    if (!payload.workOrderId) {
      throw new Error('workOrderId is required');
    }

    if (typeof payload.predictedPeakDepthM !== 'number' || isNaN(payload.predictedPeakDepthM) || payload.predictedPeakDepthM < 0) {
      throw new Error('predictedPeakDepthM must be a valid non-negative number');
    }

    if (typeof payload.actualObservedDepthM !== 'number' || isNaN(payload.actualObservedDepthM) || payload.actualObservedDepthM < 0) {
      throw new Error('actualObservedDepthM must be a valid non-negative number');
    }

    if (typeof payload.deploymentMinutes !== 'number' || isNaN(payload.deploymentMinutes) || payload.deploymentMinutes < 0) {
      throw new Error('deploymentMinutes must be a valid non-negative number');
    }

    const validRatings = ['EFFECTIVE', 'PARTIALLY_EFFECTIVE', 'INEFFECTIVE'];
    if (!validRatings.includes(payload.outcomeRating)) {
      throw new Error('outcomeRating must be one of: EFFECTIVE, PARTIALLY_EFFECTIVE, INEFFECTIVE');
    }

    // Compute accuracy delta
    const depthPredictionDeltaM = +(payload.actualObservedDepthM - payload.predictedPeakDepthM).toFixed(3);

    // Prepare data for storage
    const missionOutcomeData = {
      workOrderId: payload.workOrderId,
      predictedPeakDepthM: payload.predictedPeakDepthM,
      actualObservedDepthM: payload.actualObservedDepthM,
      deploymentMinutes: payload.deploymentMinutes,
      outcomeRating: payload.outcomeRating,
      crewFeedback: payload.crewFeedback || '',
      lessonsLearned: payload.lessonsLearned || '',
      depthPredictionDeltaM,
      recordedAt: new Date().toISOString(),
      recordedBy: authContext.accountId
    };

    // Store in Forge KVS
    const storage = storageOverride || getStorageClient();
    const key = `after-action:${payload.workOrderId}`;
    await storage.set(key, JSON.stringify(missionOutcomeData));

    return {
      success: true,
      data: missionOutcomeData
    };
  } catch (error) {
    console.error('[DELTA] Failed to record mission outcome:', error);
    return {
      success: false,
      error: error.message || 'Failed to record mission outcome'
    };
  }
}

/**
 * Get mission outcome data for a work order
 * @param {string} workOrderId - The work order ID
 * @param {Object} storageOverride - Optional storage client override
 * @returns {Promise<Object>} Result object with success flag and data or error
 */
export async function getMissionOutcome(workOrderId, storageOverride) {
  try {
    if (!workOrderId) {
      throw new Error('workOrderId is required');
    }

    // Retrieve from Forge KVS
    const storage = storageOverride || getStorageClient();
    const key = `after-action:${workOrderId}`;
    const storedData = await storage.get(key);

    if (!storedData) {
      return {
        success: true,
        data: null
      };
    }

    const missionOutcomeData = JSON.parse(storedData);
    return {
      success: true,
      data: missionOutcomeData
    };
  } catch (error) {
    console.error('[DELTA] Failed to get mission outcome:', error);
    return {
      success: false,
      error: error.message || 'Failed to get mission outcome'
    };
  }
}