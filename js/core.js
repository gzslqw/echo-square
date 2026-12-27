/* Echo Square Core
 * 合规校验 + 状态机 + 同步层。零第三方依赖，全部代码为本仓库原创。
 * 两种模式：demo（同源多标签，BroadcastChannel + localStorage）
 *           live（跨设备，自托管 WebSocket 服务，?ws=wss://host/ws）
 */
(function (global) {
  'use strict';

  var LIMITS = {
    MIN_LEN: 4, MAX_LEN: 140,
    NICK_MIN: 2, NICK_MAX: 8,
    COOLDOWN_MS: 15000, MAX_PER_MINUTE: 5,
    MAX_IDEAS: 300, MAX_ROOM_USERS: 200,
    TAGS: ['想法', '需求', '找人', '吐槽'],
    ROOM: 'SQ-2026'
  };
  var KEY = 'echo_square_state_v1';
  var RATE_KEY = 'echo_square_rate_v1';
  var WS_KEY = 'echo_ws_url';
  var BC_NAME = 'echo-square-room';

  /* ---- 内容安全：仅做基础过滤，运营者应按自身场景扩充词库并配置人工审核 ---- */
  var BLOCK_WORDS = [
    '赌博', '博彩', '私彩', '六合彩', '开户注册送', '刷单', '返利佣', '日结兼职',
    '代开发票', '套现', '裸聊', '色情', '淫秽', '迷药', '冰毒', '海洛因',
    '枪支', '弹药', '炸药', '爆炸物', '恐怖袭击', '自残教程', '自杀方法',
    '人肉搜索', '身份证号', '银行卡号', '验证码发我', '翻墙节点', '科学上网'
  ];
  var BLOCK_PATTERNS = [
    /\d{7,}/,                                            // 手机号 / QQ / 长串号码
    /(https?:\/\/|www\.|[a-z0-9-]+\.(com|cn|net|org|xyz|top|vip|cc|io|me))/i,
    /(微信|vx|weixin|qq|加我|私聊|联系我|扫码加|转账|发红包|代理|招商|加盟)\s*[:：]?\s*[a-z0-9_\-]{3,}/i,
    /(.)\1{9,}/                                          // 灌水刷屏
  ];

  function normalize(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/[\u200b-\u200f\ufeff]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function checkText(text) {
    var t = normalize(text);
    if (t.length < LIMITS.MIN_LEN) return { ok: false, reason: '内容太短，至少 ' + LIMITS.MIN_LEN + ' 个字' };
    if (t.length > LIMITS.MAX_LEN) return { ok: false, reason: '最多 ' + LIMITS.MAX_LEN + ' 个字' };
    var lower = t.toLowerCase();
    for (var i = 0; i < BLOCK_WORDS.length; i++) {
      if (lower.indexOf(BLOCK_WORDS[i]) !== -1) return { ok: false, reason: '内容包含不适宜展示的词语' };
    }
    for (var j = 0; j < BLOCK_PATTERNS.length; j++) {
      if (BLOCK_PATTERNS[j].test(t)) return { ok: false, reason: '请勿填写联系方式、链接或重复字符' };
    }
    return { ok: true, text: t };
  }
  function checkNick(nick) {
    var n = normalize(nick);
    if (n.length < LIMITS.NICK_MIN || n.length > LIMITS.NICK_MAX) return { ok: false, reason: '昵称需 ' + LIMITS.NICK_MIN + '-' + LIMITS.NICK_MAX + ' 个字' };
    if (/\d{3,}|[a-z0-9-]+\.(com|cn|net)/i.test(n)) return { ok: false, reason: '昵称不能包含联系方式' };
    var r = checkText(n);
    if (!r.ok && r.reason.indexOf('不适宜') !== -1) return r;
    return { ok: true, text: n };
  }
  /* 频率限制：纯本地记录，不上传、不含任何标识信息 */
  function rateCheck() {
    var now = Date.now(), arr = [];
    try { arr = JSON.parse(localStorage.getItem(RATE_KEY) || '[]'); } catch (e) { arr = []; }
    arr = arr.filter(function (t) { return now - t < 60000; });
    if (arr.length >= LIMITS.MAX_PER_MINUTE) return { ok: false, reason: '一分钟内最多发布 ' + LIMITS.MAX_PER_MINUTE + ' 条' };
    if (arr.length && now - arr[arr.length - 1] < LIMITS.COOLDOWN_MS) return { ok: false, reason: '请稍候再发布' };
    arr.push(now);
    try { localStorage.setItem(RATE_KEY, JSON.stringify(arr)); } catch (e) {}
    return { ok: true };
  }
  function uid() {
    var a = new Uint8Array(8);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(a);
    else for (var i = 0; i < 8; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.from(a).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  /* ---- 状态与事件 ---- */
  function defaultState() {
    return {
      topic: '如果城市里能多一个地方，你想要它是什么样？',
      ideas: [
        { id: 's1', text: '想要一个下班后能发呆、不用消费的屋顶', tag: '想法', author: '阿岚', echo: 42, team: 6, claimed: false, ts: 0 },
        { id: 's2', text: '周末找人一起把老小区的空地改成小花园', tag: '需求', author: '小满', echo: 38, team: 4, claimed: true, teamMembers:['阿岚','栗子','南风'], ts: 0 },
        { id: 's3', text: '有没有人愿意交换技能：我教摄影，想学做饭', tag: '找人', author: '栗子', echo: 27, team: 3, claimed: false, ts: 0 },
        { id: 's4', text: '希望城市里有一面可以随便写错话的墙', tag: '想法', author: '南风', echo: 23, team: 2, claimed: false, ts: 0 },
        { id: 's5', text: '求一个能安静待着、不推销的角落', tag: '需求', author: '柚子', echo: 19, team: 1, claimed: false, ts: 0 },
        { id: 's6', text: '公司楼下缺一张能坐 6 个人的长桌', tag: '吐槽', author: '老周', echo: 15, team: 0, claimed: false, ts: 0 },
        { id: 's7', text: '想做一场素人放映会，缺一块幕布', tag: '需求', author: '阿岑', echo: 12, team: 2, claimed: false, ts: 0 },
        { id: 's8', text: '把闲置的旧书放到广场，谁想看谁拿', tag: '想法', author: '木木', echo: 9, team: 1, claimed: false, ts: 0 }
      ],
      activity: [
        { id:'a1', kind:'claim', by:'阿岚', text:'认领了「周末找人一起把老小区的空地改成小花园」', ts:0 },
        { id:'a2', kind:'join', by:'栗子', text:'加入了「周末找人一起把老小区的空地改成小花园」的组队', ts:0 }
      ],
      updated: Date.now()
    };
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function applyEvent(state, ev) {
    var s = clone(state), p = ev.payload || {}, id, o;
    s.ideas = s.ideas || [];
    s.activity = s.activity || [];
    function log(kind, by, text) {
      s.activity.unshift({ id: uid(), kind: kind, by: String(by || '路过的人').slice(0, 8), text: String(text || '').slice(0, 60), ts: Date.now() });
      if (s.activity.length > 50) s.activity.length = 50;
    }
    function find() { return s.ideas.filter(function (x) { return x.id === id; })[0]; }
    switch (ev.type) {
      case 'idea:add':
        if (!p.idea) break;
        if (s.ideas.some(function (x) { return x.text === p.idea.text; })) break;
        var added = clone(p.idea);
        added.teamMembers = added.teamMembers || [];
        s.ideas.unshift(added);
        if (s.ideas.length > LIMITS.MAX_IDEAS) s.ideas.length = LIMITS.MAX_IDEAS;
        log('add', added.author, '挂出了「' + added.text.slice(0, 18) + '」');
        break;
      case 'idea:echo':
        id = p.id; o = find();
        if (o) { o.echo = (o.echo || 0) + 1; if (p.by) log('echo', p.by, '点亮了「' + o.text.slice(0, 14) + '」'); }
        break;
      case 'idea:claim':
        id = p.id; o = find();
        if (o) {
          var by = String(p.by || '路过的人').slice(0, 8);
          o.teamMembers = o.teamMembers || [];
          o.team = (o.team || 0) + 1;
          if (o.teamMembers.indexOf(by) === -1) o.teamMembers.push(by);
          if (o.teamMembers.length > 30) o.teamMembers.length = 30;
          if (!o.claimed) { o.claimed = true; log('claim', by, '认领了「' + o.text.slice(0, 18) + '」'); }
          else log('join', by, '加入了「' + o.text.slice(0, 18) + '」的组队');
        }
        break;
      case 'idea:remove':
        s.ideas = s.ideas.filter(function (x) { return x.id !== p.id; });
        log('remove', '房主', '下架了一条内容');
        break;
      case 'topic:set':
        if (p.topic) { s.topic = normalize(p.topic).slice(0, 60); log('topic', '房主', '更新了本期议题'); }
        break;
      default: break;
    }
    s.updated = Date.now();
    return s;
  }
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var s = JSON.parse(raw); if (s && Array.isArray(s.ideas)) return s; }
    } catch (e) {}
    return defaultState();
  }
  function saveState(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }

  /* ---- 同步层 ---- */
  function EchoSync() {
    this.listeners = [];
    this.state = loadState();
    this.online = 1;
    this.wsUrl = new URLSearchParams(location.search).get('ws') || (function () { try { return localStorage.getItem(WS_KEY) || ''; } catch (e) { return ''; } })();
    this.mode = this.wsUrl ? 'live' : 'demo';
    this.bc = null;
    this.ws = null;
  }
  EchoSync.prototype.on = function (fn) { this.listeners.push(fn); return this; };
  EchoSync.prototype._emit = function (type, payload) {
    var ev = { type: type, payload: payload || {}, state: this.state, online: this.online, mode: this.mode };
    this.listeners.forEach(function (f) { try { f(ev); } catch (e) { console.warn(e); } });
  };
  EchoSync.prototype.start = function () {
    var self = this;
    if (this.mode === 'live') { this._startWS(); return this; }
    if ('BroadcastChannel' in global) {
      try {
        this.bc = new BroadcastChannel(BC_NAME);
        this.bc.onmessage = function (m) {
          if (!m.data || !m.data.type) return;
          self.state = loadState();
          self._emit(m.data.type, m.data.payload);
        };
      } catch (e) { this.bc = null; }
    }
    window.addEventListener('storage', function (e) {
      if (e.key === KEY) { self.state = loadState(); self._emit('state', {}); }
    });
    this._emit('ready', {});
    if (!this.wsUrl) this._autoDetect();
    return this;
  };
  EchoSync.prototype._startWS = function () {
    var self = this;
    try { this.ws = new WebSocket(this.wsUrl); } catch (e) { this._fallback(); return; }
    this.ws.onopen = function () { self._emit('ready', {}); };
    this.ws.onmessage = function (m) {
      var msg; try { msg = JSON.parse(m.data); } catch (e) { return; }
      if (msg.type === 'state') { self.state = msg.payload; self._emit('ready', {}); }
      else if (msg.type === 'presence') { self.online = msg.payload.online || 1; self._emit('presence', msg.payload); }
      else if (msg.type === 'event') {
        self.state = applyEvent(self.state, msg.payload);
        self._emit(msg.payload.type, msg.payload.payload);
      } else if (msg.type === 'error') self._emit('error', msg.payload || { reason: '服务端拒绝了该操作' });
    };
    this.ws.onerror = function () {};
    this.ws.onclose = function () { self._emit('offline', {}); setTimeout(function () { if (self.mode === 'live') self._startWS(); }, 3000); };
  };
  /* 若页面由内置的 Node 服务托管，则自动切换为同源联机模式，无需手填 ?ws= */
  EchoSync.prototype._autoDetect = function () {
    var self = this;
    if (!global.fetch || location.protocol === 'file:') return;
    var base = location.pathname.replace(/[^/]*$/, '');
    fetch(base + 'healthz', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || d.service !== 'echo-square-relay' || self.mode === 'live') return;
      self.wsUrl = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
      self.mode = 'live';
      self._startWS();
    }).catch(function () {});
  };
  EchoSync.prototype._fallback = function () {
    this.mode = 'demo'; this.wsUrl = ''; this.start();
  };
  EchoSync.prototype.send = function (type, payload) {
    var ev = { type: type, payload: payload || {} };
    if (this.mode === 'live') {
      if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(ev));
      return;
    }
    this.state = applyEvent(this.state, ev);
    saveState(this.state);
    this._emit(type, ev.payload);
    if (this.bc) this.bc.postMessage(ev);
  };
  EchoSync.prototype.reset = function () {
    try { localStorage.removeItem(KEY); localStorage.removeItem(RATE_KEY); } catch (e) {}
    this.state = defaultState(); this.send('state', {});
  };

  global.Echo = {
    LIMITS: LIMITS, checkText: checkText, checkNick: checkNick, rateCheck: rateCheck,
    normalize: normalize, uid: uid, applyEvent: applyEvent, defaultState: defaultState,
    EchoSync: EchoSync, WS_KEY: WS_KEY
  };
})(window);
