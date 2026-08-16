const HexSettlersRenderer = (() => {
  let _root=null, _myUserId=null, _emit=null, _state=null, _mode=null, _isSpectator=false;
  const NS='http://www.w3.org/2000/svg';
  const TERRAIN={brick:'#b7654a',lumber:'#47794a',wool:'#8fbd68',grain:'#d4b85e',ore:'#777b82',desert:'#d8c49a'};
  function svg(name,attrs={}){const el=document.createElementNS(NS,name);for(const[k,v]of Object.entries(attrs))el.setAttribute(k,String(v));return el;}
  function me(){return _state?.players?.find(p=>p.userId===_myUserId);}
  function cur(){return _state?.players?.[_state?.turnState?.currentPlayerIndex];}
  function xy(x,y){return [350+x*74,270+y*74];}
  function polygonPoints(h){const[cx,cy]=xy(h.x,h.y),pts=[];for(let i=0;i<6;i++){const a=Math.PI/180*(60*i-30);pts.push(`${cx+72*Math.cos(a)},${cy+72*Math.sin(a)}`);}return pts.join(' ');}
  function clearActions(){const e=document.getElementById('action-buttons');if(e)e.innerHTML='';}
  function addButton(label,fn,disabled=false){const e=document.getElementById('action-buttons');if(!e)return;const b=document.createElement('button');b.className='btn btn-primary';b.textContent=label;b.disabled=disabled||_isSpectator;b.onclick=fn;e.appendChild(b);}
  function setTitle(text){const e=document.getElementById('action-title');if(e)e.textContent=text;}
  function renderBoard(){
    const host=_root.querySelector('.hs-board');host.innerHTML='';
    // The board extends slightly beyond y=0..540 with the current axial-to-pixel
    // transform. Add vertical padding so the top/bottom hexes are never clipped.
    const s=svg('svg',{viewBox:'0 -30 700 600',width:'100%',height:'auto',class:'hs-svg'});
    for(const h of _state.board.hexes){
      const g=svg('g',{'data-hex':h.id,class:'hs-hex'});const p=svg('polygon',{points:polygonPoints(h),fill:TERRAIN[h.terrain]||'#aaa',stroke:'#f4ead7','stroke-width':4});g.appendChild(p);
      const[cx,cy]=xy(h.x,h.y);if(h.number){const c=svg('circle',{cx,cy,r:20,fill:'#f5eddc'});g.appendChild(c);const t=svg('text',{x:cx,y:cy+6,'text-anchor':'middle','font-size':18,'font-weight':'700',fill:(h.number===6||h.number===8)?'#b62121':'#222'});t.textContent=h.number;g.appendChild(t);}if(h.robber){const t=svg('text',{x:cx,y:cy-27,'text-anchor':'middle','font-size':24});t.textContent='♟';g.appendChild(t);}g.onclick=()=>{if(_mode==='robber')chooseRobber(h.id);};s.appendChild(g);
    }
    for(const e of _state.board.edges){const a=_state.board.vertices[e.a],b=_state.board.vertices[e.b],[x1,y1]=xy(a.x,a.y),[x2,y2]=xy(b.x,b.y);const l=svg('line',{x1,y1,x2,y2,stroke:e.owner?(_state.players.find(p=>p.userId===e.owner)?.color||'#222'):'#b9a98c','stroke-width':e.owner?10:4,'stroke-linecap':'round',class:'hs-edge'});if(_mode==='road'&&!e.owner){l.style.cursor='pointer';l.setAttribute('stroke-width','10');l.setAttribute('stroke-opacity','.35');l.onclick=()=>_emit('placeRoad',{edgeId:e.id});}s.appendChild(l);}
    for(const v of _state.board.vertices){const[x,y]=xy(v.x,v.y);if(v.building){const owner=_state.players.find(p=>p.userId===v.building.owner);const mark=svg(v.building.type==='city'?'rect':'circle',v.building.type==='city'?{x:x-9,y:y-9,width:18,height:18,rx:2,fill:owner?.color||'#222',stroke:'#fff','stroke-width':2}:{cx:x,cy:y,r:8,fill:owner?.color||'#222',stroke:'#fff','stroke-width':2});if(_mode==='city'&&v.building.owner===_myUserId&&v.building.type==='settlement'){mark.style.cursor='pointer';mark.onclick=()=>_emit('buildCity',{vertexId:v.id});}s.appendChild(mark);}else if(_mode==='settlement'){const c=svg('circle',{cx:x,cy:y,r:7,fill:'#fff','fill-opacity':'.55',stroke:'#222','stroke-opacity':'.35'});c.style.cursor='pointer';c.onclick=()=>_emit('placeSettlement',{vertexId:v.id});s.appendChild(c);}}
    host.appendChild(s);
  }
  function playerResourceCount(player){if(!player)return 0;if(Number.isInteger(player.resourceCount))return player.resourceCount;return Object.values(player.resources||{}).reduce((a,b)=>a+(Number(b)||0),0);}
  function chooseRobber(hexId){const h=_state.board.hexes[hexId];const owners=[...new Set(h.vertices.map(v=>_state.board.vertices[v].building?.owner).filter(id=>id&&id!==_myUserId))];const eligible=owners.filter(id=>playerResourceCount(_state.players.find(p=>p.userId===id))>0);let target=null;if(eligible.length===1)target=eligible[0];else if(eligible.length>1){const names=eligible.map((id,i)=>`${i+1}. ${_state.players.find(p=>p.userId===id)?.username}`).join('\n');const raw=prompt(`选择要偷取的玩家：\n${names}`);if(raw===null)return;const n=Number(raw);if(!(n>=1&&n<=eligible.length))return;target=eligible[n-1];}_emit('moveRobber',{hexId,targetUserId:target});_mode=null;}
  function resourcePrompt(title){const raw=prompt(`${title}\n按“砖,木,羊,麦,矿”输入数量，例如 1,0,2,0,0`,'0,0,0,0,0');if(raw===null)return null;const a=raw.split(',').map(x=>Math.max(0,Number(x.trim())||0));return {brick:a[0]||0,lumber:a[1]||0,wool:a[2]||0,grain:a[3]||0,ore:a[4]||0};}
  function doBankTrade(){const give=prompt('交出哪种资源？ brick/lumber/wool/grain/ore','brick');if(!give)return;const take=prompt('获得哪种资源？ brick/lumber/wool/grain/ore','grain');if(!take)return;_emit('bankTrade',{give,take});}
  function doPlayerTrade(){const others=_state.players.filter(p=>p.userId!==_myUserId);const list=others.map((p,i)=>`${i+1}. ${p.username}`).join('\n');const n=Number(prompt(`选择交易对象：\n${list}`));if(!(n>=1&&n<=others.length))return;const give=resourcePrompt('你交出');if(!give)return;const take=resourcePrompt('你获得');if(!take)return;_emit('playerTrade',{targetUserId:others[n-1].userId,give,take});}
  function renderSidebar(){
    const p=me(),phase=_state.turnState?.phase;const info=_root.querySelector('.hs-info');const res=p?.resources||{};info.innerHTML=`<div><b>你的资源</b>　🧱 ${res.brick||0}　🌲 ${res.lumber||0}　🐑 ${res.wool||0}　🌾 ${res.grain||0}　⛰ ${res.ore||0}</div><div><b>分数</b> ${p?.victoryPoints||0}　<b>最长道路</b> ${p?.longestRoad||0}${p?.hasLongestRoad?'（+2）':''}</div><div class="hs-players">${_state.players.map(x=>`${x.username}: ${x.victoryPoints||0}分 / 手牌${x.userId===_myUserId?Object.values(x.resources||{}).reduce((a,b)=>a+b,0):(x.resourceCount??'?')}`).join('　')}</div>`;
    clearActions();_mode=null;
    if(_state.status!=='playing'){setTitle(`游戏结束：${_state.players.find(x=>x.userId===_state.winner)?.username||''} 获胜`);return;}
    if(phase==='discard'){const need=_state.pendingDiscards?.[_myUserId]||0;if(need){setTitle(`你必须弃掉 ${need} 张资源牌`);addButton(`弃掉 ${need} 张`,()=>{const r=resourcePrompt(`必须合计 ${need} 张`);if(r)_emit('discard',{resources:r});});}else setTitle('等待其他玩家弃牌…');return;}
    if(cur()?.userId!==_myUserId){setTitle(`等待 ${cur()?.username||''}…`);return;}
    if(phase==='setup-settlement'){setTitle('放置一个初始定居点');_mode='settlement';return;}
    if(phase==='setup-road'){setTitle('从刚放置的定居点修一条道路');_mode='road';return;}
    if(phase==='roll'){setTitle('你的回合——掷骰子');addButton('🎲 掷骰子',()=>_emit('rollDice',{}));return;}
    if(phase==='robber'){setTitle('移动强盗');_mode='robber';return;}
    if(phase==='main'){setTitle(`行动阶段${_state.turnState.lastRoll?`（本回合掷出 ${_state.turnState.lastRoll}）`:''}`);addButton('修路',()=>{_mode='road';renderBoard();});addButton('建定居点',()=>{_mode='settlement';renderBoard();});addButton('升级城市',()=>{_mode='city';renderBoard();});addButton('4:1 银行交易',doBankTrade);addButton('与玩家交易',doPlayerTrade);addButton('结束回合',()=>_emit('endTurn',{}));}
  }
  function init(container,state,myUserId,emitAction,options={}){_root=document.createElement('div');_root.className='hs-wrap';_root.style.cssText='width:100%;max-width:900px;margin:0 auto;padding:8px;box-sizing:border-box';_root.innerHTML='<div class="hs-info" style="line-height:1.8;padding:8px 10px;background:rgba(0,0,0,.04);border-radius:8px;margin-bottom:8px"></div><div class="hs-board" style="width:100%"></div>';container.appendChild(_root);_myUserId=myUserId;_emit=emitAction;_isSpectator=!!options.isSpectator;update(state);}
  function update(state){_state=state;if(!_root||!state?.board)return;renderSidebar();renderBoard();}
  function onEvent(ev){if(ev.type==='ACTION_REJECTED')UIManager.appendLog(`⚠ ${ev.data.message}`,'info');if(ev.type==='GAME_OVER')SoundManager.playGameOver();}
  function destroy(){_root?.remove();_root=null;_state=null;_myUserId=null;_emit=null;_mode=null;}
  return {init,update,onEvent,destroy};
})();
GameRendererRegistry.register('hex-settlers',HexSettlersRenderer);
