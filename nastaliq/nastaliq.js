/* Nastaliq OCR — browser ke andar, lifetime free, pic bahir nahi jati.
   Model: kraken PP-OCRv6 small (Apache-2.0, Benjamin Kiessling / ALMAnaCH)
   Urdu CER ~5.7% — sajawati Nastaliq poster Tesseract se bohat behtar.
   Detection: PP-OCRv6 tiny det (Apache-2.0, PaddleOCR).
   Runtime: ONNX Runtime Web (MIT). Sab files apni hi web se load hoti
   hain aur pehli dafa ke baad cache mein rehti hain. */
(function () {
  'use strict';
  var BASE = 'nastaliq/';
  var readyPromise = null;
  var mediumPromise = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function ensure(medium) {
    if (medium) {
      if (mediumPromise) return mediumPromise;
      /* Medium sirf sajawati poster par lazy load (speed manage):
         clean/English par ye download hi nahi hota. */
      mediumPromise = ensure(false).then(function (env) {
        var opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
        return Promise.all([
          env.ort.InferenceSession.create(BASE + 'rec-medium.onnx', opts),
          fetch(BASE + 'codec-medium.json').then(function (r) { return r.json(); })
        ]).then(function (r) {
          return { ort: env.ort, det: env.det, rec: r[0], chars: r[1], medium: true };
        });
      });
      mediumPromise.catch(function () { mediumPromise = null; });
      return mediumPromise;
    }
    if (readyPromise) return readyPromise;
    readyPromise = loadScript(BASE + 'ort.wasm.min.js').then(function () {
      var ort = window.ort;
      ort.env.wasm.wasmPaths = new URL(BASE, window.location.href).href;
      /* Threads sirf cross-origin-isolated page par chaltay hain;
         warna 1 (galat set karne se runtime slow/fail ho sakta hai) */
      ort.env.wasm.numThreads = window.crossOriginIsolated
        ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      var opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
      return Promise.all([
        ort.InferenceSession.create(BASE + 'det.onnx', opts),
        ort.InferenceSession.create(BASE + 'rec.onnx', opts),
        fetch(BASE + 'codec.json').then(function (r) { return r.json(); })
      ]).then(function (r) {
        return { ort: ort, det: r[0], rec: r[1], chars: r[2] };
      });
    });
    readyPromise.catch(function () { readyPromise = null; });
    return readyPromise;
  }

  /* ── Text detection (DBNet) ── */
  function detect(env, canvas) {
    var W = canvas.width, H = canvas.height;
    var maxSide = 1536;
    var scale = Math.min(1, maxSide / Math.max(W, H));
    var dw = Math.max(32, Math.round(W * scale / 32) * 32);
    var dh = Math.max(32, Math.round(H * scale / 32) * 32);
    var c = document.createElement('canvas'); c.width = dw; c.height = dh;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(canvas, 0, 0, dw, dh);
    var d = x.getImageData(0, 0, dw, dh).data;
    var mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    var input = new Float32Array(3 * dw * dh);
    for (var i = 0, n = dw * dh; i < n; i++) {
      for (var ch = 0; ch < 3; ch++) {
        input[ch * n + i] = (d[i * 4 + ch] / 255 - mean[ch]) / std[ch];
      }
    }
    var tensor = new env.ort.Tensor('float32', input, [1, 3, dh, dw]);
    return env.det.run({ x: tensor }).then(function (out) {
      var prob = out[Object.keys(out)[0]].data;
      return boxesFromProb(prob, dw, dh, W, H);
    });
  }

  function boxesFromProb(prob, dw, dh, W, H) {
    var mask = new Uint8Array(dw * dh);
    for (var i = 0; i < prob.length; i++) mask[i] = prob[i] > 0.22 ? 1 : 0;
    var label = new Int32Array(dw * dh);
    var boxes = [], cur = 0, stack = [];
    for (var s = 0; s < mask.length; s++) {
      if (!mask[s] || label[s]) continue;
      cur++;
      var minX = dw, maxX = 0, minY = dh, maxY = 0, area = 0, sum = 0;
      stack.length = 0; stack.push(s); label[s] = cur;
      while (stack.length) {
        var p = stack.pop(), px = p % dw, py = (p / dw) | 0;
        area++; sum += prob[p];
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var nx = px + dx, ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= dw || ny >= dh) continue;
          var np = ny * dw + nx;
          if (mask[np] && !label[np]) { label[np] = cur; stack.push(np); }
        }
      }
      var w = maxX - minX + 1, h = maxY - minY + 1;
      if (area < 22 || w < 9 || h < 6) continue;
      var score = sum / area;
      if (score < 0.36) continue;
      var ex = Math.max(4, h * 0.35), ey = Math.max(3, h * 0.22);
      boxes.push({
        x0: Math.max(0, (minX - ex) * W / dw), y0: Math.max(0, (minY - ey) * H / dh),
        x1: Math.min(W, (maxX + ex) * W / dw), y1: Math.min(H, (maxY + ey) * H / dh),
        score: score
      });
    }
    return boxes;
  }

  /* ── Line recognition (CTC) ── */
  function lineTensor(canvas, box, invert) {
    var bw = Math.max(2, Math.round(box.x1 - box.x0));
    var bh = Math.max(2, Math.round(box.y1 - box.y0));
    var padY = Math.round(bh * 0.18);
    /* Width cap: bohat lambi line ko halka squeeze — compute kam,
       parhai par farq nahi (asal poster test) */
    var nw = Math.min(1280, Math.max(16, Math.round(bw * 96 / (bh + 2 * padY))));
    var c = document.createElement('canvas'); c.width = nw + 32; c.height = 96;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, 96);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    var th = 96 * bh / (bh + 2 * padY);
    x.drawImage(canvas, box.x0, box.y0, bw, bh, 16, (96 - th) / 2, nw, th);
    var d = x.getImageData(0, 0, c.width, 96).data;
    var input = new Float32Array(3 * c.width * 96);
    var n = c.width * 96;
    for (var i = 0; i < n; i++) {
      for (var ch = 0; ch < 3; ch++) {
        var v = d[i * 4 + ch] / 255;
        if (invert) v = 1 - v;
        input[ch * n + i] = 1 - v; /* model invert input leta hai */
      }
    }
    return { data: input, width: c.width };
  }

  function decode(env, logits, classes, time) {
    var out = [], prev = -1, confSum = 0, confN = 0;
    for (var t = 0; t < time; t++) {
      var best = 0, bestV = -Infinity, second = -Infinity;
      for (var k = 0; k < classes; k++) {
        var v = logits[k * time + t];
        if (v > bestV) { second = bestV; bestV = v; best = k; }
        else if (v > second) second = v;
      }
      if (best !== 0 && best !== prev) {
        out.push(env.chars[best] || '');
        confSum += 1 / (1 + Math.exp(-(bestV - second)));
        confN++;
      }
      prev = best;
    }
    return { text: out.join(''), conf: confN ? confSum / confN : 0 };
  }

  function recognize(env, canvas, box, invert) {
    var lt = lineTensor(canvas, box, invert);
    var tensor = new env.ort.Tensor('float32', lt.data, [1, 3, 96, lt.width]);
    return env.rec.run({ image: tensor }).then(function (out) {
      var o = out[Object.keys(out)[0]];
      /* dims [1, classes, 1, time] */
      return decode(env, o.data, o.dims[1], o.dims[3]);
    });
  }


  function recognizeBatch(env, canvas, boxes, invert) {
    var lts = boxes.map(function (b) { return lineTensor(canvas, b, invert); });
    var maxW = Math.max.apply(null, lts.map(function (l) { return l.width; }));
    var B = boxes.length, n = maxW * 96;
    var input = new Float32Array(B * 3 * n); /* bg 0 = white (inverted) */
    lts.forEach(function (lt, bi) {
      for (var ch = 0; ch < 3; ch++) {
        for (var y = 0; y < 96; y++) {
          input.set(
            lt.data.subarray(ch * lt.width * 96 + y * lt.width, ch * lt.width * 96 + (y + 1) * lt.width),
            bi * 3 * n + ch * n + y * maxW);
        }
      }
    });
    var tensor = new env.ort.Tensor('float32', input, [B, 3, 96, maxW]);
    return env.rec.run({ image: tensor }).then(function (out) {
      var o = out[Object.keys(out)[0]];
      var classes = o.dims[1], time = o.dims[3], res = [];
      for (var bi = 0; bi < B; bi++) {
        res.push(decode(env, o.data.subarray(bi * classes * time, (bi + 1) * classes * time), classes, time));
      }
      return res;
    });
  }

  /* Visual order -> logical order. Arabic-script line ulta (RTL) parhi
     jati hai; digit runs seedhay rehtay hain. Latin line waisi hi. */
  function logical(text) {
    var arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
    var latin = (text.match(/[A-Za-z]/g) || []).length;
    var t = text;
    if (arabic >= 2 && arabic >= latin) {
      t = text.split('').reverse().join('');
      t = t.replace(/\d+/g, function (m) { return m.split('').reverse().join(''); });
    }
    return t.normalize('NFC').replace(/\s+/g, ' ').trim();
  }

  /* Saari lines batch mein parho (speed): pehle aik aik line sequential
     chalti thi — poster ki ~20 lines par yehi sab se bari dair thi.
     Width milti-julti lines aik batch mein taake padding zaya na ho. */
  function recognizeAll(env, canvas, boxes, invert) {
    function estW(b) {
      var bw = b.x1 - b.x0, bh = b.y1 - b.y0;
      return Math.min(1280, Math.max(16, bw * 96 / (bh * 1.36))) + 32;
    }
    var order = boxes.map(function (b, i) { return i; })
      .sort(function (a, b) { return estW(boxes[a]) - estW(boxes[b]); });
    /* Batch budget: milti-julti width wali lines aik sath, kul width
       ~2200 tak — padding par compute zaya nahi hota (speed) */
    var chunks = [], cur = [], curW = 0;
    order.forEach(function (i) {
      var w = estW(boxes[i]);
      if (cur.length && (cur.length >= 8 || curW + w > 2200)) {
        chunks.push(cur); cur = []; curW = 0;
      }
      cur.push(i); curW += w;
    });
    if (cur.length) chunks.push(cur);
    var out = new Array(boxes.length);
    var chain = Promise.resolve();
    chunks.forEach(function (idxs) {
      chain = chain.then(function () {
        return recognizeBatch(env, canvas, idxs.map(function (i) { return boxes[i]; }), invert)
          .then(function (res) { idxs.forEach(function (bi, k) { out[bi] = res[k]; }); });
      });
    });
    return chain.then(function () { return out; });
  }

  function run(canvas, onProgress, opts) {
    return ensure(!!(opts && opts.medium)).then(function (env) {
      if (onProgress) onProgress('Nastaliq model text parh raha hai…');
      var _t0 = Date.now();
      return detect(env, canvas).then(function (boxes) {
        if (window.__nastDebug) console.log('[nast] detect', Date.now() - _t0, 'ms boxes', boxes.length, boxes.map(function(b){return Math.round(b.x1-b.x0)+'x'+Math.round(b.y1-b.y0);}).join(' '));
        boxes.sort(function (a, b) { return a.y0 - b.y0 || a.x0 - b.x0; });
        if (!boxes.length) return layout([]);
        var _t1 = Date.now();
        return recognizeAll(env, canvas, boxes, false).then(function (first) {
          if (window.__nastDebug) console.log('[nast] rec batch', Date.now() - _t1, 'ms');
          /* Dark background / kamzor lines hi invert kar ke dobara,
             wo bhi aik hi batch mein */
          var retryIdx = [];
          first.forEach(function (r, i) {
            /* Banner fix: dark banner par normal pass Latin garble
               conf 0.63-0.67 de deta tha, is liye invert chalta hi
               nahi tha aur 'ya Baais ya Noor' wali line gayab thi.
               Ab Arabic haroof <3 hon to bhi invert retry (gated,
               sirf aisi lines — speed cost chota). */
            var ar = (r.text.match(/[\u0600-\u06FF]/g) || []).length;
            if (r.conf < 0.6 || (ar < 3 && r.text.trim().length >= 1)) retryIdx.push(i);
          });
          function finish(second) {
            var results = [];
            boxes.forEach(function (box, i) {
              var best = first[i];
              if (second && second[i]) {
                var ar1 = (best.text.match(/[\u0600-\u06FF]/g) || []).length;
                var ar2 = (second[i].text.match(/[\u0600-\u06FF]/g) || []).length;
                /* Script-aware pick: Arabic result Latin garble se
                   behtar hai chahe conf thora kam ho */
                if (ar2 >= 3 && ar1 < 3) best = second[i];
                else if (second[i].conf > best.conf && !(ar1 >= 3 && ar2 < 3)) best = second[i];
              }
              var text = logical(best.text);
              if (text && best.conf >= 0.34) {
                results.push({ text: text, conf: best.conf, bbox: box });
              }
            });
            return layout(results);
          }
          if (!retryIdx.length) return finish(null);
          return recognizeAll(env, canvas, retryIdx.map(function (i) { return boxes[i]; }), true)
            .then(function (res) {
              var second = {};
              retryIdx.forEach(function (bi, k) { second[bi] = res[k]; });
              return finish(second);
            });
        });
      });
    });
  }

  /* Rows mein tarteeb: aik line ke boxes, RTL mein right wala pehle
     (number badge sab se pehle aata hai). Paragraph gap par khaali line. */
  function layout(results) {
    if (!results.length) return { text: '', conf: 0, lines: [] };
    var arabicTotal = results.reduce(function (a, r) {
      return a + (r.text.match(/[\u0600-\u06FF]/g) || []).length; }, 0);
    if (arabicTotal >= 20) {
      results = results.filter(function (r) {
        var ar = (r.text.match(/[\u0600-\u06FF]/g) || []).length;
        var la = (r.text.match(/[A-Za-z]/g) || []).length;
        if (ar === 0 && la > 0 && r.text.length < 30) return false;
        if (r.text.length === 1 && !/\d/.test(r.text)) return false;
        return true;
      });
    }
    results.sort(function (a, b) { return a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0; });
    var rows = [];
    results.forEach(function (r) {
      var placed = false;
      for (var i = 0; i < rows.length; i++) {
        var ly0 = Math.min.apply(null, rows[i].map(function (x) { return x.bbox.y0; }));
        var ly1 = Math.max.apply(null, rows[i].map(function (x) { return x.bbox.y1; }));
        var overlap = Math.min(r.bbox.y1, ly1) - Math.max(r.bbox.y0, ly0);
        if (overlap > 0.45 * Math.min(r.bbox.y1 - r.bbox.y0, ly1 - ly0)) {
          rows[i].push(r); placed = true; break;
        }
      }
      if (!placed) rows.push([r]);
    });
    var out = [], prevY1 = null, confSum = 0;
    rows.forEach(function (row) {
      var arabic = row.some(function (r) { return /[\u0600-\u06FF]/.test(r.text); });
      row.sort(function (a, b) { return arabic ? b.bbox.x0 - a.bbox.x0 : a.bbox.x0 - b.bbox.x0; });
      var y0 = Math.min.apply(null, row.map(function (x) { return x.bbox.y0; }));
      var y1 = Math.max.apply(null, row.map(function (x) { return x.bbox.y1; }));
      if (prevY1 !== null && y0 - prevY1 > (y1 - y0) * 1.1) out.push('');
      out.push(row.map(function (r) { return r.text; }).join(' '));
      row.forEach(function (r) { confSum += r.conf; });
      prevY1 = y1;
    });
    return {
      text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
      conf: Math.round(100 * confSum / results.length),
      lines: results
    };
  }

  /* preload: page idle ho to model pehle se tayyar (scan jaldi ho),
     fail ho to scan ke waqt dobara try hoga */
  function preload() { return ensure().catch(function () { return null; }); }
  window.NastaliqOCR = { run: run, ensure: ensure, preload: preload };
})();
