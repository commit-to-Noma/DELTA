import { describe, it, expect } from 'vitest';
import { buildRovoEngineeringExplanation } from '../../src/resolvers/rovoExplanation.js';

describe('Project Isolation Tests', () => {
  describe('buildRovoEngineeringExplanation', () => {
    it('should return recommended: false for all plans and never mention sensitive data when comparison has recommendedPlanId: null', () => {
      const evalData = {
        comparison: { 
          recommendedPlanId: null 
        },
        ranking: { 
          recommendedPlanId: 'plan-gamma', 
          recommendationRationale: 'DO NOT LEAK' 
        },
        differentials: {
          'plan-alpha': {},
          'plan-beta': {},
          'plan-gamma': {}
        }
      };

      const result = buildRovoEngineeringExplanation(evalData);
      
      // Check that all plans are marked as not recommended
      expect(result.planBreakdown[0].recommended).toBe(false);
      expect(result.planBreakdown[1].recommended).toBe(false);
      expect(result.planBreakdown[2].recommended).toBe(false);
      
      // Check that sensitive data is not leaked
      const resultString = JSON.stringify(result);
      expect(resultString).not.toContain('DO NOT LEAK');
      expect(resultString).not.toContain('unknownmm');
    });

    it('should output Plan Beta with capital B and mark only plan-beta as recommended when comparison recommends plan-beta', () => {
      const evalData = {
        comparison: { 
          recommendedPlanId: 'plan-beta' 
        },
        differentials: {
          'plan-alpha': {},
          'plan-beta': {},
          'plan-gamma': {}
        }
      };

      const result = buildRovoEngineeringExplanation(evalData);
      
      // Check that Plan Beta is mentioned with capital B
      expect(result.executiveSummary).toContain('Plan Beta');
      
      // Check that only plan-beta is recommended
      expect(result.planBreakdown.find(p => p.planId === 'plan-alpha')?.recommended).toBe(false);
      expect(result.planBreakdown.find(p => p.planId === 'plan-beta')?.recommended).toBe(true);
      expect(result.planBreakdown.find(p => p.planId === 'plan-gamma')?.recommended).toBe(false);
    });
  });
});