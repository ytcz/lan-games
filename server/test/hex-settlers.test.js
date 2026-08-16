'use strict';

const gl = require('../games/hex-settlers/game-logic');

function makePlayers() {
  const config = gl.getConfigCopy();
  const users = [
    { id: 'p1', username: 'Alice' },
    { id: 'p2', username: 'Bob' },
    { id: 'p3', username: 'Cara' },
  ];
  const players = [];
  for (const u of users) players.push(gl.createInitialPlayer(u, players, config));
  return players;
}

function makeGame() {
  return gl.initGame('g1', 'Test', makePlayers(), gl.getConfigCopy());
}

function firstLegalSettlement(state) {
  for (const v of state.board.vertices) {
    const r = gl.applyAction(state, gl.getCurrentPlayer(state).userId, 'placeSettlement', {
      vertexId: v.id,
    });
    if (!r.error) return r;
  }
  throw new Error('No legal settlement found');
}

function firstLegalRoad(state) {
  for (const e of state.board.edges) {
    const r = gl.applyAction(state, gl.getCurrentPlayer(state).userId, 'placeRoad', {
      edgeId: e.id,
    });
    if (!r.error) return r;
  }
  throw new Error('No legal road found');
}

describe('Hex Settlers', () => {
  test('creates the standard radius-2 board topology', () => {
    const state = makeGame();
    expect(state.board.hexes).toHaveLength(19);
    expect(state.board.vertices).toHaveLength(54);
    expect(state.board.edges).toHaveLength(72);
    expect(state.board.hexes.filter((h) => h.terrain === 'desert')).toHaveLength(1);
    expect(state.board.hexes.filter((h) => h.robber)).toHaveLength(1);
  });

  test('uses snake order during initial placement', () => {
    let state = makeGame();
    const order = [];
    for (let i = 0; i < 6; i++) {
      order.push(gl.getCurrentPlayer(state).userId);
      state = firstLegalSettlement(state).state;
      state = firstLegalRoad(state).state;
    }
    expect(order).toEqual(['p1', 'p2', 'p3', 'p3', 'p2', 'p1']);
    expect(state.turnState.phase).toBe('roll');
    expect(gl.getCurrentPlayer(state).userId).toBe('p1');
  });

  test('hides opponents resource identities', () => {
    const state = makeGame();
    state.players[0].resources.brick = 2;
    state.players[1].resources.ore = 3;
    const view = gl.getStateForPlayer(state, 'p1');
    expect(view.players[0].resources.brick).toBe(2);
    expect(view.players[1].resources).toBeNull();
    expect(view.players[1].resourceCount).toBe(3);
  });

  test('only current player can place during setup', () => {
    const state = makeGame();
    const result = gl.applyAction(state, 'p2', 'placeSettlement', { vertexId: 0 });
    expect(result.error).toMatch(/turn/i);
    expect(result.state).toBe(state);
  });

  test('metadata advertises 3-4 players', () => {
    const metadata = gl.getGameMetadata();
    expect(metadata.minPlayers).toBe(3);
    expect(metadata.maxPlayers).toBe(4);
  });
});
