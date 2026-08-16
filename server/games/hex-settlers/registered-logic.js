'use strict';

/**
 * Framework adapter for Hex Settlers.
 *
 * Mandatory-choice phases must not be advanced by the generic disconnected
 * player turn timer. The base rules module keeps skipTurn conservative; this
 * adapter advertises those phases as timer-blocked to the LAN Games framework.
 */

const logic = require('./game-logic');

const MANDATORY_CHOICE_PHASES = new Set([
  'setup-settlement',
  'setup-road',
  'discard',
  'robber',
  'free-road',
]);

function isTurnTimerBlocked(state) {
  if (!state?.turnState) return false;
  return MANDATORY_CHOICE_PHASES.has(state.turnState.phase) || !!state.trade;
}

module.exports = { ...logic, isTurnTimerBlocked };
