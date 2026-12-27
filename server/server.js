/* Echo Square Relay
 * 极简自托管同步服务：仅内存态，不落盘、不记录 IP、不打印用户内容、不收集任何个人信息。
 * 依赖：ws（唯一依赖）。启动：npm install && npm start
 * 环境变量：PORT（默认 8080）、ADMIN_TOKEN（下架/改议题的管理口令）、ALLOW_ORIGIN（可选来源白名单）
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const ROOT = path.join(__dirname, '..');

const PORT = process.env.PORT || 8080;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || '';
const LIMITS = { MIN_LEN: 4, MAX_LEN: 140, NICK_MIN: 2, NICK_MAX: 8, COOLDOWN_MS: 15000, MAX_PER_MINUTE: 5, MAX_IDEAS: 300, MAX_ROOM_USERS: 200, TAGS: ['想法','需求','找人','吐槽'] };

/* 与 js/core.js 保持一致的规则；运营者应自行扩充词库并配置人工审核 */
const BLOCK_WORDS = ['赌博','博彩','私彩','六合彩','开户注册送','刷单','返利佣','日结兼职','代开发票','套现','裸聊','色情','淫秽','迷药','冰毒','海洛因','枪支','弹药','炸药','爆炸物','恐怖袭击','自残教程','自杀方法','人肉搜索','身份证号','银行卡号','验证码发我','翻墙节点','科学上网'];
const BLOCK_PATTERNS = [/\d{7,}/, /(https?:\/\/|www\.|[a-z0-9-]+\.(com|cn|net|org|xyz|top|vip|cc|io|me))/i, /(微信|vx|weixin|qq|加我|私聊|联系我|扫码加|转账|发红包|代理|招商|加盟)\s*[:：]?\s*[a-z0-9_\-]{3,}/i, /(.)\1{9,}/];
function normalize(s){ return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/\s+/g,' ').trim(); }
function checkText(t){
  t = normalize(t);
  if (t.length < LIMITS.MIN_LEN || t.length > LIMITS.MAX_LEN) return { ok:false, reason:'内容长度不符合要求' };
  const lower = t.toLowerCase();
  if (BLOCK_WORDS.some(w => lower.indexOf(w) !== -1)) return { ok:false, reason:'内容包含不适宜展示的词语' };
  if (BLOCK_PATTERNS.some(p => p.test(t))) return { ok:false, reason:'请勿填写联系方式、链接或重复字符' };
  return { ok:true, text:t };
}
function checkNick(n){
  n = normalize(n);
  if (n.length < LIMITS.NICK_MIN || n.length > LIMITS.NICK_MAX) return { ok:false, reason:'称呼长度不符合要求' };
  if (/\d{3,}|[a-z0-9-]+\.(com|cn|net)/i.test(n)) return { ok:false, reason:'称呼不能包含联系方式' };
  return { ok:true, text:n };
}

let state = {
  topic: '如果城市里能多一个地方，你想要它是什么样？',
  ideas: [
    { id:'s1', text:'想要一个下班后能发呆、不用消费的屋顶', tag:'想法', author:'阿岚', echo:42, team:6, claimed:false, ts:0 },
    { id:'s2', text:'周末找人一起把老小区的空地改成小花园', tag:'需求', author:'小满', echo:38, team:4, claimed:true, teamMembers:['阿岚','栗子','南风'], ts:0 },
    { id:'s3', text:'有没有人愿意交换技能：我教摄影，想学做饭', tag:'找人', author:'栗子', echo:27, team:3, claimed:false, ts:0 },
    { id:'s4', text:'希望城市里有一面可以随便写错话的墙', tag:'想法', author:'南风', echo:23, team:2, claimed:false, ts:0 },
    { id:'s5', text:'求一个能安静待着、不推销的角落', tag:'需求', author:'柚子', echo:19, team:1, claimed:false, ts:0 },
    { id:'s6', text:'公司楼下缺一张能坐 6 个人的长桌', tag:'吐槽', author:'老周', echo:15, team:0, claimed:false, ts:0 },
    { id:'s7', text:'想做一场素人放映会，缺一块幕布', tag:'需求', author:'阿岑', echo:12, team:2, claimed:false, ts:0 },
    { id:'s8', text:'把闲置的旧书放到广场，谁想看谁拿', tag:'想法', author:'木木', echo:9, team:1, claimed:false, ts:0 }
  ],
  activity: [
    { id:'a1', kind:'claim', by:'阿岚', text:'认领了「周末找人一起把老小区的空地改成小花园」', ts:0 },
    { id:'a2', kind:'join', by:'栗子', text:'加入了「周末找人一起把老小区的空地改成小花园」的组队', ts:0 }
  ]
};
/* 与 js/core.js 保持一致的规则：活动流水与组队名单仅存匿名昵称 */
function log(kind, by, text){
  state.activity.unshift({ id:require('crypto').randomBytes(8).toString('hex'), kind, by:String(by||'路过的人').slice(0,8), text:String(text||'').slice(0,60), ts:Date.now() });
  if (state.activity.length > 50) state.activity.length = 50;
}
function applyEvent(ev){
  const p = ev.payload || {};
  switch (ev.type) {
    case 'idea:add': {
      if (!p.idea || state.ideas.some(o => o.text === p.idea.text)) return false;
      p.idea.teamMembers = p.idea.teamMembers || [];
      state.ideas.unshift(p.idea);
      if (state.ideas.length > LIMITS.MAX_IDEAS) state.ideas.length = LIMITS.MAX_IDEAS;
      log('add', p.idea.author, '挂出了「' + p.idea.text.slice(0,18) + '」');
      return true;
    }
    case 'idea:echo': {
      const o = state.ideas.find(x => x.id === p.id);
      if (!o) return false;
      o.echo = (o.echo||0)+1;
      if (p.by) log('echo', p.by, '点亮了「' + o.text.slice(0,14) + '」');
      return true;
    }
    case 'idea:claim': {
      const o = state.ideas.find(x => x.id === p.id);
      if (!o) return false;
      const by = String(p.by||'路过的人').slice(0,8);
      o.teamMembers = o.teamMembers || [];
      o.team = (o.team||0)+1;
      if (o.teamMembers.indexOf(by) === -1) o.teamMembers.push(by);
      if (o.teamMembers.length > 30) o.teamMembers.length = 30;
      if (!o.claimed) { o.claimed = true; log('claim', by, '认领了「' + o.text.slice(0,18) + '」'); }
      else log('join', by, '加入了「' + o.text.slice(0,18) + '」的组队');
      return true;
    }
    case 'idea:remove': state.ideas = state.ideas.filter(o => o.id !== p.id); log('remove','房主','下架了一条内容'); return true;
    case 'topic:set': if (p.topic) { state.topic = normalize(p.topic).slice(0,60); log('topic','房主','更新了本期议题'); return true; } return false;
    default: return false;
  }
}

/* 不保存连接标识、不记录来源 IP，仅维护内存中的在线计数与限流时间戳 */
const clients = new Set();
function presence(){ const n = clients.size; broadcast({ type:'presence', payload:{ online:n } }); }
function broadcast(msg){ const s = JSON.stringify(msg); clients.forEach(c => { if (c.readyState === 1) c.send(s); }); }

/* 同时托管前端静态页：一次部署即可得到「前端 + WebSocket」完整可用实例。
 * 采用白名单，避免路径穿越；不提供目录浏览与任意文件读取。 */
const STATIC = {
  '/': ['index.html','text/html; charset=utf-8'],
  '/index.html': ['index.html','text/html; charset=utf-8'],
  '/phone.html': ['phone.html','text/html; charset=utf-8'],
  '/terms.html': ['terms.html','text/html; charset=utf-8'],
  '/css/style.css': ['css/style.css','text/css; charset=utf-8'],
  '/js/core.js': ['js/core.js','text/javascript; charset=utf-8'],
  '/js/screen.js': ['js/screen.js','text/javascript; charset=utf-8'],
  '/js/phone.js': ['js/phone.js','text/javascript; charset=utf-8'],
  '/LICENSE': ['LICENSE','text/plain; charset=utf-8'],
  '/README.md': ['README.md','text/plain; charset=utf-8'],
  '/SECURITY.md': ['SECURITY.md','text/plain; charset=utf-8']
};
const server = http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  if (p === '/healthz') {
    res.writeHead(200, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
    res.end(JSON.stringify({ ok:true, service:'echo-square-relay', online:clients.size, ideas:state.ideas.length }));
    return;
  }
  const f = STATIC[p];
  if (f) {
    const file = path.join(ROOT, f[0]);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type':f[1], 'Cache-Control':'no-cache' });
    fs.createReadStream(file).pipe(res);
    return;
  }
  res.writeHead(404); res.end();
});
const wss = new WebSocketServer({ server, path:'/ws', maxPayload: 4096, verifyClient: (info, done) => {
  if (!ALLOW_ORIGIN) return done(true);
  return done(info.origin === ALLOW_ORIGIN);
}});

wss.on('connection', (ws) => {
  if (clients.size >= LIMITS.MAX_ROOM_USERS) { ws.close(1013, 'room full'); return; }
  clients.add(ws);
  const rate = [];
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.send(JSON.stringify({ type:'state', payload:state }));
  presence();

  ws.on('message', (raw) => {
    let msg; try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!msg || typeof msg.type !== 'string') return;
    const p = msg.payload || {};
    const replyError = (reason) => ws.send(JSON.stringify({ type:'error', payload:{ reason } }));

    /* 通用轻量防刷；发布行为另有 15 秒冷却与每分钟 5 条的严格限制 */
    const now = Date.now();
    if (ws._last && now - ws._last < 1200) return replyError('操作太快，请稍候');
    while (rate.length && now - rate[0] > 60000) rate.shift();

    let ev = null;
    switch (msg.type) {
      case 'idea:add': {
        if (rate.length >= LIMITS.MAX_PER_MINUTE || (rate.length && now - rate[rate.length-1] < LIMITS.COOLDOWN_MS)) {
          return replyError('发布太频繁，请稍候');
        }
        const t = checkText(p.idea && p.idea.text);
        if (!t.ok) return replyError(t.reason);
        const n = checkNick(p.idea.author || '路过的人');
        if (!n.ok) return replyError(n.reason);
        if (!/^[a-f0-9]{8,32}$/.test(p.idea.id || '')) return replyError('标识不合法');
        if (LIMITS.TAGS.indexOf(p.idea.tag) === -1) return replyError('标签不合法');
        ev = { type:'idea:add', payload:{ idea:{
          id:p.idea.id, text:t.text, tag:p.idea.tag, author:n.text,
          echo:0, team:0, claimed:false, ts:Date.now(), cid:String(p.idea.cid||'').slice(0,32)
        }}};
        break;
      }
      case 'idea:echo':
      case 'idea:claim': {
        if (typeof p.id !== 'string' || p.id.length > 40) return replyError('标识不合法');
        let by = '路过的人';
        if (p.by) { const n = checkNick(p.by); if (!n.ok) return replyError(n.reason); by = n.text; }
        ev = { type:msg.type, payload:{ id:p.id, by } };
        break;
      }
      case 'idea:remove':
      case 'topic:set':
        if (!ADMIN_TOKEN || p.token !== ADMIN_TOKEN) return replyError('仅房主可执行该操作');
        if (msg.type === 'idea:remove' && (typeof p.id !== 'string' || p.id.length > 40)) return replyError('标识不合法');
        ev = { type:msg.type, payload: msg.type === 'idea:remove' ? { id:p.id } : { topic:p.topic } };
        break;
      default: return;
    }
    ws._last = now;
    if (ev.type === 'idea:add') rate.push(now);
    if (applyEvent(ev)) broadcast({ type:'event', payload:ev });
  });

  ws.on('close', () => { clients.delete(ws); presence(); });
  ws.on('error', () => {});
});
const hb = setInterval(() => {
  wss.clients.forEach(c => { if (c.isAlive === false) return c.terminate(); c.isAlive = false; c.ping(); });
}, 30000);
wss.on('close', () => clearInterval(hb));

server.listen(PORT, () => console.log('[echo-square-relay] listening on ' + PORT + ' (memory-only, no logs of user content)'));
