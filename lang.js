(() => {
  const PREF_KEY = 'pref.lang';
  const path = window.location.pathname;
  const lang = (document.documentElement.lang || 'ko').toLowerCase();
  const currentLang = lang.startsWith('en') ? 'en' : 'ko';

  // 언어가 갈리는 페이지는 메인(/, /index-en)뿐이다. 도구 페이지는 한국어 콘텐츠이므로
  // 자동 리다이렉트 대상에서 제외한다.
  const isIndexKo = path === '/' || path.endsWith('/index.html');
  const isIndexEn = path.endsWith('index-en.html') || path.endsWith('/index-en') ||
    path.endsWith('/index-en/');

  // 크롤러(Googlebot·Bingbot 등) 판별 — 크롤러에게는 언어 자동 리다이렉트를 하지 않고
  // 요청한 URL(한국어 메인)을 그대로 읽게 한다.
  const isBot = !!navigator.webdriver ||
    /bot|crawl|spider|slurp|googlebot/i.test(navigator.userAgent || '');

  // 자동 리다이렉트: 첫 방문(설정 기록 없음)이고, 메인 페이지가 사용자 언어와 안 맞을 때만
  const saved = localStorage.getItem(PREF_KEY);
  if ((isIndexKo || isIndexEn) && !saved && !isBot) {
    const browserLang = (navigator.language || 'ko').toLowerCase();
    const preferKo = browserLang.startsWith('ko');

    if (preferKo && isIndexEn) {
      localStorage.setItem(PREF_KEY, 'ko');
      window.location.replace('index.html');
      return;
    }
    if (!preferKo && isIndexKo) {
      localStorage.setItem(PREF_KEY, 'en');
      window.location.replace('index-en.html');
      return;
    }
    localStorage.setItem(PREF_KEY, currentLang);
  }

  // 언어 선택 위젯 렌더링
  const koHref = currentLang === 'ko' ? path : '/';
  const enHref = currentLang === 'en' ? path : '/index-en';

  const wrap = document.createElement('div');
  wrap.className = 'lang-switcher';
  wrap.innerHTML = `
    <div class="lang-menu" id="langMenu" hidden>
      <a href="${koHref}" class="lang-option${currentLang === 'ko' ? ' active' : ''}" data-lang="ko" hreflang="ko" lang="ko">한국어</a>
      <a href="${enHref}" class="lang-option${currentLang === 'en' ? ' active' : ''}" data-lang="en" hreflang="en" lang="en">English</a>
    </div>
    <button id="langToggle" class="lang-toggle" aria-label="Language / 언어 선택" aria-expanded="false">
      ${currentLang === 'ko' ? '한국어' : 'English'}
    </button>
  `;
  document.body.appendChild(wrap);

  const toggle = document.getElementById('langToggle');
  const menu = document.getElementById('langMenu');

  toggle.addEventListener('click', () => {
    const open = !menu.hidden;
    menu.hidden = open;
    toggle.setAttribute('aria-expanded', String(!open));
  });

  document.querySelectorAll('.lang-option').forEach(opt => {
    opt.addEventListener('click', () => {
      localStorage.setItem(PREF_KEY, opt.dataset.lang);
    });
  });

  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) {
      menu.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }
  });
})();
