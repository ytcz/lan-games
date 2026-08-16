'use strict';

const gl = require('../games/hex-settlers/game-logic-guarded');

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

function makeGame(config = gl.getConfigCopy()) {
  return gl.initGame('g1', 'Test', makePlayers(), config);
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

function completeSetup(state = makeGame()) {
  for (let i = 0; i < 6; i++) {
    state = firstLegalSettlement(state).state;
    state = firstLegalRoad(state).state;
  }
  return state;
}

function giveResources(player, values) {
  player.resources = {
    brick: 0,
    lumber: 0,
    wool: 0,
    grain: 0,
    ore: 0,
    ...values,
  };
}

function makeRobberChoiceState() {
  const state = makeGame();
  state.turnState.phase = 'robber';
  const targetHex = state.board.hexes.find((h) => !h.robber);
  const victimVertex = targetHex.vertices[0];
  state.board.vertices[victimVertex].building = { owner: 'p2', type: 'settlement' };
  giveResources(state.players[0], {});
  giveResources(state.players[1], { brick: 1 });
  giveResources(state.players[2], {});
  return { state, targetHex };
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

  test('online players cannot invoke the timeout-only skipTurn action', () => {
    const state = completeSetup();
    expect(state.turnState.phase).toBe('roll');
    expect(state.players[0].connected).toBe(true);

    const result = gl.applyAction(state, 'p1', 'skipTurn', {});

    expect(result.error).toMatch(/disconnected/i);
    expect(result.state).toBe(state);
    expect(gl.getCurrentPlayer(state).userId).toBe('p1');
  });

  test('skipTurn forfeits a disconnected pre-roll turn without rolling', () => {
    const state = completeSetup();
    state.players[0].connected = false;
    expect(state.turnState.phase).toBe('roll');
    expect(gl.isTurnTimerBlocked(state)).toBe(false);
    expect(gl.getCurrentPlayer(state).userId).toBe('p1');

    const beforeResources = structuredClone(state.players.map((p) => p.resources));
    const result = gl.applyAction(state, 'p1', 'skipTurn', {});

    expect(result.error).toBeUndefined();
    expect(result.events.map((e) => e.type)).toContain('TURN_SKIPPED');
    expect(result.state.turnState.phase).toBe('roll');
    expect(gl.getCurrentPlayer(result.state).userId).toBe('p2');
    expect(result.state.players.map((p) => p.resources)).toEqual(beforeResources);
  });

  test('skipTurn advances a disconnected player from the main phase', () => {
    const state = completeSetup();
    state.players[0].connected = false;
    state.turnState.phase = 'main';
    state.turnState.rolled = true;
    state.turnState.dice = [3, 4];
    state.turnState.lastRoll = 7;

    const result = gl.applyAction(state, 'p1', 'skipTurn', {});

    expect(result.error).toBeUndefined();
    expect(result.state.turnState.phase).toBe('roll');
    expect(result.state.turnState.dice).toBeUndefined();
    expect(result.state.turnState.lastRoll).toBeUndefined();
    expect(gl.getCurrentPlayer(result.state).userId).toBe('p2');
  });

  test('required-choice phases remain blocked from automatic skipping', () => {
    const state = makeGame();
    expect(gl.isTurnTimerBlocked(state)).toBe(true);

    state.turnState.phase = 'discard';
    expect(gl.isTurnTimerBlocked(state)).toBe(true);
    state.turnState.phase = 'robber';
    expect(gl.isTurnTimerBlocked(state)).toBe(true);
  });

  test.each([
    [{ brick: -1, lumber: 2 }, { grain: 1 }],
    [{ brick: 0.5 }, { grain: 1 }],
    [{ brick: '1' }, { grain: 1 }],
    [{ brick: 1 }, { grain: -1, ore: 2 }],
    [{ brick: 1 }, { grain: 0.25 }],
  ])('playerTrade rejects non-integer or negative resource payloads', (give, take) => {
    const state = completeSetup();
    state.turnState.phase = 'main';
    giveResources(state.players[0], { brick: 5, lumber: 5 });
    giveResources(state.players[1], { grain: 5, ore: 5 });

    const result = gl.applyAction(state, 'p1', 'playerTrade', {
      targetUserId: 'p2',
      give,
      take,
    });

    expect(result.error).toMatch(/non-negative integers/i);
    expect(result.state).toBe(state);
    for (const player of result.state.players) {
      for (const amount of Object.values(player.resources)) {
        expect(Number.isInteger(amount)).toBe(true);
        expect(amount).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test('playerTrade accepts valid integer bundles without creating negative resources', () => {
    const state = completeSetup();
    state.turnState.phase = 'main';
    giveResources(state.players[0], { brick: 1 });
    giveResources(state.players[1], { grain: 1 });

    const result = gl.applyAction(state, 'p1', 'playerTrade', {
      targetUserId: 'p2',
      give: { brick: 1 },
      take: { grain: 1 },
    });

    expect(result.error).toBeUndefined();
    expect(result.state.players[0].resources.brick).toBe(0);
    expect(result.state.players[0].resources.grain).toBe(1);
    expect(result.state.players[1].resources.brick).toBe(1);
    expect(result.state.players[1].resources.grain).toBe(0);
  });

  test('discard also rejects fractional resource-card counts', () => {
    const state = completeSetup();
    state.turnState.phase = 'discard';
    state.pendingDiscards = { p1: 2 };
    giveResources(state.players[0], { brick: 2, grain: 2 });

    const result = gl.applyAction(state, 'p1', 'discard', {
      resources: { brick: 1.5, grain: 0.5 },
    });

    expect(result.error).toMatch(/non-negative integers/i);
    expect(result.state).toBe(state);
  });

  test.each([0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'bankTrade rejects an invalid runtime bankTradeRatio: %p',
    (ratio) => {
      const state = completeSetup();
      state.turnState.phase = 'main';
      state.config.settings.bankTradeRatio = ratio;
      giveResources(state.players[0], { brick: 4 });

      const result = gl.applyAction(state, 'p1', 'bankTrade', {
        give: 'brick',
        take: 'grain',
      });

      expect(result.error).toMatch(/positive integer/i);
      expect(result.state).toBe(state);
      expect(state.players[0].resources.brick).toBe(4);
      expect(state.players[0].resources.grain).toBe(0);
    },
  );

  test('initGame normalizes an invalid bankTradeRatio override to the safe default', () => {
    const config = gl.getConfigCopy();
    config.settings.bankTradeRatio = -1;
    const state = makeGame(config);
    expect(state.config.settings.bankTradeRatio).toBe(4);
  });

  test('moving the robber requires a legal victim when an adjacent player has cards', () => {
    const { state, targetHex } = makeRobberChoiceState();
    const originalRobberId = state.board.hexes.find((h) => h.robber).id;

    const noVictim = gl.applyAction(state, 'p1', 'moveRobber', {
      hexId: targetHex.id,
      targetUserId: null,
    });
    expect(noVictim.error).toMatch(/choose an adjacent player/i);
    expect(noVictim.state).toBe(state);
    expect(state.board.hexes[originalRobberId].robber).toBe(true);

    const invalidVictim = gl.applyAction(state, 'p1', 'moveRobber', {
      hexId: targetHex.id,
      targetUserId: 'p3',
    });
    expect(invalidVictim.error).toMatch(/choose an adjacent player/i);
    expect(invalidVictim.state).toBe(state);
  });

  test('moving the robber steals from the selected eligible victim', () => {
    const { state, targetHex } = makeRobberChoiceState();
    const result = gl.applyAction(state, 'p1', 'moveRobber', {
      hexId: targetHex.id,
      targetUserId: 'p2',
    });

    expect(result.error).toBeUndefined();
    expect(result.state.turnState.phase).toBe('main');
    expect(result.state.board.hexes[targetHex.id].robber).toBe(true);
    expect(result.state.players[0].resources.brick).toBe(1);
    expect(result.state.players[1].resources.brick).toBe(0);
  });

  test('moving the robber without a victim is legal when no adjacent player has cards', () => {
    const { state, targetHex } = makeRobberChoiceState();
    giveResources(state.players[1], {});

    const result = gl.applyAction(state, 'p1', 'moveRobber', {
      hexId: targetHex.id,
      targetUserId: null,
    });

    expect(result.error).toBeUndefined();
    expect(result.state.turnState.phase).toBe('main');
    expect(result.state.board.hexes[targetHex.id].robber).toBe(true);
  });
});
