'use strict';

/**
 * Hex Settlers — base-game rules for the LAN Games framework.
 *
 * The data model and rule decomposition were informed by the ISC-licensed
 * francofrizzo/catan-engine project, but this implementation is adapted to
 * LAN Games' immutable, JSON-serialisable GameState contract.
 * See THIRD_PARTY_NOTICES.md at the repository root.
 */

const { validateImplementation } = require('../../src/game-logic-interface');

const STATE_VERSION = 1;
const RESOURCES = ['wood', 'brick', 'sheep', 'wheat', 'ore'];
const TERRAIN_TO_RESOURCE = {
  forest: 'wood',
  hills: 'brick',
  pasture: 'sheep',
  fields: 'wheat',
  mountains: 'ore',
};
const BUILD_COSTS = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
  city: { wheat: 2, ore: 3 },
  development: { sheep: 1, wheat: 1, ore: 1 },
};
const DEFAULT_CONFIG = {
  settings: {
    victoryPoints: 10,
    randomBoard: true,
    playerColors: [
      { id: 'red', hex: '#d84343' },
      { id: 'blue', hex: '#3578d4' },
      { id: 'white', hex: '#e8e8e8' },
      { id: 'orange', hex: '#e88928' },
    ],
  },
};

let _config = null;

function clone(value) {
  return structuredClone(value);
}

function emptyResources() {
  return { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
}

function resourceTotal(resources) {
  return RESOURCES.reduce((sum, r) => sum + Number(resources?.[r] || 0), 0);
}

function normalizeBundle(bundle) {
  const out = emptyResources();
  for (const r of RESOURCES) {
    const n = Number(bundle?.[r] || 0);
    if (!Number.isInteger(n) || n < 0) return null;
    out[r] = n;
  }
  return out;
}

function hasResources(player, cost) {
  return RESOURCES.every((r) => (player.resources[r] || 0) >= (cost[r] || 0));
}

function transferResources(from, to, bundle) {
  for (const r of RESOURCES) {
    const n = bundle[r] || 0;
    from[r] -= n;
    to[r] += n;
  }
}

function shuffled(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function loadConfig() {
  _config = clone(DEFAULT_CONFIG);
  return _config;
}

function getConfigCopy() {
  if (!_config) loadConfig();
  return clone(_config);
}

function getGameMetadata() {
  return {
    name: '拓荒岛',
    description: '在六边形岛屿上采集资源、交易、修路并建立聚落，率先达到 10 分。',
    minPlayers: 3,
    maxPlayers: 4,
    icon: '⬡',
    estimatedDurationMinutes: 75,
    complexity: 'medium',
    tags: ['dice', 'trading', 'spatial', 'strategy', 'classic'],
  };
}

function createInitialPlayer(user, existingPlayers = [], config = null) {
  const colors = config?.settings?.playerColors || DEFAULT_CONFIG.settings.playerColors;
  const color = colors[existingPlayers.length] || colors[0];
  return {
    userId: user.id,
    username: user.username,
    color: color.id,
    colorHex: color.hex,
    active: true,
    connected: true,
    resources: emptyResources(),
    developmentCards: [],
    playedKnights: 0,
    roadsRemaining: 15,
    settlementsRemaining: 5,
    citiesRemaining: 4,
  };
}

function axialCoords(radius = 2) {
  const coords = [];
  for (let q = -radius; q <= radius; q++) {
    const r1 = Math.max(-radius, -q - radius);
    const r2 = Math.min(radius, -q + radius);
    for (let r = r1; r <= r2; r++) coords.push({ q, r });
  }
  return coords;
}

function pointKey(x, y) {
  const nx = Math.abs(x) < 0.00005 ? 0 : x;
  const ny = Math.abs(y) < 0.00005 ? 0 : y;
  return `${nx.toFixed(4)},${ny.toFixed(4)}`;
}

function makeGraph() {
  const centers = axialCoords(2);
  const cornerMap = new Map();
  const corners = [];
  const edgeMap = new Map();
  const edges = [];
  const tiles = [];

  for (let ti = 0; ti < centers.length; ti++) {
    const { q, r } = centers[ti];
    const cx = Math.sqrt(3) * (q + r / 2);
    const cy = 1.5 * r;
    const tileCornerIds = [];

    for (let i = 0; i < 6; i++) {
      const angle = ((-30 + i * 60) * Math.PI) / 180;
      const x = cx + Math.cos(angle);
      const y = cy + Math.sin(angle);
      const key = pointKey(x, y);
      let id = cornerMap.get(key);
      if (id === undefined) {
        id = corners.length;
        cornerMap.set(key, id);
        corners.push({ id, x: Number(x.toFixed(4)), y: Number(y.toFixed(4)), building: null, edges: [], tiles: [] });
      }
      tileCornerIds.push(id);
      corners[id].tiles.push(ti);
    }

    const tileEdgeIds = [];
    for (let i = 0; i < 6; i++) {
      const a = tileCornerIds[i];
      const b = tileCornerIds[(i + 1) % 6];
      const edgeKey = a < b ? `${a}:${b}` : `${b}:${a}`;
      let edgeId = edgeMap.get(edgeKey);
      if (edgeId === undefined) {
        edgeId = edges.length;
        edgeMap.set(edgeKey, edgeId);
        edges.push({ id: edgeId, a, b, road: null, tiles: [] });
        corners[a].edges.push(edgeId);
        corners[b].edges.push(edgeId);
      }
      edges[edgeId].tiles.push(ti);
      tileEdgeIds.push(edgeId);
    }

    tiles.push({ id: ti, q, r, x: Number(cx.toFixed(4)), y: Number(cy.toFixed(4)), corners: tileCornerIds, edges: tileEdgeIds });
  }

  const boundaryEdges = edges
    .filter((e) => e.tiles.length === 1)
    .map((e) => {
      const a = corners[e.a];
      const b = corners[e.b];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      return { edgeId: e.id, angle: Math.atan2(my, mx) };
    })
    .sort((a, b) => a.angle - b.angle);

  return { tiles, corners, edges, boundaryEdges };
}

function tileNeighbors(graphTiles) {
  const byEdge = new Map();
  for (const tile of graphTiles) {
    for (const edgeId of tile.edges) {
      const list = byEdge.get(edgeId) || [];
      list.push(tile.id);
      byEdge.set(edgeId, list);
    }
  }
  const neighbors = graphTiles.map(() => []);
  for (const list of byEdge.values()) {
    if (list.length === 2) {
      neighbors[list[0]].push(list[1]);
      neighbors[list[1]].push(list[0]);
    }
  }
  return neighbors;
}

function makeBoard() {
  const graph = makeGraph();
  const terrains = shuffled([
    'forest', 'forest', 'forest', 'forest',
    'pasture', 'pasture', 'pasture', 'pasture',
    'fields', 'fields', 'fields', 'fields',
    'hills', 'hills', 'hills',
    'mountains', 'mountains', 'mountains',
    'desert',
  ]);
  const numbersBase = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
  const neighbors = tileNeighbors(graph.tiles);
  let numberAssignment = null;

  for (let attempt = 0; attempt < 300 && !numberAssignment; attempt++) {
    const nums = shuffled(numbersBase);
    const assignment = new Map();
    let ni = 0;
    for (let i = 0; i < terrains.length; i++) {
      if (terrains[i] !== 'desert') assignment.set(i, nums[ni++]);
    }
    const bad = [...assignment.entries()].some(([tileId, n]) => {
      if (n !== 6 && n !== 8) return false;
      return neighbors[tileId].some((nb) => {
        const other = assignment.get(nb);
        return other === 6 || other === 8;
      });
    });
    if (!bad) numberAssignment = assignment;
  }
  if (!numberAssignment) {
    numberAssignment = new Map();
    let ni = 0;
    for (let i = 0; i < terrains.length; i++) {
      if (terrains[i] !== 'desert') numberAssignment.set(i, numbersBase[ni++]);
    }
  }

  const tiles = graph.tiles.map((tile, i) => ({
    ...tile,
    terrain: terrains[i],
    number: terrains[i] === 'desert' ? null : numberAssignment.get(i),
    robber: terrains[i] === 'desert',
  }));

  const portTypes = shuffled([
    { ratio: 3, resource: null },
    { ratio: 3, resource: null },
    { ratio: 3, resource: null },
    { ratio: 3, resource: null },
    { ratio: 2, resource: 'wood' },
    { ratio: 2, resource: 'brick' },
    { ratio: 2, resource: 'sheep' },
    { ratio: 2, resource: 'wheat' },
    { ratio: 2, resource: 'ore' },
  ]);
  const ports = [];
  const boundary = graph.boundaryEdges;
  const chosen = new Set();
  for (let i = 0; i < 9; i++) {
    let idx = Math.round((i * boundary.length) / 9) % boundary.length;
    while (chosen.has(idx)) idx = (idx + 1) % boundary.length;
    chosen.add(idx);
    const edgeId = boundary[idx].edgeId;
    ports.push({ id: i, edgeId, ...portTypes[i] });
  }

  return { tiles, corners: graph.corners, edges: graph.edges, ports };
}

function makeDevelopmentDeck() {
  return shuffled([
    ...Array(14).fill('knight'),
    ...Array(5).fill('victoryPoint'),
    ...Array(2).fill('roadBuilding'),
    ...Array(2).fill('yearOfPlenty'),
    ...Array(2).fill('monopoly'),
  ]).map((type, index) => ({ id: `dev-${index}-${Math.random().toString(36).slice(2, 8)}`, type }));
}

function initGame(gameId, name, players, config) {
  const board = makeBoard();
  const setupOrder = [
    ...players.map((_, i) => i),
    ...players.map((_, i) => players.length - 1 - i),
  ];
  return {
    id: gameId,
    name,
    gameType: 'hex-settlers',
    stateVersion: STATE_VERSION,
    status: 'playing',
    config: config || getConfigCopy(),
    players: players.map((p) => ({
      ...clone(p),
      resources: emptyResources(),
      developmentCards: [],
      playedKnights: 0,
      roadsRemaining: 15,
      settlementsRemaining: 5,
      citiesRemaining: 4,
    })),
    board,
    bank: { wood: 19, brick: 19, sheep: 19, wheat: 19, ore: 19 },
    developmentDeck: makeDevelopmentDeck(),
    turnState: {
      currentPlayerIndex: setupOrder[0],
      phase: 'setup-settlement',
      setupOrder,
      setupStep: 0,
      pendingSettlementCorner: null,
      pendingDiscards: {},
      resumePhase: null,
      freeRoads: 0,
      turnNumber: 0,
      developmentPlayed: false,
    },
    trade: null,
    longestRoad: { holderUserId: null, length: 0 },
    largestArmy: { holderUserId: null, size: 0 },
    winner: null,
    log: [{ message: '游戏开始：按顺序放置第一座聚落和道路。', type: 'game', timestamp: Date.now() }],
  };
}

function playerById(state, userId) {
  return state.players.find((p) => p.userId === userId);
}

function currentPlayer(state) {
  return state.players[state.turnState.currentPlayerIndex] || null;
}

function getCurrentPlayer(state) {
  if (!state?.turnState || state.status !== 'playing') return null;
  const p = currentPlayer(state);
  return p ? { userId: p.userId, username: p.username } : null;
}

function isTurnTimerBlocked(state) {
  if (!state?.turnState) return false;
  return state.turnState.phase === 'discard' || state.turnState.phase === 'robber' || !!state.trade;
}

function adjacentCorners(state, cornerId) {
  const corner = state.board.corners[cornerId];
  if (!corner) return [];
  return corner.edges.map((edgeId) => {
    const e = state.board.edges[edgeId];
    return e.a === cornerId ? e.b : e.a;
  });
}

function ownRoadAtCorner(state, userId, cornerId) {
  const corner = state.board.corners[cornerId];
  return corner?.edges.some((edgeId) => state.board.edges[edgeId].road?.userId === userId) || false;
}

function canPlaceSettlement(state, userId, cornerId, setup = false) {
  const corner = state.board.corners[cornerId];
  if (!corner || corner.building) return false;
  if (adjacentCorners(state, cornerId).some((id) => state.board.corners[id].building)) return false;
  if (!setup && !ownRoadAtCorner(state, userId, cornerId)) return false;
  return true;
}

function canConnectRoadAtCorner(state, userId, cornerId) {
  const corner = state.board.corners[cornerId];
  if (!corner) return false;
  if (corner.building) return corner.building.userId === userId;
  return ownRoadAtCorner(state, userId, cornerId);
}

function canPlaceRoad(state, userId, edgeId, setupCorner = null) {
  const edge = state.board.edges[edgeId];
  if (!edge || edge.road) return false;
  if (setupCorner !== null) return edge.a === setupCorner || edge.b === setupCorner;
  return canConnectRoadAtCorner(state, userId, edge.a) || canConnectRoadAtCorner(state, userId, edge.b);
}

function cornerResourceGrant(state, cornerId) {
  const grant = emptyResources();
  const corner = state.board.corners[cornerId];
  for (const tileId of corner.tiles) {
    const tile = state.board.tiles[tileId];
    const resource = TERRAIN_TO_RESOURCE[tile.terrain];
    if (resource) grant[resource] += 1;
  }
  return grant;
}

function payCost(state, player, cost) {
  if (!hasResources(player, cost)) return false;
  for (const r of RESOURCES) {
    const n = cost[r] || 0;
    player.resources[r] -= n;
    state.bank[r] += n;
  }
  return true;
}

function settlementCount(state, userId) {
  return state.board.corners.filter((c) => c.building?.userId === userId && c.building.type === 'settlement').length;
}

function cityCount(state, userId) {
  return state.board.corners.filter((c) => c.building?.userId === userId && c.building.type === 'city').length;
}

function longestRoadLength(state, userId) {
  const owned = new Set(state.board.edges.filter((e) => e.road?.userId === userId).map((e) => e.id));
  if (!owned.size) return 0;

  function blocked(cornerId) {
    const b = state.board.corners[cornerId].building;
    return !!b && b.userId !== userId;
  }

  function walk(cornerId, used, entered = true) {
    if (entered && blocked(cornerId)) return 0;
    let best = 0;
    for (const edgeId of state.board.corners[cornerId].edges) {
      if (!owned.has(edgeId) || used.has(edgeId)) continue;
      const edge = state.board.edges[edgeId];
      const next = edge.a === cornerId ? edge.b : edge.a;
      const nextUsed = new Set(used);
      nextUsed.add(edgeId);
      best = Math.max(best, 1 + walk(next, nextUsed, true));
    }
    return best;
  }

  let best = 0;
  for (const corner of state.board.corners) {
    if (blocked(corner.id)) continue;
    best = Math.max(best, walk(corner.id, new Set(), false));
  }
  return best;
}

function updateAwards(state) {
  const roadScores = state.players.map((p) => ({ userId: p.userId, length: longestRoadLength(state, p.userId) }));
  const maxRoad = Math.max(0, ...roadScores.map((x) => x.length));
  if (maxRoad >= 5) {
    const leaders = roadScores.filter((x) => x.length === maxRoad);
    const holderStillTied = leaders.some((x) => x.userId === state.longestRoad.holderUserId);
    if (leaders.length === 1) state.longestRoad = { holderUserId: leaders[0].userId, length: maxRoad };
    else if (holderStillTied) state.longestRoad.length = maxRoad;
    else state.longestRoad = { holderUserId: null, length: maxRoad };
  } else {
    state.longestRoad = { holderUserId: null, length: maxRoad };
  }

  const armies = state.players.map((p) => ({ userId: p.userId, size: p.playedKnights || 0 }));
  const maxArmy = Math.max(0, ...armies.map((x) => x.size));
  if (maxArmy >= 3) {
    const leaders = armies.filter((x) => x.size === maxArmy);
    const holderStillTied = leaders.some((x) => x.userId === state.largestArmy.holderUserId);
    if (leaders.length === 1) state.largestArmy = { holderUserId: leaders[0].userId, size: maxArmy };
    else if (holderStillTied) state.largestArmy.size = maxArmy;
    else state.largestArmy = { holderUserId: null, size: maxArmy };
  } else {
    state.largestArmy = { holderUserId: null, size: maxArmy };
  }
}

function victoryPoints(state, player) {
  const hidden = player.developmentCards.filter((c) => c.type === 'victoryPoint').length;
  return settlementCount(state, player.userId) + cityCount(state, player.userId) * 2 + hidden +
    (state.longestRoad.holderUserId === player.userId ? 2 : 0) +
    (state.largestArmy.holderUserId === player.userId ? 2 : 0);
}

function maybeWin(state, userId) {
  updateAwards(state);
  const player = playerById(state, userId);
  if (!player || currentPlayer(state)?.userId !== userId) return;
  if (victoryPoints(state, player) >= Number(state.config.settings.victoryPoints || 10)) {
    state.status = 'finished';
    state.winner = userId;
    state.log.push({ message: `${player.username} 达到 ${victoryPoints(state, player)} 分并获胜！`, type: 'game', timestamp: Date.now() });
  }
}

function event(type, data = {}) {
  return { type, data, timestamp: Date.now() };
}

function fail(state, message) {
  return { state, events: [], error: message };
}

function ensureTurn(state, userId) {
  return currentPlayer(state)?.userId === userId;
}

function placeSettlement(state, userId, payload) {
  const ns = clone(state);
  const cornerId = Number(payload.cornerId);
  const phase = ns.turnState.phase;
  const isSetup = phase === 'setup-settlement';
  if (!ensureTurn(ns, userId)) return fail(state, '还没有轮到你');
  if (!isSetup && phase !== 'action') return fail(state, '现在不能建造聚落');
  const player = playerById(ns, userId);
  if (player.settlementsRemaining <= 0) return fail(state, '没有剩余聚落棋子');
  if (!canPlaceSettlement(ns, userId, cornerId, isSetup)) return fail(state, '这个交点不能放置聚落');
  if (!isSetup && !payCost(ns, player, BUILD_COSTS.settlement)) return fail(state, '资源不足：需要木材、砖、羊毛和粮食各 1');

  ns.board.corners[cornerId].building = { userId, type: 'settlement' };
  player.settlementsRemaining -= 1;
  ns.log.push({ message: `${player.username} 建立了一座聚落。`, type: 'move', timestamp: Date.now() });

  if (isSetup) {
    if (ns.turnState.setupStep >= ns.players.length) {
      const grant = cornerResourceGrant(ns, cornerId);
      for (const r of RESOURCES) {
        const n = Math.min(grant[r], ns.bank[r]);
        player.resources[r] += n;
        ns.bank[r] -= n;
      }
    }
    ns.turnState.pendingSettlementCorner = cornerId;
    ns.turnState.phase = 'setup-road';
  } else {
    maybeWin(ns, userId);
  }
  return { state: ns, events: [event('SETTLEMENT_BUILT', { userId, cornerId })] };
}

function placeRoad(state, userId, payload) {
  const ns = clone(state);
  const edgeId = Number(payload.edgeId);
  const phase = ns.turnState.phase;
  const isSetup = phase === 'setup-road';
  const isFree = phase === 'free-road';
  if (!ensureTurn(ns, userId)) return fail(state, '还没有轮到你');
  if (!isSetup && !isFree && phase !== 'action') return fail(state, '现在不能修路');
  const player = playerById(ns, userId);
  if (player.roadsRemaining <= 0) return fail(state, '没有剩余道路棋子');
  const setupCorner = isSetup ? ns.turnState.pendingSettlementCorner : null;
  if (!canPlaceRoad(ns, userId, edgeId, setupCorner)) return fail(state, '这条边不能修建道路');
  if (!isSetup && !isFree && !payCost(ns, player, BUILD_COSTS.road)) return fail(state, '资源不足：需要木材和砖各 1');

  ns.board.edges[edgeId].road = { userId };
  player.roadsRemaining -= 1;
  ns.log.push({ message: `${player.username} 修建了一条道路。`, type: 'move', timestamp: Date.now() });

  if (isSetup) {
    ns.turnState.setupStep += 1;
    ns.turnState.pendingSettlementCorner = null;
    if (ns.turnState.setupStep >= ns.turnState.setupOrder.length) {
      ns.turnState.currentPlayerIndex = 0;
      ns.turnState.phase = 'roll';
      ns.turnState.turnNumber = 1;
      ns.log.push({ message: '初始放置完成。第一位玩家开始回合。', type: 'game', timestamp: Date.now() });
    } else {
      ns.turnState.currentPlayerIndex = ns.turnState.setupOrder[ns.turnState.setupStep];
      ns.turnState.phase = 'setup-settlement';
    }
  } else if (isFree) {
    ns.turnState.freeRoads -= 1;
    if (ns.turnState.freeRoads <= 0 || player.roadsRemaining <= 0) ns.turnState.phase = 'action';
  }
  maybeWin(ns, userId);
  return { state: ns, events: [event('ROAD_BUILT', { userId, edgeId })] };
}

function buildCity(state, userId, payload) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'action') return fail(state, '现在不能升级城市');
  const cornerId = Number(payload.cornerId);
  const corner = ns.board.corners[cornerId];
  const player = playerById(ns, userId);
  if (!corner?.building || corner.building.userId !== userId || corner.building.type !== 'settlement') return fail(state, '只能升级自己的聚落');
  if (player.citiesRemaining <= 0) return fail(state, '没有剩余城市棋子');
  if (!payCost(ns, player, BUILD_COSTS.city)) return fail(state, '资源不足：需要 2 粮食和 3 矿石');
  corner.building.type = 'city';
  player.citiesRemaining -= 1;
  player.settlementsRemaining += 1;
  ns.log.push({ message: `${player.username} 将聚落升级为城市。`, type: 'move', timestamp: Date.now() });
  maybeWin(ns, userId);
  return { state: ns, events: [event('CITY_BUILT', { userId, cornerId })] };
}

function distributeProduction(ns, roll) {
  const demands = Object.fromEntries(RESOURCES.map((r) => [r, []]));
  for (const tile of ns.board.tiles) {
    if (tile.robber || tile.number !== roll) continue;
    const resource = TERRAIN_TO_RESOURCE[tile.terrain];
    if (!resource) continue;
    for (const cornerId of tile.corners) {
      const building = ns.board.corners[cornerId].building;
      if (!building) continue;
      demands[resource].push({ userId: building.userId, amount: building.type === 'city' ? 2 : 1 });
    }
  }
  const produced = [];
  for (const resource of RESOURCES) {
    const need = demands[resource].reduce((s, x) => s + x.amount, 0);
    if (need === 0 || need > ns.bank[resource]) continue;
    for (const item of demands[resource]) {
      const p = playerById(ns, item.userId);
      p.resources[resource] += item.amount;
      ns.bank[resource] -= item.amount;
      produced.push({ userId: item.userId, resource, amount: item.amount });
    }
  }
  return produced;
}

function rollDice(state, userId) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'roll') return fail(state, '现在不能掷骰子');
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  const total = d1 + d2;
  const player = playerById(ns, userId);
  const events = [event('DICE_ROLLED', { userId, d1, d2, total })];
  ns.log.push({ message: `${player.username} 掷出了 ${d1} + ${d2} = ${total}。`, type: 'move', timestamp: Date.now() });

  if (total === 7) {
    const pending = {};
    for (const p of ns.players) {
      const count = resourceTotal(p.resources);
      if (count > 7) pending[p.userId] = Math.floor(count / 2);
    }
    ns.turnState.pendingDiscards = pending;
    ns.turnState.phase = Object.keys(pending).length ? 'discard' : 'robber';
    ns.turnState.resumePhase = 'action';
  } else {
    const produced = distributeProduction(ns, total);
    events.push(event('RESOURCES_PRODUCED', { produced }));
    ns.turnState.phase = 'action';
  }
  return { state: ns, events };
}

function discard(state, userId, payload) {
  const ns = clone(state);
  if (ns.turnState.phase !== 'discard') return fail(state, '现在不需要弃牌');
  const required = Number(ns.turnState.pendingDiscards[userId] || 0);
  if (!required) return fail(state, '你不需要弃牌');
  const bundle = normalizeBundle(payload.resources);
  const player = playerById(ns, userId);
  if (!bundle || resourceTotal(bundle) !== required || !hasResources(player, bundle)) return fail(state, `必须准确弃掉 ${required} 张资源牌`);
  transferResources(player.resources, ns.bank, bundle);
  delete ns.turnState.pendingDiscards[userId];
  ns.log.push({ message: `${player.username} 弃掉了 ${required} 张资源牌。`, type: 'move', timestamp: Date.now() });
  if (Object.keys(ns.turnState.pendingDiscards).length === 0) ns.turnState.phase = 'robber';
  return { state: ns, events: [event('RESOURCES_DISCARDED', { userId, count: required })] };
}

function robberVictims(state, tileId, moverId) {
  const ids = new Set();
  const tile = state.board.tiles[tileId];
  for (const cornerId of tile.corners) {
    const b = state.board.corners[cornerId].building;
    if (b && b.userId !== moverId && resourceTotal(playerById(state, b.userId).resources) > 0) ids.add(b.userId);
  }
  return [...ids];
}

function stealRandomResource(from, to) {
  const bag = [];
  for (const r of RESOURCES) for (let i = 0; i < from.resources[r]; i++) bag.push(r);
  if (!bag.length) return null;
  const resource = bag[Math.floor(Math.random() * bag.length)];
  from.resources[resource] -= 1;
  to.resources[resource] += 1;
  return resource;
}

function moveRobber(state, userId, payload) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'robber') return fail(state, '现在不能移动强盗');
  const tileId = Number(payload.tileId);
  const tile = ns.board.tiles[tileId];
  if (!tile) return fail(state, '无效地块');
  if (tile.robber) return fail(state, '强盗必须移动到不同地块');
  const victims = robberVictims(ns, tileId, userId);
  const victimUserId = payload.victimUserId || null;
  if (victims.length && !victims.includes(victimUserId)) return fail(state, '请选择该地块旁可被偷取的玩家');
  for (const t of ns.board.tiles) t.robber = false;
  tile.robber = true;
  const mover = playerById(ns, userId);
  let stolen = null;
  if (victimUserId) stolen = stealRandomResource(playerById(ns, victimUserId), mover);
  ns.turnState.phase = ns.turnState.resumePhase || 'action';
  ns.turnState.resumePhase = null;
  ns.log.push({ message: `${mover.username} 移动了强盗${victimUserId ? '并随机偷取了一张资源牌' : ''}。`, type: 'move', timestamp: Date.now() });
  return { state: ns, events: [event('ROBBER_MOVED', { userId, tileId, victimUserId, stolen: !!stolen })] };
}

function tradeRate(state, player, giveResource) {
  let rate = 4;
  for (const port of state.board.ports) {
    const edge = state.board.edges[port.edgeId];
    const touches = [edge.a, edge.b].some((cornerId) => state.board.corners[cornerId].building?.userId === player.userId);
    if (!touches) continue;
    if (port.resource === giveResource) rate = Math.min(rate, 2);
    else if (port.resource === null) rate = Math.min(rate, 3);
  }
  return rate;
}

function bankTrade(state, userId, payload) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'action' || ns.trade) return fail(state, '现在不能与银行交易');
  const give = payload.give;
  const receive = payload.receive;
  if (!RESOURCES.includes(give) || !RESOURCES.includes(receive) || give === receive) return fail(state, '无效资源类型');
  const player = playerById(ns, userId);
  const rate = tradeRate(ns, player, give);
  if (player.resources[give] < rate) return fail(state, `需要 ${rate} 张${give}才能交换`);
  if (ns.bank[receive] < 1) return fail(state, '银行没有这种资源');
  player.resources[give] -= rate;
  ns.bank[give] += rate;
  ns.bank[receive] -= 1;
  player.resources[receive] += 1;
  ns.log.push({ message: `${player.username} 以 ${rate}:1 与银行/港口交换资源。`, type: 'move', timestamp: Date.now() });
  return { state: ns, events: [event('BANK_TRADE', { userId, give, receive, rate })] };
}

function offerTrade(state, userId, payload) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'action' || ns.trade) return fail(state, '现在不能提出交易');
  const target = playerById(ns, payload.toUserId);
  if (!target || target.userId === userId) return fail(state, '请选择另一位玩家');
  const offer = normalizeBundle(payload.offer);
  const request = normalizeBundle(payload.request);
  const player = playerById(ns, userId);
  if (!offer || !request || resourceTotal(offer) === 0 || resourceTotal(request) === 0) return fail(state, '交易双方都必须至少包含一种资源');
  if (!hasResources(player, offer)) return fail(state, '你没有足够的报价资源');
  ns.trade = { fromUserId: userId, toUserId: target.userId, offer, request };
  ns.log.push({ message: `${player.username} 向 ${target.username} 提出交易。`, type: 'move', timestamp: Date.now() });
  return { state: ns, events: [event('PLAYER_TRADE_OFFERED', { fromUserId: userId, toUserId: target.userId })] };
}

function resolveTrade(state, userId, accept) {
  const ns = clone(state);
  const trade = ns.trade;
  if (!trade || trade.toUserId !== userId) return fail(state, '没有等待你处理的交易');
  const from = playerById(ns, trade.fromUserId);
  const to = playerById(ns, trade.toUserId);
  if (accept) {
    if (!hasResources(from, trade.offer) || !hasResources(to, trade.request)) return fail(state, '交易资源已经发生变化，无法成交');
    transferResources(from.resources, to.resources, trade.offer);
    transferResources(to.resources, from.resources, trade.request);
    ns.log.push({ message: `${to.username} 接受了 ${from.username} 的交易。`, type: 'move', timestamp: Date.now() });
  } else {
    ns.log.push({ message: `${to.username} 拒绝了 ${from.username} 的交易。`, type: 'info', timestamp: Date.now() });
  }
  ns.trade = null;
  return { state: ns, events: [event(accept ? 'TRADE_ACCEPTED' : 'TRADE_REJECTED', { fromUserId: from.userId, toUserId: to.userId })] };
}

function buyDevelopmentCard(state, userId) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'action') return fail(state, '现在不能购买发展牌');
  if (!ns.developmentDeck.length) return fail(state, '发展牌已经抽完');
  const player = playerById(ns, userId);
  if (!payCost(ns, player, BUILD_COSTS.development)) return fail(state, '资源不足：需要羊毛、粮食和矿石各 1');
  const card = ns.developmentDeck.pop();
  player.developmentCards.push({ ...card, purchasedTurn: ns.turnState.turnNumber });
  ns.log.push({ message: `${player.username} 购买了一张发展牌。`, type: 'move', timestamp: Date.now() });
  maybeWin(ns, userId);
  return { state: ns, events: [event('DEVELOPMENT_BOUGHT', { userId })] };
}

function takePlayableCard(ns, player, type) {
  if (ns.turnState.developmentPlayed) return { error: '每回合只能打出一张非胜利点发展牌' };
  const idx = player.developmentCards.findIndex((c) => c.type === type && c.purchasedTurn < ns.turnState.turnNumber);
  if (idx < 0) return { error: '没有可在本回合打出的这类发展牌' };
  const [card] = player.developmentCards.splice(idx, 1);
  ns.turnState.developmentPlayed = true;
  return { card };
}

function playKnight(state, userId) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || !['roll', 'action'].includes(ns.turnState.phase)) return fail(state, '现在不能打出骑士牌');
  const player = playerById(ns, userId);
  const taken = takePlayableCard(ns, player, 'knight');
  if (taken.error) return fail(state, taken.error);
  player.playedKnights += 1;
  ns.turnState.resumePhase = ns.turnState.phase;
  ns.turnState.phase = 'robber';
  ns.log.push({ message: `${player.username} 打出骑士牌。`, type: 'move', timestamp: Date.now() });
  updateAwards(ns);
  maybeWin(ns, userId);
  return { state: ns, events: [event('KNIGHT_PLAYED', { userId })] };
}

function playRoadBuilding(state, userId) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'action') return fail(state, '现在不能打出道路建设');
  const player = playerById(ns, userId);
  const taken = takePlayableCard(ns, player, 'roadBuilding');
  if (taken.error) return fail(state, taken.error);
  ns.turnState.freeRoads = Math.min(2, player.roadsRemaining);
  ns.turnState.phase = ns.turnState.freeRoads > 0 ? 'free-road' : 'action';
  ns.log.push({ message: `${player.username} 打出道路建设，可免费修建两条道路。`, type: 'move', timestamp: Date.now() });
  return { state: ns, events: [event('ROAD_BUILDING_PLAYED', { userId })] };
}

function playYearOfPlenty(state, userId, payload) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'action') return fail(state, '现在不能打出丰收之年');
  const picks = Array.isArray(payload.resources) ? payload.resources : [];
  if (picks.length !== 2 || picks.some((r) => !RESOURCES.includes(r))) return fail(state, '请选择两张资源牌');
  const player = playerById(ns, userId);
  const need = Object.fromEntries(RESOURCES.map((r) => [r, picks.filter((x) => x === r).length]));
  if (RESOURCES.some((r) => ns.bank[r] < need[r])) return fail(state, '银行没有足够的所选资源');
  const taken = takePlayableCard(ns, player, 'yearOfPlenty');
  if (taken.error) return fail(state, taken.error);
  for (const r of picks) {
    ns.bank[r] -= 1;
    player.resources[r] += 1;
  }
  ns.log.push({ message: `${player.username} 打出丰收之年并获得两张资源牌。`, type: 'move', timestamp: Date.now() });
  return { state: ns, events: [event('YEAR_OF_PLENTY_PLAYED', { userId })] };
}

function playMonopoly(state, userId, payload) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'action') return fail(state, '现在不能打出垄断');
  const resource = payload.resource;
  if (!RESOURCES.includes(resource)) return fail(state, '请选择一种资源');
  const player = playerById(ns, userId);
  const taken = takePlayableCard(ns, player, 'monopoly');
  if (taken.error) return fail(state, taken.error);
  let total = 0;
  for (const other of ns.players) {
    if (other.userId === userId) continue;
    const n = other.resources[resource];
    other.resources[resource] = 0;
    player.resources[resource] += n;
    total += n;
  }
  ns.log.push({ message: `${player.username} 打出垄断并收取了 ${total} 张资源牌。`, type: 'move', timestamp: Date.now() });
  return { state: ns, events: [event('MONOPOLY_PLAYED', { userId, resource, total })] };
}

function finishRoadBuilding(state, userId) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'free-road') return fail(state, '现在没有可结束的道路建设');
  ns.turnState.freeRoads = 0;
  ns.turnState.phase = 'action';
  return { state: ns, events: [event('ROAD_BUILDING_FINISHED', { userId })] };
}

function endTurn(state, userId) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId) || ns.turnState.phase !== 'action' || ns.trade) return fail(state, '现在不能结束回合');
  maybeWin(ns, userId);
  if (ns.status === 'finished') return { state: ns, events: [event('GAME_OVER', { winner: userId })] };
  ns.turnState.currentPlayerIndex = (ns.turnState.currentPlayerIndex + 1) % ns.players.length;
  ns.turnState.phase = 'roll';
  ns.turnState.turnNumber += 1;
  ns.turnState.developmentPlayed = false;
  ns.turnState.resumePhase = null;
  ns.turnState.freeRoads = 0;
  const next = currentPlayer(ns);
  ns.log.push({ message: `轮到 ${next.username}。`, type: 'info', timestamp: Date.now() });
  return { state: ns, events: [event('TURN_ENDED', { userId, nextUserId: next.userId })] };
}

function skipTurn(state, userId) {
  const ns = clone(state);
  if (!ensureTurn(ns, userId)) return fail(state, '不是该玩家的回合');
  if (String(ns.turnState.phase).startsWith('setup-') || ['discard', 'robber', 'free-road'].includes(ns.turnState.phase)) {
    return { state, events: [], error: '当前阶段需要玩家完成必要选择，不能自动跳过' };
  }
  ns.trade = null;
  if (ns.turnState.phase === 'roll') {
    const rolled = rollDice(ns, userId);
    if (rolled.error) return rolled;
    if (rolled.state.turnState.phase !== 'action') return rolled;
    return endTurn(rolled.state, userId);
  }
  if (ns.turnState.phase === 'action') return endTurn(ns, userId);
  return fail(state, '当前阶段不能自动跳过');
}

function getValidActions(state, userId) {
  if (!state || state.status !== 'playing') return [];
  const phase = state.turnState.phase;
  const isTurn = currentPlayer(state)?.userId === userId;
  const actions = [];
  if (phase === 'discard' && state.turnState.pendingDiscards[userId]) actions.push('discard');
  if (state.trade?.toUserId === userId) actions.push('acceptTrade', 'rejectTrade');
  if (!isTurn) return actions;
  if (phase === 'setup-settlement') actions.push('placeSettlement');
  if (phase === 'setup-road') actions.push('placeRoad');
  if (phase === 'free-road') actions.push('placeRoad', 'finishRoadBuilding');
  if (phase === 'roll') actions.push('rollDice', 'playKnight');
  if (phase === 'robber') actions.push('moveRobber');
  if (phase === 'action') {
    actions.push(
      'placeRoad',
      'placeSettlement',
      'buildCity',
      'buyDevelopmentCard',
      'bankTrade',
      'offerTrade',
      'playKnight',
      'playRoadBuilding',
      'playYearOfPlenty',
      'playMonopoly',
      'endTurn',
    );
  }
  return actions;
}

function getStateForPlayer(state, userId) {
  if (!state?.players) return state;
  const view = clone(state);
  if (!state.board) return view;
  view.players = view.players.map((p) => {
    const points = victoryPoints(state, playerById(state, p.userId));
    if (p.userId === userId || state.status === 'finished') return { ...p, victoryPoints: points };
    return {
      ...p,
      resources: undefined,
      resourceCount: resourceTotal(playerById(state, p.userId).resources),
      developmentCards: undefined,
      developmentCardCount: playerById(state, p.userId).developmentCards.length,
      victoryPoints: settlementCount(state, p.userId) + cityCount(state, p.userId) * 2 +
        (state.longestRoad.holderUserId === p.userId ? 2 : 0) +
        (state.largestArmy.holderUserId === p.userId ? 2 : 0),
    };
  });
  view.developmentDeck = { count: state.developmentDeck.length };
  if (view.trade && view.trade.fromUserId !== userId && view.trade.toUserId !== userId) {
    view.trade = { fromUserId: view.trade.fromUserId, toUserId: view.trade.toUserId, hidden: true };
  }
  return view;
}

function applyAction(state, userId, action, payload = {}) {
  switch (action) {
    case 'placeSettlement': return placeSettlement(state, userId, payload);
    case 'placeRoad': return placeRoad(state, userId, payload);
    case 'buildCity': return buildCity(state, userId, payload);
    case 'rollDice': return rollDice(state, userId);
    case 'discard': return discard(state, userId, payload);
    case 'moveRobber': return moveRobber(state, userId, payload);
    case 'bankTrade': return bankTrade(state, userId, payload);
    case 'offerTrade': return offerTrade(state, userId, payload);
    case 'acceptTrade': return resolveTrade(state, userId, true);
    case 'rejectTrade': return resolveTrade(state, userId, false);
    case 'buyDevelopmentCard': return buyDevelopmentCard(state, userId);
    case 'playKnight': return playKnight(state, userId);
    case 'playRoadBuilding': return playRoadBuilding(state, userId);
    case 'playYearOfPlenty': return playYearOfPlenty(state, userId, payload);
    case 'playMonopoly': return playMonopoly(state, userId, payload);
    case 'finishRoadBuilding': return finishRoadBuilding(state, userId);
    case 'endTurn': return endTurn(state, userId);
    case 'skipTurn': return skipTurn(state, userId);
    default: return fail(state, `未知操作：${action}`);
  }
}

function migrate(state) {
  throw new Error(`[hex-settlers] No migration path from stateVersion ${state.stateVersion} to ${STATE_VERSION}`);
}

module.exports = {
  STATE_VERSION,
  initGame,
  createInitialPlayer,
  applyAction,
  skipTurn,
  getCurrentPlayer,
  isTurnTimerBlocked,
  getValidActions,
  getGameMetadata,
  loadConfig,
  getConfigCopy,
  getStateForPlayer,
  migrate,
  _test: { makeBoard, longestRoadLength, victoryPoints, tradeRate, canPlaceSettlement, canPlaceRoad },
};

validateImplementation(module.exports);
