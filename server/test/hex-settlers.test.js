'use strict';

const logic = require('../games/hex-settlers/game-logic');

function makeGame(count = 4) {
  const config = logic.getConfigCopy();
  const players = [];
  for (let i = 0; i < count; i++) {
    players.push(
      logic.createInitialPlayer({ id: `u${i}`, username: `P${i}` }, players, config),
    );
  }
  return logic.initGame('g1', 'Hex test', players, config);
}

function apply(state, userId, action, payload = {}) {
  const result = logic.applyAction(state, userId, action, payload);
  if (result.error) throw new Error(result.error);
  return result.state;
}

function completeSetup(state) {
  let s = state;
  while (String(s.turnState.phase).startsWith('setup-')) {
    const userId = logic.getCurrentPlayer(s).userId;
    if (s.turnState.phase === 'setup-settlement') {
      const corner = s.board.corners.find((c) =>
        logic._test.canPlaceSettlement(s, userId, c.id, true),
      );
      s = apply(s, userId, 'placeSettlement', { cornerId: corner.id });
    } else {
      const cornerId = s.turnState.pendingSettlementCorner;
      const edge = s.board.edges.find((e) =>
        logic._test.canPlaceRoad(s, userId, e.id, cornerId),
      );
      s = apply(s, userId, 'placeRoad', { edgeId: edge.id });
    }
  }
  return s;
}

describe('Hex Settlers', () => {
  test('generates the standard base-board graph', () => {
    const state = makeGame();
    expect(state.board.tiles).toHaveLength(19);
    expect(state.board.corners).toHaveLength(54);
    expect(state.board.edges).toHaveLength(72);
    expect(state.board.ports).toHaveLength(9);
    expect(state.board.tiles.filter((t) => t.robber)).toHaveLength(1);
    expect(state.board.tiles.filter((t) => t.number !== null)).toHaveLength(18);
  });

  test('uses snake-order setup and reaches the first roll', () => {
    const state = completeSetup(makeGame());
    expect(state.turnState.phase).toBe('roll');
    expect(state.turnState.currentPlayerIndex).toBe(0);
    expect(state.board.corners.filter((c) => c.building)).toHaveLength(8);
    expect(state.board.edges.filter((e) => e.road)).toHaveLength(8);
    for (const p of state.players) {
      expect(state.board.corners.filter((c) => c.building?.userId === p.userId)).toHaveLength(2);
      expect(state.board.edges.filter((e) => e.road?.userId === p.userId)).toHaveLength(2);
    }
  });

  test('enforces settlement distance rule', () => {
    let state = makeGame(3);
    const userId = logic.getCurrentPlayer(state).userId;
    const first = state.board.corners[0];
    state = apply(state, userId, 'placeSettlement', { cornerId: first.id });
    const neighborId = state.board.corners[first.id].edges
      .map((edgeId) => state.board.edges[edgeId])
      .map((e) => (e.a === first.id ? e.b : e.a))[0];
    expect(logic._test.canPlaceSettlement(state, 'u1', neighborId, true)).toBe(false);
  });

  test('hides opponents resource types and development cards', () => {
    const state = completeSetup(makeGame(3));
    state.players[1].resources.ore += 4;
    state.players[1].developmentCards.push({
      id: 'secret',
      type: 'victoryPoint',
      purchasedTurn: 0,
    });
    const view = logic.getStateForPlayer(state, 'u0');
    expect(view.players[1].resources).toBeUndefined();
    expect(view.players[1].resourceCount).toBe(
      Object.values(state.players[1].resources).reduce((a, b) => a + b, 0),
    );
    expect(view.players[1].developmentCards).toBeUndefined();
    expect(view.players[1].developmentCardCount).toBe(1);
    expect(view.developmentDeck).toEqual({ count: 25 });
  });

  test('longest-road traversal counts a five-edge path', () => {
    const state = makeGame(3);
    let cornerId = 0;
    const used = new Set();
    for (let i = 0; i < 5; i++) {
      const edgeId = state.board.corners[cornerId].edges.find((id) => !used.has(id));
      used.add(edgeId);
      state.board.edges[edgeId].road = { userId: 'u0' };
      const edge = state.board.edges[edgeId];
      cornerId = edge.a === cornerId ? edge.b : edge.a;
    }
    expect(logic._test.longestRoadLength(state, 'u0')).toBe(5);
  });

  test('waiting-room state filtering is safe', () => {
    const state = makeGame(3);
    const waiting = {
      id: state.id,
      gameType: 'hex-settlers',
      status: 'waiting',
      players: state.players,
    };
    expect(() => logic.getStateForPlayer(waiting, 'u0')).not.toThrow();
  });
});
