(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const kinds = {
    topic: '主题恒星',
    article: '个人长文',
    daily: '每日情报',
    weekly: '每周研究',
    monthly: '月度学报',
  };

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = {
    topic: 'all',
    kind: 'all',
    concept: 'all',
    query: '',
    selected: null,
    hovered: null,
    view: matchMedia('(max-width:700px)').matches ? 'list' : 'constellation',
    physics: !reducedMotion,
    zoom: 1,
    cx: 500,
    cy: 340,
    targetZoom: 1,
    targetCx: 500,
    targetCy: 340,
    fullscreen: false,
  };

  let data;
  let byId;
  let visible = [];
  let visibleIds = new Set();
  let visibleEdges = [];
  let canvas;
  let ctx;
  let miniCanvas;
  let miniCtx;
  let width = 800;
  let height = 640;
  let dpr = 1;
  let rafId = 0;
  let draggedNode = null;
  let isPanning = false;
  let panStart = null;
  let pointerMoved = false;

  // 运行时星体物理状态（平滑插值 + 拖拽弹性联动）
  const sim = new Map();

  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };

  function getPalette() {
    const light = document.body.classList.contains('light');
    return light
      ? {
          bg: '#f7f4ea',
          grid: 'rgba(120, 106, 78, 0.14)',
          axis: 'rgba(125, 91, 32, 0.25)',
          axisText: '#6f6450',
          topic: '#8b631f',
          article: '#3b6855',
          daily: '#8c8062',
          weekly: '#b06422',
          monthly: '#355c7d',
          edgeTopic: 'rgba(138, 122, 92, 0.28)',
          edgeRef: 'rgba(59, 104, 85, 0.52)',
          edgeRel: 'rgba(53, 92, 125, 0.36)',
          edgeFocus: '#8b631f',
          text: '#272219',
          textBg: 'rgba(252, 249, 241, 0.88)',
          muted: '#6d6554',
          nebula: [
            'rgba(181,137,56,0.08)',
            'rgba(65,112,92,0.07)',
            'rgba(62,102,138,0.07)',
            'rgba(155,104,54,0.07)',
            'rgba(122,94,148,0.06)',
          ],
        }
      : {
          bg: '#0d110e',
          grid: 'rgba(205, 194, 164, 0.08)',
          axis: 'rgba(215, 189, 133, 0.22)',
          axisText: '#96988b',
          topic: '#e2c587',
          article: '#8fb3a1',
          daily: '#b8ae90',
          weekly: '#d89a62',
          monthly: '#8ab1cf',
          edgeTopic: 'rgba(188, 169, 126, 0.18)',
          edgeRef: 'rgba(143, 179, 161, 0.42)',
          edgeRel: 'rgba(138, 177, 207, 0.28)',
          edgeFocus: '#ecd192',
          text: '#ecebe2',
          textBg: 'rgba(13, 17, 14, 0.82)',
          muted: '#96988b',
          nebula: [
            'rgba(215,189,133,0.085)',
            'rgba(143,179,161,0.065)',
            'rgba(138,177,207,0.065)',
            'rgba(216,154,98,0.065)',
            'rgba(170,144,200,0.055)',
          ],
        };
  }

  const topicIds = (n) => data.edges.filter((e) => e.kind === 'topic' && e.target === n.id).map((e) => e.source);

  const relationName = (e, id) => {
    if (e.kind === 'related') return '相关讨论 · ' + (e.concepts || []).join(' / ');
    if (e.kind === 'topic') return '归属主题';
    return e.source === id ? '引用了' : '被引用';
  };

  function targetCoords(n) {
    if (state.view === 'timeline') {
      return { x: n.tx ?? n.x, y: n.ty ?? n.y };
    }
    return { x: n.x, y: n.y };
  }

  function nodeRadius(n) {
    if (n.kind === 'topic') return 14;
    const deg = n.degree || 1;
    const base = n.kind === 'article' ? 8.5 : n.kind === 'monthly' ? 8 : n.kind === 'weekly' ? 7 : 5;
    return Math.min(12.5, base + Math.min(deg, 10) * 0.28);
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - width / 2) / state.zoom + state.cx,
      y: (sy - height / 2) / state.zoom + state.cy,
    };
  }

  function worldToScreen(wx, wy) {
    return {
      x: (wx - state.cx) * state.zoom + width / 2,
      y: (wy - state.cy) * state.zoom + height / 2,
    };
  }

  function fitVisible(immediate = false) {
    if (!visible.length) return;
    const pts = visible.map((n) => targetCoords(n));
    const minX = Math.min(...pts.map((p) => p.x)) - 95;
    const maxX = Math.max(...pts.map((p) => p.x)) + 95;
    const minY = Math.min(...pts.map((p) => p.y)) - 75;
    const maxY = Math.max(...pts.map((p) => p.y)) + 85;
    const spanX = Math.max(260, maxX - minX);
    const spanY = Math.max(240, maxY - minY);
    const z = Math.min(1.22, Math.max(0.36, Math.min((width - 44) / spanX, (height - 86) / spanY)));
    state.targetZoom = +z.toFixed(3);
    state.targetCx = (minX + maxX) / 2;
    state.targetCy = (minY + maxY) / 2;
    if (immediate) {
      state.zoom = state.targetZoom;
      state.cx = state.targetCx;
      state.cy = state.targetCy;
    }
  }

  function focusNode(n) {
    if (!n) return;
    const p = sim.get(n.id) || targetCoords(n);
    state.targetCx = p.x;
    state.targetCy = p.y;
    if (state.targetZoom < 0.95) state.targetZoom = 1.08;
  }

  function filterData() {
    const content = data.nodes.filter((n) => {
      if (n.kind === 'topic') return false;
      if (state.kind !== 'all' && n.kind !== state.kind) return false;
      if (state.topic !== 'all' && !topicIds(n).includes(state.topic)) return false;
      if (state.concept !== 'all' && !(n.concepts || []).includes(state.concept)) return false;
      if (state.query) {
        const topicsText = topicIds(n)
          .map((id) => byId.get(id)?.title || '')
          .join(' ');
        const conceptsText = (n.concepts || []).join(' ');
        const haystack = `${n.title} ${n.summary} ${topicsText} ${conceptsText}`.toLowerCase();
        if (!haystack.includes(state.query)) return false;
      }
      return true;
    });

    const activeTopics = new Set(content.flatMap(topicIds));
    visible = [
      ...data.nodes.filter(
        (n) => n.kind === 'topic' && activeTopics.has(n.id) && (state.topic === 'all' || n.id === state.topic)
      ),
      ...content,
    ];
    visibleIds = new Set(visible.map((n) => n.id));
    visibleEdges = data.edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
    if (state.selected && !visibleIds.has(state.selected)) state.selected = null;

    const countEl = $('#map-count');
    if (countEl) {
      countEl.textContent = `${content.length} 篇内容 · ${visible.filter((n) => n.kind === 'topic').length} 个主题 · ${visibleEdges.length} 条连线`;
    }
    const modeLabel = $('#map-mode-label');
    if (modeLabel) {
      modeLabel.textContent =
        state.view === 'timeline' ? 'TIMELINE ORBIT / 时间演化星轨视图' : 'CONSTELLATION / 星云力导向视图';
    }
    return content;
  }

  function resizeCanvas() {
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    width = Math.max(320, Math.round(rect.width));
    height = Math.max(360, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  function stepPhysics(time) {
    // 相机阻尼插值
    const lerp = reducedMotion ? 1 : 0.14;
    state.zoom += (state.targetZoom - state.zoom) * lerp;
    state.cx += (state.targetCx - state.cx) * lerp;
    state.cy += (state.targetCy - state.cy) * lerp;

    const out = $('#zoom-level');
    if (out) out.textContent = Math.round(state.zoom * 100) + '%';

    // 节点位置向目标布局（星云或时间轨）弹簧插值 + 拖拽时微物理联动
    for (const n of visible) {
      const p = sim.get(n.id);
      if (!p) continue;
      if (draggedNode && draggedNode.id === n.id) continue;

      const t = targetCoords(n);
      let tx = t.x;
      let ty = t.y;

      // 星云模式下加入极轻微的宇宙呼吸漂浮
      if (state.view === 'constellation' && state.physics && !reducedMotion) {
        const phase = p.seed * 6.28;
        const amp = n.kind === 'topic' ? 2.4 : 4.2;
        tx += Math.sin(time * 0.00055 + phase) * amp;
        ty += Math.cos(time * 0.00048 + phase * 1.3) * amp;
      }

      // 拖拽某颗星时，直接相连的 1-hop 邻居被柔和拉动
      if (draggedNode && state.view === 'constellation') {
        const linked = visibleEdges.some(
          (e) =>
            (e.source === draggedNode.id && e.target === n.id) ||
            (e.target === draggedNode.id && e.source === n.id)
        );
        if (linked) {
          const dp = sim.get(draggedNode.id);
          const dt = targetCoords(draggedNode);
          tx += (dp.x - dt.x) * 0.32;
          ty += (dp.y - dt.y) * 0.32;
        }
      }

      const spring = state.view === 'timeline' ? 0.14 : 0.09;
      p.vx = (p.vx + (tx - p.x) * spring) * 0.72;
      p.vy = (p.vy + (ty - p.y) * spring) * 0.72;
      p.x += p.vx;
      p.y += p.vy;
    }
  }

  function drawScene(time) {
    if (!ctx || state.view === 'list' || !visible.length) return;
    const pal = getPalette();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // 1. 背景柔和星座点阵（跟随相机平移缩放）
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(state.zoom, state.zoom);
    ctx.translate(-state.cx, -state.cy);

    const viewLeft = state.cx - width / (2 * state.zoom);
    const viewRight = state.cx + width / (2 * state.zoom);
    const viewTop = state.cy - height / (2 * state.zoom);
    const viewBottom = state.cy + height / (2 * state.zoom);
    const step = 44;
    ctx.fillStyle = pal.grid;
    const gx0 = Math.floor(viewLeft / step) * step;
    const gy0 = Math.floor(viewTop / step) * step;
    for (let x = gx0; x <= viewRight; x += step) {
      for (let y = gy0; y <= viewBottom; y += step) {
        ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      }
    }

    // 2. 视图背景场：星云模式画 3 团星云雾气；时间星轨画月份标尺与主题泳道
    if (state.view === 'constellation') {
      const topicNodes = visible.filter((n) => n.kind === 'topic');
      topicNodes.forEach((tn, idx) => {
        const p = sim.get(tn.id);
        if (!p) return;
        const grad = ctx.createRadialGradient(p.x, p.y, 12, p.x, p.y, 260);
        grad.addColorStop(0, pal.nebula[idx % pal.nebula.length]);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 260, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (state.view === 'timeline' && data.timeline) {
      // 主题泳道横线
      ctx.strokeStyle = pal.axis;
      ctx.lineWidth = 1 / state.zoom;
      ctx.font = `${12 / state.zoom}px ${getComputedStyle(document.body).fontFamily}`;
      ctx.fillStyle = pal.axisText;
      (data.timeline.lanes || []).forEach((lane) => {
        ctx.beginPath();
        ctx.moveTo(data.timeline.minX - 60, lane.y);
        ctx.lineTo(data.timeline.maxX + 60, lane.y);
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.fillText(lane.label, data.timeline.minX - 54, lane.y - 10 / state.zoom);
      });
      // 月份刻度竖线
      (data.timeline.ticks || []).forEach((tick) => {
        ctx.save();
        ctx.setLineDash([4 / state.zoom, 6 / state.zoom]);
        ctx.beginPath();
        ctx.moveTo(tick.x, 70);
        ctx.lineTo(tick.x, 620);
        ctx.stroke();
        ctx.restore();
        ctx.textAlign = 'center';
        ctx.fillText(tick.label, tick.x, 58);
      });
    }

    // 3. 计算聚焦邻域（悬停优先于选中）
    const activeId = state.hovered || state.selected;
    const focusSet = new Set(activeId ? [activeId] : []);
    if (activeId) {
      visibleEdges.forEach((e) => {
        if (e.source === activeId || e.target === activeId) {
          focusSet.add(e.source);
          focusSet.add(e.target);
        }
      });
    }

    // 4. 绘制连线与脉冲光点
    for (const e of visibleEdges) {
      const pa = sim.get(e.source);
      const pb = sim.get(e.target);
      if (!pa || !pb) continue;

      const isFocus = activeId && (e.source === activeId || e.target === activeId);
      const isDim = activeId && !isFocus;
      const mx = (pa.x + pb.x) / 2;
      const my = (pa.y + pb.y) / 2;
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const curve = e.kind === 'reference' ? -28 : e.kind === 'related' ? 20 : -12;
      const len = Math.hypot(dx, dy) || 1;
      const cpx = mx - (dy / len) * curve;
      const cpy = my + (dx / len) * curve;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.quadraticCurveTo(cpx, cpy, pb.x, pb.y);

      if (e.kind === 'reference') ctx.setLineDash([5, 5]);
      else if (e.kind === 'related') ctx.setLineDash([2, 5]);

      ctx.globalAlpha = isDim ? 0.05 : isFocus ? 0.92 : 1;
      ctx.lineWidth = isFocus ? 1.8 / Math.sqrt(state.zoom) : 1 / Math.sqrt(state.zoom);
      ctx.strokeStyle = isFocus
        ? e.kind === 'related'
          ? pal.monthly
          : e.kind === 'reference'
            ? pal.article
            : pal.edgeFocus
        : e.kind === 'reference'
          ? pal.edgeRef
          : e.kind === 'related'
            ? pal.edgeRel
            : pal.edgeTopic;
      ctx.stroke();

      // 聚焦连线上的微光流动脉冲
      if (isFocus && !reducedMotion) {
        const t = ((time * 0.00045 + (pa.seed || 0)) % 1 + 1) % 1;
        const inv = 1 - t;
        const px = inv * inv * pa.x + 2 * inv * t * cpx + t * t * pb.x;
        const py = inv * inv * pa.y + 2 * inv * t * cpy + t * t * pb.y;
        ctx.setLineDash([]);
        ctx.fillStyle = pal.edgeFocus;
        ctx.beginPath();
        ctx.arc(px, py, 2.8 / Math.sqrt(state.zoom), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. 绘制双层发光星体
    for (const n of visible) {
      const p = sim.get(n.id);
      if (!p) continue;
      const isSelected = n.id === state.selected;
      const isHover = n.id === state.hovered;
      const isFocus = focusSet.has(n.id);
      const isDim = activeId && !isFocus;
      const r = nodeRadius(n);
      const color = pal[n.kind] || pal.daily;

      ctx.save();
      ctx.globalAlpha = isDim ? 0.16 : 1;

      // 外层星芒辉光
      const haloR = r * (n.kind === 'topic' ? 3.2 : isHover || isSelected ? 3.0 : 2.1);
      const halo = ctx.createRadialGradient(p.x, p.y, r * 0.25, p.x, p.y, haloR);
      halo.addColorStop(0, color);
      halo.addColorStop(1, 'transparent');
      ctx.save();
      ctx.globalAlpha = (isDim ? 0.05 : isHover || isSelected ? 0.45 : 0.22);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 主题恒星轨道环 / 选中光环
      if (n.kind === 'topic') {
        ctx.strokeStyle = color;
        ctx.globalAlpha = isDim ? 0.08 : 0.32;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = isDim ? 0.16 : 1;
      }

      if (isSelected || isHover) {
        ctx.strokeStyle = pal.topic;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 星体核心几何形状
      ctx.fillStyle = color;
      if (n.kind === 'monthly') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
        ctx.restore();
      } else if (n.kind === 'weekly') {
        const s = r * 1.6;
        ctx.beginPath();
        ctx.roundRect(p.x - s / 2, p.y - s / 2, s, s, 3);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 语义缩放标签（默认星云视图只展示恒星、长文、月报，放大或悬停时浮现周报与日报，避免重叠）
      const showLabel =
        n.kind === 'topic' ||
        isSelected ||
        isHover ||
        (activeId && isFocus && state.zoom >= 0.72) ||
        (n.kind === 'article' && state.zoom >= 0.55) ||
        (n.kind === 'monthly' && state.zoom >= 0.65) ||
        (n.kind === 'weekly' && state.zoom >= 1.22) ||
        (n.kind === 'daily' && state.zoom >= 1.52);

      if (showLabel) {
        const fontSize = (n.kind === 'topic' ? 14 : 11.5) / Math.min(1.2, Math.max(0.76, state.zoom));
        ctx.font = `${n.kind === 'topic' ? '600' : '400'} ${fontSize}px ${getComputedStyle(document.body).fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const cleanCanvasTitle = n.title.replace(/^\d{4}-\d{2}-\d{2}(?:\s*至\s*\d{4}-\d{2}-\d{2})?｜(?:日报|周报|月报(?:（[^）]+）)?)｜/, '');
        const baseTitle = n.kind === 'topic' ? n.title : cleanCanvasTitle || n.title;
        const maxChars = n.kind === 'topic' || isHover || isSelected ? 20 : 12;
        const shortText = baseTitle.length > maxChars ? baseTitle.slice(0, maxChars - 1) + '…' : baseTitle;
        const labelY = p.y + r + (n.kind === 'topic' ? 14 : 7);
        const tw = ctx.measureText(shortText).width;
        ctx.fillStyle = pal.textBg;
        ctx.beginPath();
        ctx.roundRect(p.x - tw / 2 - 5, labelY - 2, tw + 10, fontSize + 5, 3);
        ctx.fill();
        ctx.fillStyle = n.kind === 'topic' ? pal.topic : pal.text;
        ctx.fillText(shortText, p.x, labelY);
      }

      ctx.restore();
    }

    ctx.restore();
    ctx.restore();

    drawMinimap(pal);
  }

  function drawMinimap(pal) {
    if (!miniCtx || !miniCanvas || !visible.length) return;
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;
    miniCtx.clearRect(0, 0, mw, mh);

    const pts = visible.map((n) => sim.get(n.id)).filter(Boolean);
    if (!pts.length) return;
    const minX = Math.min(...pts.map((p) => p.x)) - 60;
    const maxX = Math.max(...pts.map((p) => p.x)) + 60;
    const minY = Math.min(...pts.map((p) => p.y)) - 60;
    const maxY = Math.max(...pts.map((p) => p.y)) + 60;
    const scale = Math.min((mw - 16) / Math.max(100, maxX - minX), (mh - 16) / Math.max(100, maxY - minY));
    const ox = (mw - (maxX - minX) * scale) / 2 - minX * scale;
    const oy = (mh - (maxY - minY) * scale) / 2 - minY * scale;

    for (const n of visible) {
      const p = sim.get(n.id);
      if (!p) continue;
      miniCtx.fillStyle = n.id === state.selected ? pal.topic : pal[n.kind] || pal.daily;
      miniCtx.beginPath();
      miniCtx.arc(p.x * scale + ox, p.y * scale + oy, n.kind === 'topic' ? 3 : 1.7, 0, Math.PI * 2);
      miniCtx.fill();
    }

    // 当前视口框
    const vLeft = (state.cx - width / (2 * state.zoom)) * scale + ox;
    const vTop = (state.cy - height / (2 * state.zoom)) * scale + oy;
    const vW = (width / state.zoom) * scale;
    const vH = (height / state.zoom) * scale;
    miniCtx.strokeStyle = pal.topic;
    miniCtx.lineWidth = 1;
    miniCtx.strokeRect(vLeft, vTop, vW, vH);
  }

  function hitTest(sx, sy) {
    const w = screenToWorld(sx, sy);
    let best = null;
    let bestDist = Infinity;
    for (let i = visible.length - 1; i >= 0; i -= 1) {
      const n = visible[i];
      const p = sim.get(n.id);
      if (!p) continue;
      const r = nodeRadius(n) + 12 / Math.max(0.5, state.zoom);
      const d = Math.hypot(w.x - p.x, w.y - p.y);
      if (d <= r && d < bestDist) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  }

  function updateHoverCard(node, sx, sy) {
    const card = $('#atlas-hover-card');
    if (!card) return;
    if (!node || draggedNode || isPanning) {
      card.hidden = true;
      return;
    }
    card.replaceChildren(
      el('small', `${kinds[node.kind] || '内容'}${node.date ? ' · ' + node.date : ''}`),
      el('strong', node.title),
      el('p', node.summary || '')
    );
    card.hidden = false;
    const left = sx + 290 > width ? Math.max(12, sx - 284) : sx + 16;
    const top = sy + 145 > height ? Math.max(46, sy - 135) : sy + 14;
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }

  function relatedButton(n, meta) {
    const b = el('button', undefined, 'related-node');
    b.type = 'button';
    b.append(el('small', meta), el('span', n.title));
    b.onclick = () => {
      if (!visibleIds.has(n.id)) {
        state.topic = 'all';
        state.kind = 'all';
        state.concept = 'all';
        state.query = '';
        if ($('#atlas-query')) $('#atlas-query').value = '';
        if ($('#atlas-kind')) $('#atlas-kind').value = 'all';
      }
      select(n.id, { center: true });
    };
    return b;
  }

  function renderDetail() {
    const panel = $('#atlas-detail');
    if (!panel) return;
    panel.replaceChildren();
    const n = byId.get(state.selected);
    if (!n) {
      panel.append(
        el('div', '从一个主题开始', 'eyebrow'),
        el('h2', '沿着星轨，继续探索。'),
        el('p', '悬停任意星体可快速预览；点击星体锁定 1-Hop 关联，或点击顶部工程概念点亮专题星云。', 'detail-summary')
      );
      data.nodes
        .filter((node) => node.kind === 'topic')
        .forEach((t) => {
          panel.append(
            relatedButton(t, `${data.edges.filter((e) => e.kind === 'topic' && e.source === t.id).length} 篇内容`)
          );
        });
      const startNode = byId.get('aa304abef646ca42');
      if (startNode) {
        const intro = el('div', undefined, 'detail-intro');
        intro.append(
          el('div', '推荐起步路径', 'eyebrow'),
          el('p', '先从「学习 Claude Code」理解工具变化，再读「从 CLAUDE.md 开始」进入团队工程实践。'),
          relatedButton(startNode, '开始阅读 →')
        );
        panel.append(intro);
      }
      return;
    }

    const head = el('div', undefined, 'detail-head');
    head.append(el('div', kinds[n.kind] || '内容', 'eyebrow'));
    const close = el('button', '取消选择', 'detail-reset');
    close.type = 'button';
    close.onclick = () => select(null);
    head.append(close);
    panel.append(head, el('h2', n.title));
    if (n.date) panel.append(el('div', n.date, 'detail-date'));
    if (n.concepts?.length) {
      const box = el('div', undefined, 'detail-concepts');
      n.concepts.forEach((c) => box.append(el('span', `#${c}`)));
      panel.append(box);
    }
    panel.append(el('p', n.summary, 'detail-summary'));

    const a = el('a', n.kind === 'topic' ? '进入主题目录 ↗' : '阅读全文 ↗', 'read-original');
    a.href = n.url;
    panel.append(a);

    const relations = data.edges
      .filter((e) => e.source === n.id || e.target === n.id)
      .sort((aEdge, bEdge) => Number(aEdge.kind === 'topic') - Number(bEdge.kind === 'topic'));

    panel.append(el('h3', n.kind === 'topic' ? '主题内的内容' : '关联内容与主题'));
    const seen = new Set();
    relations.forEach((e) => {
      const other = byId.get(e.source === n.id ? e.target : e.source);
      if (other && !seen.has(other.id)) {
        seen.add(other.id);
        panel.append(relatedButton(other, `${relationName(e, n.id)} · ${kinds[other.kind] || '内容'}`));
      }
    });

    if (relations.length) {
      panel.append(el('h3', '为什么相连'));
      relations.forEach((e) => {
        const other = byId.get(e.source === n.id ? e.target : e.source);
        if (!other) return;
        const d = el('details', undefined, 'evidence');
        d.append(el('summary', `${relationName(e, n.id)} · ${other.title}`), el('p', e.evidence));
        const source = byId.get(e.kind === 'topic' ? e.target : e.source);
        if (source) {
          const link = el('a', '查看依据原文 ↗');
          link.href = source.url;
          d.append(link);
        }
        if (e.kind === 'related') {
          const targetNode = byId.get(e.target);
          if (targetNode) {
            const second = el('a', ' · 查看另一篇依据 ↗');
            second.href = targetNode.url;
            d.append(second);
          }
        }
        panel.append(d);
      });
    }
  }

  function renderConceptBar() {
    const bar = $('#atlas-concepts');
    if (!bar) return;
    const counts = new Map();
    data.nodes.forEach((n) => (n.concepts || []).forEach((c) => counts.set(c, (counts.get(c) || 0) + 1)));
    const items = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    bar.replaceChildren(el('span', '概念聚光灯', 'concept-label'));

    const allBtn = el('button', '全部概念');
    allBtn.type = 'button';
    allBtn.dataset.concept = 'all';
    allBtn.setAttribute('aria-pressed', String(state.concept === 'all'));
    allBtn.onclick = () => {
      state.concept = 'all';
      render();
      fitVisible();
    };
    bar.append(allBtn);

    for (const [name, cnt] of items) {
      const b = el('button', `#${name} (${cnt})`);
      b.type = 'button';
      b.dataset.concept = name;
      b.setAttribute('aria-pressed', String(state.concept === name));
      b.onclick = () => {
        state.concept = state.concept === name ? 'all' : name;
        render();
        fitVisible();
      };
      bar.append(b);
    }
  }

  function select(id, { fromList = false, center = false } = {}) {
    state.selected = id;
    render();
    if (center && id && state.view !== 'list') {
      focusNode(byId.get(id));
    }
    if (fromList && matchMedia('(max-width:700px)').matches) {
      $('#atlas-detail')?.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }

  function render() {
    const content = filterData();
    document.querySelectorAll('[data-topic]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.topic === state.topic)));
    document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
    document.querySelectorAll('[data-concept]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.concept === state.concept)));

    const isGraph = state.view !== 'list';
    $('#map-stage').hidden = !isGraph || !content.length;
    $('#atlas-list').hidden = isGraph || !content.length;
    $('#atlas-empty').hidden = Boolean(content.length);

    $('#atlas-list')?.replaceChildren(
      ...content.map((n) => {
        const b = el('button', undefined, 'list-row');
        b.type = 'button';
        b.setAttribute('aria-pressed', String(n.id === state.selected));
        const topicNames = topicIds(n)
          .map((id) => byId.get(id)?.title)
          .filter(Boolean)
          .join(' / ');
        b.append(
          el('small', `${kinds[n.kind] || '内容'} · ${n.date}${topicNames ? ' · ' + topicNames : ''}`),
          el('strong', n.title),
          el('p', n.summary)
        );
        b.onclick = () => select(n.id, { fromList: true });
        return b;
      })
    );

    renderDetail();
  }

  function loop(time) {
    rafId = requestAnimationFrame(loop);
    if (document.hidden || state.view === 'list') return;
    stepPhysics(time);
    drawScene(time);
  }

  async function init() {
    canvas = $('#star-canvas');
    ctx = canvas?.getContext('2d');
    miniCanvas = $('#atlas-minimap');
    miniCtx = miniCanvas?.getContext('2d');

    try {
      const res = await fetch('/knowledge-map/graph.json');
      if (!res.ok) throw new Error('graph unavailable');
      data = await res.json();
      byId = new Map(data.nodes.map((n) => [n.id, n]));
      // 支持 URL 参数 ?concept=数据语义 或 ?view=timeline 直达
      const params = new URLSearchParams(location.search);
      if (params.get('concept')) state.concept = params.get('concept');
      if (['constellation', 'timeline', 'list'].includes(params.get('view'))) state.view = params.get('view');

      data.nodes.forEach((n, idx) => {
        const initPos = targetCoords(n);
        sim.set(n.id, { x: initPos.x, y: initPos.y, vx: 0, vy: 0, seed: (idx * 0.6180339) % 1 });
      });

      resizeCanvas();
      renderConceptBar();
      render();
      fitVisible(true);
      rafId = requestAnimationFrame(loop);
    } catch {
      $('#map-stage').hidden = true;
      $('#atlas-detail').textContent = '星图暂时无法加载，请刷新页面重试，或通过下方主题目录继续阅读。';
      $('#map-count').textContent = '加载失败';
      return;
    }

    window.addEventListener('resize', () => {
      resizeCanvas();
    });

    document.querySelectorAll('[data-topic]').forEach((b) => {
      b.onclick = () => {
        state.topic = b.dataset.topic;
        state.selected = null;
        render();
        fitVisible();
      };
    });

    document.querySelectorAll('[data-view]').forEach((b) => {
      b.onclick = () => {
        state.view = b.dataset.view;
        render();
        if (state.view !== 'list') {
          resizeCanvas();
          fitVisible();
        }
      };
    });

    $('#atlas-query')?.addEventListener('input', (e) => {
      state.query = e.target.value.trim().toLowerCase();
      render();
      if (state.query) fitVisible();
    });

    $('#atlas-kind')?.addEventListener('change', (e) => {
      state.kind = e.target.value;
      render();
      fitVisible();
    });

    $('#clear-filters')?.addEventListener('click', () => {
      state.topic = 'all';
      state.kind = 'all';
      state.concept = 'all';
      state.query = '';
      state.selected = null;
      if ($('#atlas-query')) $('#atlas-query').value = '';
      if ($('#atlas-kind')) $('#atlas-kind').value = 'all';
      render();
      fitVisible();
    });

    $('#zoom-in')?.addEventListener('click', () => {
      state.targetZoom = Math.min(2.6, +(state.targetZoom * 1.22).toFixed(3));
    });
    $('#zoom-out')?.addEventListener('click', () => {
      state.targetZoom = Math.max(0.32, +(state.targetZoom / 1.22).toFixed(3));
    });
    $('#zoom-fit')?.addEventListener('click', () => fitVisible());

    $('#toggle-physics')?.addEventListener('click', (e) => {
      state.physics = !state.physics;
      e.currentTarget.setAttribute('aria-pressed', String(state.physics));
      e.currentTarget.textContent = state.physics ? '物理: 开' : '物理: 静';
    });

    $('#toggle-fullscreen')?.addEventListener('click', (e) => {
      state.fullscreen = !state.fullscreen;
      $('#atlas-root')?.classList.toggle('is-fullscreen', state.fullscreen);
      e.currentTarget.setAttribute('aria-pressed', String(state.fullscreen));
      e.currentTarget.textContent = state.fullscreen ? '退出全屏' : '全屏';
      requestAnimationFrame(() => {
        resizeCanvas();
        fitVisible();
      });
    });

    // Canvas 交互：悬停、滚轮缩放（以光标为中心）、拖拽节点、平移画布
    canvas?.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const before = screenToWorld(sx, sy);
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        const nextZoom = Math.min(2.8, Math.max(0.3, state.targetZoom * factor));
        state.targetZoom = nextZoom;
        state.targetCx = before.x - (sx - width / 2) / nextZoom;
        state.targetCy = before.y - (sy - height / 2) / nextZoom;
      },
      { passive: false }
    );

    canvas?.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const hit = hitTest(sx, sy);
      pointerMoved = false;
      if (hit && state.view === 'constellation') {
        draggedNode = hit;
      } else {
        isPanning = true;
        panStart = { x: e.clientX, y: e.clientY, cx: state.targetCx, cy: state.targetCy };
      }
      canvas.classList.add('is-dragging');
      canvas.setPointerCapture(e.pointerId);
    });

    canvas?.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (draggedNode) {
        pointerMoved = true;
        const w = screenToWorld(sx, sy);
        const p = sim.get(draggedNode.id);
        if (p) {
          p.x = w.x;
          p.y = w.y;
          p.vx = 0;
          p.vy = 0;
        }
        updateHoverCard(null);
        return;
      }

      if (isPanning && panStart) {
        const dx = e.clientX - panStart.x;
        const dy = e.clientY - panStart.y;
        if (Math.hypot(dx, dy) > 3) pointerMoved = true;
        state.targetCx = panStart.cx - dx / state.zoom;
        state.targetCy = panStart.cy - dy / state.zoom;
        state.cx = state.targetCx;
        state.cy = state.targetCy;
        updateHoverCard(null);
        return;
      }

      const hit = hitTest(sx, sy);
      state.hovered = hit ? hit.id : null;
      canvas.classList.toggle('is-hovering', Boolean(hit));
      updateHoverCard(hit, sx, sy);
    });

    const endPointer = (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (!pointerMoved) {
        const hit = hitTest(sx, sy);
        if (hit) select(hit.id);
        else if (!draggedNode) select(null);
      }
      draggedNode = null;
      isPanning = false;
      panStart = null;
      canvas.classList.remove('is-dragging');
    };

    canvas?.addEventListener('pointerup', endPointer);
    canvas?.addEventListener('pointercancel', endPointer);
    canvas?.addEventListener('pointerleave', () => {
      if (!draggedNode && !isPanning) {
        state.hovered = null;
        updateHoverCard(null);
      }
    });
  }

  init();
})();
