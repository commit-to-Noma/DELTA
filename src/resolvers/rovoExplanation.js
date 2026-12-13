/**
 * DELTA Phase 4: Deterministic Rovo Physics Explanation Engine
 * 
 * Formulates plain-language, explainable hydraulic engineering rationale
 * strictly derived from actual 2D solver outputs and comparative metrics.
 * 
 * Enforces Truth Gate: Zero invented numbers, zero hallucinated transit delays.
 */

/**
 * Builds deterministic plain-language engineering explanation for Atlassian Rovo Agent.
 * @param {Object} evalData - Multi-scenario evaluation data
 * @returns {Object} Explanation structure
 */
export function buildRovoEngineeringExplanation(evalData) {
  if (!evalData || !evalData.differentials) {
    return {
      headline: 'DELTA Hydraulic Assessment: Evaluation pending.',
      executiveSummary: 'No multi-scenario intervention evaluation recorded.',
      planBreakdown: [],
      recommendationReasoning: 'Run candidate evaluation in DELTA Engine UI to compute hydraulic metrics.'
    };
  }

  const alphaDiff = evalData.differentials['plan-alpha'] || evalData.differentials.planAlpha;
  const betaDiff = evalData.differentials['plan-beta'] || evalData.differentials.planBeta;
  const gammaDiff = evalData.differentials['plan-gamma'] || evalData.differentials.planGamma;

  const metricM3 = value => Number.isFinite(value) ? Math.round(value) : null;
  const formatM3 = value => value === null ? 'not reported' : `${value.toLocaleString()} m³`;
  const roadScreeningSummary = diff => {
    if (!Number.isFinite(diff?.protectedRoadCount)) return 'road-corridor screening changes were not reported';
    const count = diff.protectedRoadCount;
    return `${count} road corridor${count === 1 ? '' : 's'} moved below DELTA's 30 cm screening threshold`;
  };
  const roadScreeningCount = diff =>
    Number.isFinite(diff?.protectedRoadCount) ? diff.protectedRoadCount : null;

  const baselineStorage = metricM3(evalData.baseline?.currentStorageM3);
  const gammaAvoided = metricM3(gammaDiff?.avoidedSurfaceVolumeM3);
  const betaAvoided = metricM3(betaDiff?.avoidedSurfaceVolumeM3);
  const alphaAvoided = metricM3(alphaDiff?.avoidedSurfaceVolumeM3);
  const stormContext = evalData.stormLabel || 'the reported storm scenario';
  const evaluatedFacilities = Array.isArray(evalData.baseline?.hospitals) ? evalData.baseline.hospitals : [];
  const activeFacilityNames = Array.isArray(evalData.simulationMetadata?.activeFacilityNames)
    ? evalData.simulationMetadata.activeFacilityNames
    : [];
  const activeDisruptionLabels = Array.isArray(evalData.simulationMetadata?.activeDisruptionLabels)
    ? evalData.simulationMetadata.activeDisruptionLabels
    : [];
  const activeDisruptions = Array.isArray(evalData.activeDisruptions) ? evalData.activeDisruptions : [];
  const activeFacilityName =
    evaluatedFacilities.find((hospital) => typeof hospital?.name === 'string')?.name ||
    activeFacilityNames.find((name) => typeof name === 'string') ||
    'the active catchment facilities';
  const alphaCorridorName =
    alphaDiff?.protectedRoadNames?.find((name) => typeof name === 'string') ||
    (Array.isArray(evalData.baseline?.roads)
      ? evalData.baseline.roads.find((road) => typeof road?.name === 'string')?.name
      : null) ||
    'the modeled access corridor';
  const gammaAssetName =
    activeDisruptionLabels.find((label) => typeof label === 'string' && /culvert|drainage/i.test(label)) ||
    activeDisruptions.find((asset) => typeof asset?.targetName === 'string')?.targetName ||
    gammaDiff?.targetInfrastructureName ||
    'the modeled drainage asset';

  // Determine which plan is recommended based on evalData
  // First check comparison, then fall back to ranking
  // But if comparison.recommendedPlanId is explicitly null, don't fall back
  let recommendedPlanId;
  if (evalData.comparison && 'recommendedPlanId' in evalData.comparison) {
    // Use comparison value even if it's null
    recommendedPlanId = evalData.comparison.recommendedPlanId;
  } else {
    // Fall back to ranking
    recommendedPlanId = evalData.ranking?.recommendedPlanId;
  }

  // Create plan breakdown with correct recommendations
  const planBreakdown = [
    {
      planId: 'plan-alpha',
      name: `Plan Alpha (Rapid Sandbag Barrier near ${alphaCorridorName})`,
      tradeOffSummary: `Plan Alpha places a rapid sandbag barrier along ${alphaCorridorName}. The evaluation reports ${formatM3(alphaAvoided)} of avoided storage and ${roadScreeningSummary(alphaDiff)}; access to ${activeFacilityName} is not field verified.`,
      avoidedVolumeM3: alphaAvoided,
      protectedRoads: roadScreeningCount(alphaDiff),
      recommended: recommendedPlanId === 'plan-alpha'
    },
    {
      planId: 'plan-beta',
      name: 'Plan Beta (Mobile High-Capacity Pump #1)',
      tradeOffSummary: `Plan Beta models a 2.0 m³/s mechanical suction. The evaluation reports ${formatM3(betaAvoided)} of avoided storage and ${roadScreeningSummary(betaDiff)}; field performance is not verified.`,
      avoidedVolumeM3: betaAvoided,
      protectedRoads: roadScreeningCount(betaDiff),
      recommended: recommendedPlanId === 'plan-beta'
    },
    {
      planId: 'plan-gamma',
      name: `Plan Gamma (Emergency Hydro-Jetting at ${gammaAssetName})`,
      tradeOffSummary: `Plan Gamma models clearing ${gammaAssetName}. The evaluation reports ${formatM3(gammaAvoided)} of avoided storage and ${roadScreeningSummary(gammaDiff)}; hospital or field-route access is not established.`,
      avoidedVolumeM3: gammaAvoided,
      protectedRoads: roadScreeningCount(gammaDiff),
      recommended: recommendedPlanId === 'plan-gamma'
    }
  ];

  // Generate appropriate headline and executive summary based on recommendation
  let headline, executiveSummary;
  
  if (recommendedPlanId === 'plan-beta') {
    headline = `DELTA Hydraulic Assessment: Plan Beta screening reports ${formatM3(betaAvoided)} of avoided surface storage.`;
    executiveSummary = 
      `Under ${stormContext}, baseline surface storage is ${formatM3(baselineStorage)}. ` +
      `The comparative 2D screening reports ${formatM3(betaAvoided)} of avoided storage for Plan Beta. ` +
      `This does not verify field pump performance or route access.`;
  } else if (recommendedPlanId === 'plan-gamma') {
    headline = `DELTA Hydraulic Assessment: Plan Gamma screening reports ${formatM3(gammaAvoided)} of avoided surface storage.`;
    executiveSummary = 
      `Under ${stormContext}, baseline surface storage is ${formatM3(baselineStorage)}. ` +
      `The comparative 2D screening reports ${formatM3(gammaAvoided)} of avoided storage and ` +
      `${roadScreeningSummary(gammaDiff)}. Hospital and emergency-route access still require field verification.`;
  } else {
    headline = `DELTA Hydraulic Assessment: No plan currently recommended.`;
    executiveSummary = 
      `Under ${stormContext}, baseline surface storage is ${formatM3(baselineStorage)}. ` +
      `No plan is currently recommended based on the evaluation criteria.`;
  }

  // Generate recommendation reasoning based on what's recommended
  let recommendationReasoning;
  if (recommendedPlanId === 'plan-beta') {
    recommendationReasoning = 
      `Plan Beta is recommended by the stored evaluation. Its screening result reports ${formatM3(betaAvoided)} of avoided storage; field performance and access are not verified.`;
  } else if (recommendedPlanId === 'plan-gamma') {
    recommendationReasoning = 
      `Plan Gamma is ranked first by the stored evaluation. Its screening result reports ${formatM3(gammaAvoided)} of avoided storage and ${roadScreeningSummary(gammaDiff)}; this does not establish hospital or emergency-route access.`;
  } else {
    recommendationReasoning = 'No specific recommendation available.';
  }

  return {
    headline,
    executiveSummary,
    planBreakdown,
    recommendationReasoning
  };
}
