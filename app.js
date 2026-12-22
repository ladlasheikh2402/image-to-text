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

  var currentFile = null, currentUrl = null, scanning = false;
  /* Auto detect: koi language select nahi (Google Lens jaisa, browser ke
     andar). Pehla pass SIRF English — eng+urd+hin aik sath chalane se
     English document (CV waghera) mein Urdu/Hindi haroof ghus kar text
     garble ho jata tha aur columns bhi mil jatay thay (asal CV test se
     sabit). English pass saaf aye to wahi final; script kamzor/garble ho
     to Urdu/Arabic aur Hindi pass khud chaltay hain aur behtareen result
     chuna jata hai, mixed pic mein script wali lines merge ho jati hain. */
  var AUTO_LANG = 'eng';
  /* Engine + packs apni hi web se (same domain) — bahir ke CDN par
     depend nahi, is liye user ke network par CDN slow/block ho to bhi
     scan chalta hai. */
  var TESS_BASE = new URL('tesseract/', document.baseURI).href;
  function tessOpts() {
    return {
      workerPath: TESS_BASE + 'worker.min.js',
      corePath: TESS_BASE,
      langPath: TESS_BASE.replace(/\/$/, ''),
      gzip: true,
      logger: function (m) { if (currentLogger) currentLogger(m); }
    };
  }

  /* ── Persistent scanner worker (speed) ──
     Pehle har scan par naya worker banta tha: core (3.9MB) + saaray packs
     dobara load/init hotay thay, confirm pass mein to 2 worker aik sath.
     Ab aik hi worker page load ke baad background mein tayyar ho jata hai
     aur har scan usi ko reuse karta hai — dosri scan se loading taqreeban
     khatam, pehli scan par bhi aksar tayyar milta hai. */
  var ocrWorker = null, ocrWorkerPromise = null, ocrLang = null, currentLogger = null;
  function ensureWorker(lang) {
    if (typeof Tesseract === 'undefined') return Promise.reject(new Error('engine'));
    if (!ocrWorkerPromise) {
      ocrWorkerPromise = Tesseract.createWorker(lang, 1, tessOpts()).then(function (w) {
        ocrWorker = w; ocrLang = lang; return w;
      }).catch(function (e) { ocrWorkerPromise = null; ocrWorker = null; ocrLang = null; throw e; });
      return ocrWorkerPromise;
    }
    ocrWorkerPromise = ocrWorkerPromise.then(function (w) {
      if (ocrLang === lang) return w;
      return w.reinitialize(lang, 1).then(function () { ocrLang = lang; return w; });
    }).catch(function (e) { ocrWorkerPromise = null; ocrWorker = null; ocrLang = null; throw e; });
    return ocrWorkerPromise;
  }
  function resetWorker() {
    var w = ocrWorker;
    ocrWorker = null; ocrWorkerPromise = null; ocrLang = null;
    if (w && w.terminate) { try { w.terminate(); } catch (e) {} }
  }
  /* Background warm-up: page khultay hi scanner tayyar, taake pic upload
     kartay waqt loading na lagay. Data Saver / bohat slow network par
     nahi — wahan upload par hi shuru hoga. */
  var warmStarted = false;
  function warmScanner() {
    if (warmStarted) return;
    warmStarted = true;
    return ensureWorker(AUTO_LANG).then(function () {
      /* Urdu/Hindi/Arabic packs bhi background mein cache kar lo
         (script confirm pass tez ho, pehli scan English ki tez rahay) */
      ['urd', 'hin', 'ara'].forEach(function (l) {
        try { fetch(TESS_BASE + l + '.traineddata.gz', { priority: 'low' }).catch(function () {}); } catch (e) {}
      });
    }).catch(function () { warmStarted = false; });
  }
  /* Nastaliq model preload (speed): scanner tayyar honay ke baad idle
     mein background load + cache, taake Urdu poster scan par model
     download ka intezar na ho. Data Saver / 2G par nahi — wahan sirf
     zaroorat par (script pic par) load hoga. */
  var nastaliqWarmStarted = false;
  function warmNastaliq() {
    if (nastaliqWarmStarted || !window.NastaliqOCR) return;
    var conn = navigator.connection || {};
    if (conn.saveData || /^(slow-)?2g$/.test(conn.effectiveType || '')) return;
    nastaliqWarmStarted = true;
    window.NastaliqOCR.preload();
  }
  function scheduleNastaliqWarm() {
    function go() {
      if (window.requestIdleCallback) requestIdleCallback(warmNastaliq, { timeout: 8000 });
      else setTimeout(warmNastaliq, 3500);
    }
    var w = warmScanner();
    if (w && w.then) w.then(function () { setTimeout(go, 1500); }, go);
    else go();
  }
  (function scheduleWarm() {
    var conn = navigator.connection || {};
    if (conn.saveData || /^(slow-)?2g$/.test(conn.effectiveType || '')) return;
    function go() {
      if (window.requestIdleCallback) requestIdleCallback(scheduleNastaliqWarm, { timeout: 3000 });
      else setTimeout(scheduleNastaliqWarm, 1200);
    }
    /* Load event ka intezar nahi — script chaltay hi background mein
       scanner tayyar hona shuru, pic upload tak aksar ready milta hai */
    if (document.readyState !== 'loading') go();
    else document.addEventListener('DOMContentLoaded', go);
  })();
  /* User drop box ko chhoye to foran warm-up (file chuntay chuntay tayyar) */
  ['pointerdown', 'touchstart', 'focus'].forEach(function (ev) {
    dropBox.addEventListener(ev, function () { warmScanner(); warmNastaliq(); }, { passive: true });
  });

  /* ── Scan ke liye image tayyar (speed + seedhi pic) ──
     Phone ki bari photo (4000px+) seedhi OCR ko denay se scan bohat slow
     hota hai. Max 2000px par la kar, EXIF rotation seedhi kar ke, safed
     background par canvas bana kar detay hain — text quality waisi hi,
     waqt kam. Choti screenshot halki si bari kar detay hain taake
     haroof saaf parhay jayen. */
  var preparedPromise = null, preparedFor = null;
  function prepareImage(file) {
    if (preparedFor === file && preparedPromise) return preparedPromise;
    preparedFor = file;
    preparedPromise = new Promise(function (resolve) {
      function draw(src, w, h) {
        try {
          var maxDim = Math.max(w, h);
          /* Lambay document (CV/A4) mein chota text hota hai — 3000px tak
             rakho warna headings/small lines gayab ho jati hain (asal CV
             test: 2000px par PROJECTS heading gayab, 3000px par saaf).
             Aam/wide pic 2200px kaafi hai, scan tez rehta hai. */
          var cap = h > w * 1.15 ? 3000 : 2200;
          var scale = maxDim > cap ? cap / maxDim : (maxDim < 1000 ? Math.min(1.6, 1400 / maxDim) : 1);
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * scale));
          c.height = Math.max(1, Math.round(h * scale));
          var x = c.getContext('2d');
          x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
          x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
          x.drawImage(src, 0, 0, c.width, c.height);
          resolve(c);
        } catch (e) { resolve(file); }
      }
      if (window.createImageBitmap) {
        createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bmp) {
          draw(bmp, bmp.width, bmp.height);
          if (bmp.close) bmp.close();
        }).catch(function () { fallback(); });
      } else fallback();
      function fallback() {
        var img = new Image();
        var u = URL.createObjectURL(file);
        img.onload = function () { draw(img, img.naturalWidth, img.naturalHeight); URL.revokeObjectURL(u); };
        img.onerror = function () { URL.revokeObjectURL(u); resolve(file); };
        img.src = u;
      }
    });
    return preparedPromise;
  }

  /* ── Auto language detect ──
     Nikle huwe text ke script se language pehchani jati hai:
     Arabic-script + Urdu haroof = Urdu, warna Arabic; Devanagari = Hindi;
     Latin = English. Yehi pehchan RTL aur translate source ke liye hai. */
  var srcIso = 'auto';
  function detectLanguage(text) {
    var arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
    var deva = (text.match(/[\u0900-\u097F]/g) || []).length;
    var latin = (text.match(/[A-Za-z]/g) || []).length;
    var urduChars = (text.match(/[ٹڈڑےھںۓ]/g) || []).length;
    var total = arabic + deva + latin;
    if (!total) return { label: 'Auto detected', iso: 'auto', rtl: false };
    var parts = [];
    if (latin / total > 0.18) parts.push({ label: 'English', iso: 'en', n: latin });
    if (arabic / total > 0.18) parts.push(urduChars > 0
      ? { label: 'اردو Urdu', iso: 'ur', n: arabic }
      : { label: 'العربية Arabic', iso: 'ar', n: arabic });
    if (deva / total > 0.18) parts.push({ label: 'Hindi', iso: 'hi', n: deva });
    if (!parts.length) parts.push({ label: 'Auto detected', iso: 'auto', n: total });
    parts.sort(function (a, b) { return b.n - a.n; });
    return {
      label: parts.map(function (x) { return x.label; }).join(' + '),
      iso: parts.length === 1 ? parts[0].iso : 'auto',
      rtl: arabic > latin && arabic >= deva
    };
  }
  function paintDetected(text) {
    var d = detectLanguage(text);
    srcIso = d.iso;
    resultText.classList.toggle('rtl', d.rtl);
    var chip = $('detectedChip');
    if (chip) { chip.hidden = false; chip.textContent = 'Detected: ' + d.label; }
    return d;
  }
  function clearDetected() {
    srcIso = 'auto';
    resultText.classList.remove('rtl');
    var chip = $('detectedChip');
    if (chip) { chip.hidden = true; chip.textContent = ''; }
  }

  /* ── OCR safai: bullet/icon glyphs aur aam ghaltiyan ──
     Bullet, timeline dot aur contact icons OCR mein « o + ¢ ® jaisay
     haroof ban jatay hain. Sirf wohi token hatatay hain jo akela symbol
     ho ya list ke shuru mein ho — asal text ko haath nahi lagta. */
  function cleanOcrLine(t) {
    t = (t || '').replace(/\t/g, ' ').trim(); /* column gap spaces barkarar */
    /* Akela symbol token (bullet/dot/icon) kahin bhi ho, hata do */
    t = t.replace(/(^|\s)[oOeE]?[«»•·¢®©~^_\[\]{}](?=\s|$)/g, '$1');
    /* List bullet jo harf ban gaya: line ke shuru ya column gap ke baad
       akela o/e/+ phir Capital lafz (o Urdu, e CSS3) */
    t = t.replace(/^([oOeE+])\s+(?=[A-Z])/, '');
    t = t.replace(/(\s{2,})([oOeE+])\s+(?=[A-Z])/g, '$1');
    /* Contact icon garble: "te 192314 3702270" asal mein +92 number hai */
    t = t.replace(/^[A-Za-z]{1,3}\s+192(\d{3})\s+(\d{7})$/, '+92 $1 $2');
    t = t.replace(/^192(\d{3})\s+(\d{7})$/, '+92 $1 $2');
    t = t.replace(/^[A-Za-z]{1,3}\s+1(92\s+\d{7})$/, '+$1');
    /* Icon ka digit/harf email, domain ya jagah se pehle */
    t = t.replace(/^\d\s+(?=[\w.+-]+@)/, '');
    t = t.replace(/^@\s*(?=[\w-]+\.[a-z]{2,})/i, '');
    t = t.replace(/^Q\s+(?=[A-Z][a-z]+,)/, '');
    /* Aam OCR confusion, sirf wazeh context mein */
    t = t.replace(/\bUl(?=\s+(Design|UX|UI)\b)/g, 'UI');
    t = t.replace(/\bgr-(?=code[-\w]*\.)/gi, 'qr-');
    t = t.replace(/([.!?])\s+\|\s+(?=[a-z])/g, '$1 I ');
    t = t.replace(/\bNode\.\s+js\b/g, 'Node.js');
    t = t.replace(/(\w)\s+\.(?=(vercel|com|net|org|app)\b)/gi, '$1.');
    return t.replace(/\s{2,}/g, function (m) { return m; }).trim();
  }
  function isJunkLine(l) {
    var t = (l.text || '').trim();
    if (!t) return true;
    var letters = (t.match(/[A-Za-z0-9\u0600-\u06FF\u0900-\u097F]/g) || []).length;
    if (!letters) return true; /* sirf symbols — photo/background garble */
    var conf = typeof l.confidence === 'number' ? l.confidence : 50;
    /* Choti, kam-confidence garble line (icon/photo ka hissa) */
    if (conf < 35 && t.length <= 6 && letters <= 3) return true;
    return false;
  }

  /* ── Spacing / tarteeb pic jaisi ──
     Tesseract lines ko column/block tarteeb mein deta hai (pehle left
     column pura, phir right column — CV test mein bilkul sahi). Pehle
     hum lines ko y se sort kar detay thay jis se dono columns aapas mein
     mil jatay thay — ab asal tarteeb barkarar hai. Har line alag,
     paragraph/column ke darmiyan khaali line, column/table ka fasla
     spaces se. Urdu/Arabic lines right-to-left tarteeb mein rehti hain. */
  function layoutLines(rawLines) {
    var lines = (rawLines || []).filter(function (l) {
      return l && l.text && l.text.trim() && l.bbox && !isJunkLine(l);
    });
    if (!lines.length) return '';
    var heights = lines.map(function (l) { return Math.max(1, l.bbox.y1 - l.bbox.y0); })
      .sort(function (a, b) { return a - b; });
    var medH = heights[Math.floor(heights.length / 2)] || 20;
    var charWidths = [];
    lines.forEach(function (l) {
      (l.words || []).forEach(function (w) {
        if (w.text && w.text.length > 1 && w.bbox) charWidths.push((w.bbox.x1 - w.bbox.x0) / w.text.length);
      });
    });
    charWidths.sort(function (a, b) { return a - b; });
    var charW = charWidths.length ? Math.max(4, charWidths[Math.floor(charWidths.length / 2)]) : medH * 0.5;
    var out = [], prev = null;
    lines.forEach(function (l) {
      var lineText = l.text.replace(/\s+/g, ' ').trim();
      var arabic = (lineText.match(/[\u0600-\u06FF]/g) || []).length;
      var latin = (lineText.match(/[A-Za-z]/g) || []).length;
      var rtl = arabic > latin;
      var words = (l.words || []).filter(function (w) { return w.text && w.text.trim() && w.bbox; });
      if (words.length > 1) {
        words = words.slice().sort(function (a, b) { return rtl ? b.bbox.x0 - a.bbox.x0 : a.bbox.x0 - b.bbox.x0; });
        var built = words[0].text.trim();
        for (var i = 1; i < words.length; i++) {
          var gap = rtl ? words[i - 1].bbox.x0 - words[i].bbox.x1
                        : words[i].bbox.x0 - words[i - 1].bbox.x1;
          var spaces = gap > charW * 2.2
            ? Math.max(2, Math.min(8, Math.round(gap / charW)))
            : 1;
          built += new Array(spaces + 1).join(' ') + words[i].text.trim();
        }
        lineText = built;
      }
      lineText = cleanOcrLine(lineText);
      if (!lineText) { return; }
      /* Indent sirf tab jab line pichli line ke andar se shuru ho
         (column ka x0 indent nahi hai — warna right column 12 space
         andar chala jata tha) */
      var indent = '';
      if (prev && !rtl && l.bbox.y0 >= prev.bbox.y1 - 2 &&
          l.bbox.x0 > prev.bbox.x0 + charW * 2.2 && l.bbox.x0 < prev.bbox.x1 &&
          prev.bbox.x1 - l.bbox.x1 < charW * 3) {
        indent = new Array(Math.max(2, Math.min(8, Math.round((l.bbox.x0 - prev.bbox.x0) / charW))) + 1).join(' ');
      }
      /* Khaali line: paragraph gap, ya naya column/block (y wapas upar) */
      if (prev && ((l.bbox.y0 - prev.bbox.y1) > medH * 1.45 || l.bbox.y0 < prev.bbox.y0 - medH)) out.push('');
      out.push(indent + lineText);
      prev = l;
    });
    return cleanLayoutText(out.join('\n'));
  }
  function layoutText(data) {
    var raw = data && data.text ? data.text : '';
    var lines = data && data.lines ? data.lines : [];
    var laid = layoutLines(lines);
    if (laid) return laid;
    return cleanLayoutText(raw.split('\n').map(cleanOcrLine).filter(Boolean).join('\n'));
  }
  function cleanLayoutText(t) {
    return (t || '')
      .replace(/\r/g, '')
      .split('\n')
      .map(function (l) { return l.replace(/\s+$/, ''); })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/^\n+|\n+$/g, '');
  }

  /* ── Stylish font accuracy ──
     Script/decorative/outline font par pehla pass aksar line chor deta
     hai ya haroof tor deta hai. Aisi surat mein (kam confidence ya doosri
     script ke haroof ghus aayen) pic ko saaf kar ke dobara parhtay hain:
     grayscale -> Otsu threshold (background safed, text kala, dark pic
     ulta kar ke) -> haroof halke se motay (dilate) taake patli script
     aur outline font ke haroof jud jayen. Test mein yehi tareeqa script
     font ki gayab line wapas laya aur outline font bilkul sahi parha.
     Normal saaf pic par ye pass nahi chalta, scan tez rehta hai.
     Nikla text hamesha web ke default font mein show hota hai. */
  function enhancedCanvas(src, radius) {
    try {
      var w = src.width, h = src.height;
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var x = c.getContext('2d');
      x.drawImage(src, 0, 0);
      var img = x.getImageData(0, 0, w, h), d = img.data;
      var lum = new Uint8Array(w * h), hist = new Array(256).fill(0);
      for (var i = 0, j = 0; i < d.length; i += 4, j++) {
        var l = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        lum[j] = l; hist[l]++;
      }
      var total = w * h, sum = 0, k;
      for (k = 0; k < 256; k++) sum += k * hist[k];
      var sumB = 0, wB = 0, max = 0, thr = 127;
      for (k = 0; k < 256; k++) {
        wB += hist[k]; if (!wB) continue;
        var wF = total - wB; if (!wF) break;
        sumB += k * hist[k];
        var mB = sumB / wB, mF = (sum - sumB) / wF;
        var v = wB * wF * (mB - mF) * (mB - mF);
        if (v > max) { max = v; thr = k; }
      }
      /* Background aam tor par bari class hoti hai; dark background ho to
         ulta kar do taake text hamesha kala, background safed rahay. */
      var darkCount = 0;
      for (k = 0; k <= thr; k++) darkCount += hist[k];
      var invert = darkCount > total / 2;
      var bin = new Uint8Array(total);
      for (j = 0; j < total; j++) {
        var isDark = lum[j] <= thr;
        bin[j] = (isDark !== invert) ? 0 : 255;
      }
      if (radius > 0) {
        /* Dilate: separable min-filter (pehle horizontal, phir vertical) */
        var tmp = new Uint8Array(total), r = radius, xx, yy, o;
        for (yy = 0; yy < h; yy++) for (xx = 0; xx < w; xx++) {
          var m = 255;
          for (o = -r; o <= r; o++) { var nx = xx + o; if (nx >= 0 && nx < w) m = Math.min(m, bin[yy * w + nx]); }
          tmp[yy * w + xx] = m;
        }
        for (yy = 0; yy < h; yy++) for (xx = 0; xx < w; xx++) {
          var m2 = 255;
          for (o = -r; o <= r; o++) { var ny = yy + o; if (ny >= 0 && ny < h) m2 = Math.min(m2, tmp[ny * w + xx]); }
          bin[yy * w + xx] = m2;
        }
      }
      for (i = 0, j = 0; i < d.length; i += 4, j++) {
        d[i] = d[i + 1] = d[i + 2] = bin[j]; d[i + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      return c;
    } catch (e) { return src; }
  }
  function textScore(text, conf) {
    if (!text) return -999;
    var words = text.trim().split(/\s+/).filter(Boolean);
    var symbols = (text.match(/[^\w\s\u0600-\u06FF\u0900-\u097F.,!?'"()\-:;\/&%]/g) || []).length;
    return (typeof conf === 'number' ? conf : 50)
      + Math.min(words.length, 24) * 0.4
      - (text.length ? symbols / text.length * 60 : 0);
  }
  function wordCount(t) { return t && t.trim() ? t.trim().split(/\s+/).length : 0; }

  /* ── Auto script pehchan + confirm pass ──
     Pehla pass English hai. Saaf English (CV/document) waisa hi final —
     doosra pass usay kharab hi karta tha. English garble/kamzor ho to
     Urdu/Arabic aur Hindi pass chaltay hain: pure script pic par wahi
     result, mixed pic par script wali lines English lines mein merge.
     Stylish Latin font par saaf ki hui pic ka enhanced pass. */
  function scriptCounts(text) {
    return {
      latin: (text.match(/[A-Za-z]/g) || []).length,
      arabic: (text.match(/[\u0600-\u06FF]/g) || []).length,
      deva: (text.match(/[\u0900-\u097F]/g) || []).length
    };
  }
  /* Line garble hai? (doosri script English pass mein aisi dikhti hai:
     vowel-less lafz, symbols) — bullet/contact line garble nahi hoti. */
  function isGarbleLine(l) {
    var t = (l.text || '').trim();
    var conf = typeof l.confidence === 'number' ? l.confidence : 50;
    if (conf >= 80 || t.length < 4) return false;
    if (/[@]|\.vercel\.|\.com\b|\d{4,}/.test(t)) return false;
    var words = t.split(/\s+/).filter(function (w) { return /[A-Za-z]{2,}/.test(w); });
    if (words.length < 2) return false;
    /* Skills/contact jaisi lines mein Capital/acronym lafz hotay hain —
       wo garble nahi. Doosri script English pass mein aam tor par
       chotay all-lowercase be-maani lafz banti hai ("d wig ple"). */
    if (words.some(function (w) { return /^[A-Z]/.test(w); })) return false;
    var vowelless = words.filter(function (w) { return !/[aeiou]/.test(w); }).length;
    var avgLen = words.reduce(function (a, w) { return a + w.length; }, 0) / words.length;
    var symbols = (t.match(/[^\w\s.,!?'"()\-:;\/&%]/g) || []).length;
    return vowelless >= 1 || avgLen <= 4 || symbols / t.length > 0.15;
  }
  /* ── Urdu/Arabic/Hindi pass ke liye saaf image ──
     Nastaliq poster (rangdar background, sajawati font) par asal pic
     seedhi denay se Urdu model bohat kamzor parhta tha, aur lambay
     document wali 3000px upscale to aur kharab kar deti thi (asal poster
     test: orig 2x conf 36, contrast 1.5x conf 40 aur saari lines aayin).
     Script pass ke liye grayscale + contrast stretch (size wahi, taake
     line coordinates English pass se miltay rahen). */
  function scriptCanvas(src) {
    try {
      if (!src || src.tagName !== 'CANVAS') return src;
      var scale = 1;
      var c = document.createElement('canvas');
      c.width = src.width;
      c.height = src.height;
      var x = c.getContext('2d');
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      x.drawImage(src, 0, 0, c.width, c.height);
      var img = x.getImageData(0, 0, c.width, c.height), d = img.data;
      for (var i = 0; i < d.length; i += 4) {
        var l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        l = Math.max(0, Math.min(255, (l - 128) * 1.6 + 128));
        d[i] = d[i + 1] = d[i + 2] = l;
      }
      x.putImageData(img, 0, 0);
      return c;
    } catch (e) { return src; }
  }
  function runPass(lang, img, psm) {
    return ensureWorker(lang).then(function (w) {
      return w.setParameters({ tessedit_pageseg_mode: String(psm || 3), preserve_interword_spaces: '1' })
        .then(function () { return w.recognize(img); });
    }).then(function (r) {
      var d = r && r.data ? r.data : {};
      return { data: d, text: layoutText(d),
               conf: typeof d.confidence === 'number' ? d.confidence : 0 };
    }).catch(function () { return null; });
  }
  /* Nastaliq model (browser, lifetime free): Urdu/Arabic script pic par
     Tesseract se bohat behtar. Model idle mein preload ho jata hai,
     is liye scan par aam tor par tayyar milta hai. */
  function nastaliqPass(image, medium) {
    if (!window.NastaliqOCR || !image || image.tagName !== 'CANVAS') return Promise.resolve(null);
    setProgress(89, medium ? 'Behtar Nastaliq model text parh raha hai…' : 'Nastaliq model text parh raha hai…');
    return window.NastaliqOCR.run(image, function (msg) { setProgress(91, msg); }, { medium: !!medium })
      .then(function (r) {
        if (r && r.text && scriptCounts(r.text).arabic >= 12 && r.conf >= 45) return r;
        return null;
      }).catch(function () { return null; });
  }
  /* ── Urdu/Arabic ensemble ──
     Asal test (2026-12-20): saaf Urdu/Arabic print par Tesseract
     (urd/ara) haroof bilkul sahi parhta hai lekin spaces mila deta hai
     ("روشنیہے", "العلمنور"); Nastaliq model spaces sahi deta hai lekin
     kuch haroof tor deta hai ("ہے" -> "ي", "ظلام" -> "ظلاح") aur us ki
     confidence bhi zyada aati hai — akela Nastaliq chunne se saaf text
     bhi ghalat ho raha tha. Sajawati Nastaliq poster par ulta hai:
     Tesseract garble (conf ~40), Nastaliq behtar (conf ~87).
     Hal: teeno pass chala kar compare karo — Tesseract saaf ho
     (conf >= 72) to us ke haroof + Nastaliq ki spacing (alignment se),
     warna Nastaliq result. Urdu haroof (ے ھ ٹ ڈ ڑ ں) hon to urd pass,
     warna ara pass. */
  function alignSpaces(chosen, ref) {
    var a = chosen.replace(/\s+/g, ''), b = ref.replace(/\s+/g, '');
    if (!a || !b || Math.abs(a.length - b.length) > Math.max(3, a.length * 0.25)) return chosen;
    /* b mein space kahan hai, alignment se a par wahi jagah space lagao */
    var refSpaces = [], pos = 0;
    ref.split('').forEach(function (ch) {
      if (ch === ' ') refSpaces.push(pos); else pos++;
    });
    if (!refSpaces.length) return chosen;
    var n = a.length, m = b.length, dp = [], i, j;
    for (i = 0; i <= n; i++) { dp.push(new Array(m + 1).fill(0)); dp[i][0] = i; }
    for (j = 0; j <= m; j++) dp[0][j] = j;
    for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    if (dp[n][m] > Math.max(3, n * 0.3)) return chosen;
    var mapBtoA = {}, ii = n, jj = m;
    while (ii > 0 || jj > 0) {
      if (ii > 0 && jj > 0 && dp[ii][jj] === dp[ii - 1][jj - 1] + (a[ii - 1] === b[jj - 1] ? 0 : 1)) {
        mapBtoA[jj] = ii; ii--; jj--;
      } else if (jj > 0 && dp[ii][jj] === dp[ii][jj - 1] + 1) { jj--; }
      else if (ii > 0) { ii--; } else break;
    }
    var cuts = {};
    refSpaces.forEach(function (p) { if (mapBtoA[p]) cuts[mapBtoA[p]] = true; });
    var out = '';
    for (i = 0; i < n; i++) { if (cuts[i]) out += ' '; out += a[i]; }
    return out.replace(/\s+/g, ' ').trim();
  }
  function ensembleScript(n, urd, ara) {
    var cands = [];
    if (urd && urd.text) cands.push({ r: urd, kind: 'urd' });
    if (ara && ara.text) cands.push({ r: ara, kind: 'ara' });
    var tessBest = null;
    cands.forEach(function (c) {
      var sc = scriptCounts(c.r.text);
      if (sc.arabic < 12) return;
      var urduChars = (c.r.text.match(/[ٹڈڑےھںۓ]/g) || []).length;
      c.urduChars = urduChars;
      c.score = c.r.conf + Math.min(sc.arabic, 80) * 0.15 +
        (c.kind === 'urd' && urduChars >= 2 ? 6 : 0) +
        (c.kind === 'ara' && urduChars === 0 ? 3 : 0);
      if (!tessBest || c.score > tessBest.score) tessBest = c;
    });
    var nastOk = n && n.text && scriptCounts(n.text).arabic >= 12;
    if (tessBest && tessBest.r.conf >= 72) {
      /* Saaf print: Tesseract haroof asal, spacing Nastaliq se */
      var text = tessBest.r.text;
      if (nastOk) {
        var aLines = text.split('\n').filter(function (l) { return l.trim(); });
        var nLines = n.text.split('\n').filter(function (l) { return l.trim(); });
        if (aLines.length === nLines.length && aLines.length > 1) {
          text = aLines.map(function (l, i) { return alignSpaces(l.trim(), nLines[i].trim()); }).join('\n\n');
        } else if (aLines.length === 1 && nLines.length >= 1) {
          text = alignSpaces(aLines[0].trim(), nLines.join(' '));
        }
      }
      return { text: text, conf: tessBest.r.conf,
               lines: (tessBest.r.data && tessBest.r.data.lines) || [],
               scriptLetters: scriptCounts(text).arabic };
    }
    if (nastOk && (!tessBest || n.conf >= tessBest.r.conf - 5)) {
      /* Sajawati poster: Nastaliq asal, Tesseract ki saaf lines jo
         Nastaliq mein gayab hon wo bhi jor do (pura text) */
      var mergedText = n.text;
      if (tessBest && tessBest.r.conf >= 55) {
        var have = mergedText.replace(/\s+/g, '');
        (tessBest.r.text.split('\n') || []).forEach(function (l) {
          l = l.trim();
          if (scriptCounts(l).arabic >= 8 && have.indexOf(l.replace(/\s+/g, '').slice(0, 12)) < 0) {
            mergedText += '\n' + l;
          }
        });
      }
      return { text: mergedText, conf: n.conf, lines: n.lines || [],
               scriptLetters: scriptCounts(mergedText).arabic };
    }
    if (tessBest) return { text: tessBest.r.text, conf: tessBest.r.conf,
      lines: (tessBest.r.data && tessBest.r.data.lines) || [],
      scriptLetters: scriptCounts(tessBest.r.text).arabic };
    return null;
  }
  function scriptEnsemble(image) {
    var sImg = scriptCanvas(image);
    var n = null, urd = null;
    /* Nastaliq aur Tesseract sath sath (alag engine) — scan jaldi */
    var nastP = nastaliqPass(image).then(function (r) { n = r; });
    setProgress(92, 'Urdu/Arabic confirm kar raha hai…');
    return runPass('urd', sImg, 3).then(function (r) {
      urd = r;
      /* Speed: Urdu saaf pehchan ho jaye to Arabic pass zaroorat nahi;
         sajawati poster par Nastaliq mazboot + Urdu garble ho to bhi
         Arabic pass sirf waqt zaya karta hai */
      var urduChars = urd && urd.text ? (urd.text.match(/[ٹڈڑےھںۓ]/g) || []).length : 0;
      if (urd && urd.conf >= 85 && urduChars >= 2) return null;
      return nastP.then(function () {
        if (n && n.conf >= 80 && (!urd || urd.conf < 55)) return null;
        return runPass('ara', sImg, 3);
      });
    }).then(function (ara) {
      return nastP.then(function () {
        var tessConf = Math.max(urd ? urd.conf : 0, ara ? ara.conf : 0);
        /* Speed manage: medium model (~31MB, rec ~4x slow) sirf
           sajawati poster par — jab Tesseract kamzor (<72) aur
           Nastaliq script mazboot ho. Clean Urdu/Arabic par
           Tesseract ensemble pehle hi perfect hai, medium
           download hi nahi hoga; English par to script pass hi nahi. */
        if (n && n.conf >= 55 && tessConf < 72) {
          return nastaliqPass(image, true).then(function (med) {
            if (med && med.text) return ensembleScript(med, urd, ara);
            return ensembleScript(n, urd, ara);
          });
        }
        return ensembleScript(n, urd, ara);
      });
    }).catch(function () { return null; });
  }
  function refineResult(data, image) {
    var text = layoutText(data);
    var conf = data && typeof data.confidence === 'number' ? data.confidence : 50;
    if (!text) {
      /* English pass khaali — script pic ho sakti hai, ensemble chalao */
      return scriptEnsemble(image).then(function (ens) {
        if (ens && ens.conf >= 45) return ens.text;
        var sImg = scriptCanvas(image);
        return runPass('hin', sImg, 3).then(function (h) {
          return (h && h.text) || (ens && ens.text) || text;
        });
      });
    }
    var lines = (data.lines || []).filter(function (l) { return l && l.text && l.text.trim() && l.bbox && !isJunkLine(l); });
    var garble = lines.filter(isGarbleLine);
    var sc = scriptCounts(text);
    var latinStrong = sc.latin >= 30 && conf >= 80;
    /* Saaf English document — final, koi doosra pass nahi (tez + sahi) */
    if (latinStrong && !garble.length) return Promise.resolve(text);
    if (conf >= 90 && !garble.length) return Promise.resolve(text);

    var isCanvas = image && image.tagName === 'CANVAS';
    var radius = isCanvas && image.width >= 1100 ? 2 : 1;
    var best = { text: text, conf: conf, score: textScore(text, conf) };

    function enhancedLatin() {
      /* Stylish/script/outline Latin: saaf + motay haroof wala pass */
      if (!isCanvas || sc.latin < 8) return Promise.resolve();
      setProgress(90, 'Stylish font saaf kar ke dobara parh raha hai…');
      var minWords = wordCount(best.text) > 20
        ? Math.floor(wordCount(best.text) * 0.92)
        : Math.max(1, wordCount(best.text) - 1);
      return runPass('eng', enhancedCanvas(image, radius), 3).then(function (cand) {
        if (cand && cand.text && cand.conf >= 55 && wordCount(cand.text) >= minWords &&
            cand.conf >= best.conf - 12) {
          best = { text: cand.text, conf: cand.conf, score: textScore(cand.text, cand.conf) };
        }
        if (best.conf >= 82) return;
        return runPass('eng', image, 6).then(function (cand2) {
          if (cand2 && cand2.text && textScore(cand2.text, cand2.conf) > best.score + 3 &&
              wordCount(cand2.text) >= minWords) {
            best = { text: cand2.text, conf: cand2.conf, score: textScore(cand2.text, cand2.conf) };
          }
        });
      });
    }

    /* English saaf-ish hai, sirf stylish shak hai — script pass nahi */
    if (conf >= 68 && !garble.length && sc.latin >= 20) {
      return enhancedLatin().then(function () { return best.text; });
    }

    /* Script shak: Nastaliq + Urdu + Arabic ensemble, phir Hindi */
    setProgress(88, 'Language pehchan kar confirm kar raha hai…');
    var sImg = scriptCanvas(image);
    return scriptEnsemble(image).then(function (ens) {
      var ensOk = ens && ens.scriptLetters >= 12 && ens.conf >= 45;
      if (ensOk && ens.conf >= 72) return { ens: ens };
      return runPass('hin', sImg, 3).then(function (h) {
        var hDeva = h && h.text ? scriptCounts(h.text).deva : 0;
        if (h && h.text && hDeva >= 12 && (!ensOk || h.conf > ens.conf + 5)) {
          return { ens: { text: h.text, conf: h.conf,
            lines: (h.data && h.data.lines) || [], scriptLetters: hDeva } };
        }
        return { ens: ensOk ? ens : null };
      });
    }).then(function (wrap) {
      var ens = wrap && wrap.ens;
      if (ens) {
        /* Pure script pic: ensemble result hi asal hai. English pass
           kamzor ho (poster par conf 34 garble) to latin haroof gin kar
           English nahi rakhtay — asal text script pass mein hai. */
        if (ens.conf >= conf + 8 || sc.latin < 30 || conf < 55 ||
            ens.scriptLetters >= sc.latin) return ens.text;
        /* Mixed pic: script lines ko garble English lines ki jagah rakho */
        var merged = lines.slice();
        var changed = false;
        (ens.lines || []).forEach(function (al0) {
          var al = { text: al0.text, bbox: al0.bbox,
            confidence: typeof al0.confidence === 'number' ? al0.confidence
              : Math.round((al0.conf || 0.5) * 100), words: al0.words };
          var at = (al.text || '').trim();
          var asc2 = scriptCounts(at);
          if (!al.bbox || asc2.arabic + asc2.deva < 3) return;
          if (al.confidence < 45) return;
          var bestIdx = -1, bestOverlap = 0;
          merged.forEach(function (el, idx) {
            var ov = Math.min(el.bbox.y1, al.bbox.y1) - Math.max(el.bbox.y0, al.bbox.y0);
            var frac = ov / Math.max(1, al.bbox.y1 - al.bbox.y0);
            if (frac > bestOverlap) { bestOverlap = frac; bestIdx = idx; }
          });
          if (bestIdx >= 0 && bestOverlap > 0.4 &&
              (isGarbleLine(merged[bestIdx]) || (merged[bestIdx].confidence || 0) < 70)) {
            merged[bestIdx] = al; changed = true;
          } else if (bestIdx < 0 || bestOverlap <= 0.4) {
            merged.push(al); changed = true;
          }
        });
        if (changed) {
          var mergedText = layoutLines(merged);
          if (mergedText) return mergedText;
        }
        return text;
      }
      /* Script nahi mila — stylish Latin ho sakta hai */
      return enhancedLatin().then(function () { return best.text; });
    }).catch(function () { return text; });
  }

  /* ── Translate (optional, default OFF) ──
     Off = sirf extracted text, sab private. On = sirf text free
     translation service ko jata hai, image kabhi nahi. */
  var trToggle = $('trToggle'), trBody = $('trBody'), trTarget = $('trTarget'),
      trBtn = $('trBtn'), trResult = $('trResult'), trCopy = $('trCopy'), trNote = $('trNote');
  /* Translate ki ALL languages (Google Translate supported) — popular
     pehle, phir baqi alphabetical. Custom styled dropdown hai, native
     select sirf value rakhne ke liye hidden hai. */
  var TR_LANGS = [
    ['ur','اردو Urdu'],['en','English'],['ar','العربية Arabic'],['hi','Hindi'],
    ['ps','Pashto'],['sd','Sindhi'],['pa','Punjabi'],['fa','Persian'],
    ['tr','Turkish'],['fr','French'],['de','German'],['es','Spanish'],
    ['af','Afrikaans'],['sq','Albanian'],['am','Amharic'],['hy','Armenian'],
    ['as','Assamese'],['ay','Aymara'],['az','Azerbaijani'],['bm','Bambara'],
    ['eu','Basque'],['be','Belarusian'],['bn','Bengali'],['bho','Bhojpuri'],
    ['bs','Bosnian'],['bg','Bulgarian'],['ca','Catalan'],['ceb','Cebuano'],
    ['ny','Chichewa'],['zh-CN','Chinese (Simplified)'],['zh-TW','Chinese (Traditional)'],
    ['co','Corsican'],['hr','Croatian'],['cs','Czech'],['da','Danish'],
    ['dv','Dhivehi'],['doi','Dogri'],['nl','Dutch'],['eo','Esperanto'],
    ['et','Estonian'],['ee','Ewe'],['fil','Filipino'],['fi','Finnish'],
    ['fy','Frisian'],['gl','Galician'],['ka','Georgian'],['el','Greek'],
    ['gn','Guarani'],['gu','Gujarati'],['ht','Haitian Creole'],['ha','Hausa'],
    ['haw','Hawaiian'],['he','Hebrew'],['hmn','Hmong'],['hu','Hungarian'],
    ['is','Icelandic'],['ig','Igbo'],['ilo','Ilocano'],['id','Indonesian'],
    ['ga','Irish'],['it','Italian'],['ja','Japanese'],['jw','Javanese'],
    ['kn','Kannada'],['kk','Kazakh'],['km','Khmer'],['rw','Kinyarwanda'],
    ['gom','Konkani'],['ko','Korean'],['kri','Krio'],['ku','Kurdish (Kurmanji)'],
    ['ckb','Kurdish (Sorani)'],['ky','Kyrgyz'],['lo','Lao'],['la','Latin'],
    ['lv','Latvian'],['ln','Lingala'],['lt','Lithuanian'],['lg','Luganda'],
    ['lb','Luxembourgish'],['mk','Macedonian'],['mai','Maithili'],['mg','Malagasy'],
    ['ms','Malay'],['ml','Malayalam'],['mt','Maltese'],['mi','Maori'],
    ['mr','Marathi'],['mni-Mtei','Meiteilon (Manipuri)'],['lus','Mizo'],
    ['mn','Mongolian'],['my','Myanmar'],['ne','Nepali'],['no','Norwegian'],
    ['or','Odia'],['om','Oromo'],['pl','Polish'],['pt','Portuguese'],
    ['qu','Quechua'],['ro','Romanian'],['ru','Russian'],['sm','Samoan'],
    ['sa','Sanskrit'],['gd','Scots Gaelic'],['nso','Sepedi'],['sr','Serbian'],
    ['st','Sesotho'],['sn','Shona'],['si','Sinhala'],['sk','Slovak'],
    ['sl','Slovenian'],['so','Somali'],['su','Sundanese'],['sw','Swahili'],
    ['sv','Swedish'],['tg','Tajik'],['ta','Tamil'],['tt','Tatar'],
    ['te','Telugu'],['th','Thai'],['ti','Tigrinya'],['ts','Tsonga'],
    ['tk','Turkmen'],['ak','Twi'],['uk','Ukrainian'],['ug','Uyghur'],
    ['uz','Uzbek'],['vi','Vietnamese'],['cy','Welsh'],['xh','Xhosa'],
    ['yi','Yiddish'],['yo','Yoruba'],['zu','Zulu']
  ];
  var trDd = $('trDd'), trDdBtn = $('trDdBtn'), trDdPanel = $('trDdPanel'),
      trDdList = $('trDdList'), trDdSearch = $('trDdSearch'),
      trDdLabel = $('trDdLabel'), trDdNone = $('trDdNone');
  trTarget.innerHTML = TR_LANGS.map(function (l) {
    return '<option value="' + l[0] + '">' + l[1] + '</option>';
  }).join('');
  trTarget.value = 'ur';
  function trDdRender(filter) {
    var q = (filter || '').trim().toLowerCase(), html = '', shown = 0;
    TR_LANGS.forEach(function (l, i) {
      if (q && l[1].toLowerCase().indexOf(q) === -1 && l[0].toLowerCase().indexOf(q) === -1) return;
      if (!q && i === 0) html += '<p class="tr-dd-group">Popular</p>';
      if (!q && i === 12) html += '<p class="tr-dd-group">All languages</p>';
      var sel = l[0] === trTarget.value;
      html += '<button type="button" class="tr-dd-opt' + (sel ? ' sel' : '') +
        '" role="option" aria-selected="' + sel + '" data-code="' + l[0] + '">' +
        '<span>' + l[1] + '</span>' +
        (sel ? '<i class="fa-solid fa-check" aria-hidden="true"></i>' : '') + '</button>';
      shown++;
    });
    trDdList.innerHTML = html;
    trDdNone.hidden = shown > 0;
  }
  function trDdClose() {
    trDdPanel.hidden = true;
    trDdBtn.setAttribute('aria-expanded', 'false');
    trDd.classList.remove('open');
  }
  function trDdOpen() {
    trDdRender('');
    trDdSearch.value = '';
    trDdPanel.hidden = false;
    trDdBtn.setAttribute('aria-expanded', 'true');
    trDd.classList.add('open');
    /* Dropdown patti screen ke bottom se chipkay nahi: neechay jagah
       kam ho to upar khulti hai, aur height itni rakhtay hain ke
       bottom se kam az kam 18px gap hamesha rahay. */
    var r = trDdBtn.getBoundingClientRect();
    var below = window.innerHeight - r.bottom - 26;
    var above = r.top - 26;
    var up = below < 260 && above > below;
    var avail = Math.max(170, Math.min(360, up ? above : below));
    trDdPanel.classList.toggle('up', up);
    trDdPanel.style.maxHeight = avail + 'px';
    /* Panel left/right screen se bahir na jaye — dono taraf gap. */
    trDdPanel.style.left = '0px';
    var pr = trDdPanel.getBoundingClientRect();
    var wantLeft = Math.max(12, Math.min(pr.left, window.innerWidth - 12 - pr.width));
    trDdPanel.style.left = (wantLeft - r.left) + 'px';
    trDdList.style.maxHeight = (avail - 62) + 'px';
    var sel = trDdList.querySelector('.sel');
    if (sel) trDdList.scrollTop = Math.max(0, sel.offsetTop - 70);
    if (window.innerWidth > 640) trDdSearch.focus({ preventScroll: true });
  }
  trDdBtn.addEventListener('click', function () {
    if (trDdPanel.hidden) trDdOpen(); else trDdClose();
  });
  trDdSearch.addEventListener('input', function () { trDdRender(trDdSearch.value); });
  trDdList.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.tr-dd-opt') : null;
    if (!b) return;
    var code = b.getAttribute('data-code');
    var changed = code !== trTarget.value;
    trTarget.value = code;
    TR_LANGS.forEach(function (l) { if (l[0] === code) trDdLabel.textContent = l[1]; });
    trDdClose();
    trDdBtn.focus({ preventScroll: true });
    if (changed) trTarget.dispatchEvent(new Event('change'));
  });
  document.addEventListener('click', function (e) {
    if (!trDdPanel.hidden && !trDd.contains(e.target)) trDdClose();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !trDdPanel.hidden) { trDdClose(); trDdBtn.focus({ preventScroll: true }); }
  });
  window.addEventListener('resize', function () { if (!trDdPanel.hidden) trDdClose(); });
  window.addEventListener('scroll', function () { if (!trDdPanel.hidden) trDdClose(); }, { passive: true });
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
  var trSeq = 0;
  function doTranslate() {
    var mySeq = ++trSeq;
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
        return trFallback(c, from, to)
          .catch(function () { return trMyMemory(c, from === 'auto' ? 'en' : from, to); })
          .then(function (t) { out.push(t); });
      });
    });
    chain.then(function () {
      if (mySeq !== trSeq) return; /* purani translation nayi ko overwrite na kare */
      trResult.value = out.join('');
      trResult.classList.toggle('rtl', ['ur','ar','fa','ps','sd','he','yi','ug','ckb','dv'].indexOf(to) !== -1);
      trCopy.disabled = !trResult.value.trim();
      toast('Translation ready ✦');
    }).catch(function () {
      if (mySeq !== trSeq) return;
      trNote.textContent = 'Free translation ki aaj ki limit khatam ho gayi hai ya service jawab nahi de rahi — kuch dair baad dobara try karein. Extracted text upar mehfooz hai.';
      toast('Translation nahi ho saka — limit ya internet check karein');
    }).then(function () { if (mySeq === trSeq) trBtn.disabled = false; });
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
    dropBox.classList.add('has-img'); /* box pic ki shape ke hisaab se fit */
    imgActions.hidden = false;
    imgName.textContent = file.name || 'Pasted image';
    scanBtn.disabled = false;
    /* Nayi pic = purana text/translation saaf, phir auto scan (Lens jaisa) */
    resultText.value = ''; trResult.value = ''; trCopy.disabled = true;
    clearDetected(); paintCount();
    toast('Image ready — text nikaal raha hoon ✦');
    warmScanner();
    prepareImage(file); /* scan se pehle hi tayyar, parallel */
    setTimeout(function () { startScan(); }, 60);
  }
  function removeImage() {
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentFile = null; currentUrl = null;
    previewImg.removeAttribute('src');
    dropEmpty.hidden = false;
    dropFilled.hidden = true;
    dropBox.classList.remove('has-img');
    preparedPromise = null; preparedFor = null;
    imgActions.hidden = true;
    scanBtn.disabled = true;
    fileInput.value = '';
    resultText.value = ''; trResult.value = ''; trCopy.disabled = true;
    clearDetected(); paintCount();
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

  /* Loading bar hamesha aagay barhti hai, peechay nahi jaati (packs aik
     aik kar ke load hon to percent reset hota tha, bar ulta chalti lagti
     thi). Sath guzra waqt bhi dikhta hai taake loading atki na lagay. */
  var progMax = 0, progLabel = '', scanStartAt = 0, progTimer = null;
  function paintProgress() {
    progressWrap.hidden = false;
    progressFill.style.width = Math.max(2, Math.min(100, progMax)) + '%';
    var secs = scanStartAt ? Math.floor((Date.now() - scanStartAt) / 1000) : 0;
    progressTxt.textContent = progLabel + (secs >= 3 && progMax < 100 ? ' · ' + secs + 's' : '');
  }
  function setProgress(pct, label, force) {
    if (force) progMax = 0;
    progMax = Math.max(progMax, Math.min(100, pct));
    if (label) progLabel = label;
    paintProgress();
  }

  /* ── Scan (asal OCR) ── */
  scanBtn.addEventListener('click', startScan);
  function startScan() {
    if (!currentFile || scanning) return;
    if (typeof Tesseract === 'undefined') {
      toast('Scanner engine load nahi huwa — page refresh kar ke dobara try karein');
      return;
    }
    scanning = true;
    scanBtn.disabled = true; /* label barkarar: "Extract text" hi rehta hai */
    scanBeam.hidden = false;
    scanStartAt = Date.now();
    clearInterval(progTimer);
    progTimer = setInterval(paintProgress, 1000);
    var workerReady = !!(ocrWorker && ocrLang === AUTO_LANG);
    setProgress(3, workerReady ? 'Text parh raha hai…' : 'Scanner tayyar ho raha hai (pehli dafa thora waqt lagta hai)…', true);
    toast('Reading text…', 0);
    currentLogger = function (m) {
      if (!m || typeof m.progress !== 'number') return;
      var pct = Math.round(m.progress * 100);
      if (m.status === 'loading tesseract core' || m.status === 'initializing tesseract') {
        setProgress(5 + pct * 0.15, 'Scanner engine load ho raha hai… ' + pct + '%');
      } else if (m.status === 'loading language traineddata') {
        setProgress(20 + pct * 0.3, 'Language packs load ho rahe hain… ' + pct + '%');
      } else if (m.status === 'initializing api') {
        setProgress(52, 'Parhne ki tayyari…');
      } else if (m.status === 'recognizing text') {
        setProgress(55 + pct * 0.42, 'Language pehchan kar text parh raha hai… ' + pct + '%');
      }
    };

    var scanFile = currentFile;
    var scanTimeout = new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error('timeout')); }, 180000);
    });
    var work = Promise.all([ensureWorker(AUTO_LANG), prepareImage(scanFile)]).then(function (rw) {
      setProgress(55, 'Language pehchan kar text parh raha hai…');
      return rw[0].setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '1' })
        .catch(function () {})
        .then(function () { return rw[0].recognize(rw[1]); })
        .then(function (res) { return { res: res, image: rw[1] }; });
    });
    Promise.race([work, scanTimeout]).then(function (out) {
      return refineResult(out.res && out.res.data ? out.res.data : {}, out.image);
    }).then(function (text) {
      /* Tarteeb barkarar: paragraph ki khaali line aur indent rehta hai,
         sirf fazool zyada khaali lines aik ho jati hain */
      text = cleanLayoutText(text || '');
      setProgress(100, 'Done ✦');
      if (text) {
        resultText.value = text;
        paintCount();
        var det = paintDetected(text);
        toast('Text extracted ✦ ' + det.label);
        resultText.focus();
        if (trToggle.checked) doTranslate();
      } else {
        resultText.value = ''; paintCount(); clearDetected();
        toast('No text found — saaf, seedhi image try karein');
      }
    }).catch(function () {
      resetWorker(); /* atka huwa worker khatam, dobara try saaf shuru ho */
      warmStarted = false;
      toast('Scan nahi ho saka — dobara try karein, image saaf aur seedhi ho');
    }).then(function () {
      scanning = false;
      currentLogger = null;
      clearInterval(progTimer);
      scanBtn.disabled = !currentFile;
      scanBeam.hidden = true;
      setTimeout(function () { progressWrap.hidden = true; }, 900);
    });
  }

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
    trResult.value = ''; trCopy.disabled = true;
    clearDetected();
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
      /* Install hamesha visible (mobile navbar included) jab tak app
         installed na ho — invisible reserve button header right mein
         khaali space chorta tha. Installed ho to pura remove, koi gap nahi. */
      headerBtn.hidden = !!(standalone || installedFlag());
      headerBtn.classList.remove('itt-reserve');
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

