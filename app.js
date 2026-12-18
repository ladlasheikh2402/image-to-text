/* ══════════════════════════════════════════════════════════════════
   Image to Text by Sheikh Ali Ahmad (Ladla Sheikh)
   OCR 100% in-browser (Tesseract.js). Image kabhi upload nahi hoti.
   Status rule: status screen par toast mein, button label barkarar.
   Sequence: Making/Reading… -> Downloaded / Installed sirf complete par.
   ══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }

  /* ── Toast ── */
  var toastTimer = null;
  /* toast(msg, ms): ms=0 status ko screen par rakhta hai jab tak
     agli toast na aye (Reading… / Downloading… / Installing…). */
  function toast(msg, ms) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    if (ms !== 0) toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 2600);
  }

  /* ── Scroll progress bar ── */
  window.addEventListener('scroll', function () {
    var h = document.documentElement;
    var max = h.scrollHeight - h.clientHeight;
    $('scrollBar').style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + '%';
  }, { passive: true });

  /* ── Theme toggle ── */
  function paintThemeBtn() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    $('themeIco').className = dark ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    $('themeTxt').textContent = dark ? 'Light' : 'Dark';
  }
  $('themeBtn').addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('itt_theme', next); } catch (e) {}
    paintThemeBtn();
  });
  paintThemeBtn();

  /* ── Mobile drawer ── */
  var drawer = $('ittDrawer'), overlay = $('ittDrawerOverlay');
  function setDrawer(open) {
    drawer.classList.toggle('open', open);
    overlay.classList.toggle('open', open);
    $('ittMenuBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  $('ittMenuBtn').addEventListener('click', function () { setDrawer(true); });
  $('ittDrawerX').addEventListener('click', function () { setDrawer(false); });
  overlay.addEventListener('click', function () { setDrawer(false); });
  drawer.querySelectorAll('.drawer-link,.drawer-cta').forEach(function (a) {
    a.addEventListener('click', function () { setDrawer(false); });
  });
  /* Drawer Install: hamesha visible mobile par; manual bypass se popup. */
  $('ittDrawerInstall').addEventListener('click', function () {
    setDrawer(false);
    if (window.__lsShowInstall) window.__lsShowInstall();
  });

  /* ══════════════ OCR DESK ══════════════ */
  var dropBox = $('dropBox'), fileInput = $('fileInput'),
      dropEmpty = $('dropEmpty'), dropFilled = $('dropFilled'),
      previewImg = $('previewImg'), scanBeam = $('scanBeam'),
      imgActions = $('imgActions'), imgName = $('imgName'),
      scanBtn = $('scanBtn'), progressWrap = $('progressWrap'),
      progressFill = $('progressFill'), progressTxt = $('progressTxt'),
      resultText = $('resultText'), countTag = $('countTag'),
      copyBtn = $('copyBtn'), downloadBtn = $('downloadBtn'), clearBtn = $('clearBtn');

  var currentFile = null, currentUrl = null, lang = 'eng', scanning = false;

  /* ── Languages: quick pills + searchable All-languages list (75+) ──
     Codes = asal Tesseract traineddata (tessdata 4.0.0 par verify).
     [tesseract code, naam, translate ISO] */
  var LANGS = [
    ['auto','Auto detect (English + Urdu + Arabic)','auto'],
    ['eng','English','en'],['urd','Urdu اردو','ur'],['ara','Arabic العربية','ar'],
    ['hin','Hindi हिन्दी','hi'],['pus','Pashto پښتو','ps'],['snd','Sindhi سنڌي','sd'],
    ['pan','Punjabi ਪੰਜਾਬੀ','pa'],['fas','Persian فارسی','fa'],['ben','Bengali বাংলা','bn'],
    ['tam','Tamil தமிழ்','ta'],['tel','Telugu తెలుగు','te'],['guj','Gujarati ગુજરાતી','gu'],
    ['mar','Marathi मराठी','mr'],['nep','Nepali नेपाली','ne'],['mal','Malayalam മലയാളം','ml'],
    ['kan','Kannada ಕನ್ನಡ','kn'],['sin','Sinhala සිංහල','si'],['asm','Assamese অসমীয়া','as'],
    ['ori','Odia ଓଡ଼ିଆ','or'],['san','Sanskrit संस्कृत','sa'],['chi_sim','Chinese Simplified 简体中文','zh-CN'],
    ['chi_tra','Chinese Traditional 繁體中文','zh-TW'],['jpn','Japanese 日本語','ja'],['kor','Korean 한국어','ko'],
    ['tha','Thai ไทย','th'],['vie','Vietnamese Tiếng Việt','vi'],['ind','Indonesian','id'],
    ['msa','Malay','ms'],['tgl','Filipino / Tagalog','tl'],['fra','French Français','fr'],
    ['deu','German Deutsch','de'],['spa','Spanish Español','es'],['ita','Italian Italiano','it'],
    ['por','Portuguese Português','pt'],['rus','Russian Русский','ru'],['tur','Turkish Türkçe','tr'],
    ['nld','Dutch Nederlands','nl'],['pol','Polish Polski','pl'],['ukr','Ukrainian Українська','uk'],
    ['heb','Hebrew עברית','he'],['ell','Greek Ελληνικά','el'],['ron','Romanian Română','ro'],
    ['ces','Czech Čeština','cs'],['swe','Swedish Svenska','sv'],['dan','Danish Dansk','da'],
    ['fin','Finnish Suomi','fi'],['nor','Norwegian Norsk','no'],['hun','Hungarian Magyar','hu'],
    ['bul','Bulgarian Български','bg'],['hrv','Croatian Hrvatski','hr'],['srp','Serbian Српски','sr'],
    ['srp_latn','Serbian Latin','sr'],['slk','Slovak Slovenčina','sk'],['slv','Slovenian Slovenščina','sl'],
    ['lit','Lithuanian Lietuvių','lt'],['lav','Latvian Latviešu','lv'],['est','Estonian Eesti','et'],
    ['cat','Catalan Català','ca'],['swa','Swahili Kiswahili','sw'],['amh','Amharic አማርኛ','am'],
    ['kat','Georgian ქართული','ka'],['hye','Armenian Հայերեն','hy'],['aze','Azerbaijani','az'],
    ['kaz','Kazakh Қазақша','kk'],['uzb','Uzbek','uz'],['mon','Mongolian Монгол','mn'],
    ['bod','Tibetan བོད་སྐད','bo'],['lao','Lao ລາວ','lo'],['khm','Khmer ខ្មែរ','km'],
    ['mya','Myanmar မြန်မာ','my'],['kir','Kyrgyz Кыргызча','ky'],['tgk','Tajik Тоҷикӣ','tg'],
    ['uig','Uyghur ئۇيغۇرچە','ug'],['kmr','Kurdish Kurmancî','ku'],['div','Dhivehi ދިވެހި','dv'],
    ['syr','Syriac ܣܘܪܝܐ','syr'],['bel','Belarusian Беларуская','be'],['bos','Bosnian Bosanski','bs'],
    ['sqi','Albanian Shqip','sq'],['mkd','Macedonian Македонски','mk'],['mlt','Maltese Malti','mt'],
    ['gle','Irish Gaeilge','ga'],['eus','Basque Euskara','eu'],['glg','Galician Galego','gl'],
    ['isl','Icelandic Íslenska','is'],['afr','Afrikaans','af'],['hat','Haitian Creole','ht'],
    ['jav','Javanese Basa Jawa','jv'],['ceb','Cebuano','ceb'],['epo','Esperanto','eo'],
    ['lat','Latin','la'],['yid','Yiddish ייִדיש','yi'],['yor','Yoruba','yo']
  ];
  var RTL = { urd:1, ara:1, fas:1, pus:1, snd:1, uig:1, heb:1, syr:1, div:1, yid:1 };
  var srcIso = 'en';
  function setLang(code, label, iso) {
    lang = code === 'auto' ? 'eng+urd+ara' : code;
    srcIso = iso || 'auto';
    resultText.classList.toggle('rtl', !!RTL[code]);
    $('langMoreTxt').textContent = label || 'All languages';
    toast('Language: ' + (label || code) + ' — pehli bar pack download hoga');
  }
  document.querySelectorAll('.lang-pill[data-lang]').forEach(function (pill) {
    pill.addEventListener('click', function () {
      document.querySelectorAll('.lang-pill').forEach(function (p) { p.classList.remove('active'); });
      pill.classList.add('active');
      var code = pill.getAttribute('data-lang');
      var found = LANGS.filter(function (l) { return l[0] === code; })[0];
      setLang(code, found ? found[1] : pill.textContent.trim(), found ? found[2] : (code === 'eng+urd' ? 'auto' : 'auto'));
    });
  });
  /* Searchable dropdown */
  var langPanel = $('langPanel'), langList = $('langList'), langSearch = $('langSearch'), langMoreBtn = $('langMoreBtn');
  function renderLangList(q) {
    q = (q || '').toLowerCase();
    langList.innerHTML = '';
    LANGS.forEach(function (l) {
      if (q && l[1].toLowerCase().indexOf(q) === -1 && l[0].indexOf(q) === -1) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'lang-opt'; b.setAttribute('role', 'option');
      b.textContent = l[1];
      b.addEventListener('click', function () {
        document.querySelectorAll('.lang-pill').forEach(function (p) { p.classList.remove('active'); });
        langMoreBtn.classList.add('active');
        setLang(l[0], l[1], l[2]);
        langPanel.hidden = true; langMoreBtn.setAttribute('aria-expanded', 'false');
      });
      langList.appendChild(b);
    });
    if (!langList.children.length) langList.innerHTML = '<p class="lang-none">Language nahi mili — naam dobara likhein</p>';
  }
  renderLangList('');
  langMoreBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    langPanel.hidden = !langPanel.hidden;
    langMoreBtn.setAttribute('aria-expanded', langPanel.hidden ? 'false' : 'true');
    if (!langPanel.hidden) { langSearch.value = ''; renderLangList(''); langSearch.focus(); }
  });
  langSearch.addEventListener('input', function () { renderLangList(langSearch.value); });
  langPanel.addEventListener('click', function (e) { e.stopPropagation(); });
  document.addEventListener('click', function () { langPanel.hidden = true; langMoreBtn.setAttribute('aria-expanded', 'false'); });

  /* ── Translate (optional, default OFF) ──
     Off = sirf extracted text, sab private. On = sirf text free
     translation service ko jata hai, image kabhi nahi. */
  var trToggle = $('trToggle'), trBody = $('trBody'), trTarget = $('trTarget'),
      trBtn = $('trBtn'), trResult = $('trResult'), trCopy = $('trCopy'), trNote = $('trNote');
  trToggle.addEventListener('change', function () {
    trBody.hidden = !trToggle.checked;
    if (trToggle.checked && resultText.value.trim()) doTranslate();
  });
  function trChunks(text) {
    var out = [], cur = '';
    text.split(/(\n+)/).forEach(function (part) {
      if ((cur + part).length > 450 && cur) { out.push(cur); cur = part; }
      else cur += part;
      while (cur.length > 450) { out.push(cur.slice(0, 450)); cur = cur.slice(450); }
    });
    if (cur.trim()) out.push(cur);
    return out;
  }
  function trMyMemory(chunk, from, to) {
    var url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(chunk) +
              '&langpair=' + encodeURIComponent(from + '|' + to);
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var t = j && j.responseData && j.responseData.translatedText;
      if (!t || /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID/i.test(t) || String(j.responseStatus) === '429') throw new Error('limit');
      return t;
    });
  }
  function trFallback(chunk, from, to) {
    var url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=' +
              encodeURIComponent(from) + '&tl=' + encodeURIComponent(to) + '&dt=t&q=' + encodeURIComponent(chunk);
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var t = (j && j[0] ? j[0] : []).map(function (x) { return x[0] || ''; }).join('');
      if (!t) throw new Error('empty');
      return t;
    });
  }
  function doTranslate() {
    var text = resultText.value.trim();
    if (!text) { toast('Pehle text extract karein, phir translate'); return; }
    var to = trTarget.value, from = srcIso || 'auto';
    if (from === to) { trResult.value = text; trCopy.disabled = false; toast('Text pehle hi isi language mein hai'); return; }
    trBtn.disabled = true;
    toast('Translating…', 0);
    var chunks = trChunks(text), out = [];
    var chain = Promise.resolve();
    chunks.forEach(function (c) {
      chain = chain.then(function () {
        return trMyMemory(c, from === 'auto' ? 'en' : from, to)
          .catch(function () { return trFallback(c, from, to); })
          .then(function (t) { out.push(t); });
      });
    });
    chain.then(function () {
      trResult.value = out.join('');
      trResult.classList.toggle('rtl', ['ur','ar','fa','ps','sd','he'].indexOf(to) !== -1);
      trCopy.disabled = !trResult.value.trim();
      toast('Translation ready ✦');
    }).catch(function () {
      trNote.textContent = 'Free translation ki aaj ki limit khatam ho gayi hai ya service jawab nahi de rahi — kuch dair baad dobara try karein. Extracted text upar mehfooz hai.';
      toast('Translation nahi ho saka — limit ya internet check karein');
    }).then(function () { trBtn.disabled = false; });
  }
  trBtn.addEventListener('click', doTranslate);
  trTarget.addEventListener('change', function () { if (trToggle.checked && resultText.value.trim()) doTranslate(); });
  trCopy.addEventListener('click', function () {
    if (!trResult.value.trim()) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(trResult.value).then(function () { toast('Translation copied ✦'); });
    } else { trResult.select(); try { document.execCommand('copy'); toast('Translation copied ✦'); } catch (e) {} }
  });

  function setImage(file) {
    if (!file || !file.type || file.type.indexOf('image/') !== 0) {
      toast('Please choose an image file');
      return;
    }
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentFile = file;
    currentUrl = URL.createObjectURL(file);
    previewImg.src = currentUrl;
    dropEmpty.hidden = true;
    dropFilled.hidden = false;
    imgActions.hidden = false;
    imgName.textContent = file.name || 'Pasted image';
    scanBtn.disabled = false;
    toast('Image ready — press Extract text ✦');
  }
  function removeImage() {
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentFile = null; currentUrl = null;
    previewImg.removeAttribute('src');
    dropEmpty.hidden = false;
    dropFilled.hidden = true;
    imgActions.hidden = true;
    scanBtn.disabled = true;
    fileInput.value = '';
  }

  dropBox.addEventListener('click', function (e) {
    if (e.target.closest('.img-actions')) return;
    fileInput.click();
  });
  dropBox.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) setImage(fileInput.files[0]);
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    dropBox.addEventListener(ev, function (e) { e.preventDefault(); dropBox.classList.add('drag'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    dropBox.addEventListener(ev, function (e) { e.preventDefault(); dropBox.classList.remove('drag'); });
  });
  dropBox.addEventListener('drop', function (e) {
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) setImage(f);
  });
  /* Paste screenshot kahin se bhi (editable field ke bahir) */
  document.addEventListener('paste', function (e) {
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (var i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image/') === 0) {
        var f = items[i].getAsFile();
        if (f) { setImage(f); document.getElementById('tool').scrollIntoView({ behavior: 'smooth' }); }
        break;
      }
    }
  });
  $('changeBtn').addEventListener('click', function (e) { e.stopPropagation(); fileInput.click(); });
  $('removeBtn').addEventListener('click', function (e) { e.stopPropagation(); removeImage(); toast('Image removed'); });

  /* Word / character count */
  function paintCount() {
    var v = resultText.value;
    var words = v.trim() ? v.trim().split(/\s+/).length : 0;
    countTag.textContent = words + (words === 1 ? ' word' : ' words') + ' · ' + v.length + ' characters';
    var has = v.trim().length > 0;
    copyBtn.disabled = !has;
    downloadBtn.disabled = !has;
    clearBtn.disabled = !has;
  }
  resultText.addEventListener('input', paintCount);
  paintCount();

  function setProgress(pct, label) {
    progressWrap.hidden = false;
    progressFill.style.width = Math.max(2, Math.min(100, pct)) + '%';
    if (label) progressTxt.textContent = label;
  }

  /* ── Scan (asal OCR) ── */
  scanBtn.addEventListener('click', function () {
    if (!currentFile || scanning) return;
    if (typeof Tesseract === 'undefined') {
      toast('Scanner engine load nahi huwa — internet check kar ke dobara try karein');
      return;
    }
    scanning = true;
    scanBtn.disabled = true; /* label barkarar: "Extract text" hi rehta hai */
    scanBeam.hidden = false;
    setProgress(3, 'Preparing scanner…');
    toast('Reading text…', 0);

    var scanTimeout = new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error('timeout')); }, 180000);
    });
    Promise.race([Tesseract.recognize(currentFile, lang, {
      logger: function (m) {
        if (!m || typeof m.progress !== 'number') return;
        var pct = Math.round(m.progress * 100);
        if (m.status === 'loading tesseract core' || m.status === 'initializing tesseract') {
          setProgress(5 + pct * 0.15, 'Loading scanner engine… ' + pct + '%');
        } else if (m.status === 'loading language traineddata') {
          setProgress(20 + pct * 0.35, 'Loading language pack… ' + pct + '%');
        } else if (m.status === 'initializing api') {
          setProgress(58, 'Preparing to read…');
        } else if (m.status === 'recognizing text') {
          setProgress(60 + pct * 0.4, 'Reading text… ' + pct + '%');
        }
      }
    }), scanTimeout]).then(function (res) {
      var text = (res && res.data && res.data.text ? res.data.text : '').trim();
      setProgress(100, 'Done ✦');
      if (text) {
        resultText.value = text;
        paintCount();
        toast('Text extracted ✦');
        resultText.focus();
        if (trToggle.checked) doTranslate();
      } else {
        toast('No text found — clearer image ya doosri language try karein');
      }
    }).catch(function () {
      toast('Scan nahi ho saka — internet check kar ke dobara try karein');
    }).then(function () {
      scanning = false;
      scanBtn.disabled = !currentFile;
      scanBeam.hidden = true;
      setTimeout(function () { progressWrap.hidden = true; }, 900);
    });
  });

  /* ── Copy ── */
  copyBtn.addEventListener('click', function () {
    var v = resultText.value;
    if (!v.trim()) return;
    function done() { toast('Text copied ✦'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(v).then(done).catch(function () { fallbackCopy(); });
    } else fallbackCopy();
    function fallbackCopy() {
      resultText.select();
      try { document.execCommand('copy'); done(); }
      catch (e) { toast('Copy nahi huwa — text select kar ke copy karein'); }
    }
  });

  /* ── Download .txt: Preparing -> Downloading -> Downloaded ── */
  downloadBtn.addEventListener('click', function () {
    var v = resultText.value;
    if (!v.trim()) return;
    toast('Preparing text file…', 0);
    setTimeout(function () {
      var blob = new Blob(['\ufeff' + v], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'image-to-text-sheikh-ali.txt';
      document.body.appendChild(a);
      toast('Downloading text file…', 0);
      a.click();
      a.remove();
      setTimeout(function () {
        URL.revokeObjectURL(url);
        toast('Text file downloaded ✦');
      }, 900);
    }, 450);
  });

  clearBtn.addEventListener('click', function () {
    resultText.value = '';
    paintCount();
    toast('Text cleared');
  });

  /* ══════════════ PWA INSTALL POPUP + HEADER BUTTON ══════════════
     Visit rule (final): app installed NA ho to popup loads 1-2 show,
     3-6 hide, 7-8 show, 9-12 hide, repeat. Installed => kabhi nahi.
     "Maybe later" 7 din snooze. Once per session. */
  (function () {
    var dip = null;
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
    var modal = $('ittPwaModal'), headerBtn = $('ittInstallBtn');

    function installedFlag() {
      try { return localStorage.getItem('itt_installed') === '1'; } catch (e) { return false; }
    }
    function dismissed() {
      try { return Date.now() - (+localStorage.getItem('itt_install_dismissed') || 0) < 6048e5; } catch (e) { return false; }
    }
    function updateHeaderBtn() {
      if (!headerBtn) return;
      /* visibility se hide, display:none nahi — header layout na hilay */
      headerBtn.hidden = false;
      headerBtn.classList.toggle('itt-reserve', !!(standalone || installedFlag() || (!dip && !ios)));
    }

    var visits = 0;
    try {
      if (!standalone && !installedFlag()) {
        visits = (parseInt(localStorage.getItem('itt_install_visits') || '0', 10) || 0) + 1;
        localStorage.setItem('itt_install_visits', String(visits));
      }
    } catch (e) { visits = 0; }

    function openModal(force) {
      if (!modal) return;
      if (!force) {
        if (standalone || installedFlag()) return;
        if (((visits - 1) % 6) >= 2) return; /* loads 1-2 show, 3-6 hide... */
        if (dismissed()) return;
        try { if (sessionStorage.getItem('itt_pwa_shown')) return; } catch (e) {}
      }
      try { sessionStorage.setItem('itt_pwa_shown', '1'); } catch (e) {}
      var manual = ios || !dip;
      $('ittPwaIos').hidden = !ios;
      $('ittPwaManual').hidden = !(manual && !ios);
      $('ittPwaInstall').innerHTML = manual ? 'Got it' : '<i class="fa-solid fa-download" aria-hidden="true"></i> Install app';
      modal.hidden = false;
      requestAnimationFrame(function () { modal.classList.add('open'); });
    }
    function closeModal() {
      if (!modal) return;
      modal.classList.remove('open');
      setTimeout(function () { modal.hidden = true; }, 300);
    }
    /* Manual bypass: cycle/snooze ignore kar ke popup (testing bhi) */
    window.__lsShowInstall = function () {
      try { sessionStorage.removeItem('itt_pwa_shown'); localStorage.removeItem('itt_install_dismissed'); } catch (e) {}
      openModal(true);
    };
    $('ittPwaLater').addEventListener('click', function () {
      try { localStorage.setItem('itt_install_dismissed', String(Date.now())); } catch (e) {}
      closeModal();
    });
    $('ittPwaX').addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    headerBtn.addEventListener('click', function () { openModal(true); });
    $('ittPwaInstall').addEventListener('click', function () {
      if (ios || !dip) { closeModal(); return; }
      var p = dip; dip = null;
      closeModal();
      try {
        p.prompt();
        var ch = p.userChoice && p.userChoice.catch(function () { return null; });
        if (ch && ch.then) ch.then(function (r) {
          if (r && r.outcome === 'accepted') toast('Installing app…', 15000);
          else toast('Install cancelled');
        }); /* 'Installed' sirf asal appinstalled event par */
      } catch (e) { /* prompt unavailable — browser menu still works */ }
      updateHeaderBtn();
    });
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      dip = e;
      updateHeaderBtn();
      setTimeout(function () { openModal(false); }, 1200);
    });
    if (ios && !standalone) setTimeout(function () { openModal(false); }, 6000);
    window.addEventListener('appinstalled', function () {
      try { localStorage.setItem('itt_installed', '1'); } catch (e) {}
      closeModal();
      updateHeaderBtn();
      toast('App installed ✦');
    });
    updateHeaderBtn();
  })();

  /* ── Service worker ── */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline optional hai */ });
    });
  }
})();

