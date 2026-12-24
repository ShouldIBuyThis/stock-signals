/* i18n.js — 화면 언어 전환(한국어 기본 · English 선택). 2026-12-19 사용자 지시 "이 사이트 영어 버전으로".
   - 이 파일은 작고 항상 읽힌다. 영어를 고른 사람만 i18n-en.js(사전·번역기)를 추가로 받는다.
   - 바꾸는 것은 '보이는 글자'뿐이다. evaluate()·점수·등급·원장·자료는 건드리지 않는다.
   - 언어 선택: 주소 ?lang=en|ko → 저장값(localStorage) → 기본 한국어. 한국어로 되돌릴 때는 새로고침한다. */
(function () {
  var KEY = 'ss-lang', lang = null;
  try { var q = new URLSearchParams(location.search).get('lang'); if (q === 'en' || q === 'ko') { lang = q; localStorage.setItem(KEY, q); } } catch (e) {}
  if (!lang) { try { lang = localStorage.getItem(KEY); } catch (e) {} }
  if (lang !== 'en') lang = 'ko';
  window.__LANG = lang;

  if (lang === 'en') {
    var de = document.documentElement;
    de.setAttribute('lang', 'en');
    /* 번역 전 한국어가 잠깐 보이지 않게 가린다. 사전이 못 오더라도 2.5초 뒤에는 그대로 보인다. */
    de.classList.add('i18n-wait');
    var st = document.createElement('style');
    st.textContent = 'html.i18n-wait body{opacity:0}';
    document.head.appendChild(st);
    setTimeout(function () { de.classList.remove('i18n-wait'); }, 2500);
    var s = document.createElement('script');
    s.src = 'i18n-en.js?v=10';
    s.onerror = function () { de.classList.remove('i18n-wait'); };
    document.head.appendChild(s);
  }

  function setLang(next) {
    try { localStorage.setItem(KEY, next); } catch (e) {}
    try {
      var u = new URL(location.href);
      u.searchParams.delete('lang');
      location.replace(u.toString());
    } catch (e) { location.reload(); }
  }

  /* 버튼 자리: 머리글 첫 줄(참고용·✨ 추천기능 옆). 탭 줄에 넣으면 좁은 휴대폰(390~430px)에서
     🌙·🛒 버튼이 화면 밖으로 밀려서(실측: 버튼 없을 때 389px로 딱 맞음) 탭 줄은 건드리지 않는다. */
  function addButton() {
    if (document.getElementById('langBtn')) return;
    var anchor = document.getElementById('recoGuideBtn');
    if (!anchor || !anchor.parentNode) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'langBtn';
    b.className = 'lang-btn';
    b.setAttribute('data-noi18n', '');
    b.textContent = lang === 'en' ? '🌐 한국어' : '🌐 English';
    b.title = lang === 'en' ? '한국어로 보기' : 'View in English';
    b.setAttribute('aria-label', b.title);
    b.style.cssText = 'margin-left:6px;font-size:11px;font-weight:800;line-height:1.4;color:#fff;background:#37456a;'
      + 'border:1px solid rgba(255,255,255,.28);border-radius:999px;padding:2px 9px;cursor:pointer;white-space:nowrap;vertical-align:middle';
    b.addEventListener('click', function () { setLang(lang === 'en' ? 'ko' : 'en'); });
    anchor.parentNode.insertBefore(b, anchor.nextSibling);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton);
  else addButton();
})();
