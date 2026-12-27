/* 大屏渲染层：只读状态 + 只发约定事件，不做任何数据收集 */
(function () {
  'use strict';
  var L = Echo.LIMITS;
  var sync = new Echo.EchoSync();
  var $ = function (id) { return document.getElementById(id); };
  var lastFresh = null, detailId = null;
  var RING = [[4,18],[27,14],[70,16],[78,40],[70,67],[46,74],[17,71],[4,44]];
  var EXTRA = [[28,39],[50,18],[28,68],[50,68],[6,66],[78,63]];
  var NAMES = ['阿岚','小满','栗子','南风','柚子','老周','阿岑','木木'];
  var COLORS = ['#ffd28a','#aab6ff','#7fe0c0','#f4a6c0','#8fd0ff','#ffc58c'];
  var TAGCLS = { '想法':'t-idea', '需求':'t-need', '找人':'t-find', '吐槽':'t-vent' };
  var TAGZONE = { '想法':'想法树', '需求':'需求集市', '找人':'放映角', '吐槽':'长椅区' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
  }
  function posOf(index) {
    if (index < RING.length) return RING[index];
    return EXTRA[(index - RING.length) % EXTRA.length];
  }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }
  function danmu(text) {
    var d = document.createElement('div');
    d.className = 'danmu'; d.textContent = text;
    d.style.left = '100%'; d.style.top = (8 + Math.random() * 76) + '%';
    d.style.animationDuration = (9 + Math.random() * 4) + 's';
    $('danmu').appendChild(d);
    setTimeout(function () { d.remove(); }, 14000);
  }

  function renderAvatars() {
    $('avatars').innerHTML = NAMES.map(function (n, i) {
      var x = 12 + ((i * 17) % 76), y = 16 + ((i * 13) % 66);
      return '<div class="avatar" data-name="' + esc(n) + '" style="left:' + x + '%;top:' + y + '%;background:' + COLORS[i%6] +
        ';--dx:' + ((i%2?1:-1)*(10+i*2)) + 'px;--dy:' + ((i%3?-1:1)*(8+i)) + 'px;animation-delay:-' + (i*1.3) + 's">' + esc(n[0]) + '</div>';
    }).join('');
  }
  function renderIdeas() {
    var s = sync.state, html = '';
    s.ideas.forEach(function (o, i) {
      var p = posOf(i);
      html += '<div class="idea ' + (lastFresh === o.id ? 'fresh' : '') + '" data-id="' + esc(o.id) + '" style="left:' + p[0] + '%;top:' + p[1] + '%" ' +
        (lastFresh === o.id ? '' : 'animation-delay:-' + (i%6) + 's') + '>' +
        '<span class="tag ' + (TAGCLS[o.tag]||'t-idea') + '">' + esc(o.tag) + '</span>' +
        '<div class="txt">' + esc(o.text) + '</div>' +
        '<div class="foot"><span>' + esc(o.author) + (o.claimed ? ' · 已被认领' : '') + '</span>' +
        '<span><b>' + (o.echo||0) + '</b> 共鸣</span><span class="report" data-report="' + esc(o.id) + '">举报</span></div></div>';
    });
    $('ideas').innerHTML = html;
    $('ideas').querySelectorAll('.idea').forEach(function (el) {
      el.onclick = function (e) {
        if (e.target.dataset.report) return;
        openDetail(el.dataset.id);
      };
    });
    $('ideas').querySelectorAll('[data-report]').forEach(function (el) {
      el.onclick = function (e) {
        e.stopPropagation();
        sync.send('idea:remove', { id: el.dataset.report });
        toast('已提交举报并下架该条内容');
      };
    });
    lastFresh = null;
  }
  function renderHot() {
    var top = sync.state.ideas.slice().sort(function (a,b) { return (b.echo||0)-(a.echo||0); }).slice(0,4);
    $('hot').innerHTML = top.map(function (o,i) {
      return '<div class="hotitem" data-id="' + esc(o.id) + '"><div class="rank">' + (i+1) + '</div><p>' + esc(o.text) + '</p><span>' + (o.echo||0) + '</span></div>';
    }).join('');
    $('hot').querySelectorAll('.hotitem').forEach(function (el) { el.onclick = function () { openDetail(el.dataset.id); }; });
  }
  function renderBars() {
    var total = sync.state.ideas.length || 1;
    var colors = { '想法':'#6f7dff', '需求':'#ffb36c', '找人':'#3fc9a4', '吐槽':'#e97ca0' };
    $('bars').innerHTML = L.TAGS.map(function (t) {
      var n = sync.state.ideas.filter(function (o) { return o.tag === t; }).length;
      var pct = Math.round(n / total * 100);
      return '<div class="barrow"><i>' + t + '</i><div class="bartrack"><div class="barfill" style="width:' + pct + '%;background:' + colors[t] + '"></div></div><b>' + pct + '%</b></div>';
    }).join('');
    $('happen').innerHTML = '本期已挂出 <b>' + sync.state.ideas.length + '</b> 个念头 · <b>' +
      sync.state.ideas.filter(function (o) { return o.claimed; }).length + '</b> 个被认领<br>' +
      (sync.mode === 'live' ? '联机模式 · 由自托管服务同步' : '演示模式 · 数据仅存本机浏览器') + '<br>演示数据为虚构示例，请勿填写个人信息';
  }
  function renderTop() {
    $('topic').textContent = sync.state.topic;
    $('online').textContent = sync.online;
    var m = $('mode');
    m.textContent = sync.mode === 'live' ? '联机模式' : '演示模式';
    m.className = 'mode ' + sync.mode;
    $('joinHint').textContent = sync.mode === 'live' ? '跨设备实时同步已开启' : '同源多标签可实时联动';
  }
  function renderAll(ev) {
    if (ev && ev.type === 'idea:add' && ev.payload && ev.payload.idea) lastFresh = ev.payload.idea.id;
    renderIdeas(); renderHot(); renderBars(); renderTop();
    if (detailId) openDetail(detailId, true);
  }
  function openDetail(id, silent) {
    var o = sync.state.ideas.filter(function (x) { return x.id === id; })[0];
    if (!o) { $('detail').classList.remove('on'); detailId = null; return; }
    detailId = id;
    $('dtag').textContent = o.tag;
    $('dtag').className = 'tag ' + (TAGCLS[o.tag]||'t-idea');
    $('dtext').textContent = o.text;
    $('dmeta').textContent = '由「' + o.author + '」挂在' + (TAGZONE[o.tag]||'广场') + ' · 房间 ' + L.ROOM;
    $('decho').textContent = o.echo || 0;
    $('dteam').textContent = o.team || 0;
    $('dstate').textContent = o.claimed ? '已认领' : '待认领';
    $('dclaimBtn').textContent = o.claimed ? '加入组队' : '我来认领';
    if (!silent) $('detail').classList.add('on');
  }
  $('dclose').onclick = function () { $('detail').classList.remove('on'); detailId = null; };
  $('dechoBtn').onclick = function () { if (detailId) sync.send('idea:echo', { id: detailId }); };
  $('dclaimBtn').onclick = function () { if (detailId) sync.send('idea:claim', { id: detailId }); };

  $('phoneLink').href = 'phone.html' + (sync.wsUrl ? '?ws=' + encodeURIComponent(sync.wsUrl) : '');
  $('copyLink').onclick = function () {
    var url = location.origin + location.pathname.replace(/index\.html$/, '') + $('phoneLink').getAttribute('href');
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('已复制：' + url); }, function () { toast('链接：' + url); });
    else toast('链接：' + url);
  };
  $('clearData').onclick = function () {
    if (!confirm('清空本机浏览器中的演示数据？此操作不可恢复，不会删除服务端数据。')) return;
    sync.reset(); renderAll({ type: 'state' }); toast('本地演示数据已清空');
  };
  function clock() {
    var d = new Date();
    $('clock').textContent = ('0'+d.getHours()).slice(-2) + ':' + ('0'+d.getMinutes()).slice(-2);
  }

  sync.on(function (ev) {
    if (ev.type === 'ready' || ev.type === 'state' || ev.type === 'offline') { renderAll(ev); return; }
    if (ev.type === 'presence') { renderTop(); return; }
    if (ev.type === 'error') { toast(ev.payload && ev.payload.reason ? ev.payload.reason : '操作未被接受'); return; }
    renderAll(ev);
    if (ev.type === 'idea:add' && ev.payload.idea) danmu(ev.payload.idea.author + '：' + ev.payload.idea.text.slice(0, 18));
    if (ev.type === 'idea:echo') danmu('有人点亮了一条想法');
    if (ev.type === 'idea:claim') danmu('有个需求被认领了');
    if (ev.type === 'idea:remove') danmu('一条内容已下架');
  });
  renderAvatars(); clock(); setInterval(clock, 30000);
  sync.start();
  $('phoneLink').href = 'phone.html' + (sync.wsUrl ? '?ws=' + encodeURIComponent(sync.wsUrl) : '');
  setTimeout(function () { danmu('手机打开 phone.html 就能参与'); }, 1200);
})();
