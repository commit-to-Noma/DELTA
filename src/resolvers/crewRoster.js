import api, { route } from '@forge/api';
import { getStorageClient } from './decisionStorage.js';

/**
 * DELTA Multi-Agency Specialty Crew Roster System
 * 
 * Implements real municipal multi-agency specialties with role-specific equipment checklists,
 * on-duty status tracking, workload balancing, and cross-agency mutual-aid coordination.
 */

// Define the 4 real municipal multi-agency specialties and their equipment checklists
export const CREW_SPECIALTIES = {
  HYDRO_JETTING: {
    id: 'HYDRO_JETTING',
    name: 'Culvert Jet-Truck Operators',
    agency: 'BWSC',
    location: '980 Harrison Ave, Roxbury',
    description: 'High-pressure Vactor hydro-jetting truck operators for clearing blocked drainage inlets',
    equipmentChecklist: [
      'High-pressure Vactor hydro-jetting truck',
      'CCTV pipe camera system',
      'Catch-basin grapple attachment',
      'Confined-space gas monitor',
      'Personal protective equipment (PPE)',
      'Emergency spill containment kit'
    ]
  },
  MOBILE_PUMP: {
    id: 'MOBILE_PUMP',
    name: 'Mobile Pump Operators',
    agency: 'BWSC',
    location: '980 Harrison Ave, Roxbury',
    description: '2.0 m³/s trailer-mounted diesel suction pump operators for extracting ponding floodwater',
    equipmentChecklist: [
      '2.0 m³/s trailer-mounted diesel suction pump',
      '150 m discharge lay-flat hose',
      'Suction strainer basket',
      'Fuel transfer drum',
      'Oil absorbent booms',
      'Generator power cables'
    ]
  },
  FLOOD_BARRIER: {
    id: 'FLOOD_BARRIER',
    name: 'Flood Barrier Crew',
    agency: 'Boston PWD / OEM',
    location: 'Municipal EOC Coordination',
    description: 'Rapid-deployable modular flood barrier installers protecting critical infrastructure access',
    equipmentChecklist: [
      'Rapid-deployable modular flood barriers',
      '500× sandbag pallet',
      'Road-closure barricades',
      'High-visibility detour signage',
      'Impact-resistant barrier anchors',
      'Safety warning flares'
    ]
  },
  EMS_LIAISON: {
    id: 'EMS_LIAISON',
    name: 'EMS Corridor Liaison',
    agency: 'Boston EMS / Hospital Ops',
    location: 'Hospital Operations Centers',
    description: 'Trauma-corridor passability coordinators maintaining ambulance approach lanes',
    equipmentChecklist: [
      'Trauma-corridor passability radio kit',
      'Hospital ambulance-bay staging beacons',
      '≥0.30 m depth gauge rods',
      'Vehicle marking cones',
      'Portable high-intensity lighting',
      'Digital water-depth recorder'
    ]
  }
};

/**
 * Get the crew roster for a project from Forge KVS
 * 
 * @param {string} projectKey - Jira project key
 * @param {object|null} storageOverride - Optional storage client override
 * @param {object|null} authContext - Optional auth context
 * @returns {Promise<Array>} Array of crew roster entries
 */
export async function getCrewRoster(projectKey, storageOverride = null, authContext = null) {
  const storage = storageOverride || getStorageClient();
  const key = `crew:roster:${projectKey}`;
  
  try {
    const stored = await storage.get(key);
    return stored ? JSON.parse(stored) : [];
  } catch (error) {
    console.warn('[DELTA] Failed to load crew roster:', error);
    return [];
  }
}

/**
 * Save the crew roster to Forge KVS
 * 
 * @param {Array} entries - Array of crew roster entries
 * @param {string} projectKey - Jira project key
 * @param {object|null} storageOverride - Optional storage client override
 * @param {object|null} authContext - Auth context (required for write operations)
 * @returns {Promise<boolean>} Success status
 */
export async function saveCrewRoster(entries, projectKey, storageOverride = null, authContext = null) {
  // Require authenticated caller for write operations
  if (!authContext || !authContext.accountId) {
    throw new Error('Authentication required to save crew roster');
  }
  
  const storage = storageOverride || getStorageClient();
  const key = `crew:roster:${projectKey}`;
  
  try {
    await storage.set(key, JSON.stringify(entries));
    return true;
  } catch (error) {
    console.error('[DELTA] Failed to save crew roster:', error);
    return false;
  }
}

/**
 * Get a user's deployment status from work orders
 * 
 * @param {string} accountId - User's Jira account ID
 * @param {string} projectKey - Jira project key
 * @param {object|null} storageOverride - Optional storage client override
 * @returns {Promise<object|null>} Deployment status or null if not deployed
 */
export async function getMyDeploymentStatus(accountId, projectKey, storageOverride = null) {
  // This would check KVS work orders to see if the user is deployed to an active flood work order
  // For now, we'll return a placeholder implementation
  return null;
}

/**
 * Recommend crew for a specific plan based on roster and workload
 * 
 * @param {string} planId - Plan identifier (plan-alpha, plan-beta, plan-gamma)
 * @param {Array} roster - Current crew roster with workload data
 * @returns {object} Recommendation with lead agency, cross-agency requests, equipment checklist, and warnings
 */
export function recommendCrewForPlan(planId, roster) {
  // Filter only on-duty crew members
  const onDutyCrew = roster.filter(member => member.onDuty);
  
  // Initialize recommendation
  const recommendation = {
    planId,
    leadAgencyCommander: null,
    crossAgencyMutualAidRequests: [],
    requiredSpecialties: [],
    recommendedCrew: [],
    specialtyEquipmentChecklists: {},
    shortageWarnings: [],
    totalOnDutySpecialties: {}
  };
  
  // Count on-duty specialties
  const specialtyCounts = {};
  onDutyCrew.forEach(member => {
    if (member.specialty) {
      specialtyCounts[member.specialty] = (specialtyCounts[member.specialty] || 0) + 1;
    }
  });
  recommendation.totalOnDutySpecialties = specialtyCounts;
  
  // Determine required specialties based on plan type
  switch (planId) {
    case 'plan-alpha': // Sandbags
      recommendation.leadAgencyCommander = 'Boston PWD / OEM';
      recommendation.requiredSpecialties = ['FLOOD_BARRIER'];
      break;
    case 'plan-beta': // Mobile Pump
      recommendation.leadAgencyCommander = 'BWSC';
      recommendation.requiredSpecialties = ['MOBILE_PUMP'];
      // Cross-agency request for EMS liaison if critical facilities involved
      recommendation.crossAgencyMutualAidRequests.push('EMS_LIAISON');
      break;
    case 'plan-gamma': // Culvert Jetting
      recommendation.leadAgencyCommander = 'BWSC';
      recommendation.requiredSpecialties = ['HYDRO_JETTING'];
      break;
    default:
      recommendation.leadAgencyCommander = 'Municipal EOC';
      recommendation.requiredSpecialties = [];
  }
  
  // For each required specialty, find the on-duty specialist with lowest workload
  recommendation.requiredSpecialties.forEach(specialtyId => {
    const specialty = CREW_SPECIALTIES[specialtyId];
    if (!specialty) return;
    
    // Add equipment checklist for this specialty
    recommendation.specialtyEquipmentChecklists[specialtyId] = {
      agency: specialty.agency,
      items: specialty.equipmentChecklist
    };
    
    // Find on-duty specialists for this specialty
    const specialists = onDutyCrew.filter(member => member.specialty === specialtyId);
    
    if (specialists.length === 0) {
      // No on-duty specialists - add shortage warning
      recommendation.shortageWarnings.push({
        specialty: specialtyId,
        message: `No ${specialty.name} specialists are currently on-duty`
      });
    } else {
      // Sort by open ticket count (ascending) to find lowest workload
      specialists.sort((a, b) => (a.openTicketCount || 0) - (b.openTicketCount || 0));
      const recommendedSpecialist = specialists[0];
      
      recommendation.recommendedCrew.push({
        specialty: specialtyId,
        user: {
          accountId: recommendedSpecialist.accountId,
          displayName: recommendedSpecialist.displayName,
          emailAddress: recommendedSpecialist.emailAddress
        },
        openTicketCount: recommendedSpecialist.openTicketCount || 0,
        agency: specialty.agency
      });
    }
  });
  
  // Add equipment checklists for cross-agency requests
  recommendation.crossAgencyMutualAidRequests.forEach(specialtyId => {
    const specialty = CREW_SPECIALTIES[specialtyId];
    if (specialty && !recommendation.specialtyEquipmentChecklists[specialtyId]) {
      recommendation.specialtyEquipmentChecklists[specialtyId] = {
        agency: specialty.agency,
        items: specialty.equipmentChecklist
      };
    }
  });
  
  return recommendation;
}

/**
 * Get assignable users from Jira project with live workload data
 * 
 * @param {string} projectKey - Jira project key
 * @param {object|null} authContext - Auth context
 * @returns {Promise<Array>} Array of assignable users with workload data
 */
export async function getAssignableUsersWithWorkload(projectKey, authContext = null) {
  if (!authContext || !authContext.accountId) {
    throw new Error('Authentication required to fetch assignable users');
  }
  
  try {
    // Get assignable users for the project
    const usersResponse = await api.asUser().requestJira(route`/rest/api/3/user/assignable/search?project=${projectKey}&maxResults=25`);
    
    const users = await usersResponse.json();
    
    // For each user, get their open ticket count
    const usersWithWorkload = await Promise.all(users.map(async (user) => {
      try {
        const searchResponse = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            jql: `assignee = "${user.accountId}" AND status != Done AND status != Cancelled ORDER BY created DESC`,
            maxResults: 0 // We only need the count
          })
        });
        
        const searchResult = await searchResponse.json();
        const openTicketCount = searchResult.total || 0;
        
        return {
          ...user,
          openTicketCount
        };
      } catch (error) {
        console.warn(`Failed to fetch workload for user ${user.accountId}:`, error);
        return {
          ...user,
          openTicketCount: 0
        };
      }
    }));
    
    return usersWithWorkload;
  } catch (error) {
    console.error('[DELTA] Failed to fetch assignable users:', error);
    throw error;
  }
}