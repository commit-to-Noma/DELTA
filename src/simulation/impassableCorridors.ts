type RoadThresholdResult = { roadId?: string; name?: string; status?: string; maxDepthM?: number };

export function getCorridorKey(road: RoadThresholdResult): string {
  return String(road.name || road.roadId || '').trim().toLowerCase();
}

/** Collapse OSM road segments into one maximum-depth status per named corridor. */
export function getUniqueRoadCorridors(roads: RoadThresholdResult[] = []): RoadThresholdResult[] {
  const unique = new Map<string, RoadThresholdResult>();
  for (const road of roads) {
    const key = getCorridorKey(road);
    if (!key) continue;

    const previous = unique.get(key);
    const maxDepthM = Math.max(previous?.maxDepthM ?? 0, road.maxDepthM ?? 0);
    const status = maxDepthM >= 0.30 || previous?.status === 'CRITICAL_IMPASSABLE' || road.status === 'CRITICAL_IMPASSABLE'
      ? 'CRITICAL_IMPASSABLE'
      : maxDepthM >= 0.10 || previous?.status === 'CAUTION_MINOR_PONDING' || road.status === 'CAUTION_MINOR_PONDING'
        ? 'CAUTION_MINOR_PONDING'
        : 'DRY_PASSABLE';
    unique.set(key, previous ? { ...previous, maxDepthM, status } : { ...road, maxDepthM, status });
  }
  return [...unique.values()];
}

/** Single ≥30 cm corridor screen shared by UI, snapshots, and Rovo resolver output. */
export function getImpassableCorridors(roads: RoadThresholdResult[] = []): RoadThresholdResult[] {
  return getUniqueRoadCorridors(roads).filter((road) =>
    road.status === 'CRITICAL_IMPASSABLE' || (road.maxDepthM ?? 0) >= 0.30
  );
}

export function countImpassableCorridors(roads: RoadThresholdResult[] = []): number {
  return getImpassableCorridors(roads).length;
}
