(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);

  // 1. 兼容旧版 /?article=<slug> 跳转
  const oldArticle = new URLSearchParams(location.search).get('article');
  if (oldArticle && /^[a-f0-9]{16}$/.test(oldArticle)) {
    location.replace('/articles/' + oldArticle + '/');
    return;
  }

  // 2. 全站深浅模式切换与同步
  let light = false;
  try {
    light = localStorage.getItem('zhen-reading') === 'light';
  } catch {}

  function applyTheme() {
    document.body.classList.toggle('light', light);
    document.querySelectorAll('.theme-toggle').forEach((btn) => {
      const compact = btn.classList.contains('header-theme');
      btn.textContent = compact ? (light ? '☾' : '☼') : (light ? '☾ 深色阅读' : '☼ 浅色阅读');
      btn.setAttribute('aria-pressed', String(light));
      btn.setAttribute('title', light ? '切换为深色阅读' : '切换为浅色阅读');
      if (compact) btn.setAttribute('aria-label', light ? '切换为深色阅读' : '切换为浅色阅读');
    });
  }

  function toggleTheme() {
    light = !light;
    applyTheme();
    try {
      localStorage.setItem('zhen-reading', light ? 'light' : 'dark');
    } catch {}
  }

  applyTheme();
  document.querySelectorAll('.theme-toggle').forEach((btn) => {
    btn.addEventListener('click', toggleTheme);
  });

  // 3. 导航猫咪彩蛋签语
  const catBtn = $('.header-companions');
  const catWhisper = $('.cat-whisper');
  if (catBtn && catWhisper) {
    const count = catBtn.dataset.issueCount || '';
    const notes = [
      count ? `已持续收录 ${count} 期 AI 情报 · 喵` : '乘风而行 · 思考无界',
      '观前沿，积所学，言所思。',
      '按 ⌘K 可全文检索每一篇研究笔记',
      '狸花妈妈与三花小猫正在值班观测 ✦',
    ];
    let idx = 0;
    catBtn.addEventListener('click', () => {
      idx = (idx + 1) % notes.length;
      catWhisper.textContent = notes[idx];
      catBtn.classList.add('is-whispering');
      clearTimeout(catBtn._t);
      catBtn._t = setTimeout(() => catBtn.classList.remove('is-whispering'), 2600);
    });
  }

  // 4. 阅读历史记录（在首页「沉淀与思考」显示轻量已读标记）
  try {
    const readKey = 'zhen-read-articles';
    const visited = new Set(JSON.parse(localStorage.getItem(readKey) || '[]'));
    const match = location.pathname.match(/^\/articles\/([a-f0-9]+)\/?$/);
    if (match) {
      visited.add(match[1]);
      localStorage.setItem(readKey, JSON.stringify([...visited]));
    }
    document.querySelectorAll('.writing[data-slug]').forEach((row) => {
      if (visited.has(row.dataset.slug)) row.classList.add('is-read');
    });
  } catch {}

  // 5. Command Palette 2.0（支持全文段落检索 + 键盘上下键 + 快捷命令）
  const dialog = $('#search-dialog');
  const input = $('#search-input');
  const results = $('#search-results');
  const meta = $('#search-meta');
  let indexData = null;
  let chunksData = null;
  let activeIdx = 0;

  async function loadSearchData() {
    if (!indexData) {
      const res = await fetch('/search-index.json');
      if (!res.ok) throw new Error('index unavailable');
      indexData = await res.json();
    }
    if (!chunksData) {
      fetch('/search-chunks.json')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) chunksData = d;
        })
        .catch(() => {});
    }
    return indexData;
  }

  function escapeReg(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function buildHighlightedFragment(text, terms) {
    const frag = document.createDocumentFragment();
    if (!terms.length || !text) {
      frag.append(text || '');
      return frag;
    }
    const re = new RegExp(`(${terms.map(escapeReg).join('|')})`, 'gi');
    const parts = text.split(re);
    parts.forEach((part, idx) => {
      if (idx % 2 === 1) {
        const mark = document.createElement('mark');
        mark.textContent = part;
        frag.append(mark);
      } else if (part) {
        frag.append(part);
      }
    });
    return frag;
  }

  function extractSnippet(text, terms) {
    if (!text) return '';
    if (!terms.length) return text.slice(0, 110);
    const lower = text.toLowerCase();
    const pos = lower.indexOf(terms[0]);
    if (pos < 0) return text.slice(0, 110);
    const start = Math.max(0, pos - 34);
    const end = Math.min(text.length, pos + 86);
    return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }

  const quickActions = [
    {
      title: '切换深色 / 浅色阅读模式',
      kind: '命令',
      summary: '立即在玄黑哑金与宣纸浅色之间切换',
      action: () => {
        toggleTheme();
        dialog?.close();
      },
    },
    {
      title: '打开知识星图 2.0（星云视图）',
      kind: '跳转',
      summary: '探索 3 大主题与全部内容之间的引力关联',
      url: '/knowledge-map/',
    },
    {
      title: '打开时间演化星轨视图',
      kind: '跳转',
      summary: '按时间轴纵览 10 月至 12 月研究重点迁徙',
      url: '/knowledge-map/?view=timeline',
    },
    {
      title: '浏览全部 AI 情报归档',
      kind: '跳转',
      summary: '按日报、周报、月报、月份和工程概念筛选',
      url: '/ai/',
    },
  ];

  function updateActiveResult() {
    const items = results?.querySelectorAll('a, button.cmd-item') || [];
    items.forEach((node, idx) => {
      node.classList.toggle('is-active', idx === activeIdx);
      if (idx === activeIdx) node.scrollIntoView({ block: 'nearest' });
    });
  }

  async function runSearch() {
    if (!results) return;
    try {
      const idx = await loadSearchData();
      const rawQ = (input?.value || '').trim();
      const q = rawQ.toLowerCase();
      activeIdx = 0;

      // 命令模式：输入 > 或空查询展示快捷动作 + 内容
      if (q.startsWith('>')) {
        const cmdQ = q.slice(1).trim();
        const cmds = quickActions.filter((c) => !cmdQ || (c.title + c.summary).toLowerCase().includes(cmdQ));
        if (meta) meta.textContent = `快捷命令（${cmds.length}） · ↑↓ 选择，Enter 执行`;
        results.replaceChildren(
          ...cmds.map((c) => {
            const el = c.action ? document.createElement('button') : document.createElement('a');
            if (c.action) {
              el.type = 'button';
              el.className = 'cmd-item';
              el.onclick = c.action;
            } else {
              el.href = c.url;
            }
            const head = document.createElement('div');
            head.className = 'sr-row-head';
            const st = document.createElement('strong');
            st.textContent = c.title;
            const kd = document.createElement('span');
            kd.className = 'sr-kind';
            kd.textContent = c.kind;
            head.append(st, kd);
            const sn = document.createElement('span');
            sn.className = 'sr-snippet';
            sn.textContent = c.summary;
            el.append(head, sn);
            return el;
          })
        );
        updateActiveResult();
        return;
      }

      const terms = q ? q.split(/\s+/).filter(Boolean) : [];
      const scored = [];
      const seenUrl = new Set();

      // 先匹配标题与摘要
      for (const item of idx) {
        const titleL = (item.title || '').toLowerCase();
        const sumL = (item.summary || '').toLowerCase();
        const concL = (item.concepts || []).join(' ').toLowerCase();
        const hay = `${titleL} ${sumL} ${concL} ${(item.kind || '').toLowerCase()}`;
        if (!terms.length || terms.every((t) => hay.includes(t))) {
          const score = !terms.length
            ? 1
            : terms.reduce((acc, t) => acc + (titleL.includes(t) ? 5 : concL.includes(t) ? 3 : 1), 0);
          scored.push({
            ...item,
            score,
            snippet: extractSnippet(item.summary || '', terms),
          });
          seenUrl.add(item.url);
        }
      }

      // 再检索全文段落分片（捕获正文技术细节）
      if (terms.length && Array.isArray(chunksData)) {
        for (const ch of chunksData) {
          if (seenUrl.has(ch.url)) continue;
          const hay = `${ch.title || ''} ${ch.heading || ''} ${ch.text || ''}`.toLowerCase();
          if (terms.every((t) => hay.includes(t))) {
            scored.push({
              title: ch.title,
              kind: `${ch.kind || '正文'} · 命中正文`,
              url: ch.url,
              score: 2,
              snippet: extractSnippet(ch.text || '', terms),
            });
            seenUrl.add(ch.url);
          }
        }
      }

      scored.sort((a, b) => b.score - a.score);

      if (meta) {
        meta.textContent = q
          ? `命中 ${scored.length} 条（含全文检索） · ↑↓ 选择，Enter 打开`
          : `共索引 ${idx.length} 条内容 · 输入 > 查看快捷命令`;
      }

      if (!scored.length) {
        const empty = document.createElement('div');
        empty.className = 'search-empty';
        empty.textContent = '没有找到匹配内容，可以换个技术词或输入 > 使用快捷命令。';
        results.replaceChildren(empty);
        return;
      }

      results.replaceChildren(
        ...scored.slice(0, 20).map((item) => {
          const a = document.createElement('a');
          a.href = item.url;
          const head = document.createElement('div');
          head.className = 'sr-row-head';
          const st = document.createElement('strong');
          st.append(buildHighlightedFragment(item.title, terms), ' ↗');
          const kd = document.createElement('span');
          kd.className = 'sr-kind';
          kd.textContent = item.kind || '';
          head.append(st, kd);
          a.append(head);
          if (item.snippet) {
            const sn = document.createElement('span');
            sn.className = 'sr-snippet';
            sn.append(buildHighlightedFragment(item.snippet, terms));
            a.append(sn);
          }
          return a;
        })
      );
      updateActiveResult();
    } catch {
      const err = document.createElement('div');
      err.className = 'search-empty';
      err.textContent = '搜索暂时不可用，请从导航浏览文章与期刊。';
      results.replaceChildren(err);
    }
  }

  function openSearch(prefill = '') {
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    if (input) {
      if (prefill) input.value = prefill;
      input.focus();
    }
    runSearch();
  }

  document.querySelectorAll('.search').forEach((btn) => {
    btn.addEventListener('click', () => openSearch());
  });

  document.querySelectorAll('[data-search-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (input) input.value = btn.dataset.searchPreset || '';
      input?.focus();
      runSearch();
    });
  });

  $('#close-search')?.addEventListener('click', () => dialog?.close());
  input?.addEventListener('input', runSearch);
  input?.addEventListener('keydown', (e) => {
    const items = results?.querySelectorAll('a, button.cmd-item') || [];
    if (!items.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % items.length;
      updateActiveResult();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + items.length) % items.length;
      updateActiveResult();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[activeIdx]?.click();
    }
  });

  dialog?.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const outside =
      e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
    if (outside) dialog.close();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
    }
  });

  // 6. 站内链接悬停预览卡（Obsidian / Wikipedia 风格）
  const previewCard = $('#hover-preview');
  if (previewCard && matchMedia('(pointer: fine)').matches && !matchMedia('(max-width: 700px)').matches) {
    let previewMap = null;
    let hoverTimer = null;

    async function ensurePreviewMap() {
      if (previewMap) return previewMap;
      const list = await loadSearchData();
      previewMap = new Map(list.map((x) => [x.url, x]));
      return previewMap;
    }

    document.addEventListener('pointerover', (e) => {
      const link = e.target.closest('.prose a[href^="/"], .related-item[href^="/"], .stream-item[href^="/"]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href || href.startsWith('/#')) return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(async () => {
        try {
          const map = await ensurePreviewMap();
          const item = map.get(href);
          if (!item) return;
          previewCard.replaceChildren();
          const sm = document.createElement('small');
          sm.textContent = item.kind || '站内链接';
          const st = document.createElement('strong');
          st.textContent = item.title;
          const p = document.createElement('p');
          p.textContent = item.summary || '';
          previewCard.append(sm, st, p);
          const rect = link.getBoundingClientRect();
          const left = Math.min(window.innerWidth - 360, Math.max(16, rect.left));
          const top = rect.bottom + 10 + 150 > window.innerHeight ? Math.max(16, rect.top - 140) : rect.bottom + 10;
          previewCard.style.left = `${left}px`;
          previewCard.style.top = `${top}px`;
          previewCard.classList.add('is-visible');
        } catch {}
      }, 220);
    });

    document.addEventListener('pointerout', (e) => {
      if (e.target.closest('.prose a[href^="/"], .related-item[href^="/"], .stream-item[href^="/"]')) {
        clearTimeout(hoverTimer);
        previewCard.classList.remove('is-visible');
      }
    });
  }

  // 7. 归档页多维筛选（类型 + 月份 + 工程概念 + 关键词 + 渐进展开）
  const archiveGrid = $('.archive-grid');
  if (archiveGrid) {
    const cards = Array.from(archiveGrid.querySelectorAll('[data-kind]'));
    const kindButtons = Array.from(document.querySelectorAll('[data-kind-filter]'));
    const conceptButtons = Array.from(document.querySelectorAll('[data-concept-filter]'));
    const searchInput = $('#archive-search');
    const monthSelect = $('#archive-month');
    const statusEl = $('#archive-status-text');
    const moreBtn = $('#archive-more');
    const PAGE_SIZE = 18;
    const params = new URLSearchParams(location.search);
    const filterState = {
      kind: params.get('kind') || 'all',
      month: params.get('month') || 'all',
      concept: params.get('concept') || 'all',
      query: (params.get('q') || '').trim().toLowerCase(),
      limit: PAGE_SIZE,
    };

    if (searchInput && filterState.query) searchInput.value = filterState.query;
    if (monthSelect && filterState.month !== 'all') monthSelect.value = filterState.month;

    function syncFilterButtons() {
      kindButtons.forEach((x) => {
        const active = (x.dataset.kindFilter || 'all') === filterState.kind;
        x.classList.toggle('active', active);
        x.setAttribute('aria-pressed', String(active));
      });
      conceptButtons.forEach((x) => {
        const active = (x.dataset.conceptFilter || 'all') === filterState.concept;
        x.classList.toggle('active', active);
        x.setAttribute('aria-pressed', String(active));
      });
    }

    function renderArchive() {
      syncFilterButtons();
      const matched = cards.filter((card) => {
        if (filterState.kind !== 'all' && card.dataset.kind !== filterState.kind) return false;
        if (filterState.month !== 'all' && card.dataset.month !== filterState.month) return false;
        if (filterState.concept !== 'all') {
          const list = (card.dataset.concepts || '').split('|');
          if (!list.includes(filterState.concept)) return false;
        }
        if (filterState.query) {
          const text = (card.dataset.search || card.textContent || '').toLowerCase();
          if (!text.includes(filterState.query)) return false;
        }
        return true;
      });

      const matchedSet = new Set(matched);
      let shown = 0;
      cards.forEach((card) => {
        if (!matchedSet.has(card)) {
          card.hidden = true;
          return;
        }
        shown += 1;
        card.hidden = shown > filterState.limit;
      });

      const visibleCount = Math.min(matched.length, filterState.limit);
      if (statusEl) {
        const tagText = filterState.concept !== 'all' ? ` · 概念「${filterState.concept}」` : '';
        statusEl.textContent = matched.length
          ? `当前显示 ${visibleCount} / ${matched.length} 期归档${tagText}`
          : `没有符合筛选条件的期刊${tagText}。`;
      }
      if (moreBtn) {
        const remaining = matched.length - visibleCount;
        moreBtn.hidden = remaining <= 0;
        if (remaining > 0) moreBtn.textContent = `展开更多（剩余 ${remaining} 期）`;
      }
    }

    kindButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        filterState.kind = btn.dataset.kindFilter || 'all';
        filterState.limit = PAGE_SIZE;
        renderArchive();
      });
    });

    conceptButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.conceptFilter || 'all';
        filterState.concept = filterState.concept === next ? 'all' : next;
        filterState.limit = PAGE_SIZE;
        renderArchive();
      });
    });

    searchInput?.addEventListener('input', (e) => {
      filterState.query = e.target.value.trim().toLowerCase();
      filterState.limit = PAGE_SIZE;
      renderArchive();
    });

    monthSelect?.addEventListener('change', (e) => {
      filterState.month = e.target.value || 'all';
      filterState.limit = PAGE_SIZE;
      renderArchive();
    });

    moreBtn?.addEventListener('click', () => {
      filterState.limit += PAGE_SIZE;
      renderArchive();
    });

    renderArchive();
  }

  // 8. 阅读页增强：ScrollSpy 目录高亮 + 剩余阅读时长 + 字号切换 + Zen 聚焦 + AI 复制
  const prose = $('.prose');
  if (prose) {
    // 字号记忆
    try {
      const savedSize = localStorage.getItem('zhen-font-size');
      if (['sm', 'md', 'lg'].includes(savedSize)) document.body.dataset.fontSize = savedSize;
    } catch {}

    const fontSizes = ['sm', 'md', 'lg'];
    const fontLabels = { sm: '字号: 小', md: '字号: 中', lg: '字号: 大' };
    const fontBtn = $('#toggle-font');
    const syncFontLabel = () => {
      if (!fontBtn) return;
      const cur = document.body.dataset.fontSize || 'md';
      fontBtn.textContent = fontLabels[cur] || '字号: 中';
    };
    syncFontLabel();
    fontBtn?.addEventListener('click', () => {
      const cur = document.body.dataset.fontSize || 'md';
      const next = fontSizes[(fontSizes.indexOf(cur) + 1) % fontSizes.length];
      document.body.dataset.fontSize = next;
      syncFontLabel();
      try {
        localStorage.setItem('zhen-font-size', next);
      } catch {}
    });

    // Zen 聚焦阅读模式
    const zenBtn = $('#toggle-zen');
    zenBtn?.addEventListener('click', () => {
      const active = document.body.classList.toggle('zen-mode');
      zenBtn.setAttribute('aria-pressed', String(active));
      zenBtn.textContent = active ? '退出聚焦' : '聚焦阅读';
    });

    // 复制 Markdown 引用 & 复制给 AI 追问上下文
    const flashBtn = (btn, text) => {
      const orig = btn.dataset.orig || btn.textContent;
      btn.dataset.orig = orig;
      btn.textContent = text;
      setTimeout(() => {
        btn.textContent = orig;
      }, 1800);
    };

    $('#copy-citation')?.addEventListener('click', async (e) => {
      const title = document.querySelector('.reading-head h1')?.textContent?.trim() || document.title;
      const md = `[${title}](${location.href}) — 朕有话说`;
      try {
        await navigator.clipboard.writeText(md);
        flashBtn(e.currentTarget, '✓ 已复制引用');
      } catch {
        flashBtn(e.currentTarget, '请手动复制地址');
      }
    });

    $('#copy-ai-context')?.addEventListener('click', async (e) => {
      const title = document.querySelector('.reading-head h1')?.textContent?.trim() || document.title;
      const bodyText = prose.innerText.replace(/\n{3,}/g, '\n\n').trim().slice(0, 6000);
      const payload = `以下是我正在阅读的《${title}》（来源：${location.href}），请结合文章内容与我一起深入探讨其中的关键假设、潜在反例与工程落地细节：\n\n---\n${bodyText}\n---`;
      try {
        await navigator.clipboard.writeText(payload);
        flashBtn(e.currentTarget, '✓ 已复制 AI 上下文');
      } catch {
        flashBtn(e.currentTarget, '复制受限');
      }
    });

    // TOC ScrollSpy & 预计剩余阅读时间
    const headings = Array.from(prose.querySelectorAll('h2[id]'));
    const tocLinks = new Map(
      Array.from(document.querySelectorAll('.toc a[href^="#"]')).map((a) => [a.getAttribute('href').slice(1), a])
    );
    const totalWords = (prose.textContent || '').trim().length;
    const totalMins = Math.max(1, Math.round(totalWords / 450));
    const remEl = $('#toc-remaining');

    if (headings.length && tocLinks.size) {
      const setCurrent = (id) => {
        tocLinks.forEach((link, key) => link.classList.toggle('is-current', key === id));
      };
      setCurrent(headings[0].id);
      const obs = new IntersectionObserver(
        (entries) => {
          const visible = entries.filter((en) => en.isIntersecting);
          if (visible.length) setCurrent(visible[0].target.id);
        },
        { rootMargin: '-12% 0px -70% 0px', threshold: 0 }
      );
      headings.forEach((h) => obs.observe(h));
    }

    if (remEl) {
      const updateRem = () => {
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const ratio = Math.min(1, Math.max(0, window.scrollY / max));
        const left = Math.max(0, Math.ceil(totalMins * (1 - ratio)));
        remEl.textContent = ratio > 0.94 ? '✓ 已读至文末' : `预计剩余约 ${left} 分钟`;
      };
      updateRem();
      window.addEventListener('scroll', updateRem, { passive: true });
    }
  }

  // 9. 页面顶部阅读进度条
  const progressBar = $('.progress');
  if (progressBar) {
    let ticking = false;
    const updateProgress = () => {
      ticking = false;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      progressBar.style.width = (maxScroll > 0 ? Math.min(100, (window.scrollY / maxScroll) * 100) : 0) + '%';
    };
    window.addEventListener(
      'scroll',
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(updateProgress);
        }
      },
      { passive: true }
    );
  }

  // 10. 一键生成「玄黑哑金金句海报」（纯前端 1080×1440 Canvas 渲染，支持下载与复制图片）
  const posterDialog = $('#quote-poster-dialog');
  const posterCanvas = $('#quote-poster-canvas');
  if (posterDialog && posterCanvas) {
    const quoteInput = $('#poster-quote-input');
    const statusEl = $('#poster-status');
    const themeBtns = Array.from(posterDialog.querySelectorAll('[data-poster-theme]'));
    const ctx = posterCanvas.getContext('2d');
    const W = 1080;
    const H = 1440;

    let posterTheme = document.body.classList.contains('light') ? 'light' : 'dark';
    let currentMeta = {
      title: '朕有话说 · AI 前沿观测站',
      text: '',
      meta: '',
      date: '',
      url: '/',
      tags: [],
    };
    let emblemImg = null;
    const loadEmblem = () =>
      new Promise((resolve) => {
        if (emblemImg) return resolve(emblemImg);
        const src = document.querySelector('.brand .seal-art')?.currentSrc || '/brand-emblem.webp';
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          emblemImg = img;
          resolve(img);
        };
        img.onerror = () => resolve(null);
        img.src = src;
      });

    // 中英文混排智能换行（避免标点落在行首）
    const wrapMixedText = (text, maxWidth, font) => {
      ctx.font = font;
      const lines = [];
      const noStart = /^[，。！？、；：）》」』】.,!?;:\])]/;
      const paragraphs = String(text || '').replace(/\r/g, '').split('\n');
      for (const para of paragraphs) {
        const chars = Array.from(para.trim());
        if (!chars.length) continue;
        let line = '';
        for (let i = 0; i < chars.length; i++) {
          const ch = chars[i];
          const test = line + ch;
          if (ctx.measureText(test).width > maxWidth && line.length > 0) {
            if (noStart.test(ch) && line.length > 1) {
              lines.push(test);
              line = '';
            } else {
              lines.push(line);
              line = ch;
            }
          } else {
            line = test;
          }
        }
        if (line) lines.push(line);
      }
      return lines;
    };

    const drawPoster = async () => {
      const img = await loadEmblem();
      const isLight = posterTheme === 'light';
      const quote = (quoteInput?.value || currentMeta.text || '').trim() || currentMeta.title;

      // 1) 背景渐变
      const bgGrad = ctx.createRadialGradient(W * 0.78, H * 0.16, 40, W * 0.5, H * 0.5, H * 0.85);
      if (isLight) {
        bgGrad.addColorStop(0, '#fbf8ef');
        bgGrad.addColorStop(0.55, '#f3efe4');
        bgGrad.addColorStop(1, '#eae3d2');
      } else {
        bgGrad.addColorStop(0, '#181b17');
        bgGrad.addColorStop(0.5, '#0e110f');
        bgGrad.addColorStop(1, '#080a09');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      const gold = isLight ? '#8a6420' : '#d8be85';
      const goldSoft = isLight ? 'rgba(138, 100, 32, 0.24)' : 'rgba(216, 190, 133, 0.24)';
      const goldFaint = isLight ? 'rgba(138, 100, 32, 0.11)' : 'rgba(216, 190, 133, 0.11)';
      const ink = isLight ? '#1e1b16' : '#f0ebe0';
      const muted = isLight ? '#655c4c' : '#9c9687';

      // 2) 右上角极细哑金浑天星盘暗纹（呼应首页视觉基因）
      ctx.save();
      ctx.translate(W * 0.84, H * 0.14);
      ctx.strokeStyle = goldFaint;
      ctx.lineWidth = 1.6;
      [180, 260, 340].forEach((rr, idx) => {
        ctx.beginPath();
        if (idx === 1) ctx.setLineDash([8, 12]);
        else ctx.setLineDash([]);
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.setLineDash([]);
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const inner = i % 3 === 0 ? 242 : 252;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * 260, Math.sin(a) * 260);
        ctx.stroke();
      }
      ctx.restore();

      // 3) 双层哑金杂志画框与四角菱标
      ctx.strokeStyle = goldSoft;
      ctx.lineWidth = 2;
      ctx.strokeRect(52, 52, W - 104, H - 104);
      ctx.strokeStyle = goldFaint;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(66, 66, W - 132, H - 132);

      // 4) 顶部品牌栏（第 9 版盘龙朕字徽章 + 站点坐标）
      const topY = 128;
      if (img) {
        ctx.drawImage(img, 108, topY - 4, 88, 88);
      } else {
        ctx.strokeStyle = gold;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(152, topY + 40, 38, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = gold;
      ctx.font = '600 36px "PingFang SC", "Noto Sans SC", -apple-system, sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText('朕有话说', 218, topY + 6);
      ctx.fillStyle = muted;
      ctx.font = '500 18px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('ZHEN · AI OBSERVATORY', 218, topY + 54);

      if (currentMeta.meta) {
        ctx.font = '500 20px "PingFang SC", -apple-system, sans-serif';
        const pillText = currentMeta.meta.slice(0, 28);
        const tw = ctx.measureText(pillText).width;
        const px = W - 108 - tw - 36;
        ctx.strokeStyle = goldSoft;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(px, topY + 20, tw + 36, 44, 22);
        ctx.stroke();
        ctx.fillStyle = gold;
        ctx.fillText(pillText, px + 18, topY + 31);
      }

      // 5) 中央金句正文（按字数自适应字号）
      const qLen = quote.length;
      const fontSize = qLen <= 55 ? 54 : qLen <= 105 ? 46 : 40;
      const lineHeight = Math.round(fontSize * 1.62);
      const quoteFont = `500 ${fontSize}px "PingFang SC", "Songti SC", "Noto Serif SC", Georgia, serif`;
      const quoteLines = wrapMixedText(quote, W - 240, quoteFont).slice(0, 9);

      // 装饰性大引号「
      ctx.fillStyle = gold;
      ctx.font = '600 108px Georgia, "Songti SC", serif';
      ctx.fillText('「', 92, 340);

      const blockH = quoteLines.length * lineHeight;
      const startY = Math.max(430, Math.round(H * 0.48 - blockH / 2));
      ctx.fillStyle = ink;
      ctx.font = quoteFont;
      quoteLines.forEach((ln, idx) => {
        ctx.fillText(ln, 120, startY + idx * lineHeight);
      });

      // 收尾引号」
      ctx.fillStyle = goldSoft;
      ctx.font = '600 92px Georgia, "Songti SC", serif';
      ctx.fillText('」', W - 186, startY + blockH - 12);

      // 6) 概念胶囊标签
      const tags = (currentMeta.tags || []).filter(Boolean).slice(0, 3);
      if (tags.length) {
        let tx = 120;
        const ty = Math.min(H - 360, startY + blockH + 74);
        ctx.font = '500 22px "PingFang SC", -apple-system, sans-serif';
        tags.forEach((tag) => {
          const label = `#${tag}`;
          const tw = ctx.measureText(label).width;
          if (tx + tw + 34 > W - 110) return;
          ctx.fillStyle = isLight ? 'rgba(138, 100, 32, 0.09)' : 'rgba(216, 190, 133, 0.11)';
          ctx.beginPath();
          ctx.roundRect(tx, ty, tw + 34, 44, 22);
          ctx.fill();
          ctx.strokeStyle = goldSoft;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = gold;
          ctx.fillText(label, tx + 17, ty + 10);
          tx += tw + 48;
        });
      }

      // 7) 底部来源文章标题与观测站网址
      const divY = H - 270;
      ctx.strokeStyle = goldSoft;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(110, divY);
      ctx.lineTo(W - 110, divY);
      ctx.stroke();

      const titleFont = '500 28px "PingFang SC", -apple-system, sans-serif';
      const titleLines = wrapMixedText(currentMeta.title, W - 220, titleFont).slice(0, 2);
      ctx.fillStyle = ink;
      ctx.font = titleFont;
      titleLines.forEach((ln, idx) => {
        ctx.fillText(ln, 110, divY + 34 + idx * 40);
      });

      ctx.fillStyle = muted;
      ctx.font = '400 22px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('yuanzhen84.github.io', 110, H - 134);
      ctx.fillStyle = gold;
      ctx.font = '500 22px "PingFang SC", -apple-system, sans-serif';
      const motto = '观前沿 · 积所学 · 言所思';
      const mw = ctx.measureText(motto).width;
      ctx.fillText(motto, W - 110 - mw, H - 134);
    };

    const openPoster = (btn) => {
      const sel = (window.getSelection?.().toString() || '').trim();
      const selectedQuote = sel.length >= 10 && sel.length <= 220 ? sel : '';
      currentMeta = {
        title: btn.dataset.quoteTitle || document.title,
        text: selectedQuote || btn.dataset.quoteText || '',
        meta: btn.dataset.quoteMeta || '',
        date: btn.dataset.quoteDate || new Date().toISOString().slice(0, 10),
        url: btn.dataset.quoteUrl || location.pathname,
        tags: (btn.dataset.quoteTags || '').split('|').filter(Boolean),
      };
      posterTheme = document.body.classList.contains('light') ? 'light' : 'dark';
      themeBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.posterTheme === posterTheme));
      if (quoteInput) quoteInput.value = currentMeta.text;
      if (statusEl) {
        statusEl.textContent = selectedQuote
          ? '已自动填入您划选的段落 · 可微调后下载或复制'
          : '1080 × 1440 高清竖版海报 · 纯本地零延迟生成';
      }
      if (!posterDialog.open) posterDialog.showModal();
      drawPoster();
    };

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-quote-card]');
      if (btn) openPoster(btn);
    });

    $('#close-poster')?.addEventListener('click', () => posterDialog.close());
    posterDialog.addEventListener('click', (e) => {
      if (e.target === posterDialog) posterDialog.close();
    });

    quoteInput?.addEventListener('input', () => drawPoster());
    themeBtns.forEach((b) => {
      b.addEventListener('click', () => {
        posterTheme = b.dataset.posterTheme;
        themeBtns.forEach((x) => x.classList.toggle('is-active', x === b));
        drawPoster();
      });
    });

    $('#poster-download')?.addEventListener('click', () => {
      const a = document.createElement('a');
      a.download = `zhen-quote-${currentMeta.date || 'card'}.png`;
      a.href = posterCanvas.toDataURL('image/png');
      a.click();
      if (statusEl) statusEl.textContent = `✓ 已导出高清海报 ${a.download}`;
    });

    $('#poster-copy')?.addEventListener('click', async () => {
      if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
        if (statusEl) statusEl.textContent = '当前浏览器不支持直接复制图片，请点击「下载高清 PNG」';
        return;
      }
      try {
        const blob = await new Promise((resolve) => posterCanvas.toBlob(resolve, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        if (statusEl) statusEl.textContent = '✓ 已复制高清海报图片到剪贴板，可直接粘贴分享';
      } catch {
        if (statusEl) statusEl.textContent = '剪贴板权限受限，请直接点击「下载高清 PNG」';
      }
    });
  }
})();
