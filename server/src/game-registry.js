'use strict';

/**
 * game-registry.js
 *
 * Central registry of game-logic modules. Add an entry here to make a game
 * type available in the framework.
 */

const registry = {
  monopoly: require('../games/monopoly/game-logic'),
  'connect-four': require('../games/connect-four/game-logic'),
  risk: require('../games/risk/game-logic'),
  'tic-tac-toe': require('../games/tic-tac-toe/game-logic'),
  yahtzee: require('../games/yahtzee/game-logic'),
  battleship: require('../games/battleship/game-logic'),
  life: require('../games/life/game-logic'),
  checkers: require('../games/checkers/game-logic'),
  'hex-settlers': require('../games/hex-settlers/registered-logic'),
};

function getGameLogic(gameType) {
  const logic = registry[gameType];
  if (!logic) throw new Error(`Unknown game type: "${gameType}"`);
  return logic;
}

function listGameTypes() {
  return Object.keys(registry);
}

module.exports = { getGameLogic, listGameTypes };
