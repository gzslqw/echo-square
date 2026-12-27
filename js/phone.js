/* 手机端交互：校验 → 发布 → 由同步层投到大屏
 * 我发布 / 我认领 / 我加入的组队、活动流水、全部想法均可滚动查看。
 */
(function () {
  'use strict';
  var L = Echo.LIMITS;
  var sync = new Echo.EchoSync();
  var $ = function (id) { return document.getElementById(id); };
  var curTag = '想法';
  var TAGCLS = { '想法':'t-idea', '需求':'t-need', '找人':'t-find', '吐槽':'t-vent' };
  var KINDTXT = { add:'发布', echo:'共鸣', claim:'认领', join:'组队', remove:'下架', topic:'议题' };
  var CID_KEY = 'echo_square_cid', NICK_KEY = 'echo_square_nick', ACTS_KEY = 'echo_square_myacts';
  var cid, nick, myActs = [];
  try {
    cid = localStorage.getItem(CID_KEY);
    if (!cid) { cid = Echo.uid(); localStorage.setItem(CID_KEY, cid); }
    nick = localStorage.getItem(NICK_KEY) || '';
    myActs = JSON.parse(localStorage.getItem(ACTS_KEY) || '[]');
    if (!Array.isArray(myActs)) myActs = [];
  } catch (e) { cid = Echo.uid(); nick = ''; myActs = []; }
  function saveActs() { try { localStorage.setItem(ACTS_KEY, JSON.stringify(myActs.slice(0, 50))); } catch (e) {} }
  function act(kind, id) { myActs.unshift({ kind:kind, id:id, ts:Date.now() }); if (myActs.length > 50) myActs.length = 50; saveActs(); }
  function me() { return nick || '路过的人'; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
  }
  function hhmm(ts) {
    if (!ts) return '示例';
    var d = new Date(ts);
    return ('0'+d.getHours()).slice(-2) + ':' + ('0'+d.getMinutes()).slice(-2);
  }
  function toast(msg) {
    var t = $('ptoast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('on'); }, 2800);
  }
  function renderMine() {
    var mine = sync.state.ideas.filter(function (o) { return o.cid === cid; });
    $('mineCount').textContent = mine.length + ' 条';
    $('mine').innerHTML = mine.length ? mine.map(function (o) {
      return '<div class="p-mine"><span class="badge ' + (TAGCLS[o.tag]||'t-idea') + '">' + esc(o.tag) + '</span>' +
        '<p>' + esc(o.text) + '<small>' + (o.claimed ? '已上墙 · 组队中 ' + (o.team||0) + ' 人' : '已上墙 · 共鸣 ' + (o.echo||0)) + '</small></p>' +
        '<span class="echo">' + (o.echo||0) + '</span></div>';
    }).join('') : '<div class="p-mine"><p style="color:#8b96ab;font-size:12px">还没有挂出念头，写一句试试。</p></div>';
  }
  function renderMyTeam() {
    var ids = {};
    myActs.forEach(function (a) { if (a.kind === 'claim' || a.kind === 'join') ids[a.id] = a.kind; });
    var list = sync.state.ideas.filter(function (o) { return ids[o.id]; });
    $('myTeamCount').textContent = list.length + ' 条';
    $('myTeam').innerHTML = list.length ? list.map(function (o) {
      return '<div class="p-team">' + esc(o.text) +
        '<small>' + (ids[o.id] === 'join' ? '我加入了组队' : '我发起认领') + ' · 共 ' + (o.team||0) + ' 人想做 · 成员：' +
        esc((o.teamMembers||[]).join('、') || '仅昵称示例') + '</small></div>';
    }).join('') : '<div class="p-team" style="color:#8b96ab">还没有认领或加入组队。在下方列表点「认领」或「加入组队」，这里就会出现记录。<small>名单只显示匿名昵称</small></div>';
  }
  function renderPTeam() {
    var list = sync.state.ideas;
    $('pTeamCount').textContent = list.length + ' 条 · 可点亮认领';
    $('pTeam').innerHTML = list.length ? list.map(function (o) {
      return '<div class="p-team">' + esc(o.text) +
        '<small>' + esc(o.tag) + ' · ' + esc(o.author) + ' · 共鸣 ' + (o.echo||0) + ' · ' + (o.claimed ? '组队中 ' + (o.team||0) + ' 人' : '待认领') +
        ' &nbsp; <span data-act="echo" data-id="' + esc(o.id) + '" style="color:#5b6cf0;cursor:pointer">点亮</span>' +
        ' · <span data-act="claim" data-id="' + esc(o.id) + '" style="color:#5b6cf0;cursor:pointer">' + (o.claimed ? '加入组队' : '认领') + '</span></small></div>';
    }).join('') : '<div class="p-team" style="color:#8b96ab">广场上还没有想法。</div>';
    $('pTeam').querySelectorAll('[data-act]').forEach(function (el) {
      el.onclick = function () {
        var id = el.dataset.id, o = sync.state.ideas.filter(function (x) { return x.id === id; })[0];
        if (el.dataset.act === 'echo') { sync.send('idea:echo', { id:id, by:me() }); act('echo', id); toast('已点亮，大屏与活动流水会更新'); }
        else { sync.send('idea:claim', { id:id, by:me() }); act(o && o.claimed ? 'join' : 'claim', id); toast(o && o.claimed ? '已加入组队，名单见「我认领 / 加入的」' : '已认领，名单见「我认领 / 加入的」'); }
      };
    });
  }
  function renderPFeed() {
    var acts = sync.state.activity || [];
    $('pFeed').innerHTML = acts.length ? acts.map(function (a) {
      return '<div class="p-feed"><b>' + esc(a.by) + '</b> ' + (KINDTXT[a.kind]||'动态') + '：' + esc(a.text) + '<small>' + hhmm(a.ts) + '</small></div>';
    }).join('') : '<div class="p-feed">还没有动态。</div>';
  }
  function renderTop() {
    $('ponline').textContent = sync.online + ' 人在场';
    $('pmode').textContent = sync.mode === 'live' ? '联机模式' : '演示模式';
    $('proom').textContent = '房间 ' + L.ROOM + ' · ' + (sync.mode === 'live' ? '跨设备同步' : '仅本机同源标签可见') + ' · 虚构示例';
  }
  function renderClock() {
    var d = new Date();
    $('pclock').textContent = ('0'+d.getHours()).slice(-2) + ':' + ('0'+d.getMinutes()).slice(-2) + '  无需登录';
  }

  $('nick').value = nick;
  $('nick').addEventListener('change', function () {
    var r = Echo.checkNick(this.value);
    if (this.value.trim() && !r.ok) { toast(r.reason); this.value = nick; return; }
    nick = r.ok ? r.text : '';
    try { localStorage.setItem(NICK_KEY, nick); } catch (e) {}
  });
  $('tagpick').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    this.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
    b.classList.add('on'); curTag = b.dataset.t;
  };
  $('pinput').addEventListener('input', function () { $('count').textContent = this.value.length; });
  $('psend').onclick = function () {
    var r = Echo.checkText($('pinput').value);
    if (!r.ok) { toast(r.reason); return; }
    var rate = Echo.rateCheck();
    if (!rate.ok) { toast(rate.reason); return; }
    var id = Echo.uid();
    sync.send('idea:add', { idea: {
      id: id, text: r.text, tag: curTag, author: me(),
      echo: 0, team: 0, claimed: false, ts: Date.now(), cid: cid, teamMembers: []
    }});
    act('add', id);
    $('pinput').value = ''; $('count').textContent = '0';
    toast('已投上大屏 · 见「我挂上去的」与活动流水');
  };
  $('btnScreen').onclick = function () {
    window.open('index.html' + (sync.wsUrl ? '?ws=' + encodeURIComponent(sync.wsUrl) : ''), '_blank');
  };
  $('btnWs').onclick = function () {
    var cur = sync.wsUrl || '';
    var v = window.prompt('输入自托管 WebSocket 地址（留空则回到演示模式）\n例如 wss://your-host/ws', cur);
    if (v === null) return;
    v = v.trim();
    try { if (v) localStorage.setItem(Echo.WS_KEY, v); else localStorage.removeItem(Echo.WS_KEY); } catch (e) {}
    location.href = 'phone.html' + (v ? '?ws=' + encodeURIComponent(v) : '');
  };
  $('btnClear').onclick = function () {
    if (!confirm('清空本机浏览器的昵称、操作记录与演示数据？不会删除服务端数据。')) return;
    try { localStorage.removeItem(CID_KEY); localStorage.removeItem(NICK_KEY); localStorage.removeItem(ACTS_KEY); } catch (e) {}
    myActs = []; sync.reset(); $('nick').value = '';
    toast('本机数据已清空');
  };

  sync.on(function (ev) {
    renderTop(); renderMine(); renderMyTeam(); renderPTeam(); renderPFeed();
    if (ev.type === 'error') toast(ev.payload && ev.payload.reason ? ev.payload.reason : '操作未被接受');
    if (ev.type === 'offline') toast('联机已断开，正在重连');
  });
  renderClock(); setInterval(renderClock, 30000);
  sync.start();
  renderTop(); renderMine(); renderMyTeam(); renderPTeam(); renderPFeed();
})();
