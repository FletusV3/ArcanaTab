(() => {
  const titleInput = document.getElementById('p-title');
  const urlInput = document.getElementById('p-url');
  const pageSelect = document.getElementById('p-page');
  const boardSelect = document.getElementById('p-board');
  const statusEl = document.getElementById('p-status');
  const form = document.getElementById('popup-form');

  let state = null;

  function populateBoards(pageId, preferredBoardId) {
    boardSelect.innerHTML = '';
    const page = state.pages.find(p => p.id === pageId) || state.pages[0];
    if (!page) return;
    page.boards.forEach(b => {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = b.name;
      if (b.id === preferredBoardId) opt.selected = true;
      boardSelect.appendChild(opt);
    });
  }

  pageSelect.addEventListener('change', () => {
    populateBoards(pageSelect.value, null);
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const t = titleInput.value.trim();
    let u = urlInput.value.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;

    const page = state.pages.find(p => p.id === pageSelect.value);
    const board = page?.boards.find(b => b.id === boardSelect.value);
    if (!board) {
      statusEl.textContent = 'Нет доски для сохранения';
      return;
    }

    board.items.push({
      id: window.ArcanaStorage.uid('i'),
      t: t || u,
      u
    });

    localStorage.setItem('lt_popup_last_page', page.id);
    localStorage.setItem('lt_popup_last_board', board.id);

    await window.ArcanaStorage.save(state);
    statusEl.textContent = '✦ Добавлено!';
    setTimeout(() => window.close(), 650);
  });

  function applyPopupTheme(theme) {
    const t = ['tarot', 'dark', 'light'].includes(theme) ? theme : 'tarot';
    document.body.dataset.theme = t;
    const h1 = document.querySelector('.popup-header h1');
    if (h1) {
      h1.textContent = t === 'tarot' ? 'ЗАПЕЧАТЛЕТЬ АРКАН' : 'ДОБАВИТЬ ЗАКЛАДКУ';
    }
  }
  applyPopupTheme(localStorage.getItem('lt_theme') || 'tarot');

  (async () => {
    if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
      try {
        const th = await chrome.storage.sync.get('lt_theme');
        if (th.lt_theme) applyPopupTheme(th.lt_theme);
      } catch {}
    }
    const res = await window.ArcanaStorage.load();
    state = res.data;

    if (typeof chrome !== 'undefined' && chrome.tabs) {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab) {
          titleInput.value = tab.title || '';
          urlInput.value = tab.url || '';
        }
      } catch (e) {
        console.warn('Tab query error:', e);
      }
    }

    const lastPage = localStorage.getItem('lt_popup_last_page') || localStorage.getItem('lt_active_page');
    const lastBoard = localStorage.getItem('lt_popup_last_board');

    pageSelect.innerHTML = '';
    state.pages.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === lastPage) opt.selected = true;
      pageSelect.appendChild(opt);
    });

    populateBoards(pageSelect.value || state.pages[0]?.id, lastBoard);
  })();
})();
