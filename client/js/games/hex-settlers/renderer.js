/**
 * Hex Settlers renderer.
 * Pure browser SVG; no proprietary board-game artwork is used.
 */

const HexSettlersRenderer = (() => {
  const RESOURCE_NAMES = { wood: '木材', brick: '砖', sheep: '羊毛', wheat: '粮食', ore: '矿石' };
  const TERRAIN = {
    forest: { label: '森林', fill: '#4f7c45' },
    hills: { label: '丘陵', fill: '#b75f42' },
    pasture: { label: '牧场', fill: '#8fcf72' },
    fields: { label: '麦田', fill: '#d7bd57' },
    mountains: { label: '山地', fill: '#7d8088' },
    desert: { label: '沙漠', fill: '#d8bd84' },
  };

  let _myUserId = null;
  let _emit = null;
  let _isSpectator = false;
  let _mode = null;
  let _state = null;

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  }

  function myPlayer(state) {
    return state.players.find((p) => p.userId === _myUserId);
  }

  function currentPlayer(state) {
    return state.players[state.turnState?.currentPlayerIndex];
  }

  function isMyTurn(state) {
    return currentPlayer(state)?.userId === _myUserId;
  }

  function adjacentCornerIds(state, cornerId) {
    const corner = state.board.corners[cornerId];
    return corner.edges.map((edgeId) => {
      const e = state.board.edges[edgeId];
      return e.a === cornerId ? e.b : e.a;
    });
  }

  function ownRoadAtCorner(state, cornerId) {
    return state.board.corners[cornerId].edges.some((edgeId) => state.board.edges[edgeId].road?.userId === _myUserId);
  }

  function settlementLegal(state, cornerId) {
    const c = state.board.corners[cornerId];
    if (c.building) return false;
    if (adjacentCornerIds(state, cornerId).some((id) => state.board.corners[id].building)) return false;
    return state.turnState.phase === 'setup-settlement' || ownRoadAtCorner(state, cornerId);
  }

  function roadEndpointConnects(state, cornerId) {
    const c = state.board.corners[cornerId];
    if (c.building) return c.building.userId === _myUserId;
    return ownRoadAtCorner(state, cornerId);
  }

  function roadLegal(state, edge) {
    if (edge.road) return false;
    if (state.turnState.phase === 'setup-road') {
      const cornerId = state.turnState.pendingSettlementCorner;
      return edge.a === cornerId || edge.b === cornerId;
    }
    return roadEndpointConnects(state, edge.a) || roadEndpointConnects(state, edge.b);
  }

  function resourceSummary(resources) {
    if (!resources) return '资源 ?';
    return Object.keys(RESOURCE_NAMES).map((r) => `${RESOURCE_NAMES[r]} ${resources[r] || 0}`).join(' · ');
  }

  function phaseText(state) {
    const phase = state.turnState?.phase;
    const cur = currentPlayer(state);
    const mine = cur?.userId === _myUserId;
    if (state.status === 'finished') return '游戏结束';
    if (phase === 'setup-settlement') return mine ? '请选择一个交点放置聚落' : `等待 ${cur?.username} 放置聚落`;
    if (phase === 'setup-road') return mine ? '请选择与新聚落相连的一条边修路' : `等待 ${cur?.username} 修建道路`;
    if (phase === 'roll') return mine ? '你的回合：掷骰子' : `等待 ${cur?.username} 掷骰子`;
    if (phase === 'discard') {
      const n = state.turnState.pendingDiscards?.[_myUserId] || 0;
      return n ? `掷出 7：你必须弃掉 ${n} 张资源牌` : '等待需要弃牌的玩家处理完毕';
    }
    if (phase === 'robber') return mine ? '移动强盗到另一块地形' : `等待 ${cur?.username} 移动强盗`;
    if (phase === 'free-road') return mine ? `道路建设：还可免费修 ${state.turnState.freeRoads} 条路` : '等待道路建设完成';
    if (phase === 'action') return mine ? '你的行动阶段：交易、建造或结束回合' : `等待 ${cur?.username} 完成行动`;
    return '';
  }

  function setMode(mode) {
    _mode = mode;
    renderBoard(_state);
  }

  function addActionButton(container, label, action, handler, enabled = true) {
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary btn-full mb-2';
    btn.textContent = label;
    btn.disabled = !enabled || _isSpectator;
    btn.addEventListener('click', handler || (() => _emit?.(action, {})));
    container.appendChild(btn);
  }

  function promptResource(message) {
    const code = window.prompt(`${message}\n1 木材 · 2 砖 · 3 羊毛 · 4 粮食 · 5 矿石`);
    return ({ 1: 'wood', 2: 'brick', 3: 'sheep', 4: 'wheat', 5: 'ore' })[code] || null;
  }

  function promptBundle(title, exactTotal = null) {
    const bundle = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
    for (const r of Object.keys(RESOURCE_NAMES)) {
      const raw = window.prompt(`${title}\n${RESOURCE_NAMES[r]}数量：`, '0');
      if (raw === null) return null;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0) return null;
      bundle[r] = n;
    }
    const total = Object.values(bundle).reduce((a, b) => a + b, 0);
    if (exactTotal !== null && total !== exactTotal) {
      window.alert(`总数必须正好是 ${exactTotal} 张。`);
      return null;
    }
    return bundle;
  }

  function doBankTrade() {
    const give = promptResource('你要交给银行/港口哪种资源？');
    if (!give) return;
    const receive = promptResource('你想得到哪种资源？');
    if (!receive) return;
    _emit?.('bankTrade', { give, receive });
  }

  function doOfferTrade(state) {
    const others = state.players.filter((p) => p.userId !== _myUserId);
    const menu = others.map((p, i) => `${i + 1}. ${p.username}`).join('\n');
    const idx = Number(window.prompt(`选择交易对象：\n${menu}`)) - 1;
    const target = others[idx];
    if (!target) return;
    const offer = promptBundle('你愿意给出的资源');
    if (!offer) return;
    const request = promptBundle('你要求对方给出的资源');
    if (!request) return;
    _emit?.('offerTrade', { toUserId: target.userId, offer, request });
  }

  function doDiscard(state) {
    const count = state.turnState.pendingDiscards?.[_myUserId] || 0;
    const resources = promptBundle(`你必须弃掉 ${count} 张资源牌`, count);
    if (resources) _emit?.('discard', { resources });
  }

  function doYearOfPlenty() {
    const a = promptResource('丰收之年：选择第一张资源');
    if (!a) return;
    const b = promptResource('丰收之年：选择第二张资源');
    if (!b) return;
    _emit?.('playYearOfPlenty', { resources: [a, b] });
  }

  function doMonopoly() {
    const resource = promptResource('垄断：选择要从所有玩家手中收取的资源');
    if (resource) _emit?.('playMonopoly', { resource });
  }

  function showTradeIncoming(state, buttons) {
    if (!state.trade || state.trade.toUserId !== _myUserId || state.trade.hidden) return;
    const from = state.players.find((p) => p.userId === state.trade.fromUserId);
    const box = document.createElement('div');
    box.className = 'hex-trade-box';
    box.innerHTML = `<strong>${from?.username || '玩家'} 的交易报价</strong><br>给你：${resourceSummary(state.trade.offer)}<br>希望得到：${resourceSummary(state.trade.request)}`;
    buttons.appendChild(box);
    addActionButton(buttons, '接受交易', 'acceptTrade', () => _emit?.('acceptTrade', {}));
    addActionButton(buttons, '拒绝交易', 'rejectTrade', () => _emit?.('rejectTrade', {}));
  }

  function renderActions(state) {
    const title = document.getElementById('action-title');
    const buttons = document.getElementById('action-buttons');
    if (title) title.textContent = phaseText(state);
    if (!buttons) return;
    buttons.innerHTML = '';
    showTradeIncoming(state, buttons);
    if (_isSpectator || state.status !== 'playing') return;

    const phase = state.turnState.phase;
    const mine = isMyTurn(state);
    if (phase === 'discard' && state.turnState.pendingDiscards?.[_myUserId]) {
      addActionButton(buttons, `弃掉 ${state.turnState.pendingDiscards[_myUserId]} 张资源`, 'discard', () => doDiscard(state));
      return;
    }
    if (!mine) return;

    if (phase === 'setup-settlement') {
      _mode = 'settlement';
      return;
    }
    if (phase === 'setup-road') {
      _mode = 'road';
      return;
    }
    if (phase === 'free-road') {
      _mode = 'road';
      addActionButton(buttons, '结束道路建设', 'finishRoadBuilding', () => { _mode = null; _emit?.('finishRoadBuilding', {}); });
      return;
    }
    if (phase === 'robber') {
      _mode = 'robber';
      return;
    }
    if (phase === 'roll') {
      addActionButton(buttons, '🎲 掷骰子', 'rollDice', () => _emit?.('rollDice', {}));
      const me = myPlayer(state);
      if (me?.developmentCards?.some((c) => c.type === 'knight' && c.purchasedTurn < state.turnState.turnNumber)) {
        addActionButton(buttons, '🛡 打出骑士牌', 'playKnight', () => _emit?.('playKnight', {}));
      }
      return;
    }
    if (phase !== 'action') return;

    addActionButton(buttons, '🛣 建道路', 'placeRoad', () => setMode(_mode === 'road' ? null : 'road'));
    addActionButton(buttons, '🏠 建聚落', 'placeSettlement', () => setMode(_mode === 'settlement' ? null : 'settlement'));
    addActionButton(buttons, '🏰 升级城市', 'buildCity', () => setMode(_mode === 'city' ? null : 'city'));
    addActionButton(buttons, '🃏 购买发展牌', 'buyDevelopmentCard', () => _emit?.('buyDevelopmentCard', {}));
    addActionButton(buttons, '⚓ 银行 / 港口交易', 'bankTrade', doBankTrade);
    if (!state.trade) addActionButton(buttons, '🤝 与玩家交易', 'offerTrade', () => doOfferTrade(state));

    const me = myPlayer(state);
    const playable = (type) => me?.developmentCards?.some((c) => c.type === type && c.purchasedTurn < state.turnState.turnNumber);
    if (playable('knight')) addActionButton(buttons, '🛡 骑士', 'playKnight', () => _emit?.('playKnight', {}));
    if (playable('roadBuilding')) addActionButton(buttons, '🛣 道路建设', 'playRoadBuilding', () => _emit?.('playRoadBuilding', {}));
    if (playable('yearOfPlenty')) addActionButton(buttons, '🌾 丰收之年', 'playYearOfPlenty', doYearOfPlenty);
    if (playable('monopoly')) addActionButton(buttons, '👑 垄断', 'playMonopoly', doMonopoly);
    addActionButton(buttons, '结束回合 →', 'endTurn', () => { _mode = null; _emit?.('endTurn', {}); });
  }

  function renderStatus(state) {
    const panel = document.getElementById('hex-settlers-status');
    if (!panel) return;
    const me = myPlayer(state);
    const playerRows = state.players.map((p) => {
      const resourceText = p.userId === _myUserId ? resourceSummary(p.resources) : `资源牌 ${p.resourceCount ?? '?'} 张`;
      const devCount = p.userId === _myUserId ? (p.developmentCards?.length || 0) : (p.developmentCardCount ?? '?');
      const badges = [
        state.longestRoad?.holderUserId === p.userId ? '🛣 最长道路' : '',
        state.largestArmy?.holderUserId === p.userId ? '🛡 最大骑士军' : '',
      ].filter(Boolean).join(' · ');
      return `<div class="hex-player-row" style="border-left-color:${p.colorHex}"><strong>${p.username}</strong> · ${p.victoryPoints ?? 0} 分<br><span>${resourceText}</span><br><span>发展牌 ${devCount} 张 · 骑士 ${p.playedKnights || 0}</span>${badges ? `<br><span>${badges}</span>` : ''}</div>`;
    }).join('');
    panel.innerHTML = `${me?.resources ? `<div class="hex-my-resources"><strong>我的资源</strong><br>${resourceSummary(me.resources)}</div>` : ''}${playerRows}`;
  }

  function tilePoints(tile) {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = ((-30 + i * 60) * Math.PI) / 180;
      pts.push(`${tile.x + Math.cos(a) * 0.98},${tile.y + Math.sin(a) * 0.98}`);
    }
    return pts.join(' ');
  }

  function victimsForTile(state, tile) {
    const ids = new Set();
    for (const cornerId of tile.corners) {
      const b = state.board.corners[cornerId].building;
      if (!b || b.userId === _myUserId) continue;
      const p = state.players.find((x) => x.userId === b.userId);
      if ((p?.resourceCount ?? 1) > 0) ids.add(b.userId);
    }
    return [...ids];
  }

  function chooseRobberVictim(state, tile) {
    const ids = victimsForTile(state, tile);
    if (!ids.length) return null;
    if (ids.length === 1) return ids[0];
    const players = ids.map((id) => state.players.find((p) => p.userId === id));
    const menu = players.map((p, i) => `${i + 1}. ${p?.username}`).join('\n');
    const idx = Number(window.prompt(`选择随机偷取一张资源牌的对象：\n${menu}`)) - 1;
    return players[idx]?.userId || undefined;
  }

  function renderBoard(state) {
    const host = document.getElementById('hex-settlers-board');
    if (!host || !state?.board?.tiles) return;
    host.innerHTML = '';
    const svg = svgEl('svg', { viewBox: '-5.2 -4.7 10.4 9.4', class: 'hex-board-svg', role: 'img', 'aria-label': '拓荒岛棋盘' });

    for (const tile of state.board.tiles) {
      const terrain = TERRAIN[tile.terrain] || TERRAIN.desert;
      const g = svgEl('g', { class: `hex-tile ${_mode === 'robber' && !tile.robber ? 'selectable' : ''}` });
      const poly = svgEl('polygon', { points: tilePoints(tile), fill: terrain.fill, stroke: '#453b2d', 'stroke-width': 0.08 });
      g.appendChild(poly);
      const label = svgEl('text', { x: tile.x, y: tile.y - 0.22, 'text-anchor': 'middle', class: 'hex-terrain-label' });
      label.textContent = terrain.label;
      g.appendChild(label);
      if (tile.number !== null) {
        const circle = svgEl('circle', { cx: tile.x, cy: tile.y + 0.18, r: 0.29, fill: '#f7edd3', stroke: '#4f4335', 'stroke-width': 0.04 });
        g.appendChild(circle);
        const num = svgEl('text', { x: tile.x, y: tile.y + 0.27, 'text-anchor': 'middle', class: `hex-number ${(tile.number === 6 || tile.number === 8) ? 'hot' : ''}` });
        num.textContent = String(tile.number);
        g.appendChild(num);
      }
      if (tile.robber) {
        const robber = svgEl('text', { x: tile.x + 0.42, y: tile.y - 0.35, 'text-anchor': 'middle', class: 'hex-robber' });
        robber.textContent = '♟';
        g.appendChild(robber);
      }
      if (_mode === 'robber' && isMyTurn(state) && state.turnState.phase === 'robber' && !tile.robber && !_isSpectator) {
        g.style.cursor = 'pointer';
        g.addEventListener('click', () => {
          const victimUserId = chooseRobberVictim(state, tile);
          if (victimUserId === undefined) return;
          _emit?.('moveRobber', { tileId: tile.id, victimUserId });
          _mode = null;
        });
      }
      svg.appendChild(g);
    }

    for (const port of state.board.ports || []) {
      const edge = state.board.edges[port.edgeId];
      const a = state.board.corners[edge.a];
      const b = state.board.corners[edge.b];
      const x = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2;
      const t = svgEl('text', { x, y, 'text-anchor': 'middle', class: 'hex-port' });
      t.textContent = port.resource ? `2:${RESOURCE_NAMES[port.resource][0]}` : '3:1';
      svg.appendChild(t);
    }

    for (const edge of state.board.edges) {
      const a = state.board.corners[edge.a];
      const b = state.board.corners[edge.b];
      if (edge.road) {
        const owner = state.players.find((p) => p.userId === edge.road.userId);
        svg.appendChild(svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: owner?.colorHex || '#222', 'stroke-width': 0.16, 'stroke-linecap': 'round', class: 'hex-road' }));
      }
      const legal = _mode === 'road' && isMyTurn(state) && ['setup-road', 'action', 'free-road'].includes(state.turnState.phase) && roadLegal(state, edge);
      if (legal && !_isSpectator) {
        const hit = svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#fff', 'stroke-opacity': 0.01, 'stroke-width': 0.38, class: 'hex-edge-hit' });
        hit.addEventListener('click', () => { _emit?.('placeRoad', { edgeId: edge.id }); _mode = null; });
        svg.appendChild(hit);
      }
    }

    for (const corner of state.board.corners) {
      const b = corner.building;
      if (b) {
        const owner = state.players.find((p) => p.userId === b.userId);
        const mark = svgEl(b.type === 'city' ? 'rect' : 'circle', b.type === 'city'
          ? { x: corner.x - 0.18, y: corner.y - 0.18, width: 0.36, height: 0.36, rx: 0.05, fill: owner?.colorHex || '#fff', stroke: '#29231d', 'stroke-width': 0.05 }
          : { cx: corner.x, cy: corner.y, r: 0.16, fill: owner?.colorHex || '#fff', stroke: '#29231d', 'stroke-width': 0.05 });
        svg.appendChild(mark);
      }
      const settlementMode = _mode === 'settlement' && ['setup-settlement', 'action'].includes(state.turnState.phase);
      const cityMode = _mode === 'city' && state.turnState.phase === 'action';
      const legal = isMyTurn(state) && ((settlementMode && settlementLegal(state, corner.id)) || (cityMode && b?.userId === _myUserId && b.type === 'settlement'));
      if (legal && !_isSpectator) {
        const hit = svgEl('circle', { cx: corner.x, cy: corner.y, r: 0.25, fill: '#fff', 'fill-opacity': 0.2, stroke: '#fff', 'stroke-width': 0.05, class: 'hex-corner-hit' });
        hit.addEventListener('click', () => {
          _emit?.(cityMode ? 'buildCity' : 'placeSettlement', { cornerId: corner.id });
          _mode = null;
        });
        svg.appendChild(hit);
      }
    }

    host.appendChild(svg);
  }

  function ensureStyle() {
    if (document.getElementById('hex-settlers-style')) return;
    const style = document.createElement('style');
    style.id = 'hex-settlers-style';
    style.textContent = `
      .hex-settlers-wrapper{width:100%;height:100%;display:flex;flex-direction:column;gap:10px;min-height:520px}
      .hex-settlers-board{flex:1;min-height:430px;background:linear-gradient(#6fa6be,#9cc8d3);border-radius:12px;overflow:hidden;padding:8px}
      .hex-board-svg{width:100%;height:100%;display:block}
      .hex-terrain-label{font-size:.22px;font-weight:700;fill:#27241e;pointer-events:none}.hex-number{font-size:.28px;font-weight:800;fill:#29231d;pointer-events:none}.hex-number.hot{fill:#b32020}.hex-robber{font-size:.45px;fill:#171717;pointer-events:none}.hex-port{font-size:.18px;font-weight:800;fill:#17252c;paint-order:stroke;stroke:#f6f0df;stroke-width:.08px}.hex-edge-hit,.hex-corner-hit,.hex-tile.selectable{cursor:pointer}.hex-edge-hit:hover{stroke:#f7e56d;stroke-opacity:.85}.hex-corner-hit:hover{fill:#f7e56d;fill-opacity:.8}.hex-road{pointer-events:none}
      .hex-settlers-status{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:7px;font-size:12px}.hex-player-row,.hex-my-resources{background:rgba(20,24,31,.88);color:#eee;padding:8px 10px;border-radius:8px;border-left:5px solid #777;line-height:1.45}.hex-my-resources{grid-column:1/-1;border-left-color:#e0bb4f}.hex-trade-box{padding:8px;margin-bottom:8px;border:1px solid #777;border-radius:6px;font-size:12px;line-height:1.4}
    `;
    document.head.appendChild(style);
  }

  function init(container, state, myUserId, emitAction, options = {}) {
    _myUserId = myUserId;
    _emit = emitAction;
    _isSpectator = !!options.isSpectator;
    _state = state;
    ensureStyle();
    const wrapper = document.createElement('div');
    wrapper.id = 'hex-settlers-wrapper';
    wrapper.className = 'hex-settlers-wrapper';
    wrapper.innerHTML = '<div id="hex-settlers-board" class="hex-settlers-board"></div><div id="hex-settlers-status" class="hex-settlers-status"></div>';
    container.appendChild(wrapper);
    update(state);
  }

  function update(state) {
    _state = state;
    if (!state?.board) return;
    const phase = state.turnState?.phase;
    if (phase === 'setup-settlement' && isMyTurn(state)) _mode = 'settlement';
    else if ((phase === 'setup-road' || phase === 'free-road') && isMyTurn(state)) _mode = 'road';
    else if (phase === 'robber' && isMyTurn(state)) _mode = 'robber';
    else if (!['action'].includes(phase)) _mode = null;
    renderBoard(state);
    renderStatus(state);
    renderActions(state);
    const auction = document.getElementById('auction-panel');
    if (auction) auction.style.display = 'none';
  }

  function onEvent(event) {
    if (event.type === 'ACTION_REJECTED') UIManager.appendLog(`⚠ ${event.data.message}`, 'info');
    if (event.type === 'DICE_ROLLED') UIManager.appendLog(`🎲 ${event.data.d1} + ${event.data.d2} = ${event.data.total}`, 'move');
    if (event.type === 'GAME_OVER') SoundManager.playGameOver();
  }

  function destroy() {
    document.getElementById('hex-settlers-wrapper')?.remove();
    _myUserId = null;
    _emit = null;
    _isSpectator = false;
    _mode = null;
    _state = null;
  }

  return { init, update, onEvent, destroy };
})();

window.GameRendererRegistry.register('hex-settlers', HexSettlersRenderer);
