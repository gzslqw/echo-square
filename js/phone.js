/* 手机端交互：校验 → 发布 → 由同步层投到大屏 */
(function () {
  'use strict';
  var L = Echo.LIMITS;
  var sync = new Echo.EchoSync();
  var $ = function (id) { return document.getElementById(id); };
  var curTag = '想法';
  var TAGCLS = { '想法':'t-idea', '需求':'t-need', '找人':'t-find', '吐槽':'t-vent' };
  var CID_KEY = 'echo_square_cid', NICK_KEY = 'echo_square_nick';
  var cid, nick;
  try {
    cid = localStorage.getItem(CID_KEY);
    if (!cid) { cid = Echo.uid(); localStorage.setItem(CID_KEY, cid); }
    nick = localStorage.getItem(NICK_KEY) || '';
  } catch (e) { cid = Echo.uid(); nick = ''; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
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
        '<p>' + esc(o.text) + '<small>' + (o.claimed ? '已上墙 · 已被认领' : '已上墙 · 共鸣 ' + (o.echo||0)) + '</small></p>' +
        '<span class="echo">' + (o.echo||0) + '</span></div>';
    }).join('') : '<div class="p-mine"><p style="color:#8b96ab;font-size:12px">还没有挂出念头，写一句试试。</p></div>';
  }
  function renderTop() {
    $('ponline').textContent = sync.online + ' 人在场';
    $('pmode').textContent = sync.mode === 'live' ? '联机模式' : '演示模式';
    $('proom').textContent = '房间 ' + L.ROOM + ' · 演示数据为虚构示例';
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
    var author = nick || '路过的人';
    sync.send('idea:add', { idea: {
      id: Echo.uid(), text: r.text, tag: curTag, author: author,
      echo: 0, team: 0, claimed: false, ts: Date.now(), cid: cid
    }});
    $('pinput').value = ''; $('count').textContent = '0';
    toast('已投上大屏，看看那片空地');
  };
  $('btnScreen').onclick = function () {
    window.open('index.html' + (sync.wsUrl ? '?ws=' + encodeURIComponent(sync.wsUrl) : ''), '_blank');
  };
  $('btnWs').onclick = function () {
    var cur = sync.wsUrl || '';
    var v = window.prompt('输入自托管 WebSocket 地址（留空则回到演示模式）\n例如 wss://your-host/ws', cur);
    if (v === null) return;
    v = v.trim();
    try {
      if (v) localStorage.setItem(Echo.WS_KEY, v); else localStorage.removeItem(Echo.WS_KEY);
    } catch (e) {}
    location.href = 'phone.html' + (v ? '?ws=' + encodeURIComponent(v) : '');
  };
  $('btnClear').onclick = function () {
    if (!confirm('清空本机浏览器的昵称与演示数据？不会删除服务端数据。')) return;
    try { localStorage.removeItem(CID_KEY); localStorage.removeItem(NICK_KEY); } catch (e) {}
    sync.reset(); $('nick').value = '';
    toast('本机数据已清空');
  };

  sync.on(function (ev) {
    renderTop(); renderMine();
    if (ev.type === 'error') toast(ev.payload && ev.payload.reason ? ev.payload.reason : '操作未被接受');
    if (ev.type === 'offline') toast('联机已断开，正在重连');
  });
  renderClock(); setInterval(renderClock, 30000);
  sync.start();
  renderTop(); renderMine();
})();
