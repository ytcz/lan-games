'use strict';

const { validateImplementation } = require('../../src/game-logic-interface');
const base = require('./game-logic');

const RESOURCES = ['brick', 'lumber', 'wool', 'grain', 'ore'];
const DEFAULT_BANK_TRADE_RATIO = 4;

function isPositiveInteger(value) {
  return Number.isFinite(value) && Number.isInteger(value) && value > 0;
}

function totalResources(resources) {
  return RESOURCES.reduce((sum, key) => sum + (resources?.[key] || 0), 0);
}

function sanitizeConfig(config) {
  const defaults = base.getConfigCopy();
  const next = structuredClone(config || defaults);
  next.settings = { ...defaults.settings, ...(next.settings || {}) };
  if (!isPositiveInteger(next.settings.bankTradeRatio)) {
    next.settings.bankTradeRatio = DEFAULT_BANK_TRADE_RATIO;
  }
  return next;
}

function initGame(gameId, name, players, config) {
  return base.initGame(gameId, name, players, sanitizeConfig(config));
}

function skipTurn(state, userId) {
  const cur = base.getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) {
    return { state, events: [], error: 'Not your turn' };
  }

  const player = state.players.find((p) => p.userId === userId);
  if (!player || player.connected !== false) {
    return {
      state,
      events: [],
      error: 'Turn can only be skipped for a disconnected player',
    };
  }

  return base.skipTurn(state, userId);
}

function getStealableVictimIds(state, hexId, userId) {
  const hid = Number(hexId);
  if (!Number.isInteger(hid)) return [];
  const hex = state.board?.hexes?.[hid];
  if (!hex) return [];

  const adjacentOwners = new Set(
    hex.vertices
      .map((vertexId) => state.board.vertices[vertexId]?.building?.owner)
      .filter((ownerId) => ownerId && ownerId !== userId),
  );

  return [...adjacentOwners].filter((ownerId) => {
    const player = state.players.find((p) => p.userId === ownerId);
    return player && totalResources(player.resources) > 0;
  });
}

function moveRobber(state, userId, hexId, targetUserId = null) {
  const cur = base.getCurrentPlayer(state);
  if (!cur || cur.userId !== userId) {
    return { state, events: [], error: 'Not your turn' };
  }
  if (state.turnState.phase !== 'robber') {
    return { state, events: [], error: 'Robber cannot be moved now' };
  }

  const hid = Number(hexId);
  if (!Number.isInteger(hid) || !state.board?.hexes?.[hid]) {
    return { state, events: [], error: 'Invalid hex' };
  }
  if (state.board.hexes[hid].robber) {
    return { state, events: [], error: 'Move the robber to a different hex' };
  }

  const victimIds = getStealableVictimIds(state, hid, userId);
  if (victimIds.length > 0 && !victimIds.includes(targetUserId)) {
    return {
      state,
      events: [],
      error: 'Choose an adjacent player with resources to steal from',
    };
  }
  if (victimIds.length === 0 && targetUserId !== null && targetUserId !== undefined) {
    return {
      state,
      events: [],
      error: 'No eligible player to steal from on that hex',
    };
  }

  return base.applyAction(state, userId, 'moveRobber', { hexId: hid, targetUserId });
}

function bankTrade(state, userId, give, take) {
  const ratio = state.config?.settings?.bankTradeRatio;
  if (!isPositiveInteger(ratio)) {
    return {
      state,
      events: [],
      error: 'Bank trade ratio must be a positive integer',
    };
  }
  return base.applyAction(state, userId, 'bankTrade', { give, take });
}

function applyAction(state, userId, action, payload = {}) {
  switch (action) {
    case 'skipTurn':
      return skipTurn(state, userId);
    case 'moveRobber':
      return moveRobber(state, userId, payload.hexId, payload.targetUserId ?? null);
    case 'bankTrade':
      return bankTrade(state, userId, payload.give, payload.take);
    default:
      return base.applyAction(state, userId, action, payload);
  }
}

module.exports = {
  ...base,
  initGame,
  applyAction,
  skipTurn,
};

validateImplementation(module.exports);
