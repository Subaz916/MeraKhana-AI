(function () {
  if (!document.body.classList.contains('app-body') || document.getElementById('luxuryShellHeader')) return;

  const page = location.pathname.split('/').pop() || 'dashboard.html';
  const activeByPage = {
    'dashboard.html': 'home',
    'diary.html': 'more',
    'history.html': 'more',
    'results.html': 'scan',
    'water.html': 'water',
    'profile.html': 'home',
    'settings.html': 'more',
    'admin.html': 'home',
    'ai-coach.html': 'coach',
    'scanner.html': 'scan',
    'affiliate.html': 'more',
    'wallet.html': 'more',
    'pricing.html': 'more',
    'recipe-builder.html': 'more'
  };
  const active = activeByPage[page] || 'home';
  const tabs = [
    { key: 'home', label: 'Home', short: 'Home', href: 'dashboard.html', icon: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>' },
    { key: 'coach', label: 'AI Coach', short: 'Coach', href: 'ai-coach.html', icon: '<path d="M12 3a4 4 0 0 1 4 4v2a4 4 0 0 1-3 3.87V15a3 3 0 0 1-3 3H8"/><path d="M8 7a4 4 0 0 0-4 4v2a4 4 0 0 0 3 3.87V15a3 3 0 0 1-3-3v-1"/><path d="M9 18h6"/><path d="M10 22h4"/>' },
    { key: 'scan', label: 'AI Scan', short: 'AI Scan', href: 'scanner.html?autocamera=1', icon: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 12h8"/>' },
    { key: 'water', label: 'Water', short: 'Water', href: 'water.html', icon: '<path d="M12 2s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z"/><path d="M9 15a3 3 0 0 0 3 3"/>' },
    { key: 'more', label: 'More', short: 'More', href: '#', icon: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>' }
  ];
  const moreItems = [
    { label: 'Recipe Builder', href: 'recipe-builder.html', icon: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8"/><path d="M8 11h6"/>' },
    { label: 'Food Diary', href: 'diary.html', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/>' },
    { label: 'History', href: 'history.html', icon: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>' },
    { label: 'Partner', href: 'affiliate.html', icon: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>' },
    { label: 'Wallet', href: 'wallet.html', icon: '<path d="M21 12V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-1"/><path d="M16 12h6v4h-6a2 2 0 1 1 0-4Z"/>' },
    { label: 'Plans', href: 'pricing.html', icon: '<path d="M20.59 13.41 13.42 20.6a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.5"/>' },
    { label: 'Settings', href: 'settings.html', featured: true, icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>' }
  ];
  const icon = (body, className) => '<svg class="' + className + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  const leafIcon = '<path d="M12 3c-4.5 0-8 2.9-8 7 0 2.6 1.4 4.8 3.7 6v3.2c0 .7.6 1.3 1.3 1.3h6c.7 0 1.3-.6 1.3-1.3V16c2.3-1.2 3.7-3.4 3.7-6 0-4.1-3.5-7-8-7Z"/><path d="M9 10.5h6M9.5 14h5"/>';
  const moreMarkup = '<div class="luxury-shell-more-menu" id="luxuryShellMoreMenu" aria-hidden="true">' + moreItems.map(item => '<a class="luxury-shell-more-link' + (item.featured ? ' featured' : '') + (page === item.href ? ' active' : '') + '" href="' + item.href + '">' + icon(item.icon, 'luxury-shell-more-icon') + '<span>' + item.label + '</span>' + (item.featured ? '<span class="luxury-shell-more-pill">Setup</span>' : '') + '</a>').join('') + '</div>';
  const tabMarkup = tabs.map((tab) => {
    if (tab.key === 'more') return '<div class="luxury-shell-more-wrap"><button type="button" class="luxury-shell-tab luxury-shell-more-btn' + (active === tab.key ? ' active' : '') + '" data-more-toggle="1" aria-haspopup="menu" aria-expanded="false">' + icon(tab.icon, 'luxury-shell-icon') + '<span>' + tab.label + '</span></button>' + moreMarkup + '</div>';
    return '<a class="luxury-shell-tab' + (active === tab.key ? ' active' : '') + '" href="' + tab.href + '"' + (active === tab.key ? ' aria-current="page"' : '') + '>' + icon(tab.icon, 'luxury-shell-icon') + '<span>' + tab.label + '</span></a>';
  }).join('');
  const dockMarkup = tabs.map((tab, index) => {
    if (tab.key === 'more') {
      return '<div class="luxury-shell-dock-item-wrap luxury-shell-more-wrap"><button type="button" class="luxury-shell-dock-item luxury-shell-more-btn' + (active === tab.key ? ' active' : '') + '" data-more-toggle="1" aria-label="More" aria-haspopup="menu" aria-expanded="false">' + icon(tab.icon, 'luxury-shell-dock-icon') + '</button><span>More</span>' + moreMarkup + '</div>';
    }
    const link = '<a class="luxury-shell-dock-item' + (active === tab.key ? ' active' : '') + (index === 2 ? ' luxury-shell-dock-center' : '') + '" href="' + tab.href + '" aria-label="' + tab.label + '">' + icon(tab.icon, 'luxury-shell-dock-icon') + '</a>';
    if (index === 2) return '<div class="luxury-shell-dock-scan">' + link + '<span>AI Scan</span></div>';
    return '<div class="luxury-shell-dock-item-wrap">' + link + '<span>' + tab.short + '</span></div>';
  }).join('');

  const header = document.createElement('header');
  header.id = 'luxuryShellHeader';
  header.className = 'luxury-shell-header';
  header.innerHTML = '<div class="luxury-shell-head-inner"><div class="luxury-shell-brand"><div class="luxury-shell-brand-mark">' + icon(leafIcon, 'luxury-shell-icon') + '<span></span></div><div class="luxury-shell-brand-copy"><div class="luxury-shell-brand-line"><strong>Mera Khana <em>AI</em></strong><span class="luxury-shell-plan">FREE</span></div><p class="luxury-shell-tagline">Pakistan\'s AI Nutrition App</p></div></div><div class="luxury-shell-actions" id="luxuryShellActions"></div></div><nav class="luxury-shell-tabs" aria-label="App tabs">' + tabMarkup + '</nav>';

  const dock = document.createElement('div');
  dock.id = 'luxuryShellDock';
  dock.className = 'luxury-shell-dock';
  dock.innerHTML = '<nav class="luxury-shell-dock-nav" aria-label="Mobile tabs">' + dockMarkup + '</nav>';

  document.body.insertBefore(header, document.body.firstChild);
  document.body.appendChild(dock);
  document.documentElement.classList.add('luxury-shell-ready');

  const actions = header.querySelector('#luxuryShellActions');

  const themeButton = document.createElement('button');
  themeButton.type = 'button';
  themeButton.className = 'luxury-shell-theme';
  themeButton.setAttribute('aria-label', 'Toggle theme');
  themeButton.innerHTML = icon('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>', 'luxury-shell-moon-icon') + icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.9 4.9l1.4 1.4"/><path d="M17.7 17.7l1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M4.9 19.1l1.4-1.4"/><path d="M17.7 6.3l1.4-1.4"/>', 'luxury-shell-sun-icon');
  if (actions) actions.appendChild(themeButton);

  const themeKey = 'mk_luxury_theme';
  const readTheme = () => {
    try { return localStorage.getItem(themeKey); } catch (error) { return null; }
  };
  const writeTheme = (value) => {
    try { localStorage.setItem(themeKey, value); } catch (error) { return; }
  };
  if (readTheme() === 'dark') document.documentElement.classList.add('dark');
  themeButton.addEventListener('click', () => {
    const dark = document.documentElement.classList.toggle('dark');
    writeTheme(dark ? 'dark' : 'light');
  });

  const closeMoreMenus = () => {
    document.querySelectorAll('.luxury-shell-more-wrap.open').forEach(w => {
      w.classList.remove('open');
      const btn = w.querySelector('[data-more-toggle]'); if (btn) btn.setAttribute('aria-expanded', 'false');
      const menu = w.querySelector('.luxury-shell-more-menu'); if (menu) menu.setAttribute('aria-hidden', 'true');
    });
  };
  document.querySelectorAll('[data-more-toggle]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const wrap = btn.closest('.luxury-shell-more-wrap');
      const willOpen = !wrap.classList.contains('open');
      closeMoreMenus();
      if (willOpen) {
        wrap.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
        const menu = wrap.querySelector('.luxury-shell-more-menu'); if (menu) menu.setAttribute('aria-hidden', 'false');
      }
    });
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.luxury-shell-more-wrap')) closeMoreMenus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMoreMenus(); });
})();
