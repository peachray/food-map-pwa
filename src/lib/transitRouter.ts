// 全台捷運與輕軌轉乘演算法（Dijkstra 最短時間 + 轉乘懲罰 + 跨縣市建議）
import { haversineMeters } from "@/lib/geo";
import { TRANSIT_LINES, type TransitLineDef, type TransitStation } from "@/lib/transitData";
import type { GeoPoint, TransitPlan, TransitSegment } from "@/types/restaurant";

interface GraphEdge {
  toId: string;
  line: TransitLineDef;
  minutes: number;
  isTransfer: boolean;
}

interface StationNode {
  id: string;
  station: TransitStation;
  line: TransitLineDef;
}

const TRANSFER_PENALTY_MINUTES = 4;
const WALK_SPEED_MPM = 75; // 約 4.5 km/h
const MAX_LOCAL_WALK_METERS = 3500;

function buildGraph(includeUnderConstruction: boolean) {
  const nodes = new Map<string, StationNode>();
  const adj = new Map<string, GraphEdge[]>();
  const hubGroups = new Map<string, string[]>();

  const activeLines = TRANSIT_LINES.filter(
    (l) => includeUnderConstruction || !l.isUnderConstruction
  );

  const addEdge = (from: string, to: string, line: TransitLineDef, minutes: number, isTransfer: boolean) => {
    if (!adj.has(from)) adj.set(from, []);
    adj.get(from)!.push({ toId: to, line, minutes, isTransfer });
  };

  for (const line of activeLines) {
    for (const st of line.stations) {
      nodes.set(st.id, { id: st.id, station: st, line });
      const hubKey = st.hub || st.name;
      if (!hubGroups.has(hubKey)) hubGroups.set(hubKey, []);
      hubGroups.get(hubKey)!.push(st.id);
    }

    // 依序連接主線相鄰車站（支線另以 extraEdges 處理，跳過支線尾端與主線斷點）
    const branchIds = new Set(
      (line.extraEdges ?? []).flat().filter((id) => id.endsWith("A") || id.startsWith("O5") || id.startsWith("V2"))
    );

    for (let i = 0; i < line.stations.length - 1; i++) {
      const a = line.stations[i];
      const b = line.stations[i + 1];
      if (branchIds.has(a.id) || branchIds.has(b.id)) continue;
      const dist = haversineMeters(a.lat, a.lng, b.lat, b.lng);
      const mins = Math.max(1.5, Math.min(5, dist / 550));
      addEdge(a.id, b.id, line, mins, false);
      addEdge(b.id, a.id, line, mins, false);
    }

    for (const [u, v] of line.extraEdges ?? []) {
      const nodeU = nodes.get(u);
      const nodeV = nodes.get(v);
      if (nodeU && nodeV) {
        const dist = haversineMeters(nodeU.station.lat, nodeU.station.lng, nodeV.station.lat, nodeV.station.lng);
        const mins = Math.max(1.5, Math.min(5, dist / 550));
        addEdge(u, v, line, mins, false);
        addEdge(v, u, line, mins, false);
      }
    }
  }

  // 建立同樞紐轉乘邊
  for (const ids of hubGroups.values()) {
    if (ids.length < 2) continue;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const nA = nodes.get(ids[i])!;
        const nB = nodes.get(ids[j])!;
        if (nA.line.id === nB.line.id) continue;
        addEdge(nA.id, nB.id, nB.line, TRANSFER_PENALTY_MINUTES, true);
        addEdge(nB.id, nA.id, nA.line, TRANSFER_PENALTY_MINUTES, true);
      }
    }
  }

  return { nodes, adj, activeLines };
}

function findNearestStations(
  lat: number,
  lng: number,
  nodes: Map<string, StationNode>,
  limit = 3
): { node: StationNode; meters: number }[] {
  const list: { node: StationNode; meters: number }[] = [];
  for (const node of nodes.values()) {
    const meters = haversineMeters(lat, lng, node.station.lat, node.station.lng);
    list.push({ node, meters });
  }
  return list.sort((a, b) => a.meters - b.meters).slice(0, limit);
}

function inferDirectionTerminus(line: TransitLineDef, fromId: string, nextId: string): string {
  const idxFrom = line.stations.findIndex((s) => s.id === fromId);
  const idxNext = line.stations.findIndex((s) => s.id === nextId);
  if (idxFrom === -1 || idxNext === -1) return line.stations[line.stations.length - 1].name;

  // 若往支線方向（如蘆洲、新北投、小碧潭、漁人碼頭）
  if (nextId.startsWith("O5") || fromId.startsWith("O5")) {
    return idxNext > idxFrom ? "蘆洲" : "南勢角";
  }
  if (nextId === "R22A") return "新北投";
  if (nextId === "G03A") return "小碧潭";
  if (nextId.startsWith("V2")) return "淡水漁人碼頭";
  if (line.id === "KRTC-C") {
    return idxNext > idxFrom || (idxFrom === line.stations.length - 1 && idxNext === 0)
      ? "順行環狀方向"
      : "逆行環狀方向";
  }

  return idxNext >= idxFrom
    ? line.stations[line.stations.length - 1].name
    : line.stations[0].name;
}

function runDijkstra(
  startId: string,
  endId: string,
  nodes: Map<string, StationNode>,
  adj: Map<string, GraphEdge[]>
): { totalMinutes: number; path: { nodeId: string; viaEdge: GraphEdge | null }[] } | null {
  const dist = new Map<string, number>();
  const prev = new Map<string, { prevId: string; edge: GraphEdge }>();
  const visited = new Set<string>();

  dist.set(startId, 0);

  while (true) {
    let currId: string | null = null;
    let bestDist = Infinity;
    for (const [id, d] of dist.entries()) {
      if (!visited.has(id) && d < bestDist) {
        bestDist = d;
        currId = id;
      }
    }
    if (!currId || bestDist === Infinity) break;
    if (currId === endId) break;
    visited.add(currId);

    for (const edge of adj.get(currId) ?? []) {
      const alt = bestDist + edge.minutes;
      if (alt < (dist.get(edge.toId) ?? Infinity)) {
        dist.set(edge.toId, alt);
        prev.set(edge.toId, { prevId: currId, edge });
      }
    }
  }

  if (!dist.has(endId)) return null;

  const path: { nodeId: string; viaEdge: GraphEdge | null }[] = [];
  let trace: string | undefined = endId;
  while (trace) {
    const p = prev.get(trace);
    path.unshift({ nodeId: trace, viaEdge: p ? p.edge : null });
    trace = p?.prevId;
  }
  return { totalMinutes: dist.get(endId)!, path };
}

function getIntercityAdvice(startSys: string, endSys: string, endStationName: string): string {
  const isNorth = (sys: string) => sys === "台北捷運" || sys === "淡海輕軌" || sys === "安坑輕軌" || sys === "桃園機場捷運";
  if (isNorth(startSys) && isNorth(endSys)) {
    return "起訖站雖可跨系統串接，建議搭配台鐵／公車接駁。";
  }
  if (endSys === "台中捷運") {
    return `起訖點跨縣市（${startSys} → 台中捷運），建議先搭乘高鐵至「高鐵台中站」或台鐵至「大慶／松竹站」轉乘台中捷運前往「${endStationName}」。`;
  }
  if (endSys === "高雄捷運" || endSys === "高雄輕軌") {
    return `起訖點跨縣市（${startSys} → ${endSys}），建議先搭乘高鐵至「左營站」轉乘高雄捷運紅線前往「${endStationName}」。`;
  }
  return `起訖點跨系統或距離捷運站較遠（${startSys} → ${endSys}），建議先搭乘高鐵／台鐵／客運至鄰近主要車站（如台北車站、板橋站），再轉乘前往「${endStationName}」。`;
}

export function planTransitRoute(
  origin: GeoPoint,
  dest: { lat: number; lng: number; name: string },
  includeUnderConstruction = false
): TransitPlan {
  const { nodes, adj } = buildGraph(includeUnderConstruction);

  const nearestStarts = findNearestStations(origin.lat, origin.lng, nodes, 3);
  const nearestEnds = findNearestStations(dest.lat, dest.lng, nodes, 3);

  const primaryStart = nearestStarts[0];
  const primaryEnd = nearestEnds[0];

  const walkToStartMeters = Math.round(primaryStart.meters);
  const walkFromEndMeters = Math.round(primaryEnd.meters);
  const walkToStartMinutes = Math.max(1, Math.round(walkToStartMeters / WALK_SPEED_MPM));
  const walkFromEndMinutes = Math.max(1, Math.round(walkFromEndMeters / WALK_SPEED_MPM));

  // 評估多種起訖候選車站組合，找出總時間最短路徑
  let bestCombo: {
    start: { node: StationNode; meters: number };
    end: { node: StationNode; meters: number };
    result: NonNullable<ReturnType<typeof runDijkstra>>;
    score: number;
  } | null = null;

  for (const s of nearestStarts) {
    for (const e of nearestEnds) {
      const res = runDijkstra(s.node.id, e.node.id, nodes, adj);
      if (!res) continue;
      const totalScore = s.meters / WALK_SPEED_MPM + res.totalMinutes + e.meters / WALK_SPEED_MPM;
      if (!bestCombo || totalScore < bestCombo.score) {
        bestCombo = { start: s, end: e, result: res, score: totalScore };
      }
    }
  }

  const outsideCoverage =
    walkToStartMeters > MAX_LOCAL_WALK_METERS || walkFromEndMeters > MAX_LOCAL_WALK_METERS;

  // 若無連通路徑（例如北高跨縣市）或超出單一都會區捷運覆蓋範圍
  if (!bestCombo) {
    return {
      isCrossCityOrOutside: true,
      crossCityAdvice: getIntercityAdvice(
        primaryStart.node.line.systemName,
        primaryEnd.node.line.systemName,
        primaryEnd.node.station.name
      ),
      walkToStartMeters,
      walkToStartMinutes,
      startStation: {
        id: primaryStart.node.id,
        name: primaryStart.node.station.name,
        lat: primaryStart.node.station.lat,
        lng: primaryStart.node.station.lng,
        systemName: primaryStart.node.line.systemName,
      },
      endStation: {
        id: primaryEnd.node.id,
        name: primaryEnd.node.station.name,
        lat: primaryEnd.node.station.lat,
        lng: primaryEnd.node.station.lng,
        systemName: primaryEnd.node.line.systemName,
      },
      walkFromEndMeters,
      walkFromEndMinutes,
      segments: [],
      transfers: [],
      totalDurationMinutes: walkToStartMinutes + walkFromEndMinutes,
      walkToStartLine: [
        [origin.lat, origin.lng],
        [primaryStart.node.station.lat, primaryStart.node.station.lng],
      ],
      walkFromEndLine: [
        [primaryEnd.node.station.lat, primaryEnd.node.station.lng],
        [dest.lat, dest.lng],
      ],
    };
  }

  // 將路徑拆分成搭乘路段（Segments）與轉乘點（Transfers）
  const segments: TransitSegment[] = [];
  const transfers: TransitPlan["transfers"] = [];

  const path = bestCombo.result.path;
  let currentStations: StationNode[] = [nodes.get(path[0].nodeId)!];
  let currentMinutes = 0;

  for (let i = 1; i < path.length; i++) {
    const step = path[i];
    const edge = step.viaEdge!;
    const node = nodes.get(step.nodeId)!;

    if (edge.isTransfer) {
      if (currentStations.length >= 2) {
        const first = currentStations[0];
        const second = currentStations[1];
        const last = currentStations[currentStations.length - 1];
        segments.push({
          systemId: first.line.systemId,
          systemName: first.line.systemName,
          lineId: first.line.id,
          lineName: first.line.name,
          lineColor: first.line.color,
          directionTerminus: inferDirectionTerminus(first.line, first.id, second.id),
          fromStation: first.station.name,
          toStation: last.station.name,
          stationCount: currentStations.length - 1,
          stations: currentStations.map((n) => ({
            id: n.id,
            name: n.station.name,
            lat: n.station.lat,
            lng: n.station.lng,
          })),
          durationMinutes: Math.max(2, Math.round(currentMinutes)),
          isUnderConstruction: first.line.isUnderConstruction,
        });
      }

      const prevNode = nodes.get(path[i - 1].nodeId)!;
      transfers.push({
        stationName: node.station.name,
        lat: node.station.lat,
        lng: node.station.lng,
        fromLine: prevNode.line.name,
        toLine: node.line.name,
      });

      currentStations = [node];
      currentMinutes = 0;
    } else {
      currentStations.push(node);
      currentMinutes += edge.minutes;
    }
  }

  if (currentStations.length >= 2) {
    const first = currentStations[0];
    const second = currentStations[1];
    const last = currentStations[currentStations.length - 1];
    segments.push({
      systemId: first.line.systemId,
      systemName: first.line.systemName,
      lineId: first.line.id,
      lineName: first.line.name,
      lineColor: first.line.color,
      directionTerminus: inferDirectionTerminus(first.line, first.id, second.id),
      fromStation: first.station.name,
      toStation: last.station.name,
      stationCount: currentStations.length - 1,
      stations: currentStations.map((n) => ({
        id: n.id,
        name: n.station.name,
        lat: n.station.lat,
        lng: n.station.lng,
      })),
      durationMinutes: Math.max(2, Math.round(currentMinutes)),
      isUnderConstruction: first.line.isUnderConstruction,
    });
  }

  const sNode = bestCombo.start.node;
  const eNode = bestCombo.end.node;
  const wStartM = Math.round(bestCombo.start.meters);
  const wEndM = Math.round(bestCombo.end.meters);
  const wStartMin = Math.max(1, Math.round(wStartM / WALK_SPEED_MPM));
  const wEndMin = Math.max(1, Math.round(wEndM / WALK_SPEED_MPM));

  return {
    isCrossCityOrOutside: outsideCoverage,
    crossCityAdvice: outsideCoverage
      ? `提醒：起點或目的地距離最近車站超過 ${(MAX_LOCAL_WALK_METERS / 1000).toFixed(1)} 公里，建議搭配 YouBike 或公車接駁進出車站。`
      : undefined,
    walkToStartMeters: wStartM,
    walkToStartMinutes: wStartMin,
    startStation: {
      id: sNode.id,
      name: sNode.station.name,
      lat: sNode.station.lat,
      lng: sNode.station.lng,
      systemName: sNode.line.systemName,
    },
    endStation: {
      id: eNode.id,
      name: eNode.station.name,
      lat: eNode.station.lat,
      lng: eNode.station.lng,
      systemName: eNode.line.systemName,
    },
    walkFromEndMeters: wEndM,
    walkFromEndMinutes: wEndMin,
    segments,
    transfers,
    totalDurationMinutes: Math.round(wStartMin + bestCombo.result.totalMinutes + wEndMin),
    walkToStartLine: [
      [origin.lat, origin.lng],
      [sNode.station.lat, sNode.station.lng],
    ],
    walkFromEndLine: [
      [eNode.station.lat, eNode.station.lng],
      [dest.lat, dest.lng],
    ],
  };
}
