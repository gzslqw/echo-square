/* 大屏渲染层：只读状态 + 只发约定事件，不做任何数据收集
 * 场景卡片按舞台实际尺寸动态排布（安全边距 + 碰撞避免 + 中心避让），
 * 超出容量的想法进入「全部想法」可滚动抽屉，避免相互遮挡。
 */
(function () {
  'use strict';
  var L = Echo.LIMITS;
  var sync = new Echo.EchoSync();
  var $ = function (id) { return document.getElementById(id); };
  var lastFresh = null, detailId = null, curFilter = '全部', curSort = 'new', slots = [];
  var NAMES = ['阿岚','小满','栗子','南风','柚子','老周','阿岑','木木'];
  var COLORS = ['#ffd28a','#aab6ff','#7fe0c0','#f4a6c0','#8fd0ff','#ffc58c'];
  var TAGCLS = { '想法':'t-idea', '需求':'t-need', '找人':'t-find', '吐槽':'t-vent' };
  var TAGZONE = { '想法':'想法树', '需求':'需求集市', '找人':'放映角', '吐槽':'长椅区' };
  var KINDTXT = { add:'发布', echo:'共鸣', claim:'认领', join:'组队', remove:'下架', topic:'议题' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
  }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('on'); }, 2800);
  }
  function danmu(text) {
    var d = document.createElement('div');
    d.className = 'danmu'; d.textContent = text;
    d.style.left = '100%'; d.style.top = (8 + Math.random() * 76) + '%';
    d.style.animationDuration = (9 + Math.random() * 4) + 's';
    $('danmu').appendChild(d);
    setTimeout(function () { d.remove(); }, 14000);
  }
  function hhmm(ts) {
    if (!ts) return '示例';
    var d = new Date(ts);
    return ('0'+d.getHours()).slice(-2) + ':' + ('0'+d.getMinutes()).slice(-2);
  }

  /* ---- 自适应边界：按舞台像素计算互不重叠的安全槽位 ---- */
  function computeSlots() {
    var st = $('stage'), w = st.clientWidth, h = st.clientHeight;
    if (!w || !h) return [];
    var cardW = Math.min(210, Math.max(160, window.innerWidth * 0.13));
    var cardH = 116, pad = 16, gapX = cardW * 1.28, gapY = cardH * 1.32;
    var cols = Math.max(1, Math.floor((w - pad * 2) / gapX));
    var rows = Math.max(1, Math.floor((h - pad * 2) / gapY));
    var stepX = cols > 1 ? (w - pad * 2 - cardW) / (cols - 1) : 0;
    var stepY = rows > 1 ? (h - pad * 2 - cardH) / (rows - 1) : 0;
    var out = [], cx = w / 2, cy = h / 2, keepOut = Math.min(w, h) * 0.15;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var x = pad + c * stepX, y = pad + r * stepY;
        if (x + cardW > w - pad || y + cardH > h - pad) continue;
        /* 避让中心共鸣池，保证场景主视觉可见 */
        if (Math.abs(x + cardW/2 - cx) < keepOut + cardW/3 && Math.abs(y + cardH/2 - cy) < keepOut + cardH/3) continue;
        out.push([Math.round(x), Math.round(y)]);
      }
    }
    return out.slice(0, 12);
  }

  function renderAvatars() {
    $('avatars').innerHTML = NAMES.map(function (n, i) {
      var x = 12 + ((i * 17) % 76), y = 16 + ((i * 13) % 66);
      return '<div class="avatar" data-name="' + esc(n) + '" style="left:' + x + '%;top:' + y + '%;background:' + COLORS[i%6] +
        ';--dx:' + ((i%2?1:-1)*(10+i*2)) + 'px;--dy:' + ((i%3?-1:1)*(8+i)) + 'px;animation-delay:-' + (i*1.3) + 's">' + esc(n[0]) + '</div>';
    }).join('');
  }
  function renderIdeas() {
    slots = computeSlots();
    var list = sync.state.ideas.slice(0, slots.length), html = '';
    list.forEach(function (o, i) {
      html += '<div class="idea ' + (lastFresh === o.id ? 'fresh' : '') + '" data-id="' + esc(o.id) +
        '" style="left:' + slots[i][0] + 'px;top:' + slots[i][1] + 'px" ' +
        (lastFresh === o.id ? '' : 'animation-delay:-' + (i%6) + 's') + '>' +
        '<span class="tag ' + (TAGCLS[o.tag]||'t-idea') + '">' + esc(o.tag) + '</span>' +
        '<div class="txt">' + esc(o.text) + '</div>' +
        '<div class="foot"><span>' + esc(o.author) + (o.claimed ? ' · 组队中' : '') + '</span>' +
        '<span><b>' + (o.echo||0) + '</b> 共鸣</span><span class="report" data-report="' + esc(o.id) + '">举报</span></div></div>';
    });
    $('ideas').innerHTML = html;
    bindCards($('ideas'));
    $('allCount').textContent = sync.state.ideas.length;
    lastFresh = null;
  }
  function bindCards(root) {
    root.querySelectorAll('.idea').forEach(function (el) {
      el.onclick = function (e) { if (!e.target.dataset.report) openDetail(el.dataset.id); };
    });
    root.querySelectorAll('[data-report]').forEach(function (el) {
      el.onclick = function (e) {
        e.stopPropagation();
        sync.send('idea:remove', { id: el.dataset.report });
        toast('已提交举报并下架该条内容');
      };
    });
  }
  function renderHot() {
    var top = sync.state.ideas.slice().sort(function (a,b) { return (b.echo||0)-(a.echo||0); }).slice(0,4);
    $('hot').innerHTML = top.map(function (o,i) {
      return '<div class="hotitem" data-id="' + esc(o.id) + '"><div class="rank">' + (i+1) + '</div><p>' + esc(o.text) + '</p><span>' + (o.echo||0) + '</span></div>';
    }).join('');
    $('hot').querySelectorAll('.hotitem').forEach(function (el) { el.onclick = function () { openDetail(el.dataset.id); }; });
  }
  function renderTeam() {
    var claimed = sync.state.ideas.filter(function (o) { return o.claimed; });
    $('teamCount').textContent = claimed.length + ' 组';
    $('teamList').innerHTML = claimed.length ? claimed.map(function (o) {
      var mem = o.teamMembers || [];
      var chips = mem.slice(0,4).map(function (m) { return '<span class="mchip">' + esc(m) + '</span>'; }).join('');
      if (mem.length > 4) chips += '<span class="mchip more">+' + (mem.length-4) + '</span>';
      if (!chips) chips = '<span class="mchip more">暂无昵称</span>';
      return '<div class="teamitem" data-id="' + esc(o.id) + '"><p>' + esc(o.text) + '</p>' +
        '<div class="teamrow"><div class="members">' + chips + '</div><span class="teamnum">' + (o.team||0) + ' 人想做</span></div></div>';
    }).join('') : '<div class="empty">还没有被认领的需求。点开任意卡片，选「我来认领」，这里就会出现组队名单。</div>';
    $('teamList').querySelectorAll('.teamitem').forEach(function (el) { el.onclick = function () { openDetail(el.dataset.id); }; });
  }
  function renderFeed() {
    var acts = sync.state.activity || [];
    $('feed').innerHTML = acts.length ? acts.map(function (a) {
      return '<div class="feeditem"><span class="k ' + esc(a.kind) + '">' + (KINDTXT[a.kind]||'动态') + '</span>' +
        '<span><b style="color:#dfe6ff;font-weight:600">' + esc(a.by) + '</b> ' + esc(a.text) + '</span>' +
        '<time>' + hhmm(a.ts) + '</time></div>';
    }).join('') : '<div class="empty">还没有动态。发布、共鸣或认领后，这里会按时间滚动记录。</div>';
  }
  function renderBars() {
    var total = sync.state.ideas.length || 1;
    var colors = { '想法':'#6f7dff', '需求':'#ffb36c', '找人':'#3fc9a4', '吐槽':'#e97ca0' };
    $('bars').innerHTML = L.TAGS.map(function (t) {
      var n = sync.state.ideas.filter(function (o) { return o.tag === t; }).length;
      var pct = Math.round(n / total * 100);
      return '<div class="barrow"><i>' + t + '</i><div class="bartrack"><div class="barfill" style="width:' + pct + '%;background:' + colors[t] + '"></div></div><b>' + pct + '%</b></div>';
    }).join('');
    $('happen').innerHTML = '本期 <b>' + sync.state.ideas.length + '</b> 个念头 · <b>' +
      sync.state.ideas.filter(function (o) { return o.claimed; }).length + '</b> 组组队 · 场景展示 <b>' + slots.length + '</b> 张，其余在「全部想法」<br>' +
      (sync.mode === 'live' ? '联机模式 · 由自托管服务同步，跨设备可见' : '演示模式 · 数据仅存本机浏览器，仅同源标签联动') + '<br>演示数据为虚构示例，请勿填写个人信息';
  }
  function renderDrawer() {
    var list = sync.state.ideas.filter(function (o) { return curFilter === '全部' || o.tag === curFilter; });
    if (curSort === 'hot') list.sort(function (a,b) { return (b.echo||0)-(a.echo||0); });
    else if (curSort === 'team') list.sort(function (a,b) { return (b.team||0)-(a.team||0); });
    else list.sort(function (a,b) { return (b.ts||0)-(a.ts||0); });
    $('drawerCount').textContent = '共 ' + list.length + ' 条';
    $('drawerList').innerHTML = list.length ? list.map(function (o) {
      return '<div class="ditem"><div class="dtop"><span class="dtag ' + (TAGCLS[o.tag]||'t-idea') + '">' + esc(o.tag) + '</span>' +
        '<span class="dtime">' + (o.claimed ? '组队中 · ' : '待认领 · ') + hhmm(o.ts) + '</span></div>' +
        '<div class="dtxt">' + esc(o.text) + '</div>' +
        '<div class="dacts"><span>' + esc(o.author) + '</span><span><b>' + (o.echo||0) + '</b> 共鸣</span><span><b>' + (o.team||0) + '</b> 人想做</span>' +
        '<span class="sp"></span><button data-act="echo" data-id="' + esc(o.id) + '">点亮</button>' +
        '<button data-act="claim" data-id="' + esc(o.id) + '">' + (o.claimed ? '加入组队' : '认领') + '</button>' +
        '<button data-act="report" data-id="' + esc(o.id) + '">举报</button></div></div>';
    }).join('') : '<div class="empty">这个标签下还没有内容。</div>';
    $('drawerList').querySelectorAll('[data-act]').forEach(function (el) {
      el.onclick = function () {
        var id = el.dataset.id, act = el.dataset.act;
        if (act === 'echo') sync.send('idea:echo', { id:id, by:'大屏' });
        if (act === 'claim') sync.send('idea:claim', { id:id, by:'大屏' });
        if (act === 'report') { sync.send('idea:remove', { id:id }); toast('已提交举报并下架'); }
      };
    });
  }
  function renderTop() {
    $('topic').textContent = sync.state.topic;
    $('online').textContent = sync.online;
    var m = $('mode');
    m.textContent = sync.mode === 'live' ? '联机模式' : '演示模式';
    m.className = 'mode ' + sync.mode;
    $('joinHint').textContent = sync.mode === 'live' ? '跨设备实时同步已开启' : '仅本机同源标签联动 · 数据存本机';
  }
  function renderAll(ev) {
    if (ev && ev.type === 'idea:add' && ev.payload && ev.payload.idea) lastFresh = ev.payload.idea.id;
    renderIdeas(); renderHot(); renderTeam(); renderFeed(); renderBars(); renderTop(); renderDrawer();
    if (detailId) openDetail(detailId, true);
  }
  function openDetail(id, silent) {
    var o = sync.state.ideas.filter(function (x) { return x.id === id; })[0];
    if (!o) { $('detail').classList.remove('on'); detailId = null; return; }
    detailId = id;
    $('dtag').textContent = o.tag;
    $('dtag').className = 'tag ' + (TAGCLS[o.tag]||'t-idea');
    $('dtext').textContent = o.text;
    $('dmeta').textContent = '由「' + o.author + '」挂在' + (TAGZONE[o.tag]||'广场') + ' · 房间 ' + L.ROOM + ' · ' + hhmm(o.ts);
    $('decho').textContent = o.echo || 0;
    $('dteam').textContent = o.team || 0;
    $('dstate').textContent = o.claimed ? '组队中' : '待认领';
    $('dclaimBtn').textContent = o.claimed ? '加入组队' : '我来认领';
    var mem = o.teamMembers || [];
    $('dmembers').innerHTML = '<b>组队名单（' + mem.length + ' 人）</b><div class="members">' +
      (mem.length ? mem.map(function (m) { return '<span class="mchip">' + esc(m) + '</span>'; }).join('')
                  : '<span class="mchip more">还没有人认领，点下方按钮成为第一个</span>') + '</div>';
    if (!silent) $('detail').classList.add('on');
  }
  $('dclose').onclick = function () { $('detail').classList.remove('on'); detailId = null; };
  $('dechoBtn').onclick = function () { if (detailId) sync.send('idea:echo', { id: detailId, by: '大屏' }); };
  $('dclaimBtn').onclick = function () { if (detailId) sync.send('idea:claim', { id: detailId, by: '大屏' }); };

  /* 抽屉交互 */
  $('btnAll').onclick = function () { $('drawer').classList.add('on'); renderDrawer(); };
  $('drawerClose').onclick = function () { $('drawer').classList.remove('on'); };
  $('filters').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    this.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
    b.classList.add('on'); curFilter = b.dataset.f; renderDrawer();
  };
  $('sortBy').onchange = function () { curSort = this.value; renderDrawer(); };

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
  var rz;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { renderIdeas(); renderBars(); }, 160); });

  sync.on(function (ev) {
    if (ev.type === 'ready' || ev.type === 'state' || ev.type === 'offline') { renderAll(ev); return; }
    if (ev.type === 'presence') { renderTop(); return; }
    if (ev.type === 'error') { toast(ev.payload && ev.payload.reason ? ev.payload.reason : '操作未被接受'); return; }
    renderAll(ev);
    if (ev.type === 'idea:add' && ev.payload.idea) {
      danmu(ev.payload.idea.author + '：' + ev.payload.idea.text.slice(0, 18));
      toast('新想法已上墙 · 可在「全部想法」和活动流水中查看');
    }
    if (ev.type === 'idea:echo') danmu('有人点亮了一条想法');
    if (ev.type === 'idea:claim') {
      var act = (sync.state.activity || [])[0];
      danmu(act ? act.by + (act.kind === 'join' ? ' 加入了组队' : ' 认领了一个需求') : '有人认领了需求');
      toast(act ? act.by + (act.kind === 'join' ? ' 已加入组队，名单见右侧「组队与认领」' : ' 已认领，名单见右侧「组队与认领」') : '组队信息已更新');
    }
    if (ev.type === 'idea:remove') danmu('一条内容已下架');
  });
  renderAvatars(); clock(); setInterval(clock, 30000);
  sync.start();
  $('phoneLink').href = 'phone.html' + (sync.wsUrl ? '?ws=' + encodeURIComponent(sync.wsUrl) : '');
  if (new URLSearchParams(location.search).get('all') === '1') $('drawer').classList.add('on');
  setTimeout(function () { danmu('手机打开 phone.html 就能参与'); }, 1200);
})();
