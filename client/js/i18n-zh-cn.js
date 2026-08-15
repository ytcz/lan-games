// Simplified Chinese presentation layer for LAN Games.
//
// This file deliberately translates only player-visible text. Game IDs,
// action names, save-data fields and rule logic remain untouched so the fork
// stays compatible with upstream saves and future updates.

const EXACT = new Map(Object.entries({
  // Global shell / authentication / lobby
  'Multiplayer · Local Network': '多人游戏 · 局域网',
  'Sign In': '登录',
  'Register': '注册',
  'Username': '用户名',
  'Password': '密码',
  'Your username': '输入用户名',
  'Your password': '输入密码',
  'Choose a username': '设置用户名',
  'Choose a password': '设置密码',
  '2–24 characters': '2–24 个字符',
  '4+ characters': '至少 4 个字符',
  'Create Account': '创建账号',
  'Sign Out': '退出登录',
  'Games': '游戏',
  '↻ Refresh': '↻ 刷新',
  'Refresh': '刷新',
  '↩ Rejoin Your Active Game': '↩ 返回正在进行的游戏',
  'No open games found. Create one below!': '没有可加入的游戏，可以在右侧创建一局。',
  'Your Saved Games': '你的存档',
  'No saved games.': '没有存档。',
  'Create New Game': '创建新游戏',
  'Game name': '房间名称',
  'e.g. Friday Night Game': '例如：周五晚游戏',
  'Game type': '游戏类型',
  'How to play': '玩法说明',
  '▶ Customize Rules': '▶ 自定义规则',
  'Starting Money': '初始资金',
  'Go Salary': '经过起点工资',
  'Jail Fine': '监狱罚款',
  'Free Parking Jackpot (taxes go into the pot)': '免费停车奖金池（税款进入奖金池）',
  'Auction unbuilt properties when declined': '拒绝购买未开发地产时进行拍卖',
  'Create Game': '创建游戏',
  '← Leave': '← 离开',
  'Game Name': '游戏名称',
  'Players in Lobby': '房间玩家',
  'Waiting for the host to start the game…': '等待房主开始游戏……',
  'Start Game': '开始游戏',
  'Toggle sound': '开关声音',
  '? Help': '? 帮助',
  '💾 Save': '💾 保存',
  '✕ Quit': '✕ 退出',
  '✕ Leave': '✕ 离开',
  "👁 You're spectating — chat enabled, no actions available.": '👁 你正在观战——可以聊天，但不能进行游戏操作。',
  'Players': '玩家',
  'Actions': '操作',
  'Doubles!': '双骰同点！',
  'Property:': '地产：',
  'High bid:': '最高出价：',
  'Your bid ($)': '你的出价 ($)',
  'Bid': '出价',
  'Pass': '放弃',
  'Game Log': '游戏记录',
  'Chat': '聊天',
  'Say something…': '说点什么……',
  'Send': '发送',
  'Property': '地产',
  'Trade': '交易',
  'You Offer': '你提供',
  'Money ($)': '现金 ($)',
  'Get Out of Jail Cards': '出狱卡',
  'Properties to offer:': '提供的地产：',
  'You Request From': '向其索取',
  '— Select player —': '— 选择玩家 —',
  'Properties to request:': '索取的地产：',
  'Send Trade Offer': '发送交易提案',
  'Cancel': '取消',
  'Trade Offer Received': '收到交易提案',
  'Accept': '接受',
  'Reject': '拒绝',
  'My Properties': '我的地产',
  'Game Over!': '游戏结束！',
  'Back to Lobby': '返回大厅',

  // Game names / metadata
  'The Game of Life': '人生游戏',
  'Career, family, fortune — spin the wheel and travel the road of Life.': '职业、家庭与财富——转动轮盘，走完你的人生之路。',

  // Life — primary actions and status
  'Spin': '转动轮盘',
  'Spin again': '再转一次',
  'Bonus spin earned — go again.': '获得额外一次转动机会。',
  'Already owned': '已被购买',
  "You've retired. The game continues until everyone retires.": '你已经退休。游戏会继续进行，直到所有人退休。',
  "You've retired": '你已退休',
  'Waiting…': '等待中……',
  'Game over': '游戏结束',
  'Career or College?': '直接工作还是上大学？',
  'Where will you retire?': '选择退休地点',
  'Pick a career': '选择职业',
  'Pick a salary': '选择工资卡',
  'Pick a home': '选择住房',
  'Your turn — Spin!': '你的回合——转动轮盘！',
  'RETIRED': '已退休',
  'Retired': '已退休',
  'Spectating': '观战中',

  // Life — inventory / scoring
  'Cash': '现金',
  'Career': '职业',
  'Salary': '工资',
  'House': '住房',
  'Family': '家庭',
  'Insurance': '保险',
  'Stock': '股票',
  'Life tiles': '人生牌',
  'Other players': '其他玩家',
  'Final scores': '最终得分',
  'Children bonus': '子女加分',
  'Total': '总计',
  'none': '无',
  'none yet': '暂无',
  'solo': '单身',
  'retired': '已退休',
  'Payday bonus': '发薪日职业加成',
  'Tax due on tax squares': '税款格应缴税额',

  // Life — retirement choice copy
  'Countryside Acres is the safe path — life tiles count toward your score.': '田园庄园是稳妥路线——人生牌会计入最终得分。',
  'Millionaire Estates is a gamble — only the highest-cash ME retiree wins.': '百万富翁庄园是一场豪赌——只有该路线中现金最多的退休者获胜。',
  'Millionaire Estates: outcome decided at game over.\n\nThe highest-cash ME retiree wins the game outright; other ME retirees score zero. Proceed?': '百万富翁庄园的胜负会在游戏结束时决定。\n\n该路线中现金最多的退休者直接获胜；其他选择该路线的玩家得分为 0。确定继续吗？',

  // Life board — start / career branch
  'Start: Career or College?': '起点：直接工作还是上大学？',
  'Career Path': '职业路线',
  'College Path': '大学路线',
  'Pick a career (no degree)': '选择职业（无需学历）',
  'Buy furniture': '购买家具',
  'First paycheck!': '第一份工资！',
  'Buy a car': '购买汽车',
  'PAY DAY': '发薪日',
  'Win a contest': '比赛获奖',
  'Traffic ticket': '交通罚单',
  'Lucky day — spin again': '幸运日——再转一次',
  'Settle in': '安顿下来',

  // Life board — college branch
  'Pay $40,000 in college loans': '支付 $40,000 大学贷款',
  'Buy textbooks': '购买教材',
  'Spring break trip': '春假旅行',
  'All-night cramming (energy drinks)': '通宵复习（能量饮料）',
  'Tutor job': '做家教',
  'Grad school application fees': '研究生申请费',
  'Summer internship': '暑期实习',
  'Graduation gift': '毕业礼金',
  'Pick a career (degree required)': '选择职业（需要学历）',
  'Honeymoon fund kickoff': '收到蜜月启动资金',
  'Move into apartment': '搬进公寓',

  // Life board — main road
  'Get Married': '结婚',
  'Wedding gifts': '结婚礼金',
  'Buy a home': '购买住房',
  'Family vacation': '家庭旅行',
  'Night classes': '参加夜校',
  'Promotion!': '升职！',
  'Have a Baby': '生一个孩子',
  'Baby shower gifts': '新生儿礼金',
  'Pay income tax': '缴纳所得税',
  'Found loose change — spin again': '捡到零钱——再转一次',
  'Have Twins!': '生了双胞胎！',
  'Twin daycare': '双胞胎托儿费',
  'Stock dividend': '股票分红',
  'Auto accident — auto insurance covers it': '发生车祸——汽车保险可以赔付',
  'Block party — collect $1,000 from each player': '街区聚会——向每名玩家收取 $1,000',
  'Garage sale loss — pay $1,000 to each player': '车库甩卖亏损——向每名玩家支付 $1,000',
  'Hospitalized — life insurance covers it': '住院——人寿保险可以赔付',
  'Home renovation': '房屋装修',
  'Baby gifts': '新生儿礼物',
  'Win the lottery!': '彩票中奖！',
  'Car trouble': '汽车故障',
  'Caught a break — spin again': '走运了——再转一次',
  'Business-trip reimbursement': '差旅报销',
  'Jury duty stipend': '陪审员津贴',
  'Second honeymoon': '第二次蜜月旅行',
  'Choose your retirement': '选择退休生活',
  'Countryside Acres': '田园庄园',
  'Millionaire Estates': '百万富翁庄园',
  'Countryside Acres — peaceful days': '田园庄园——悠闲生活',
  'Countryside Acres — settled in': '田园庄园——安享晚年',
  'Millionaire Estates — high life': '百万富翁庄园——奢华生活',
  'Millionaire Estates — yacht parties': '百万富翁庄园——游艇派对',

  // Careers
  'Doctor': '医生',
  'Lawyer': '律师',
  'Accountant': '会计师',
  'Computer Consultant': '计算机顾问',
  'Engineer': '工程师',
  'Teacher': '教师',
  'Salesperson': '销售员',
  'Police Officer': '警察',
  'Mechanic': '机械师',
  'Athlete': '运动员',
  'Artist': '艺术家',
  'Chef': '厨师',

  // Houses
  'Starter Home': '入门住宅',
  'Country Cottage': '乡间小屋',
  'Victorian House': '维多利亚式住宅',
  'Modern Home': '现代住宅',
  'Mansion': '豪宅',

  // Life tiles
  'Win Nobel Prize': '获得诺贝尔奖',
  'Solution for World Hunger': '提出解决世界饥饿的方案',
  'Cure for the Common Cold': '找到治愈普通感冒的方法',
  'Run for President': '竞选总统',
  'Pulitzer Prize': '获得普利策奖',
  'Olympic Gold Medal': '获得奥运金牌',
  'Discover a New Species': '发现新物种',
  'Climb Mt. Everest': '登上珠穆朗玛峰',
  'Write a Bestseller': '写出畅销书',
  'Become a Movie Star': '成为电影明星',
  'Save an Endangered Species': '拯救濒危物种',
  'Start a Charity': '创办慈善机构',
  'Build the Tallest Building': '建造最高的大楼',
  'Sail Around the World': '环球航行',
  'Invent a New Game': '发明一种新游戏',
  'Open a Restaurant': '开一家餐厅',
  'Lead a Symphony': '指挥交响乐团',
  'Master a Foreign Language': '精通一门外语',
  'Tour with a Rock Band': '随摇滚乐队巡演',
  'Visit Every Continent': '踏遍所有大洲',

  // Player colours
  'Red': '红色',
  'Blue': '蓝色',
  'Green': '绿色',
  'Yellow': '黄色',
  'Purple': '紫色',
  'Orange': '橙色',
}));

const PATTERNS = [
  [/^(.+) is taking their turn…$/, '$1 正在行动……'],
  [/^(.+)'s turn…$/, '$1 的回合……'],
  [/^Pick a number (\d+)-(\d+):$/, '选择一个数字 $1–$2：'],
  [/^Auto insurance — (\$[\d,]+)$/, '汽车保险 — $1'],
  [/^Life insurance — (\$[\d,]+)$/, '人寿保险 — $1'],
  [/^Buy a stock — (\$[\d,]+)$/, '购买股票 — $1'],
  [/^Need (\$[\d,]+) more$/, '还需要 $1'],
  [/^Payday bonus: (\$[\d,]+)$/, '发薪日职业加成：$1'],
  [/^Tax due on tax squares: (\$[\d,]+)$/, '税款格应缴税额：$1'],
  [/^Cost (\$[\d,]+) · scoring value (\$[\d,]+)$/, '价格 $1 · 计分价值 $2'],
  [/^\(\+(\$[\d,]+)\/payday\)$/, '（每次发薪日 +$1）'],
  [/^\(value (\$[\d,]+)\)$/, '（价值 $1）'],
  [/^(\d+) tiles?$/, '$1 张人生牌'],
  [/^Cash: (\$[\d,]+)$/, '现金：$1'],
  [/^House: (\$[\d,]+)$/, '住房：$1'],
  [/^Life tiles: (\$[\d,]+)$/, '人生牌：$1'],
  [/^Children bonus: (\$[\d,]+)$/, '子女加分：$1'],
  [/^Total:$/, '总计：'],
  [/^\(ME gamble lost\)$/, '（百万富翁庄园豪赌失败）'],
  [/^✓ retired$/, '✓ 已退休'],
  [/^stock (.+)$/, '股票 $1'],

  // Common Life log / error messages.
  [/^(.+) spun (\d+)$/, '$1 转出了 $2'],
  [/^(.+) moved to (.+)$/, '$1 移动到 $2'],
  [/^(.+) gets to spin again!$/, '$1 获得一次额外转动机会！'],
  [/^(.+) chose career: (.+)$/, '$1 选择了职业：$2'],
  [/^(.+) chose salary: (\$[\d,]+)$/, '$1 选择了工资：$2'],
  [/^(.+) bought (.+) for (\$[\d,]+)$/, '$1 以 $3 购买了 $2'],
  [/^(.+) bought auto insurance for (\$[\d,]+)$/, '$1 花费 $2 购买了汽车保险'],
  [/^(.+) bought life insurance for (\$[\d,]+)$/, '$1 花费 $2 购买了人寿保险'],
  [/^(.+) bought stock #(\d+) for (\$[\d,]+)$/, '$1 花费 $3 购买了 $2 号股票'],
  [/^(.+) earned (\$[\d,]+) from stock #(\d+)$/, '$1 从 $3 号股票获得 $2'],
  [/^(.+) paid (\$[\d,]+) in college loans$/, '$1 偿还了 $2 大学贷款'],
  [/^(.+) is at the start fork — choose Career or College$/, '$1 到达起点分岔——选择直接工作或上大学'],
  [/^(.+) retired to Countryside Acres with (\d+) life tile\(s\)$/, '$1 在田园庄园退休，获得 $2 张人生牌'],
  [/^(.+) retired to Millionaire Estates with (\$[\d,]+) \(gamble resolves at game over\)$/, '$1 携 $2 在百万富翁庄园退休（胜负将在游戏结束时结算）'],
  [/^Not your turn$/, '现在不是你的回合'],
  [/^Game is not in playing state$/, '游戏当前不处于进行状态'],
  [/^You have a pending choice to make first$/, '请先完成当前选择'],
  [/^You are retired — no further actions$/, '你已经退休，不能再进行操作'],
  [/^You already own auto insurance$/, '你已经购买了汽车保险'],
  [/^You already own life insurance$/, '你已经购买了人寿保险'],
  [/^You already own a stock$/, '你已经持有股票'],
  [/^Cannot afford auto insurance \((\$[\d,]+)\)$/, '现金不足，无法购买汽车保险（$1）'],
  [/^Cannot afford life insurance \((\$[\d,]+)\)$/, '现金不足，无法购买人寿保险（$1）'],
  [/^Cannot afford stock \((\$[\d,]+)\)$/, '现金不足，无法购买股票（$1）'],
];

function translateString(input) {
  if (typeof input !== 'string' || input.length === 0) return input;

  const match = input.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return input;
  const [, leading, core, trailing] = match;
  if (!core) return input;

  const exact = EXACT.get(core);
  if (exact !== undefined) return `${leading}${exact}${trailing}`;

  for (const [pattern, replacement] of PATTERNS) {
    if (pattern.test(core)) {
      return `${leading}${core.replace(pattern, replacement)}${trailing}`;
    }
  }

  return input;
}

function shouldSkipTextNode(node) {
  const parent = node.parentElement;
  if (!parent) return false;
  return ['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA'].includes(parent.tagName);
}

function translateTextNode(node) {
  if (!node || node.nodeType !== Node.TEXT_NODE || shouldSkipTextNode(node)) return;
  const translated = translateString(node.nodeValue);
  if (translated !== node.nodeValue) node.nodeValue = translated;
}

function translateAttributes(el) {
  if (!(el instanceof Element)) return;
  for (const attr of ['placeholder', 'title', 'aria-label']) {
    if (!el.hasAttribute(attr)) continue;
    const oldValue = el.getAttribute(attr);
    const newValue = translateString(oldValue);
    if (newValue !== oldValue) el.setAttribute(attr, newValue);
  }
  if (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type)) {
    const newValue = translateString(el.value);
    if (newValue !== el.value) el.value = newValue;
  }
}

function translateSubtree(root) {
  if (!root) return;

  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root);
    return;
  }

  if (!(root instanceof Element) && root !== document) return;
  if (root instanceof Element) translateAttributes(root);

  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) translateTextNode(node);
    else translateAttributes(node);
    node = walker.nextNode();
  }
}

function installDialogTranslation() {
  const nativeAlert = window.alert?.bind(window);
  const nativeConfirm = window.confirm?.bind(window);
  const nativePrompt = window.prompt?.bind(window);

  if (nativeAlert) window.alert = (message) => nativeAlert(translateString(String(message)));
  if (nativeConfirm) window.confirm = (message) => nativeConfirm(translateString(String(message)));
  if (nativePrompt) {
    window.prompt = (message, defaultValue) =>
      nativePrompt(translateString(String(message)), defaultValue);
  }
}

function start() {
  document.documentElement.lang = 'zh-CN';
  if (document.title === 'LAN Games') document.title = 'LAN Games · 中文版';

  translateSubtree(document.body);
  installDialogTranslation();

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'characterData') {
        translateTextNode(mutation.target);
        continue;
      }
      if (mutation.type === 'attributes') {
        translateAttributes(mutation.target);
        continue;
      }
      for (const added of mutation.addedNodes) translateSubtree(added);
    }
  });

  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['placeholder', 'title', 'aria-label'],
  });
}

start();

export { translateString };
