(() => {
  'use strict';

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;

  // ==========================================================================
  // 1. 首页夜空舞台：哑金浑天星盘（Astrolabe）+ 星尘 + 乘风流星 + 点击轻风波纹
  //    严格位于白龙底层（z-index: 1），不动龙身，深浅双模自动切换质感
  // ==========================================================================
  const stage = document.querySelector('.story-visual');
  if (stage) {
    let targetPx = 0;
    let targetPy = 0;
    let curPx = 0;
    let curPy = 0;

    if (finePointer && !reducedMotion) {
      stage.addEventListener('pointermove', (e) => {
        const r = stage.getBoundingClientRect();
        const nx = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
        const ny = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
        targetPx = -nx;
        targetPy = -ny;
        stage.style.setProperty('--px', `${(-nx * 22).toFixed(1)}px`);
        stage.style.setProperty('--py', `${(-ny * 14).toFixed(1)}px`);
      });
      stage.addEventListener('pointerleave', () => {
        targetPx = 0;
        targetPy = 0;
        stage.style.setProperty('--px', '0px');
        stage.style.setProperty('--py', '0px');
      });
    }

    const dustCanvas = stage.querySelector('.stage-dust');
    if (dustCanvas) {
      const ctx = dustCanvas.getContext('2d');
      const isCompact = matchMedia('(max-width: 700px)').matches;
      let w = 600;
      let h = 490;
      let dpr = 1;
      let visible = true;
      let raf = 0;
      let lastTs = 0;
      let elapsed = 0;

      const resize = () => {
        const rect = stage.getBoundingClientRect();
        w = Math.max(240, Math.round(rect.width));
        h = Math.max(200, Math.round(rect.height));
        dpr = Math.min(2, window.devicePixelRatio || 1);
        dustCanvas.width = Math.round(w * dpr);
        dustCanvas.height = Math.round(h * dpr);
      };
      resize();
      window.addEventListener('resize', resize, { passive: true });

      const starCount = isCompact ? 20 : 38;
      const particles = Array.from({ length: starCount }, (_, i) => ({
        x: ((i * 73.13 + 11) % 100) / 100,
        y: ((i * 41.77 + 7) % 100) / 100,
        r: 0.8 + (i % 4) * 0.42,
        vx: -0.00018 - (i % 5) * 0.000045,
        vy: -0.00003 + ((i % 3) - 1) * 0.00003,
        phase: i * 0.77,
        teal: i % 6 === 0,
      }));

      // 乘风流星与点击轻风波纹
      const meteors = [];
      const ripples = [];
      let nextMeteorAt = 2.6;

      const spawnMeteor = (startX, startY, boost = 1) => {
        const sx = typeof startX === 'number' ? startX : w * (0.58 + Math.random() * 0.38);
        const sy = typeof startY === 'number' ? startY : h * (0.10 + Math.random() * 0.38);
        meteors.push({
          x: sx,
          y: sy,
          vx: -(240 + Math.random() * 140) * boost,
          vy: (48 + Math.random() * 34) * boost,
          len: (58 + Math.random() * 48) * boost,
          age: 0,
          life: 0.78 + Math.random() * 0.35,
        });
      };

      stage.addEventListener('click', (e) => {
        if (reducedMotion || e.target.closest('a')) return;
        const r = stage.getBoundingClientRect();
        const cx = e.clientX - r.left;
        const cy = e.clientY - r.top;
        ripples.push({ x: cx, y: cy, age: 0, life: 1.05, maxR: Math.min(w, h) * 0.34 });
        spawnMeteor(Math.min(w * 0.95, cx + 110), Math.max(h * 0.12, cy - 30), 1.15);
      });

      const drawAstrolabe = (light, t) => {
        const cx = w * 0.51 + curPx * 14;
        const cy = h * 0.49 + curPy * 10;
        const R = Math.min(w * 0.36, h * 0.40);

        const goldRgb = light ? '133, 98, 36' : '221, 198, 154';
        const tealRgb = light ? '58, 112, 95' : '143, 190, 173';
        const baseMul = light ? 0.9 : 1.0;

        ctx.save();
        ctx.translate(cx, cy);

        // 外层浑天刻度环（顺时针极缓慢旋转，72 细刻度 + 12 辰主刻度 + 四方菱标）
        ctx.save();
        ctx.rotate(t * 0.018);

        ctx.strokeStyle = `rgba(${goldRgb}, ${(0.16 * baseMul).toFixed(3)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(0, 0, R, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${goldRgb}, ${(0.08 * baseMul).toFixed(3)})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(0, 0, R * 1.06, 0, Math.PI * 2);
        ctx.stroke();

        const ticks = isCompact ? 36 : 72;
        for (let i = 0; i < ticks; i++) {
          const ang = (i / ticks) * Math.PI * 2;
          const isMajor = i % (ticks / 12) === 0;
          const isCardinal = i % (ticks / 4) === 0;
          const inner = isMajor ? R - 8 : R - 3.5;
          const outer = isMajor ? R + 2.5 : R;
          const c = Math.cos(ang);
          const s = Math.sin(ang);
          ctx.strokeStyle = `rgba(${goldRgb}, ${((isMajor ? 0.30 : 0.13) * baseMul).toFixed(3)})`;
          ctx.lineWidth = isMajor ? 1.0 : 0.65;
          ctx.beginPath();
          ctx.moveTo(c * inner, s * inner);
          ctx.lineTo(c * outer, s * outer);
          ctx.stroke();

          if (isCardinal) {
            const dr = R + 7.5;
            ctx.save();
            ctx.translate(c * dr, s * dr);
            ctx.rotate(ang);
            ctx.fillStyle = `rgba(${goldRgb}, ${(0.38 * baseMul).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(3.2, 0);
            ctx.lineTo(0, 2.2);
            ctx.lineTo(-3.2, 0);
            ctx.lineTo(0, -2.2);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }
        ctx.restore();

        // 内层黄道虚线环（逆时针缓慢旋转 + 哑金行星点）
        ctx.save();
        ctx.rotate(-t * 0.028);
        const rInner = R * 0.73;
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = `rgba(${goldRgb}, ${(0.17 * baseMul).toFixed(3)})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(0, 0, rInner, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // 运行星体点 + 柔光
        const px = rInner;
        const pGlow = ctx.createRadialGradient(px, 0, 0.5, px, 0, 9);
        pGlow.addColorStop(0, `rgba(${goldRgb}, ${(0.65 * baseMul).toFixed(3)})`);
        pGlow.addColorStop(1, `rgba(${goldRgb}, 0)`);
        ctx.fillStyle = pGlow;
        ctx.beginPath();
        ctx.arc(px, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(${goldRgb}, ${(0.85 * baseMul).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, 0, 2.1, 0, Math.PI * 2);
        ctx.fill();

        // 对侧青金伴星点
        ctx.fillStyle = `rgba(${tealRgb}, ${(0.55 * baseMul).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(-px * 0.72, px * 0.69, 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 斜向赤道椭圆星轨（随鼠标俯仰微倾，产生天文仪纵深感）
        ctx.save();
        ctx.rotate(-0.22 + curPy * 0.08);
        ctx.strokeStyle = `rgba(${goldRgb}, ${(0.12 * baseMul).toFixed(3)})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, R * 0.96, R * (0.31 + curPy * 0.04), 0, 0, Math.PI * 2);
        ctx.stroke();

        // 细十字坐标准线
        ctx.strokeStyle = `rgba(${goldRgb}, ${(0.07 * baseMul).toFixed(3)})`;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(-R * 1.12, 0);
        ctx.lineTo(-R * 0.82, 0);
        ctx.moveTo(R * 0.82, 0);
        ctx.lineTo(R * 1.12, 0);
        ctx.stroke();
        ctx.restore();

        ctx.restore();
      };

      const render = (now) => {
        raf = 0;
        if (!visible || document.hidden) return;
        const dt = lastTs ? Math.min((now - lastTs) / 1000, 0.05) : 0.016;
        lastTs = now;
        if (!reducedMotion) elapsed += dt;

        curPx += (targetPx - curPx) * Math.min(1, dt * 5);
        curPy += (targetPy - curPy) * Math.min(1, dt * 5);

        const light = document.body.classList.contains('light');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // 1) 浑天仪星盘
        drawAstrolabe(light, elapsed);

        // 2) 漂浮哑金 & 青金星尘
        for (const p of particles) {
          if (!reducedMotion) {
            p.x = (p.x + p.vx + 1) % 1;
            p.y = (p.y + p.vy + 1) % 1;
          }
          const alpha = 0.14 + 0.30 * (0.5 + 0.5 * Math.sin(elapsed * 1.5 + p.phase));
          if (p.teal) {
            ctx.fillStyle = light
              ? `rgba(56, 114, 96, ${(alpha * 0.68).toFixed(3)})`
              : `rgba(143, 198, 178, ${(alpha * 0.85).toFixed(3)})`;
          } else {
            ctx.fillStyle = light
              ? `rgba(133, 98, 36, ${(alpha * 0.72).toFixed(3)})`
              : `rgba(221, 198, 154, ${alpha.toFixed(3)})`;
          }
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // 3) 间歇乘风微流星
        if (!reducedMotion) {
          if (elapsed >= nextMeteorAt) {
            spawnMeteor();
            nextMeteorAt = elapsed + 4.8 + Math.random() * 3.6;
          }
          for (let i = meteors.length - 1; i >= 0; i--) {
            const m = meteors[i];
            m.age += dt;
            if (m.age >= m.life) {
              meteors.splice(i, 1);
              continue;
            }
            m.x += m.vx * dt;
            m.y += m.vy * dt;
            const prog = m.age / m.life;
            const fade = Math.sin(prog * Math.PI);
            const speed = Math.hypot(m.vx, m.vy) || 1;
            const tx = m.x - (m.vx / speed) * m.len;
            const ty = m.y - (m.vy / speed) * m.len;
            const grad = ctx.createLinearGradient(m.x, m.y, tx, ty);
            const rgb = light ? '138, 102, 38' : '236, 214, 168';
            grad.addColorStop(0, `rgba(${rgb}, ${(0.72 * fade).toFixed(3)})`);
            grad.addColorStop(0.35, `rgba(${rgb}, ${(0.28 * fade).toFixed(3)})`);
            grad.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.35;
            ctx.beginPath();
            ctx.moveTo(m.x, m.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();

            ctx.fillStyle = `rgba(${rgb}, ${(0.9 * fade).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(m.x, m.y, 1.5, 0, Math.PI * 2);
            ctx.fill();
          }

          // 4) 点击扩散哑金星环波纹
          for (let i = ripples.length - 1; i >= 0; i--) {
            const rp = ripples[i];
            rp.age += dt;
            if (rp.age >= rp.life) {
              ripples.splice(i, 1);
              continue;
            }
            const p = rp.age / rp.life;
            const ease = 1 - Math.pow(1 - p, 3);
            const rad = 10 + rp.maxR * ease;
            const alpha = (1 - p) * (light ? 0.32 : 0.42);
            ctx.strokeStyle = light
              ? `rgba(133, 98, 36, ${alpha.toFixed(3)})`
              : `rgba(221, 198, 154, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.arc(rp.x, rp.y, rad, 0, Math.PI * 2);
            ctx.stroke();
          }

          raf = requestAnimationFrame(render);
        }
      };

      const start = () => {
        if (reducedMotion) {
          render(performance.now());
          return;
        }
        if (!raf && visible && !document.hidden) {
          lastTs = 0;
          raf = requestAnimationFrame(render);
        }
      };

      new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      }).observe(stage);

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          cancelAnimationFrame(raf);
          raf = 0;
        } else start();
      });

      // 主题切换后如处于静态模式立即重绘
      document.querySelectorAll('.theme-toggle').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (reducedMotion) setTimeout(() => render(performance.now()), 30);
        });
      });

      start();
    }
  }

  // ==========================================================================
  // 2. 卡片鼠标聚光哑金边框（Spotlight Card Border）
  // ==========================================================================
  if (finePointer && !reducedMotion) {
    document.querySelectorAll('.spotlight-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${(e.clientX - rect.left).toFixed(1)}px`);
        card.style.setProperty('--my', `${(e.clientY - rect.top).toFixed(1)}px`);
      });
    });
  }

  // ==========================================================================
  // 3. 45 天观测热力轨即时悬浮卡（Instant Observatory Cadence Popover）
  // ==========================================================================
  const sparkWrap = document.querySelector('.spark-cells');
  if (sparkWrap) {
    const popover = document.createElement('div');
    popover.id = 'spark-popover';
    popover.className = 'spark-popover';
    popover.setAttribute('role', 'tooltip');
    popover.setAttribute('aria-hidden', 'true');
    document.body.appendChild(popover);

    const cells = sparkWrap.querySelectorAll('.spark-cell');
    cells.forEach((cell) => {
      // 移除原生 title 避免系统慢速黄框与自定义浮层重叠
      if (cell.hasAttribute('title')) {
        if (!cell.dataset.title) cell.dataset.title = cell.getAttribute('title');
        cell.removeAttribute('title');
      }
    });

    const showPop = (cell) => {
      const date = cell.dataset.date || '';
      const kind = cell.dataset.kind || '';
      const title = cell.dataset.title || '当日无新收录';
      const count = Number(cell.dataset.count || 0);
      const isLink = cell.tagName === 'A';
      const badge = count > 1 ? `${kind || '情报'} · 共 ${count} 篇` : kind || (count ? '情报' : '静默日');

      popover.innerHTML =
        `<div class="spark-pop-head"><span>${escapeHtml(date)}</span><span class="spark-pop-badge">${escapeHtml(badge)}</span></div>` +
        `<div class="spark-pop-title">${escapeHtml(title)}</div>` +
        (isLink ? `<div class="spark-pop-foot">点击阅读本期 ↗</div>` : '');

      popover.classList.add('is-open');
      popover.setAttribute('aria-hidden', 'false');

      const rect = cell.getBoundingClientRect();
      const popRect = popover.getBoundingClientRect();
      const margin = 12;
      let left = rect.left + rect.width / 2 - popRect.width / 2;
      left = Math.max(margin, Math.min(window.innerWidth - popRect.width - margin, left));
      let top = rect.top - popRect.height - 10;
      if (top < 10) top = rect.bottom + 10;
      popover.style.left = `${Math.round(left)}px`;
      popover.style.top = `${Math.round(top)}px`;
    };

    const hidePop = () => {
      popover.classList.remove('is-open');
      popover.setAttribute('aria-hidden', 'true');
    };

    sparkWrap.addEventListener('pointerover', (e) => {
      const cell = e.target.closest('.spark-cell');
      if (cell) showPop(cell);
    });
    sparkWrap.addEventListener('pointerout', (e) => {
      if (!e.relatedTarget || !sparkWrap.contains(e.relatedTarget)) hidePop();
    });
    sparkWrap.addEventListener('focusin', (e) => {
      const cell = e.target.closest('.spark-cell');
      if (cell) showPop(cell);
    });
    sparkWrap.addEventListener('focusout', () => hidePop());
    window.addEventListener('scroll', hidePop, { passive: true });
  }

  // ==========================================================================
  // 4. 首页迷你星图 2.5：五维支柱恒星标签 + 真实依据光脉 + 悬停高亮 + 点击直达
  // ==========================================================================
  const miniCanvas = document.getElementById('mini-atlas-canvas');
  if (miniCanvas) {
    const miniStage = miniCanvas.parentElement;
    const tipEl = document.createElement('div');
    tipEl.className = 'mini-atlas-tip';
    tipEl.setAttribute('aria-hidden', 'true');
    miniStage.appendChild(tipEl);

    const SHORT_PILLAR = {
      'unified-entry': '统一入口',
      'open-toolchain': '开放工具链',
      'domain-ai': '领域智能',
      'data-ontology': '数据底座',
      'strategy-delivery': '商业战略',
    };
    const KIND_TEXT = {
      topic: '研究支柱',
      article: '深度观点',
      monthly: '月刊',
      weekly: '周报',
      daily: '日报',
    };

    let initialized = false;
    let visible = false;
    let raf = 0;
    let graph = null;
    let pointer = null;
    let hoveredId = null;
    let lastPositions = new Map();
    let restartMini = null;

    const initMini = async () => {
      if (initialized) return;
      initialized = true;
      try {
        const res = await fetch('/knowledge-map/graph.json');
        if (!res.ok) return;
        graph = await res.json();
      } catch {
        return;
      }

      const ctx = miniCanvas.getContext('2d');
      let w = 480;
      let h = 250;
      let dpr = 1;

      const resize = () => {
        const rect = miniStage.getBoundingClientRect();
        w = Math.max(240, Math.round(rect.width));
        h = Math.max(200, Math.round(rect.height));
        dpr = Math.min(2, window.devicePixelRatio || 1);
        miniCanvas.width = Math.round(w * dpr);
        miniCanvas.height = Math.round(h * dpr);
      };
      resize();
      window.addEventListener('resize', resize, { passive: true });

      // 邻接索引，便于悬停瞬间点亮真实关联星群
      const neighbors = new Map();
      for (const n of graph.nodes) neighbors.set(n.id, new Set());
      for (const e of graph.edges) {
        neighbors.get(e.source)?.add(e.target);
        neighbors.get(e.target)?.add(e.source);
      }

      const xs = graph.nodes.map((n) => n.x);
      const ys = graph.nodes.map((n) => n.y);
      const minX = Math.min(...xs) - 52;
      const maxX = Math.max(...xs) + 52;
      const minY = Math.min(...ys) - 42;
      const maxY = Math.max(...ys) + 46;
      const byId = new Map(graph.nodes.map((n, idx) => [n.id, { ...n, seed: (idx * 0.618) % 1 }]));

      // 挑选高价值真实依据连线作为周期光脉通道（优先最新期刊与引用/相关边）
      const sortedDates = graph.nodes
        .filter((n) => n.date)
        .map((n) => n.date)
        .sort()
        .reverse();
      const recentCutoff = sortedDates[Math.min(5, Math.max(0, sortedDates.length - 1))] || '';
      const pulseEdges = graph.edges.filter((e) => {
        const s = byId.get(e.source);
        const t = byId.get(e.target);
        if (!s || !t) return false;
        return e.kind === 'reference' || e.kind === 'related' || (s.date >= recentCutoff || t.date >= recentCutoff);
      });
      const activePool = pulseEdges.length ? pulseEdges : graph.edges;
      const pulses = Array.from({ length: Math.min(11, activePool.length) }, (_, idx) => ({
        edge: activePool[(idx * 7) % activePool.length],
        t: (idx * 0.13) % 1,
        speed: 0.22 + (idx % 4) * 0.055,
        reverse: idx % 2 === 1,
      }));

      const updateTooltip = (hit) => {
        if (!hit) {
          tipEl.classList.remove('is-open');
          tipEl.setAttribute('aria-hidden', 'true');
          miniCanvas.style.cursor = 'default';
          return;
        }
        miniCanvas.style.cursor = 'pointer';
        const n = hit.node;
        const deg = neighbors.get(n.id)?.size || 0;
        const kindLabel = KIND_TEXT[n.kind] || '情报';
        const meta = n.date ? `${kindLabel} · ${n.date}` : `${kindLabel} · ${deg} 条连线`;
        tipEl.innerHTML =
          `<div class="mini-tip-meta">${escapeHtml(meta)}</div>` +
          `<div class="mini-tip-title">${escapeHtml(n.title || n.label)}</div>` +
          `<div class="mini-tip-foot">${n.kind === 'topic' ? '点击进入支柱专题' : '点击阅读全文'} ↗</div>`;
        tipEl.classList.add('is-open');
        tipEl.setAttribute('aria-hidden', 'false');

        const tipW = tipEl.offsetWidth || 220;
        const tipH = tipEl.offsetHeight || 72;
        let lx = hit.x + 14;
        if (lx + tipW > w - 10) lx = hit.x - tipW - 14;
        lx = Math.max(8, Math.min(w - tipW - 8, lx));
        let ly = hit.y - tipH - 12;
        if (ly < 8) ly = hit.y + 14;
        ly = Math.max(8, Math.min(h - tipH - 8, ly));
        tipEl.style.left = `${Math.round(lx)}px`;
        tipEl.style.top = `${Math.round(ly)}px`;
      };

      const hitTest = (px, py) => {
        let best = null;
        let bestD = 22;
        for (const item of lastPositions.values()) {
          const hitR = item.node.kind === 'topic' ? 24 : 15;
          const d = Math.hypot(item.x - px, item.y - py);
          if (d < hitR && d < bestD) {
            bestD = d;
            best = item;
          }
        }
        return best;
      };

      miniCanvas.addEventListener('pointermove', (e) => {
        const r = miniCanvas.getBoundingClientRect();
        pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
        const hit = hitTest(pointer.x, pointer.y);
        hoveredId = hit ? hit.node.id : null;
        updateTooltip(hit);
        if (reducedMotion) draw(performance.now());
      });
      miniCanvas.addEventListener('pointerleave', () => {
        pointer = null;
        hoveredId = null;
        updateTooltip(null);
        if (reducedMotion) draw(performance.now());
      });
      miniCanvas.addEventListener('click', (e) => {
        const r = miniCanvas.getBoundingClientRect();
        const hit = hitTest(e.clientX - r.left, e.clientY - r.top);
        if (hit && hit.node.url) {
          window.location.href = hit.node.url;
        }
      });

      let lastDrawTs = 0;

      const draw = (now) => {
        raf = 0;
        if (!visible || document.hidden || !graph) return;
        const dt = lastDrawTs ? Math.min((now - lastDrawTs) / 1000, 0.05) : 0.016;
        lastDrawTs = now;

        const light = document.body.classList.contains('light');
        const narrow = w < 420;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const padX = narrow ? 52 : 76;
        const padY = narrow ? 28 : 34;
        const scale = Math.min((w - padX * 2) / Math.max(100, maxX - minX), (h - padY * 2) / Math.max(100, maxY - minY));
        const ox = (w - (maxX - minX) * scale) / 2 - minX * scale;
        const oy = (h - (maxY - minY) * scale) / 2 - minY * scale;

        const pos = new Map();
        for (const [id, n] of byId.entries()) {
          const isTopic = n.kind === 'topic';
          const driftAmp = isTopic ? 1.4 : 2.8;
          const driftX = reducedMotion ? 0 : Math.sin(now * 0.00065 + n.seed * 6.28) * driftAmp;
          const driftY = reducedMotion ? 0 : Math.cos(now * 0.00058 + n.seed * 8.1) * driftAmp;
          let sx = n.x * scale + ox + driftX;
          let sy = n.y * scale + oy + driftY;
          if (pointer && !hoveredId) {
            const dx = sx - pointer.x;
            const dy = sy - pointer.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 64 && dist > 1) {
              const push = ((64 - dist) / 64) * (isTopic ? 2 : 5);
              sx += (dx / dist) * push;
              sy += (dy / dist) * push;
            }
          }
          pos.set(id, { x: sx, y: sy, node: n });
        }
        lastPositions = pos;

        const activeSet = hoveredId ? neighbors.get(hoveredId) : null;

        // 1) 连线层（悬停时聚光灯高亮关联边）
        for (const e of graph.edges) {
          const a = pos.get(e.source);
          const b = pos.get(e.target);
          if (!a || !b) continue;
          const isHitEdge = hoveredId && (e.source === hoveredId || e.target === hoveredId);
          ctx.lineWidth = isHitEdge ? 1.45 : narrow ? 0.9 : 0.78;
          if (isHitEdge) {
            ctx.strokeStyle = light ? 'rgba(138, 98, 28, 0.78)' : 'rgba(232, 205, 146, 0.78)';
          } else {
            const dim = hoveredId ? 0.32 : 1.0;
            const baseA = narrow ? 0.24 : 0.16;
            ctx.strokeStyle =
              e.kind === 'related'
                ? light
                  ? `rgba(55, 94, 128, ${(0.22 * dim).toFixed(3)})`
                  : `rgba(138, 177, 207, ${(baseA * dim).toFixed(3)})`
                : light
                  ? `rgba(133, 98, 36, ${(0.20 * dim).toFixed(3)})`
                  : `rgba(201, 164, 92, ${(baseA * dim).toFixed(3)})`;
          }
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }

        // 2) 真实依据光脉动画（Traveling Signal Pulses）
        if (!reducedMotion && !hoveredId) {
          for (const p of pulses) {
            p.t += p.speed * dt;
            if (p.t >= 1) {
              p.t -= 1;
              p.edge = activePool[Math.floor(Math.random() * activePool.length)];
            }
            const a = pos.get(p.reverse ? p.edge.target : p.edge.source);
            const b = pos.get(p.reverse ? p.edge.source : p.edge.target);
            if (!a || !b) continue;
            const px = a.x + (b.x - a.x) * p.t;
            const py = a.y + (b.y - a.y) * p.t;
            const tailT = Math.max(0, p.t - 0.16);
            const tx = a.x + (b.x - a.x) * tailT;
            const ty = a.y + (b.y - a.y) * tailT;
            const fade = Math.sin(p.t * Math.PI);
            const isRel = p.edge.kind === 'related';
            const rgb = isRel
              ? light ? '55, 98, 134' : '152, 198, 228'
              : light ? '146, 106, 34' : '240, 214, 152';

            const grad = ctx.createLinearGradient(px, py, tx, ty);
            grad.addColorStop(0, `rgba(${rgb}, ${(0.88 * fade).toFixed(3)})`);
            grad.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(tx, ty);
            ctx.stroke();

            ctx.fillStyle = `rgba(${rgb}, ${(0.95 * fade).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, 2.0, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 3) 星体层
        for (const { x, y, node } of pos.values()) {
          const isTopic = node.kind === 'topic';
          const isHovered = node.id === hoveredId;
          const isLinked = activeSet && activeSet.has(node.id);
          const dim = hoveredId && !isHovered && !isLinked ? 0.34 : 1.0;

          let r = isTopic ? 5.6 : node.kind === 'article' ? 3.5 : node.kind === 'monthly' ? 3.2 : 2.3;
          if (isHovered) r += 2.2;
          else if (isLinked) r += 0.8;

          const color = isTopic
            ? light ? '#856224' : '#e6ca8e'
            : node.kind === 'article'
              ? light ? '#3b6855' : '#8fb3a1'
              : node.kind === 'monthly'
                ? light ? '#355c7d' : '#8ab1cf'
                : light ? '#8a7f61' : '#d2c7a8';

          ctx.save();
          ctx.globalAlpha = dim;

          if (isTopic || isHovered) {
            const glowR = isHovered ? 28 : 24;
            const glow = ctx.createRadialGradient(x, y, 1, x, y, glowR);
            glow.addColorStop(0, light ? 'rgba(133, 98, 36, 0.34)' : 'rgba(232, 203, 138, 0.44)');
            glow.addColorStop(1, 'rgba(232, 203, 138, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(x, y, glowR, 0, Math.PI * 2);
            ctx.fill();
          }

          if (isHovered) {
            ctx.strokeStyle = light ? 'rgba(133, 98, 36, 0.85)' : 'rgba(240, 216, 160, 0.9)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(x, y, r + 4.5, 0, Math.PI * 2);
            ctx.stroke();
          }

          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 4) 五大研究支柱恒星标签（永远清晰可读，不遮挡星点）
        ctx.font = `${narrow ? 10 : 11}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const { x, y, node } of pos.values()) {
          if (node.kind !== 'topic') continue;
          const shortName = SHORT_PILLAR[node.id] || node.label;
          const isHovered = node.id === hoveredId;
          const isLinked = activeSet && activeSet.has(node.id);
          const alpha = hoveredId && !isHovered && !isLinked ? 0.38 : 0.94;
          const ly = y < h * 0.45 ? y - 14 : y + 15;
          const lx = Math.max(36, Math.min(w - 36, x));

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = light ? 'rgba(243, 240, 231, 0.92)' : 'rgba(14, 17, 15, 0.88)';
          ctx.strokeText(shortName, lx, ly);
          ctx.fillStyle = isHovered
            ? light ? '#5e4112' : '#f7e5bc'
            : light ? '#6d4f1a' : '#ddc69a';
          ctx.fillText(shortName, lx, ly);
          ctx.restore();
        }

        if (!reducedMotion) raf = requestAnimationFrame(draw);
      };

      const start = () => {
        if (reducedMotion) {
          draw(performance.now());
          return;
        }
        if (!raf && visible && !document.hidden) {
          lastDrawTs = 0;
          raf = requestAnimationFrame(draw);
        }
      };

      restartMini = start;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          cancelAnimationFrame(raf);
          raf = 0;
        } else if (visible) {
          start();
        }
      });

      document.querySelectorAll('.theme-toggle').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (reducedMotion) setTimeout(() => draw(performance.now()), 30);
        });
      });

      start();
    };

    new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) {
          if (!initialized) initMini();
          else if (restartMini) restartMini();
        } else if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      { rootMargin: '180px' }
    ).observe(miniCanvas);
  }

  // ==========================================================================
  // 5. 五维研究态势雷达图（近 30 天热度 vs 全历史基线，与下方 5 支柱双向联动）
  // ==========================================================================
  const radarCard = document.querySelector('.pillar-radar-card[data-radar]');
  const radarCanvas = document.getElementById('pillar-radar-canvas');
  if (radarCard && radarCanvas) {
    let payload = null;
    try {
      payload = JSON.parse(radarCard.dataset.radar || 'null');
    } catch {
      payload = null;
    }
    const items = payload?.items || [];
    if (items.length === 5) {
      const ctx = radarCanvas.getContext('2d');
      const readout = document.getElementById('radar-readout');
      const defaultReadout = readout?.textContent || '';
      const topicRows = new Map(
        Array.from(document.querySelectorAll('.topic-list a[data-topic-id]')).map((el) => [el.dataset.topicId, el])
      );
      let activeIdx = -1;
      let w = 420;
      let h = 230;
      let dpr = 1;
      let vertices = [];

      const resize = () => {
        const r = radarCanvas.parentElement.getBoundingClientRect();
        w = Math.max(240, Math.round(r.width));
        h = Math.max(200, Math.round(r.height));
        dpr = Math.min(2, window.devicePixelRatio || 1);
        radarCanvas.width = Math.round(w * dpr);
        radarCanvas.height = Math.round(h * dpr);
        drawRadar();
      };

      const syncHighlight = (idx) => {
        activeIdx = idx;
        topicRows.forEach((el, id) => {
          el.classList.toggle('is-radar-active', idx >= 0 && items[idx]?.id === id);
        });
        if (readout) {
          if (idx >= 0 && items[idx]) {
            const it = items[idx];
            const sign = it.delta > 0 ? `+${it.delta}% ↑` : it.delta < 0 ? `${it.delta}%` : '持平';
            readout.innerHTML = `<b>${escapeHtml(it.name)}</b>：${escapeHtml(payload.windowLabel)} ${it.recent} 篇 / 累计 ${it.total} 篇（相对趋势 ${sign}）`;
          } else {
            readout.textContent = defaultReadout;
          }
        }
        drawRadar();
      };

      const drawRadar = () => {
        const light = document.body.classList.contains('light');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const cx = w * 0.5;
        const cy = h * 0.54;
        const R = Math.min(w * 0.30, h * 0.37);
        const angleAt = (i) => -Math.PI / 2 + (i * Math.PI * 2) / 5;

        const goldRgb = light ? '138, 100, 32' : '226, 197, 135';
        const tealRgb = light ? '56, 104, 126' : '138, 177, 207';

        // 1) 同心五边形网格（4 圈）
        for (let ring = 1; ring <= 4; ring++) {
          const rr = (R * ring) / 4;
          ctx.beginPath();
          for (let i = 0; i < 5; i++) {
            const a = angleAt(i);
            const x = cx + Math.cos(a) * rr;
            const y = cy + Math.sin(a) * rr;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.strokeStyle = `rgba(${goldRgb}, ${(ring === 4 ? 0.24 : 0.11).toFixed(3)})`;
          ctx.lineWidth = ring === 4 ? 1.0 : 0.75;
          ctx.stroke();
        }

        // 2) 5 条辐射轴线
        vertices = [];
        for (let i = 0; i < 5; i++) {
          const a = angleAt(i);
          const vx = cx + Math.cos(a) * R;
          const vy = cy + Math.sin(a) * R;
          vertices.push({ x: vx, y: vy, idx: i });
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(vx, vy);
          ctx.strokeStyle = `rgba(${goldRgb}, ${(activeIdx === i ? 0.52 : 0.14).toFixed(3)})`;
          ctx.lineWidth = activeIdx === i ? 1.35 : 0.8;
          ctx.stroke();
        }

        // 3) 全历史基线多边形（青蓝虚线轮廓）
        ctx.save();
        ctx.beginPath();
        items.forEach((it, i) => {
          const a = angleAt(i);
          const x = cx + Math.cos(a) * R * it.baseNorm;
          const y = cy + Math.sin(a) * R * it.baseNorm;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = `rgba(${tealRgb}, ${light ? 0.08 : 0.10})`;
        ctx.fill();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = `rgba(${tealRgb}, ${light ? 0.65 : 0.58})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();

        // 4) 近 30 天热度多边形（哑金柔光填充 + 锐利金边）
        ctx.save();
        ctx.beginPath();
        const recentPts = items.map((it, i) => {
          const a = angleAt(i);
          const x = cx + Math.cos(a) * R * it.recentNorm;
          const y = cy + Math.sin(a) * R * it.recentNorm;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          return { x, y };
        });
        ctx.closePath();
        const fillGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, R);
        fillGrad.addColorStop(0, `rgba(${goldRgb}, ${light ? 0.24 : 0.26})`);
        fillGrad.addColorStop(1, `rgba(${goldRgb}, ${light ? 0.08 : 0.10})`);
        ctx.fillStyle = fillGrad;
        ctx.fill();
        ctx.strokeStyle = `rgba(${goldRgb}, ${light ? 0.88 : 0.92})`;
        ctx.lineWidth = 1.7;
        ctx.stroke();
        ctx.restore();

        // 5) 顶点发光点 + 支柱名称标签
        ctx.font = '11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        items.forEach((it, i) => {
          const pt = recentPts[i];
          const isHot = activeIdx === i;
          if (isHot) {
            const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, 14);
            g.addColorStop(0, `rgba(${goldRgb}, 0.55)`);
            g.addColorStop(1, `rgba(${goldRgb}, 0)`);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 14, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = isHot ? (light ? '#6e4c14' : '#fff0c8') : `rgba(${goldRgb}, 0.96)`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isHot ? 4.4 : 3.2, 0, Math.PI * 2);
          ctx.fill();

          const a = angleAt(i);
          const lx = cx + Math.cos(a) * (R + 22);
          const ly = cy + Math.sin(a) * (R + 18);
          ctx.fillStyle = isHot
            ? light ? '#5e4112' : '#f7e5bc'
            : light ? '#5c5240' : '#c6beab';
          ctx.fillText(it.short, lx, ly);
        });
      };

      const hitVertex = (mx, my) => {
        let best = -1;
        let bestD = 36;
        for (const v of vertices) {
          const d = Math.hypot(v.x - mx, v.y - my);
          if (d < bestD) {
            bestD = d;
            best = v.idx;
          }
        }
        return best;
      };

      radarCanvas.addEventListener('pointermove', (e) => {
        const r = radarCanvas.getBoundingClientRect();
        const hit = hitVertex(e.clientX - r.left, e.clientY - r.top);
        radarCanvas.style.cursor = hit >= 0 ? 'pointer' : 'default';
        if (hit !== activeIdx) syncHighlight(hit);
      });
      radarCanvas.addEventListener('pointerleave', () => {
        radarCanvas.style.cursor = 'default';
        if (activeIdx !== -1) syncHighlight(-1);
      });
      radarCanvas.addEventListener('click', (e) => {
        const r = radarCanvas.getBoundingClientRect();
        const hit = hitVertex(e.clientX - r.left, e.clientY - r.top);
        if (hit >= 0 && items[hit]?.url) window.location.href = items[hit].url;
      });

      items.forEach((it, idx) => {
        const row = topicRows.get(it.id);
        if (!row) return;
        row.addEventListener('pointerenter', () => syncHighlight(idx));
        row.addEventListener('pointerleave', () => syncHighlight(-1));
      });

      document.querySelectorAll('.theme-toggle').forEach((btn) => {
        btn.addEventListener('click', () => setTimeout(drawRadar, 30));
      });
      window.addEventListener('resize', resize, { passive: true });
      resize();
    }
  }

  // ==========================================================================
  // 6. 跨期观点碰撞罗盘（点击「换一组碰撞 ↻」平滑轮换真实跨期对照）
  // ==========================================================================
  const collisionDataEl = document.getElementById('collision-data');
  const collisionNextBtn = document.getElementById('collision-next');
  if (collisionDataEl && collisionNextBtn) {
    let pairs = [];
    try {
      pairs = JSON.parse(collisionDataEl.textContent || '[]');
    } catch {
      pairs = [];
    }
    if (pairs.length > 1) {
      let curIdx = 0;
      const deck = document.getElementById('collision-deck');
      const counterEl = document.getElementById('collision-counter');
      const conceptEl = document.getElementById('collision-concept');
      const spanEl = document.getElementById('collision-span');
      const earlyEl = document.getElementById('collision-early');
      const laterEl = document.getElementById('collision-later');

      const renderPair = (pair, idx) => {
        if (counterEl) {
          counterEl.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(pairs.length).padStart(2, '0')}`;
        }
        if (conceptEl) conceptEl.textContent = `#${pair.concept}`;
        if (spanEl) spanEl.textContent = pair.spanLabel;
        if (earlyEl) {
          earlyEl.href = pair.earlier.url;
          earlyEl.innerHTML =
            `<div class="collision-side-meta"><span class="collision-tag">较早观察</span><span>${escapeHtml(pair.earlier.kind)} · ${escapeHtml(pair.earlier.date)}</span></div>` +
            `<h4>${escapeHtml(pair.earlier.title)}</h4>` +
            `<p>“${escapeHtml(pair.earlier.excerpt)}”</p>` +
            `<span class="collision-link">回看早期原文 ↗</span>`;
        }
        if (laterEl) {
          laterEl.href = pair.later.url;
          laterEl.innerHTML =
            `<div class="collision-side-meta"><span class="collision-tag is-gold">后续演进</span><span>${escapeHtml(pair.later.kind)} · ${escapeHtml(pair.later.date)}</span></div>` +
            `<h4>${escapeHtml(pair.later.title)}</h4>` +
            `<p>“${escapeHtml(pair.later.excerpt)}”</p>` +
            `<span class="collision-link">对照后续演进 ↗</span>`;
        }
      };

      collisionNextBtn.addEventListener('click', () => {
        curIdx = (curIdx + 1) % pairs.length;
        collisionNextBtn.classList.remove('is-spinning');
        void collisionNextBtn.offsetWidth;
        collisionNextBtn.classList.add('is-spinning');
        if (deck) {
          deck.classList.add('is-swapping');
          setTimeout(() => {
            renderPair(pairs[curIdx], curIdx);
            deck.classList.remove('is-swapping');
          }, 140);
        } else {
          renderPair(pairs[curIdx], curIdx);
        }
      });
    }
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
})();
