(() => {
  const ACTIVE_PAGE_KEY = 'lt_active_page';
  const { META_KEY, uid, load, save } = window.ArcanaStorage;

  let state = null;
  let activePageId = null;
  let searchQuery = '';
  let modalSubmitHandler = null;
  let draggedBoardId = null;

  const tabsBar = document.getElementById('tabs-bar');
  const boardsGrid = document.getElementById('boards-grid');
  const searchWrap = document.getElementById('search-wrap');
  const searchInput = document.getElementById('search-input');
  const syncBadge = document.getElementById('sync-badge');
  const syncText = document.getElementById('sync-text');
  const autoSortBtn = document.getElementById('btn-auto-sort');

  function updateAutoSortBtn() {
    if (autoSortBtn && state) {
      autoSortBtn.classList.toggle('active', Boolean(state.autoSort));
    }
  }

  if (autoSortBtn) {
    autoSortBtn.addEventListener('click', () => {
      if (!state) return;
      state.autoSort = !state.autoSort;
      updateAutoSortBtn();
      saveState();
      renderBoards();
    });
  }

  const modalBackdrop = document.getElementById('modal-backdrop');
  const modalTitle = document.getElementById('modal-title');
  const modalFields = document.getElementById('modal-fields');
  const modalForm = document.getElementById('modal-form');

  function toRoman(num) {
    const map = [
      [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
      [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
      [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']
    ];
    let res = '';
    let n = num;
    for (const [val, sym] of map) {
      while (n >= val) {
        res += sym;
        n -= val;
      }
    }
    return res || String(num);
  }

  function setSyncStatus(mode) {
    syncBadge.classList.toggle('local', mode !== 'sync');
    syncText.textContent = mode === 'sync' ? 'Chrome Sync' : 'Локально';
  }

  async function saveState() {
    const mode = await save(state);
    setSyncStatus(mode);
  }

  function getActivePage() {
    if (!state.pages.length) return null;
    return state.pages.find(p => p.id === activePageId) || state.pages[0];
  }

  function getHostname(url) {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  }

  function isPrivateHost(host) {
    return !host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host);
  }

  function renderTabs() {
    tabsBar.innerHTML = '';
    const current = getActivePage();
    if (current) activePageId = current.id;

    state.pages.forEach(page => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tab-btn${page.id === activePageId ? ' active' : ''}`;

      const label = document.createElement('span');
      label.textContent = page.name;
      btn.appendChild(label);

      const actions = document.createElement('span');
      actions.className = 'tab-actions';

      const editBtn = document.createElement('span');
      editBtn.className = 'tab-mini-btn';
      editBtn.textContent = '✎';
      editBtn.title = 'Переименовать вкладку';
      editBtn.addEventListener('click', e => {
        e.stopPropagation();
        openPageModal(page);
      });
      actions.appendChild(editBtn);

      if (state.pages.length > 1) {
        const delBtn = document.createElement('span');
        delBtn.className = 'tab-mini-btn';
        delBtn.textContent = '✕';
        delBtn.title = 'Удалить вкладку';
        delBtn.addEventListener('click', e => {
          e.stopPropagation();
          if (page.boards.length && !confirm(`Удалить вкладку «${page.name}» и все её доски?`)) return;
          state.pages = state.pages.filter(p => p.id !== page.id);
          if (activePageId === page.id) {
            activePageId = state.pages[0]?.id || null;
          }
          saveState();
          render();
        });
        actions.appendChild(delBtn);
      }

      btn.appendChild(actions);
      btn.addEventListener('click', () => {
        activePageId = page.id;
        localStorage.setItem(ACTIVE_PAGE_KEY, activePageId);
        render();
      });
      tabsBar.appendChild(btn);
    });

    const addTabBtn = document.createElement('button');
    addTabBtn.type = 'button';
    addTabBtn.className = 'tab-btn tab-add-btn';
    addTabBtn.textContent = '+';
    addTabBtn.title = 'Новая вкладка';
    addTabBtn.addEventListener('click', () => openPageModal(null));
    tabsBar.appendChild(addTabBtn);
  }

  function createFavicon(url, title) {
    const host = getHostname(url);
    if (isPrivateHost(host)) {
      const span = document.createElement('span');
      span.className = 'bookmark-favicon-fallback';
      span.textContent = (title || host || '?').trim().charAt(0);
      return span;
    }
    const img = document.createElement('img');
    img.className = 'bookmark-favicon';
    img.loading = 'lazy';
    img.alt = '';
    img.src = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`;
    img.addEventListener('error', () => {
      const fallback = document.createElement('span');
      fallback.className = 'bookmark-favicon-fallback';
      fallback.textContent = (title || host || '?').trim().charAt(0);
      img.replaceWith(fallback);
    });
    return img;
  }

  function getColCount() {
    const w = window.innerWidth;
    if (w >= 1180) return 4;
    if (w >= 880) return 3;
    if (w >= 580) return 2;
    return 1;
  }

  let lastColCount = getColCount();

  function renderBoards() {
    boardsGrid.innerHTML = '';
    const page = getActivePage();
    if (!page) return;

    const q = searchQuery.trim().toLowerCase();
    const numCols = getColCount();
    lastColCount = numCols;

    const cols = Array.from({ length: numCols }, (_, colIdx) => {
      const col = document.createElement('div');
      col.className = 'masonry-col';
      col.dataset.colIndex = colIdx;

      col.addEventListener('dragover', e => {
        if (!draggedBoardId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        col.classList.add('col-drag-over');
      });

      col.addEventListener('dragleave', e => {
        if (!col.contains(e.relatedTarget)) {
          col.classList.remove('col-drag-over');
        }
      });

      col.addEventListener('drop', e => {
        if (e.target.closest('.board-card')) return;
        e.preventDefault();
        col.classList.remove('col-drag-over');
        if (!draggedBoardId) return;
        const fromIdx = page.boards.findIndex(b => b.id === draggedBoardId);
        if (fromIdx === -1) return;
        const [moved] = page.boards.splice(fromIdx, 1);
        moved.col = colIdx;
        page.boards.push(moved);
        if (state.autoSort) {
          state.autoSort = false;
          updateAutoSortBtn();
        }
        saveState();
        renderBoards();
      });

      boardsGrid.appendChild(col);
      return col;
    });
    const colHeights = new Array(numCols).fill(0);

    page.boards.forEach((board, idx) => {
      const items = q
        ? board.items.filter(
            it => (it.t || '').toLowerCase().includes(q) || (it.u || '').toLowerCase().includes(q)
          )
        : board.items;

      if (q && items.length === 0) return;

      const card = document.createElement('article');
      card.className = 'board-card';
      card.style.animationDelay = `${Math.min(idx * 30, 300)}ms`;
      card.draggable = !q;
      card.dataset.boardId = board.id;

      // Cursor-following golden spotlight
      card.addEventListener('mousemove', e => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        card.style.setProperty('--my', `${e.clientY - rect.top}px`);
      });

      // Drag & Drop reordering
      card.addEventListener('dragstart', e => {
        if (e.target.closest('a, button')) {
          e.preventDefault();
          return;
        }
        draggedBoardId = board.id;
        document.body.classList.add('is-dragging');
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', board.id);
      });

      card.addEventListener('dragend', () => {
        draggedBoardId = null;
        document.body.classList.remove('is-dragging');
        card.classList.remove('dragging');
        boardsGrid.querySelectorAll('.drag-over, .col-drag-over').forEach(el => {
          el.classList.remove('drag-over', 'col-drag-over');
        });
      });

      card.addEventListener('dragover', e => {
        if (!draggedBoardId || draggedBoardId === board.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        card.classList.add('drag-over');
      });

      card.addEventListener('dragleave', () => {
        card.classList.remove('drag-over');
      });

      card.addEventListener('drop', e => {
        e.preventDefault();
        e.stopPropagation();
        card.classList.remove('drag-over');
        if (!draggedBoardId || draggedBoardId === board.id) return;
        const fromIdx = page.boards.findIndex(b => b.id === draggedBoardId);
        const toIdx = page.boards.findIndex(b => b.id === board.id);
        if (fromIdx === -1 || toIdx === -1) return;
        const targetCol = board.col ?? (toIdx % numCols);
        const [moved] = page.boards.splice(fromIdx, 1);
        moved.col = targetCol;
        page.boards.splice(toIdx, 0, moved);
        saveState();
        renderBoards();
      });

      const header = document.createElement('div');
      header.className = 'board-header';

      const arcana = document.createElement('div');
      arcana.className = 'board-arcana';
      arcana.textContent = toRoman(idx + 1);

      const h3 = document.createElement('h3');
      h3.className = 'board-title';
      h3.textContent = board.name;

      const actions = document.createElement('div');
      actions.className = 'board-actions';

      const addBmBtn = document.createElement('button');
      addBmBtn.className = 'icon-btn-sm';
      addBmBtn.textContent = '+';
      addBmBtn.title = 'Добавить закладку';
      addBmBtn.addEventListener('click', () => openBookmarkModal(board.id, null));

      const editBrdBtn = document.createElement('button');
      editBrdBtn.className = 'icon-btn-sm';
      editBrdBtn.textContent = '✎';
      editBrdBtn.title = 'Переименовать доску';
      editBrdBtn.addEventListener('click', () => openBoardModal(board));

      const delBrdBtn = document.createElement('button');
      delBrdBtn.className = 'icon-btn-sm danger';
      delBrdBtn.textContent = '✕';
      delBrdBtn.title = 'Удалить доску';
      delBrdBtn.addEventListener('click', () => {
        if (board.items.length && !confirm(`Удалить карту «${board.name}» (${board.items.length} закладок)?`)) {
          return;
        }
        page.boards = page.boards.filter(b => b.id !== board.id);
        saveState();
        render();
      });

      actions.append(addBmBtn, editBrdBtn, delBrdBtn);
      header.append(arcana, h3, actions);
      card.appendChild(header);

      const ul = document.createElement('ul');
      ul.className = 'bookmark-list';

      if (!items.length) {
        const empty = document.createElement('li');
        empty.className = 'empty-board-hint';
        empty.textContent = 'Пусто — нажми + чтобы добавить';
        ul.appendChild(empty);
      } else {
        items.forEach(item => {
          const li = document.createElement('li');
          li.className = 'bookmark-row';

          const a = document.createElement('a');
          a.className = 'bookmark-link';
          a.href = item.u;
          a.title = `${item.t}\n${item.u}`;
          a.appendChild(createFavicon(item.u, item.t));

          const span = document.createElement('span');
          span.className = 'bookmark-title';
          span.textContent = item.t || item.u;
          a.appendChild(span);

          const bmActions = document.createElement('div');
          bmActions.className = 'bookmark-actions';

          const editBtn = document.createElement('button');
          editBtn.className = 'icon-btn-sm';
          editBtn.textContent = '✎';
          editBtn.title = 'Редактировать';
          editBtn.addEventListener('click', e => {
            e.preventDefault();
            openBookmarkModal(board.id, item);
          });

          const delBtn = document.createElement('button');
          delBtn.className = 'icon-btn-sm danger';
          delBtn.textContent = '✕';
          delBtn.title = 'Удалить';
          delBtn.addEventListener('click', e => {
            e.preventDefault();
            board.items = board.items.filter(x => x.id !== item.id);
            saveState();
            render();
          });

          bmActions.append(editBtn, delBtn);
          li.append(a, bmActions);
          ul.appendChild(li);
        });
      }

      card.appendChild(ul);
      if (state.autoSort) {
        let minIdx = 0;
        for (let c = 1; c < numCols; c++) {
          if (colHeights[c] < colHeights[minIdx]) minIdx = c;
        }
        board.col = minIdx;
        cols[minIdx].appendChild(card);
        colHeights[minIdx] += 76 + Math.max(1, items.length) * 30;
      } else {
        const targetCol = Math.min(board.col !== undefined ? board.col : (idx % numCols), numCols - 1);
        board.col = targetCol;
        cols[targetCol].appendChild(card);
      }
    });
  }

  function render() {
    updateAutoSortBtn();
    renderTabs();
    renderBoards();
  }

  // Modal helpers
  function showModal(title, fieldsHtml, onSubmit) {
    modalTitle.textContent = title;
    modalFields.innerHTML = fieldsHtml;
    modalSubmitHandler = onSubmit;
    modalBackdrop.classList.remove('hidden');
    const firstInput = modalFields.querySelector('input, select');
    if (firstInput) firstInput.focus();
  }

  function closeModal() {
    modalBackdrop.classList.add('hidden');
    modalSubmitHandler = null;
  }

  function escapeAttr(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function openPageModal(page) {
    showModal(
      page ? 'Переименовать вкладку' : 'Новая вкладка',
      `<div class="field-group">
        <label for="f-page-name">Название</label>
        <input id="f-page-name" type="text" required value="${escapeAttr(page?.name || '')}" placeholder="Например: Dev" />
      </div>`,
      () => {
        const name = document.getElementById('f-page-name').value.trim();
        if (!name) return;
        if (page) {
          page.name = name;
        } else {
          const newPage = { id: uid('p'), name, boards: [] };
          state.pages.push(newPage);
          activePageId = newPage.id;
        }
        saveState();
        render();
      }
    );
  }

  function openBoardModal(board) {
    const page = getActivePage();
    if (!page) return;
    showModal(
      board ? 'Переименовать карту' : 'Новая карта',
      `<div class="field-group">
        <label for="f-board-name">Название карты</label>
        <input id="f-board-name" type="text" required value="${escapeAttr(board?.name || '')}" placeholder="Например: Инструменты" />
      </div>`,
      () => {
        const name = document.getElementById('f-board-name').value.trim();
        if (!name) return;
        if (board) {
          board.name = name;
        } else {
          page.boards.push({ id: uid('b'), name, items: [] });
        }
        saveState();
        render();
      }
    );
  }

  function openBookmarkModal(boardId, item) {
    const page = getActivePage();
    if (!page) return;
    const options = page.boards
      .map(b => `<option value="${escapeAttr(b.id)}"${b.id === boardId ? ' selected' : ''}>${escapeAttr(b.name)}</option>`)
      .join('');

    showModal(
      item ? 'Редактировать закладку' : 'Новая закладка',
      `<div class="field-group">
        <label for="f-bm-title">Название</label>
        <input id="f-bm-title" type="text" required value="${escapeAttr(item?.t || '')}" placeholder="Название сайта" />
      </div>
      <div class="field-group">
        <label for="f-bm-url">URL</label>
        <input id="f-bm-url" type="url" required value="${escapeAttr(item?.u || 'https://')}" placeholder="https://..." />
      </div>
      <div class="field-group">
        <label for="f-bm-board">Карта (доска)</label>
        <select id="f-bm-board">${options}</select>
      </div>`,
      () => {
        const t = document.getElementById('f-bm-title').value.trim();
        let u = document.getElementById('f-bm-url').value.trim();
        const targetBoardId = document.getElementById('f-bm-board').value;
        if (!u) return;
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;

        const targetBoard = page.boards.find(b => b.id === targetBoardId);
        if (!targetBoard) return;

        if (item) {
          if (boardId !== targetBoardId) {
            const oldBoard = page.boards.find(b => b.id === boardId);
            if (oldBoard) oldBoard.items = oldBoard.items.filter(x => x.id !== item.id);
            item.t = t || u;
            item.u = u;
            targetBoard.items.push(item);
          } else {
            item.t = t || u;
            item.u = u;
          }
        } else {
          targetBoard.items.push({ id: uid('i'), t: t || u, u });
        }
        saveState();
        render();
      }
    );
  }

  // Event listeners
  modalForm.addEventListener('submit', e => {
    e.preventDefault();
    if (modalSubmitHandler) modalSubmitHandler();
    closeModal();
  });
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-cancel').addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', e => {
    if (e.target === modalBackdrop) closeModal();
  });

  document.getElementById('btn-add-board').addEventListener('click', () => openBoardModal(null));

  function toggleSearch(forceOpen) {
    const show = forceOpen !== undefined ? forceOpen : searchWrap.classList.contains('hidden');
    searchWrap.classList.toggle('hidden', !show);
    if (show) {
      searchInput.focus();
    } else {
      searchInput.value = '';
      searchQuery = '';
      renderBoards();
    }
  }

  document.getElementById('btn-search').addEventListener('click', () => toggleSearch());
  document.getElementById('search-clear').addEventListener('click', () => toggleSearch(false));
  searchInput.addEventListener('input', e => {
    searchQuery = e.target.value;
    renderBoards();
  });

  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      toggleSearch(true);
    } else if (e.key === 'Escape') {
      if (!modalBackdrop.classList.contains('hidden')) closeModal();
      else if (!searchWrap.classList.contains('hidden')) toggleSearch(false);
    }
  });

  // Theme switcher
  const THEME_KEY = 'lt_theme';
  let currentTheme = localStorage.getItem(THEME_KEY) || 'tarot';

  function applyTheme(theme, persist = false) {
    currentTheme = ['tarot', 'dark', 'light'].includes(theme) ? theme : 'tarot';
    document.body.dataset.theme = currentTheme;
    localStorage.setItem(THEME_KEY, currentTheme);
    if (persist && typeof chrome !== 'undefined' && chrome.storage?.sync) {
      chrome.storage.sync.set({ [THEME_KEY]: currentTheme }).catch(() => {});
    }
  }
  applyTheme(currentTheme, false);

  document.getElementById('btn-theme').addEventListener('click', () => {
    const themes = [
      { id: 'tarot', label: 'Таро', cls: 'swatch-tarot' },
      { id: 'dark', label: 'Тёмный', cls: 'swatch-dark' },
      { id: 'light', label: 'Светлый', cls: 'swatch-light' }
    ];
    const html = `<div class="theme-grid">
      ${themes.map(th => `
        <button type="button" class="theme-option${currentTheme === th.id ? ' active' : ''}" data-theme-pick="${th.id}">
          <span class="theme-swatch ${th.cls}"></span>
          <span>${th.label}</span>
        </button>
      `).join('')}
    </div>`;
    showModal('Фон и тема', html, () => {});
    modalFields.querySelectorAll('[data-theme-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        applyTheme(btn.dataset.themePick, true);
        modalFields.querySelectorAll('[data-theme-pick]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  });

  // Export & Import
  document.getElementById('btn-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `arcanatab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  });

  const importInput = document.getElementById('import-file');
  document.getElementById('btn-import').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed && Array.isArray(parsed.pages)) {
        state = parsed;
      } else if (Array.isArray(parsed)) {
        state = {
          pages: parsed.map((pg, pi) => ({
            id: uid(`p${pi}`),
            name: pg.page || 'Page',
            boards: (pg.boards || []).map((b, bi) => ({
              id: uid(`b${bi}`),
              name: b.board || 'Board',
              items: (b.bookmarks || []).map((bm, ii) => ({
                id: uid(`i${ii}`),
                t: bm.title || bm.url,
                u: bm.url
              }))
            }))
          }))
        };
      } else {
        alert('Неизвестный формат JSON');
        return;
      }
      activePageId = state.pages[0]?.id || null;
      await saveState();
      render();
    } catch (err) {
      alert('Ошибка чтения JSON: ' + err.message);
    } finally {
      importInput.value = '';
    }
  });

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(async (changes, area) => {
      if (area === 'sync' && changes[META_KEY]) {
        const res = await load();
        state = res.data;
        setSyncStatus(res.mode);
        render();
      }
    });
  }

  window.addEventListener('resize', () => {
    if (state && getColCount() !== lastColCount) {
      renderBoards();
    }
  });

  function initCosmosCanvas() {
    const canvas = document.getElementById('cosmos-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let w = 0;
    let h = 0;
    let dpr = 1;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    const particles = Array.from({ length: 70 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.6 + Math.random() * 1.5,
      vx: (Math.random() - 0.5) * 0.14,
      vy: -0.08 - Math.random() * 0.22,
      phase: Math.random() * Math.PI * 2,
      speed: 0.012 + Math.random() * 0.02
    }));

    let t = 0;
    function frame() {
      if (document.body.dataset.theme === 'tarot') {
        t += 0.0025;
        ctx.clearRect(0, 0, w, h);

      // Rotating sacred geometry astrolabe in deep background
      const cx = w * 0.5;
      const cy = h * 0.48;
      const baseR = Math.min(w, h) * 0.42;

      ctx.save();
      ctx.translate(cx, cy);

      // Outer dashed celestial ring
      ctx.save();
      ctx.rotate(t * 0.35);
      ctx.strokeStyle = 'rgba(214, 178, 110, 0.09)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Middle ring with tick marks
      ctx.save();
      ctx.rotate(-t * 0.5);
      ctx.strokeStyle = 'rgba(214, 178, 110, 0.07)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12;
        const r1 = baseR * 0.76;
        const r2 = baseR * (i % 3 === 0 ? 0.82 : 0.79);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.restore();

      // Inner rotating octagram
      ctx.save();
      ctx.rotate(t * 0.25);
      ctx.strokeStyle = 'rgba(214, 178, 110, 0.055)';
      ctx.lineWidth = 0.8;
      const rSq = baseR * 0.52;
      for (let q = 0; q < 2; q++) {
        ctx.save();
        ctx.rotate((q * Math.PI) / 4);
        ctx.strokeRect(-rSq, -rSq, rSq * 2, rSq * 2);
        ctx.restore();
      }
      ctx.restore();

      ctx.restore();

      // Drifting golden stardust
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.phase += p.speed;
        if (p.y < -10) {
          p.y = h + 10;
          p.x = Math.random() * w;
        }
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;

        const alpha = 0.18 + 0.48 * (0.5 + 0.5 * Math.sin(p.phase));
        ctx.fillStyle = `rgba(236, 208, 149, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      }

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // Init
  (async () => {
    initCosmosCanvas();
    if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
      try {
        const th = await chrome.storage.sync.get(THEME_KEY);
        if (th[THEME_KEY]) applyTheme(th[THEME_KEY], false);
      } catch {}
    }
    const res = await load();
    state = res.data;
    setSyncStatus(res.mode);
    const savedPage = localStorage.getItem(ACTIVE_PAGE_KEY);
    if (savedPage && state.pages.some(p => p.id === savedPage)) {
      activePageId = savedPage;
    } else {
      activePageId = state.pages[0]?.id || null;
    }
    render();
  })();
})();
