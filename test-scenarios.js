import { loadBostonCatchment } from './src/data/catchmentLoader';
import { executeMultiScenarioEvaluation } from './src/simulation/interventionEngine';

const dataset = loadBostonCatchment();
const result = executeMultiScenarioEvaluation(dataset, 'synthetic-moderate-stress', 35.0, 20.0, ['disruption-brookline-culvert']);

console.log('Scenarios computed:');
console.log('- Baseline:', !!result.baseline);
console.log('- Plan Alpha:', !!result.planAlpha);
console.log('- Plan Beta:', !!result.planBeta);
console.log('- Plan Gamma:', !!result.planGamma);
console.log('All scenarios computed:', !!(result.baseline && result.planAlpha && result.planBeta && result.planGamma));