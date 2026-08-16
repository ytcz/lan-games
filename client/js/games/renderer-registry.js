/**
 * renderer-registry.js
 *
 * Runtime registry for per-game client renderers.
 */

'use strict';

const GameRendererRegistry = (() => {
  const _renderers = new Map();
  let _active = null;

  function register(gameType, renderer) {
    validateRenderer(renderer, gameType);
    _renderers.set(gameType, renderer);
    console.log(`[renderer-registry] Registered renderer for "${gameType}"`);
  }

  function get(gameType) {
    return _renderers.get(gameType) || null;
  }

  function setActive(renderer) {
    _active = renderer;
  }

  function getActive() {
    return _active;
  }

  function clearActive() {
    _active = null;
  }

  return { register, get, setActive, getActive, clearActive };
})();

if (typeof window !== 'undefined') {
  window.GameRendererRegistry = GameRendererRegistry;

  let delegate = null;
  let latestState = null;
  let pendingEvents = [];
  let destroyed = false;

  const LazyHexSettlersRenderer = {
    init(container, state, myUserId, emitAction, options = {}) {
      latestState = state;
      destroyed = false;
      void import('/js/games/hex-settlers/renderer.js')
        .then(() => {
          if (destroyed) return;
          const loaded = GameRendererRegistry.get('hex-settlers');
          if (!loaded || loaded === LazyHexSettlersRenderer) {
            throw new Error('Hex Settlers renderer did not self-register');
          }
          delegate = loaded;
          delegate.init(container, latestState, myUserId, emitAction, options);
          if (latestState) delegate.update(latestState);
          for (const [event, eventState] of pendingEvents) delegate.onEvent(event, eventState);
          pendingEvents = [];
        })
        .catch((err) => {
          console.error('[renderer-registry] Failed to load Hex Settlers renderer', err);
          const title = document.getElementById('action-title');
          if (title) title.textContent = '拓荒岛界面加载失败，请刷新页面';
        });
    },

    update(state) {
      latestState = state;
      delegate?.update(state);
    },

    onEvent(event, state) {
      if (delegate) delegate.onEvent(event, state);
      else pendingEvents.push([event, state]);
    },

    destroy() {
      destroyed = true;
      delegate?.destroy();
      delegate = null;
      latestState = null;
      pendingEvents = [];
    },
  };

  GameRendererRegistry.register('hex-settlers', LazyHexSettlersRenderer);
}

if (typeof module !== 'undefined') {
  module.exports = { GameRendererRegistry };
}
