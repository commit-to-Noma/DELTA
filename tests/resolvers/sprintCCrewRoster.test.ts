import { describe, it, expect, beforeEach, vi } from 'vitest';
import { 
  getCrewRoster, 
  saveCrewRoster, 
  recommendCrewForPlan,
  getAssignableUsersWithWorkload,
  getMyDeploymentStatus,
  getRoleSplitForPlan,
  resolveNativeJiraRoutingForPlan
} from '../../src/resolvers/crewRoster';

const { mockStorage, mockJiraApi } = vi.hoisted(() => ({
  mockStorage: {
    get: vi.fn(),
    set: vi.fn()
  },
  mockJiraApi: {
    requestJira: vi.fn()
  }
}));

// Mock decisionStorage to return our mock storage client
vi.mock('../../src/resolvers/decisionStorage.js', () => ({
  getStorageClient: vi.fn().mockImplementation(() => mockStorage)
}));

vi.mock('@forge/api', () => ({
  default: {
    asUser: () => mockJiraApi
  },
  route: (strings: TemplateStringsArray, ...values: unknown[]) =>
    strings.reduce((path, part, index) => `${path}${part}${values[index] ?? ''}`, '')
}));

describe('Sprint C - Crew Roster Functionality', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getCrewRoster', () => {
    it('should fetch crew roster from storage', async () => {
      const mockRoster = [
        {
          accountId: 'user1',
          agency: 'Water Sector',
          specialty: 'HYDRO_JETTING',
          onDuty: true
        },
        {
          accountId: 'user2',
          agency: 'Public Works Crew',
          specialty: 'FLOOD_BARRIER',
          onDuty: false
        }
      ];
      
      mockStorage.get.mockResolvedValue(JSON.stringify(mockRoster));
      
      const result = await getCrewRoster('TEST_PROJECT');
      
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockRoster);
      expect(mockStorage.get).toHaveBeenCalledWith('crew:roster:TEST_PROJECT');
    });

    it('should return empty array if no roster exists', async () => {
      mockStorage.get.mockResolvedValue(null);
      
      const result = await getCrewRoster('TEST_PROJECT');
      
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle storage errors gracefully', async () => {
      mockStorage.get.mockRejectedValue(new Error('Storage error'));
      
      const result = await getCrewRoster('TEST_PROJECT');
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch crew roster');
    });
  });

  describe('saveCrewRoster', () => {
    it('should save crew roster to storage', async () => {
      const mockEntries = [
        {
          accountId: 'user1',
          agency: 'Water Sector',
          specialty: 'HYDRO_JETTING',
          onDuty: true
        }
      ];
      
      mockStorage.set.mockResolvedValue(undefined);
      
      const result = await saveCrewRoster(mockEntries, 'TEST_PROJECT', null, { accountId: 'test-user' });
      
      expect(result.success).toBe(true);
      expect(mockStorage.set).toHaveBeenCalledWith(
        'crew:roster:TEST_PROJECT',
        JSON.stringify(mockEntries)
      );
    });

    it('should reject unauthenticated calls', async () => {
      const mockEntries = [
        {
          accountId: 'user1',
          agency: 'Water Sector',
          specialty: 'HYDRO_JETTING',
          onDuty: true
        }
      ];
      
      // Mock unauthorized context
      const unauthorizedContext = {};
      
      await expect(saveCrewRoster(mockEntries, 'TEST_PROJECT', undefined, unauthorizedContext))
        .rejects
        .toThrow('Authentication required to save crew roster');
    });

    it('should handle storage errors gracefully', async () => {
      const mockEntries = [
        {
          accountId: 'user1',
          agency: 'Water Sector',
          specialty: 'HYDRO_JETTING',
          onDuty: true
        }
      ];
      
      mockStorage.set.mockRejectedValue(new Error('Storage error'));
      
      const result = await saveCrewRoster(mockEntries, 'TEST_PROJECT', null, { accountId: 'test-user' });
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to save crew roster');
    });
  });

  describe('recommendCrewForPlan', () => {
    const mockRoster = [
      {
        accountId: 'user1',
        agency: 'Water Sector',
        specialty: 'HYDRO_JETTING',
        onDuty: true
      },
      {
        accountId: 'user2',
        agency: 'Water Sector',
        specialty: 'MOBILE_PUMP',
        onDuty: true
      },
      {
        accountId: 'user3',
        agency: 'Public Works Crew',
        specialty: 'FLOOD_BARRIER',
        onDuty: true
      },
      {
        accountId: 'user4',
        agency: 'EMS Liaison',
        specialty: 'EMS_LIAISON',
        onDuty: false
      },
      {
        accountId: 'user5',
        agency: 'Water Sector',
        specialty: 'HYDRO_JETTING',
        onDuty: true
      }
    ];

    const mockUsersWithWorkload = [
      { accountId: 'user1', displayName: 'Alice Johnson', openTicketCount: 2 },
      { accountId: 'user2', displayName: 'Bob Smith', openTicketCount: 1 },
      { accountId: 'user3', displayName: 'Carol Davis', openTicketCount: 3 },
      { accountId: 'user4', displayName: 'David Wilson', openTicketCount: 0 },
      { accountId: 'user5', displayName: 'Eve Brown', openTicketCount: 1 }
    ];

    it('should recommend appropriate crew for Plan Alpha (Sandbags)', () => {
      const result = recommendCrewForPlan('ALPHA_SAND_BAGS', mockRoster, mockUsersWithWorkload);
      
      expect(result.success).toBe(true);
      expect(result.data?.leadAgency).toBe('Public Works / EOC');
      expect(result.data?.crossAgencyRequest).toBe('Water Sector Coordination');
      expect(result.data?.recommendedCrew).toHaveLength(2);
      
      // Should recommend FLOOD_BARRIER specialist with lowest workload
      const barrierSpecialist = result.data?.recommendedCrew?.find(c => c.specialty === 'FLOOD_BARRIER');
      expect(barrierSpecialist?.user.accountId).toBe('user3'); // Carol has specialty but higher workload
      
      // Actually, user2 has lower workload, but different specialty
      // The lowest workload ON DUTY FLOOD_BARRIER specialist should be selected
      // User3 is the only FLOOD_BARRIER specialist in our mock data
    });

    it('should recommend appropriate crew for Plan Beta (Mobile Pump)', () => {
      const result = recommendCrewForPlan('BETA_MOBILE_PUMP', mockRoster, mockUsersWithWorkload);
      
      expect(result.success).toBe(true);
      expect(result.data?.leadAgency).toBe('Water Sector');
      expect(result.data?.crossAgencyRequest).toBe('Public Works / EOC Coordination');
      
      // Should recommend MOBILE_PUMP specialist with lowest workload
      const pumpSpecialist = result.data?.recommendedCrew?.find(c => c.specialty === 'MOBILE_PUMP');
      expect(pumpSpecialist?.user.accountId).toBe('user2'); // Bob has lowest workload (1)
      expect(result.data?.recommendedCrew?.some(c => c.specialty === 'HYDRO_JETTING')).toBe(false);
    });

    it('should recommend appropriate crew for Plan Gamma (Culvert Jetting)', () => {
      const result = recommendCrewForPlan('GAMMA_CULVERT_JETTING', mockRoster, mockUsersWithWorkload);
      
      expect(result.success).toBe(true);
      expect(result.data?.leadAgency).toBe('Water Sector');
      expect(result.data?.crossAgencyRequest).toBe('Public Works / EOC Coordination');
      
      // Should recommend HYDRO_JETTING specialist with lowest workload
      const jettingSpecialist = result.data?.recommendedCrew?.find(c => c.specialty === 'HYDRO_JETTING');
      expect(jettingSpecialist?.user.accountId).toBe('user5'); // Eve has the lowest workload (1) among HYDRO_JETTING specialists
      expect(jettingSpecialist?.specialtyName).toBe('Culvert Jet-Truck Operators');
      expect(jettingSpecialist?.roleBrief).toContain('Vacuum Truck');
      expect(jettingSpecialist?.toolsToBring).toContain('High-pressure Vacuum Truck hydro-jetting unit');
    });

    it('should generate shortage warnings when no on-duty specialists exist', () => {
      const rosterWithoutOnDuty = mockRoster.map(member => ({
        ...member,
        onDuty: false
      }));
      
      const result = recommendCrewForPlan('BETA_MOBILE_PUMP', rosterWithoutOnDuty, mockUsersWithWorkload);
      
      expect(result.success).toBe(true);
      expect(result.data?.shortageWarnings).toContain('No on-duty Mobile Pump Operators specialists available');
    });

    it('should generate role-specific equipment checklists', () => {
      const result = recommendCrewForPlan('ALPHA_SAND_BAGS', mockRoster, mockUsersWithWorkload);
      
      expect(result.success).toBe(true);
      expect(result.data?.equipmentChecklist).toContain('Rapid-deployable modular flood barriers');
      expect(result.data?.equipmentChecklist).toContain('500× sandbag pallet');
    });
  });

  describe('getAssignableUsersWithWorkload', () => {
    it('should fetch assignable users and their open ticket counts', async () => {
      const mockUsers = [
        { accountId: 'user1', displayName: 'Alice Johnson' },
        { accountId: 'user2', displayName: 'Bob Smith' }
      ];
      
      const mockSearchResults = {
        issues: [
          { key: 'JSM-1', fields: { assignee: { accountId: 'user1' } } },
          { key: 'JSM-2', fields: { assignee: { accountId: 'user1' } } },
          { key: 'JSM-3', fields: { assignee: { accountId: 'user2' } } }
        ]
      };
      
      mockJiraApi.requestJira
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockUsers) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockSearchResults) });
      
      const result = await getAssignableUsersWithWorkload('TEST_PROJECT', { accountId: 'test-user' });
      
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].accountId).toBe('user2');
      expect(result.data[0].openTicketCount).toBe(1);
      expect(result.data[1].accountId).toBe('user1');
      expect(result.data[1].openTicketCount).toBe(2);
    });

    it('should filter out bot/app accounts and deduplicate accountIds', async () => {
      const mockUsers = [
        { accountId: 'user1', accountType: 'atlassian', displayName: 'Alice Johnson' },
        { accountId: 'bot-1', accountType: 'app', displayName: 'DELTA Hydraulic Advisor' },
        { accountId: 'bot-1', accountType: 'app', displayName: 'DELTA Hydraulic Advisor' },
        { accountId: 'bot-2', accountType: 'atlassian', displayName: 'config-fy26-bot' },
        { accountId: 'bot-3', accountType: 'atlassian', displayName: 'OneAtlassian Bitbucket' },
        { accountId: 'bot-4', accountType: 'atlassian', displayName: 'OneAtlassian Bitbucket0' },
        { accountId: 'bot-5', accountType: 'atlassian', displayName: 'field-demo-bot' },
        { accountId: 'user1', accountType: 'atlassian', displayName: 'Alice Johnson' },
        { accountId: 'user2', displayName: 'Bob Smith' }
      ];

      mockJiraApi.requestJira
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockUsers) })
        .mockResolvedValueOnce({ json: () => Promise.resolve({ issues: [] }) });

      const result = await getAssignableUsersWithWorkload('TEST_PROJECT', { accountId: 'test-user' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data.map((u: any) => u.accountId)).toEqual(['user1', 'user2']);
    });

    it('should surface API errors when assignable users and myself fallback both fail', async () => {
      mockJiraApi.requestJira.mockRejectedValue(new Error('API error'));
      
      const result = await getAssignableUsersWithWorkload('TEST_PROJECT', { accountId: 'test-user' });
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch assignable users');
    });
  });

  describe('getMyDeploymentStatus', () => {
    it('should check if user is deployed to active work orders', async () => {
      const mockWorkOrders = [
        {
          workOrderId: 'WO-001',
          assignedTo: 'user1',
          status: 'ACTIVE'
        }
      ];
      
      mockStorage.get.mockResolvedValue(JSON.stringify(mockWorkOrders));
      
      const result = await getMyDeploymentStatus('user1', 'TEST_PROJECT');
      
      expect(result.success).toBe(true);
      expect(result.data?.isDeployed).toBe(true);
      expect(result.data?.activeWorkOrderId).toBe('WO-001');
    });

    it('should return not deployed if user has no active work orders', async () => {
      const mockWorkOrders = [
        {
          workOrderId: 'WO-001',
          assignedTo: 'user2',
          status: 'ACTIVE'
        }
      ];
      
      mockStorage.get.mockResolvedValue(JSON.stringify(mockWorkOrders));
      
      const result = await getMyDeploymentStatus('user1', 'TEST_PROJECT');
      
      expect(result.success).toBe(true);
      expect(result.data?.isDeployed).toBe(false);
    });
  });

  describe('getRoleSplitForPlan pump capacity alignment', () => {
    it('aligns Plan Beta to 2.0 m³/s (~8 pumps) and Plan Custom to 4.0 m³/s (~16 pumps)', () => {
      const betaPump = getRoleSplitForPlan('plan-beta').find((r) => r.specialty === 'MOBILE_PUMP');
      const customPump = getRoleSplitForPlan('plan-custom').find((r) => r.specialty === 'MOBILE_PUMP');

      expect(betaPump?.tools[0]).toBe('Pump array equivalent to 2.0 m³/s (~8 trailer pumps, illustrative)');
      expect(customPump?.tools[0]).toBe('Pump array equivalent to 4.0 m³/s (~16 trailer pumps, illustrative)');
    });

    it('excludes commanderAccountId from both Task Force Leads and Crew Members when other users exist', () => {
      const routing = resolveNativeJiraRoutingForPlan('plan-custom', 'PLAT', {
        commanderAccountId: 'cmd-1',
        components: [
          { id: '10', name: 'Mobile Pump Crew', lead: { accountId: 'cmd-1', displayName: 'Commander User' } }
        ],
        usersWithWorkload: [
          { accountId: 'cmd-1', displayName: 'Commander User', openTicketCount: 0 },
          { accountId: 'u-1', displayName: 'Alana Grant', openTicketCount: 0 },
          { accountId: 'u-2', displayName: 'Devon Brooks', openTicketCount: 0 },
          { accountId: 'u-3', displayName: 'Marcus Chen', openTicketCount: 1 },
          { accountId: 'u-4', displayName: 'Priya Patel', openTicketCount: 1 }
        ]
      });

      const assignedIds = routing.recommendedCrew.flatMap((m: any) => [
        m.user?.accountId,
        ...(m.crewMembers || []).map((c: any) => c.accountId)
      ]);
      expect(assignedIds).not.toContain('cmd-1');
    });
  });
});