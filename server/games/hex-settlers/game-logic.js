'use strict';

const { validateImplementation } = require('../../src/game-logic-interface');

const STATE_VERSION = 1;
const RESOURCES = ['brick', 'lumber', 'wool', 'grain', 'ore'];
const PLAYER_COLORS = ['#d64545', '#3778c2', '#e49b2f', '#4c9a5f'];
const TERRAIN_BAG = [
  'brick', 'brick', 'brick',
  'lumber', 'lumber', 'lumber', 'lumber',
  'wool', 'wool', 'wool', 'wool',
  'grain', 'grain', 'grain', 'grain',
  'ore', 'ore', 'ore',
  'desert',
];
const NUMBER_BAG = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
const COSTS = {
  road: { brick: 1, lumber: 1 },
  settlement: { brick: 1, lumber: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
};

function clone(value) { return structuredClone(value); }
function shuffle(input) {
  const a = [...input];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function emptyResources() { return { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 }; }
function totalResources(r) { return RESOURCES.reduce((n, k) => n + (r?.[k] || 0), 0); }
function hasResources(r, cost) { return Object.entries(cost).every(([k, v]) => (r[k] || 0) >= v); }
function pay(r, cost) { for (const [k, v] of Object.entries(cost)) r[k] -= v; }
function addResources(r, gain) { for (const [k, v] of Object.entries(gain)) r[k] = (r[k] || 0) + v; }
function log(state, message, type = 'game') { state.log.push({ message, type, timestamp: Date.now() }); }
function event(type, data = {}) { return { type, data, timestamp: Date.now() }; }

/**
 * Parse an untrusted resource bundle from a socket payload.
 * Resource counts are discrete cards, so every supplied value must be a
 * finite, non-negative integer. Missing known resource keys default to zero;
 * unknown keys are ignored.
 *
 * @returns {Object|null} normalized bundle, or null for an invalid payload
 */
function parseResourceBundle(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const bundle = emptyResources();
  for (const k of RESOURCES) {
    const value = input[k] === undefined ? 0 : input[k];
    if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) return null;
    bundle[k] = value;
  }
  return bundle;
}

// Radius-2 axial hex board. Vertex identities are derived from rounded geometric
// coordinates, giving the standard 19 hex / 54 intersection / 72 edge topology.
function buildBoard() {
  const axial = [];
  for (let q = -2; q <= 2; q++) {
    for (let r = -2; r <= 2; r++) {
      const s = -q - r;
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) <= 2) axial.push({ q, r });
    }
  }
  axial.sort((a, b) => (a.r - b.r) || (a.q - b.q));
  const terrain = shuffle(TERRAIN_BAG);
  const nums = shuffle(NUMBER_BAG);
  let numberIdx = 0;
  const vertexByKey = new Map();
  const vertices = [];
  const edgeByKey = new Map();
  const edges = [];
  const hexes = [];

  const getVertex = (x, y) => {
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
    if (!vertexByKey.has(key)) {
      const id = vertices.length;
      vertexByKey.set(key, id);
      vertices.push({ id, x, y, building: null, adjacentHexes: [], adjacentEdges: [] });
    }
    return vertexByKey.get(key);
  };
  const getEdge = (a, b) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo}-${hi}`;
    if (!edgeByKey.has(key)) {
      const id = edges.length;
      edgeByKey.set(key, id);
      edges.push({ id, a: lo, b: hi, owner: null });
      vertices[lo].adjacentEdges.push(id);
      vertices[hi].adjacentEdges.push(id);
    }
    return edgeByKey.get(key);
  };

  axial.forEach((h, i) => {
    const cx = Math.sqrt(3) * (h.q + h.r / 2);
    const cy = 1.5 * h.r;
    const cornerIds = [];
    for (let c = 0; c < 6; c++) {
      const angle = Math.PI / 180 * (60 * c - 30);
      cornerIds.push(getVertex(cx + Math.cos(angle), cy + Math.sin(angle)));
    }
    for (let c = 0; c < 6; c++) getEdge(cornerIds[c], cornerIds[(c + 1) % 6]);
    const t = terrain[i];
    const n = t === 'desert' ? null : nums[numberIdx++];
    const hex = {
      id: i,
      q: h.q,
      r: h.r,
      x: cx,
      y: cy,
      terrain: t,
      number: n,
      robber: t === 'desert',
      vertices: cornerIds,
    };
    hexes.push(hex);
    cornerIds.forEach((v) => vertices[v].adjacentHexes.push(i));
  });

  return { hexes, vertices, edges };
}

function loadConfig() {
  return {
    settings: {
      victoryPoints: 10,
      playerColors: PLAYER_COLORS,
      bankTradeRatio: 4,
    },
  };
}
function getConfigCopy() { return clone(loadConfig()); }

function getGameMetadata() {
  return {
    name: 'Hex Settlers',
    description: 'Trade resources, build roads and settlements, and reach 10 victory points.',
    minPlayers: 3,
    maxPlayers: 4,
    icon: '⬡',
    estimatedDurationMinutes: 75,
    complexity: 'heavy',
    tags: ['strategy', 'dice', 'trading', 'spatial', 'classic'],
  };
}

function createInitialPlayer(user, existingPlayers = []) {
  const idx = existingPlayers.length;
  return {
    userId: user.id,
    username: user.username,
    active: true,
    connected: true,
    color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
    resources: emptyResources(),
    roadsRemaining: 15,
    settlementsRemaining: 5,
    citiesRemaining: 4,
    playedKnights: 0,
    longestRoad: 0,
    victoryPoints: 0,
  };
}

function initGame(gameId, name, players, config) {
  const state = {
    id: gameId,
    name,
    gameType: 'hex-settlers',
    stateVersion: STATE_VERSION,
    status: 'playing',
    config: config || getConfigCopy(),
    players: players.map((p) => ({ ...p, resources: { ...p.resources } })),
    board: buildBoard(),
    turnState: { currentPlayerIndex: 0, phase: 'setup-settlement', setupRound: 1, rolled: false },
    pendingDiscards: {},
    winner: null,
    log: [],
  };
  log(state, `${state.players[0].username} places the first settlement.`, 'info');
  return state;
}

function getCurrentPlayer(state) {
  if (!state?.turnState || state.status !== 'playing') return null;
  const p = state.players[state.turnState.currentPlayerIndex];
  return p ? { userId: p.userId, username: p.username } : null;
}
function playerById(state, userId) { return state.players.find((p) => p.userId === userId); }
function vertexNeighbors(state, vertexId) {
  const v = state.board.vertices[vertexId];
  if (!v) return [];
  return v.adjacentEdges.map((eid) => {
    const e = state.board.edges[eid];
    return e.a === vertexId ? e.b : e.a;
  });
}
function isSettlementSpotLegal(state, vertexId) {
  const v = state.board.vertices[vertexId];
  if (!v || v.building) return false;
  return vertexNeighbors(state, vertexId).every((n) => !state.board.vertices[n].building);
}
function roadTouchesOwnerNetwork(state, edge, userId) {
  for (const vid of [edge.a, edge.b]) {
    const v = state.board.vertices[vid];
    if (v.building?.owner === userId) return true;
    if (v.building && v.building.owner !== userId) continue;
    if (v.adjacentEdges.some((eid) => state.board.edges[eid].owner === userId)) return true;
  }
  return false;
}
function canPlaceRoad(state, edgeId, userId, setupVertexId = null) {
  const e = state.board.edges[edgeId];
  if (!e || e.owner) return false;
  if (setupVertexId !== null) return e.a === setupVertexId || e.b === setupVertexId;
  return roadTouchesOwnerNetwork(state, e, userId);
}
function grantSecondSettlementResources(state, vertexId, userId) {
  const p = playerById(state, userId);
  for (const hid of state.board.vertices[vertexId].adjacentHexes) {
    const t = state.board.hexes[hid].terrain;
    if (t !== 'desert') p.resources[t]++;
  }
}
function advanceSetupAfterRoad(state) {
  const n = state.players.length;
  const t = state.turnState;
  if (t.setupRound === 1) {
    if (t.currentPlayerIndex === n - 1) {
      t.setupRound = 2;
      t.phase = 'setup-settlement';
    } else {
      t.currentPlayerIndex++;
      t.phase = 'setup-settlement';
    }
  } else if (t.currentPlayerIndex === 0) {
    t.phase = 'roll';
    t.rolled = false;
  } else {
    t.currentPlayerIndex--;
    t.phase = 'setup-settlement';
  }
  delete t.setupVertexId;
}

function placeSettlement(state, userId, vertexId, free = false) {
  const cur = getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) return { state, events: [], error: 'Not your turn' };
  const next = clone(state);
  const t = next.turnState;
  const p = playerById(next, userId);
  const isSetup = t.phase === 'setup-settlement';
  if (!isSetup && t.phase !== 'main') return { state, events: [], error: 'You cannot build a settlement now' };
  vertexId = Number(vertexId);
  if (!isSettlementSpotLegal(next, vertexId)) return { state, events: [], error: 'Invalid settlement location' };
  if (!isSetup) {
    const v = next.board.vertices[vertexId];
    const connected = v.adjacentEdges.some((eid) => next.board.edges[eid].owner === userId);
    if (!connected) return { state, events: [], error: 'Settlement must connect to one of your roads' };
    if (!free && !hasResources(p.resources, COSTS.settlement)) return { state, events: [], error: 'Not enough resources' };
    if (!free) pay(p.resources, COSTS.settlement);
  }
  if (p.settlementsRemaining <= 0) return { state, events: [], error: 'No settlement pieces remaining' };
  next.board.vertices[vertexId].building = { owner: userId, type: 'settlement' };
  p.settlementsRemaining--;
  p.victoryPoints++;
  if (isSetup) {
    if (t.setupRound === 2) grantSecondSettlementResources(next, vertexId, userId);
    t.setupVertexId = vertexId;
    t.phase = 'setup-road';
  }
  log(next, `${p.username} built a settlement.`, 'build');
  return finishIfWon(next, userId, [event('SETTLEMENT_BUILT', { userId, vertexId })]);
}

function placeRoad(state, userId, edgeId, free = false) {
  const cur = getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) return { state, events: [], error: 'Not your turn' };
  const next = clone(state);
  const t = next.turnState;
  const p = playerById(next, userId);
  const isSetup = t.phase === 'setup-road';
  if (!isSetup && t.phase !== 'main') return { state, events: [], error: 'You cannot build a road now' };
  edgeId = Number(edgeId);
  if (!canPlaceRoad(next, edgeId, userId, isSetup ? t.setupVertexId : null)) return { state, events: [], error: 'Invalid road location' };
  if (!isSetup && !free && !hasResources(p.resources, COSTS.road)) return { state, events: [], error: 'Not enough resources' };
  if (!isSetup && !free) pay(p.resources, COSTS.road);
  if (p.roadsRemaining <= 0) return { state, events: [], error: 'No road pieces remaining' };
  next.board.edges[edgeId].owner = userId;
  p.roadsRemaining--;
  if (isSetup) advanceSetupAfterRoad(next);
  updateLongestRoad(next);
  log(next, `${p.username} built a road.`, 'build');
  return finishIfWon(next, userId, [event('ROAD_BUILT', { userId, edgeId })]);
}

function buildCity(state, userId, vertexId) {
  const cur = getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) return { state, events: [], error: 'Not your turn' };
  if (state.turnState.phase !== 'main') return { state, events: [], error: 'You cannot build a city now' };
  const next = clone(state);
  const p = playerById(next, userId);
  const v = next.board.vertices[Number(vertexId)];
  if (!v || v.building?.owner !== userId || v.building.type !== 'settlement') return { state, events: [], error: 'Choose one of your settlements' };
  if (p.citiesRemaining <= 0) return { state, events: [], error: 'No city pieces remaining' };
  if (!hasResources(p.resources, COSTS.city)) return { state, events: [], error: 'Not enough resources' };
  pay(p.resources, COSTS.city);
  v.building.type = 'city';
  p.citiesRemaining--;
  p.settlementsRemaining++;
  p.victoryPoints++;
  log(next, `${p.username} upgraded a settlement to a city.`, 'build');
  return finishIfWon(next, userId, [event('CITY_BUILT', { userId, vertexId: Number(vertexId) })]);
}

function distributeResources(state, roll) {
  for (const h of state.board.hexes) {
    if (h.number !== roll || h.robber || h.terrain === 'desert') continue;
    for (const vid of h.vertices) {
      const b = state.board.vertices[vid].building;
      if (!b) continue;
      const p = playerById(state, b.owner);
      p.resources[h.terrain] += b.type === 'city' ? 2 : 1;
    }
  }
}
function rollDice(state, userId) {
  const cur = getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) return { state, events: [], error: 'Not your turn' };
  if (state.turnState.phase !== 'roll') return { state, events: [], error: 'Dice already rolled or another action is pending' };
  const next = clone(state);
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  const sum = d1 + d2;
  next.turnState.rolled = true;
  next.turnState.dice = [d1, d2];
  next.turnState.lastRoll = sum;
  if (sum === 7) {
    next.pendingDiscards = {};
    for (const p of next.players) {
      const count = totalResources(p.resources);
      if (count > 7) next.pendingDiscards[p.userId] = Math.floor(count / 2);
    }
    next.turnState.phase = Object.keys(next.pendingDiscards).length ? 'discard' : 'robber';
  } else {
    distributeResources(next, sum);
    next.turnState.phase = 'main';
  }
  log(next, `${cur.username} rolled ${d1} + ${d2} = ${sum}.`, 'dice');
  return { state: next, events: [event('DICE_ROLLED', { userId, d1, d2, sum })] };
}

function discard(state, userId, resources) {
  const need = state.pendingDiscards?.[userId];
  if (!need) return { state, events: [], error: 'You do not need to discard' };
  const bundle = parseResourceBundle(resources);
  if (!bundle) return { state, events: [], error: 'Resource counts must be non-negative integers' };
  const next = clone(state);
  const p = playerById(next, userId);
  if (totalResources(bundle) !== need || !hasResources(p.resources, bundle)) return { state, events: [], error: `Discard exactly ${need} resource cards` };
  pay(p.resources, bundle);
  delete next.pendingDiscards[userId];
  if (Object.keys(next.pendingDiscards).length === 0) next.turnState.phase = 'robber';
  return { state: next, events: [event('RESOURCES_DISCARDED', { userId, count: need })] };
}

function moveRobber(state, userId, hexId, targetUserId = null) {
  const cur = getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) return { state, events: [], error: 'Not your turn' };
  if (state.turnState.phase !== 'robber') return { state, events: [], error: 'Robber cannot be moved now' };
  const next = clone(state);
  const hid = Number(hexId);
  const target = next.board.hexes[hid];
  if (!target) return { state, events: [], error: 'Invalid hex' };
  const old = next.board.hexes.find((h) => h.robber);
  if (old?.id === hid) return { state, events: [], error: 'Move the robber to a different hex' };
  next.board.hexes.forEach((h) => { h.robber = false; });
  target.robber = true;
  let stolen = null;
  if (targetUserId && targetUserId !== userId) {
    const adjacentOwners = new Set(target.vertices.map((v) => next.board.vertices[v].building?.owner).filter(Boolean));
    const victim = playerById(next, targetUserId);
    const thief = playerById(next, userId);
    if (adjacentOwners.has(targetUserId) && victim && totalResources(victim.resources) > 0) {
      const pool = [];
      for (const k of RESOURCES) for (let i = 0; i < victim.resources[k]; i++) pool.push(k);
      stolen = pool[Math.floor(Math.random() * pool.length)];
      victim.resources[stolen]--;
      thief.resources[stolen]++;
    }
  }
  next.turnState.phase = 'main';
  log(next, `${cur.username} moved the robber.`, 'move');
  return { state: next, events: [event('ROBBER_MOVED', { userId, hexId: hid, targetUserId, stolen: !!stolen })] };
}

function bankTrade(state, userId, give, take) {
  const cur = getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) return { state, events: [], error: 'Not your turn' };
  if (state.turnState.phase !== 'main') return { state, events: [], error: 'Trading is not available now' };
  if (!RESOURCES.includes(give) || !RESOURCES.includes(take) || give === take) return { state, events: [], error: 'Invalid resources' };
  const next = clone(state);
  const p = playerById(next, userId);
  const ratio = next.config.settings.bankTradeRatio || 4;
  if (p.resources[give] < ratio) return { state, events: [], error: `Need ${ratio} ${give}` };
  p.resources[give] -= ratio;
  p.resources[take]++;
  log(next, `${p.username} traded ${ratio} ${give} for 1 ${take}.`, 'trade');
  return { state: next, events: [event('BANK_TRADE', { userId, give, take, ratio })] };
}

function playerTrade(state, userId, targetUserId, give, take) {
  const cur = getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) return { state, events: [], error: 'Only the current player can execute a trade' };
  if (state.turnState.phase !== 'main') return { state, events: [], error: 'Trading is not available now' };

  const ga = parseResourceBundle(give);
  const gb = parseResourceBundle(take);
  if (!ga || !gb) return { state, events: [], error: 'Trade resource counts must be non-negative integers' };
  if (totalResources(ga) <= 0 || totalResources(gb) <= 0) return { state, events: [], error: 'Both sides of a trade must offer resources' };

  const next = clone(state);
  const a = playerById(next, userId);
  const b = playerById(next, targetUserId);
  if (!b || b.userId === a.userId) return { state, events: [], error: 'Invalid trade partner' };
  if (!hasResources(a.resources, ga) || !hasResources(b.resources, gb)) return { state, events: [], error: 'Trade resources are not available' };

  pay(a.resources, ga);
  pay(b.resources, gb);
  addResources(a.resources, gb);
  addResources(b.resources, ga);
  log(next, `${a.username} traded resources with ${b.username}.`, 'trade');
  return { state: next, events: [event('PLAYER_TRADE', { userId, targetUserId })] };
}

function advanceToNextTurn(state, skippedUserId = null) {
  const next = clone(state);
  const current = next.players[next.turnState.currentPlayerIndex];
  next.turnState.currentPlayerIndex = (next.turnState.currentPlayerIndex + 1) % next.players.length;
  next.turnState.phase = 'roll';
  next.turnState.rolled = false;
  delete next.turnState.dice;
  delete next.turnState.lastRoll;
  if (skippedUserId) {
    log(next, `${current.username}'s disconnected turn was skipped.`, 'info');
    return { state: next, events: [event('TURN_SKIPPED', { userId: skippedUserId, username: current.username })] };
  }
  log(next, `${current.username} ended the turn.`, 'info');
  return { state: next, events: [event('TURN_ENDED', { userId: current.userId })] };
}

function endTurn(state, userId) {
  const cur = getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) return { state, events: [], error: 'Not your turn' };
  if (state.turnState.phase !== 'main') return { state, events: [], error: 'Finish required actions first' };
  return advanceToNextTurn(state);
}

function roadLengthFrom(state, userId, vertexId, usedEdges) {
  const vertex = state.board.vertices[vertexId];
  if (vertex.building && vertex.building.owner !== userId && usedEdges.size > 0) return 0;
  let best = 0;
  for (const eid of vertex.adjacentEdges) {
    const e = state.board.edges[eid];
    if (e.owner !== userId || usedEdges.has(eid)) continue;
    const nextUsed = new Set(usedEdges);
    nextUsed.add(eid);
    const other = e.a === vertexId ? e.b : e.a;
    best = Math.max(best, 1 + roadLengthFrom(state, userId, other, nextUsed));
  }
  return best;
}
function computeLongestRoad(state, userId) {
  let best = 0;
  const starts = new Set();
  state.board.edges.filter((e) => e.owner === userId).forEach((e) => { starts.add(e.a); starts.add(e.b); });
  starts.forEach((v) => { best = Math.max(best, roadLengthFrom(state, userId, v, new Set())); });
  return best;
}
function updateLongestRoad(state) {
  for (const p of state.players) p.longestRoad = computeLongestRoad(state, p.userId);
  const max = Math.max(0, ...state.players.map((p) => p.longestRoad));
  const eligible = state.players.filter((p) => p.longestRoad === max && max >= 5);
  const previous = state.players.find((p) => p.hasLongestRoad);
  state.players.forEach((p) => { p.hasLongestRoad = false; });
  let holder = null;
  if (eligible.length === 1) holder = eligible[0];
  else if (previous && eligible.some((p) => p.userId === previous.userId)) holder = playerById(state, previous.userId);
  if (holder) holder.hasLongestRoad = true;
  for (const p of state.players) {
    const buildings = state.board.vertices
      .filter((v) => v.building?.owner === p.userId)
      .reduce((n, v) => n + (v.building.type === 'city' ? 2 : 1), 0);
    p.victoryPoints = buildings + (p.hasLongestRoad ? 2 : 0) + (p.hasLargestArmy ? 2 : 0) + (p.hiddenVictoryPoints || 0);
  }
}
function finishIfWon(state, userId, events) {
  updateLongestRoad(state);
  const p = playerById(state, userId);
  if (p.victoryPoints >= state.config.settings.victoryPoints) {
    state.status = 'finished';
    state.winner = userId;
    log(state, `${p.username} wins with ${p.victoryPoints} points!`, 'game');
    events.push(event('GAME_OVER', { winner: p.username, userId }));
  }
  return { state, events };
}

function getValidActions(state, userId) {
  if (state.status !== 'playing') return [];
  const phase = state.turnState.phase;
  const cur = getCurrentPlayer(state);
  if (phase === 'discard') return state.pendingDiscards?.[userId] ? ['discard'] : [];
  if (!cur || cur.userId !== userId) return [];
  if (phase === 'setup-settlement') return ['placeSettlement'];
  if (phase === 'setup-road') return ['placeRoad'];
  if (phase === 'roll') return ['rollDice'];
  if (phase === 'robber') return ['moveRobber'];
  if (phase === 'main') return ['placeRoad', 'placeSettlement', 'buildCity', 'bankTrade', 'playerTrade', 'endTurn'];
  return [];
}
function getActionDescriptors(state, userId) {
  const labels = {
    placeRoad: '建造道路',
    placeSettlement: '建造定居点',
    buildCity: '升级城市',
    rollDice: '掷骰子',
    discard: '弃牌',
    moveRobber: '移动强盗',
    bankTrade: '银行交易',
    playerTrade: '玩家交易',
    endTurn: '结束回合',
  };
  return getValidActions(state, userId).map((action) => ({ action, label: labels[action] || action, enabled: true }));
}

// Required-choice phases cannot be resolved safely by the disconnect timer.
// The pre-roll phase deliberately remains unblocked: skipTurn handles it by
// forfeiting the disconnected player's whole turn without rolling.
function isTurnTimerBlocked(state) {
  return ['discard', 'robber', 'setup-settlement', 'setup-road'].includes(state?.turnState?.phase);
}

function skipTurn(state, userId) {
  const cur = getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) return { state, events: [], error: 'Not your turn' };
  const phase = state.turnState.phase;
  if (phase === 'roll' || phase === 'main') return advanceToNextTurn(state, userId);
  return { state, events: [], error: 'Turn cannot be skipped during a required choice' };
}

function getStateForPlayer(state, userId) {
  const view = clone(state);
  view.players = view.players.map((p) => {
    if (p.userId === userId) return p;
    const resourceCount = totalResources(p.resources);
    const { resources, ...rest } = p;
    return { ...rest, resources: null, resourceCount };
  });
  return view;
}

function applyAction(state, userId, action, payload = {}) {
  switch (action) {
    case 'placeSettlement': return placeSettlement(state, userId, payload.vertexId);
    case 'placeRoad': return placeRoad(state, userId, payload.edgeId);
    case 'buildCity': return buildCity(state, userId, payload.vertexId);
    case 'rollDice': return rollDice(state, userId);
    case 'discard': return discard(state, userId, payload.resources);
    case 'moveRobber': return moveRobber(state, userId, payload.hexId, payload.targetUserId || null);
    case 'bankTrade': return bankTrade(state, userId, payload.give, payload.take);
    case 'playerTrade': return playerTrade(state, userId, payload.targetUserId, payload.give, payload.take);
    case 'endTurn': return endTurn(state, userId);
    case 'skipTurn': return skipTurn(state, userId);
    default: return { state, events: [], error: `Unknown action: ${action}` };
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
  getActionDescriptors,
  getGameMetadata,
  loadConfig,
  getConfigCopy,
  getStateForPlayer,
  migrate,
};

validateImplementation(module.exports);
