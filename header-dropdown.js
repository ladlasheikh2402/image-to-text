
/* Header mega-menu + sidebar — fresh build 2026-12-26 (preview only). */
(function(){
  "use strict";
  var BP=860;
  var wraps=[].slice.call(document.querySelectorAll(".dd-wrap"));
  var openWrap=null, closeTimer=null;
  function panel(w){return w.querySelector(".dd-panel");}
  function trigger(w){return w.querySelector(".dd-trigger");}
  function position(w){
    var p=panel(w), t=trigger(w); if(!p||!t) return;
    var header=document.querySelector(".topbar");
    var vw=document.documentElement.clientWidth;
    var pw=Math.min(1190,vw-24); p.style.width=pw+"px";
    var tr=t.getBoundingClientRect(), hr=header.getBoundingClientRect();
    var centre=tr.left+tr.width/2;
    var left=Math.round((vw-pw)/2); /* screen centre: dono kinaron par barabar margin */
    p.style.left=(left-hr.left)+"px";
    var nok=p.querySelector(".dd-nok");
    if(nok) nok.style.left=(centre-left-10)+"px";
  }
  function close(w){
    if(!w) return; var p=panel(w);
    trigger(w).setAttribute("aria-expanded","false");
    p.classList.remove("dd-open"); p.hidden=true;
    if(openWrap===w) openWrap=null;
    resetCat(w); /* band honay par pehli category — dobara khulay to wahi se shuru */
  }
  function setCell(p,cell){
    p.querySelectorAll(".dd-item.is-active").forEach(function(it){
      if(it!==cell) it.classList.remove("is-active");
    });
    if(cell) cell.classList.add("is-active");
  }
  function selectCat(w,cat){
    var key=cat.getAttribute("data-dd-cat"), p=panel(w);
    p.querySelectorAll("[data-dd-cat]").forEach(function(b){
      var on=b===cat; b.classList.toggle("is-active",on); b.setAttribute("aria-pressed",String(on));
    });
    var panes=p.querySelectorAll("[data-dd-pane]"), firstCell=null;
    if(panes.length){
      panes.forEach(function(pn){
        var on=pn.getAttribute("data-dd-pane")===key;
        pn.hidden=!on;
        if(on&&!firstCell) firstCell=pn.querySelector(".dd-item");
      });
    }else{
      var cols=p.querySelector(".dd-cols-tools"), shown=0;
      cols.querySelectorAll(".dd-item").forEach(function(it){
        var hit=key==="all"||it.getAttribute("data-cat")===key;
        it.style.display=hit?"":"none"; if(hit){shown++; if(!firstCell) firstCell=it;}
      });
      cols.setAttribute("data-count",String(shown));
      var h=p.querySelector("[data-dd-head]"), ds=p.querySelector("[data-dd-desc]");
      if(h&&cat.getAttribute("data-head")) h.textContent=cat.getAttribute("data-head");
      if(ds&&cat.getAttribute("data-desc")) ds.textContent=cat.getAttribute("data-desc");
    }
    setCell(p,firstCell);
  }
  function resetCat(w){
    var first=panel(w).querySelector("[data-dd-cat]");
    if(first) selectCat(w,first);
  }
  function open(w){
    if(openWrap&&openWrap!==w) close(openWrap);
    var p=panel(w); p.hidden=false; position(w);
    requestAnimationFrame(function(){p.classList.add("dd-open");});
    trigger(w).setAttribute("aria-expanded","true");
    openWrap=w;
  }
  wraps.forEach(function(w){
    resetCat(w); /* shuru mein pehli category + pehli cell active */
    var t=trigger(w);
    t.addEventListener("click",function(e){
      e.stopPropagation();
      if(openWrap===w) close(w); else open(w);
    });
    /* Hover-in khulay, hover-out band — sirf mouse/pen par, touch tap par
       click wala toggle hi chalay (hover media query par bharosa nahi). */
    w.addEventListener("pointerenter",function(e){
      if(window.innerWidth<=BP||e.pointerType==="touch") return;
      clearTimeout(closeTimer); open(w);
    });
    w.addEventListener("pointerleave",function(e){
      if(window.innerWidth<=BP||e.pointerType==="touch") return;
      closeTimer=setTimeout(function(){close(w);},350);
    });
    panel(w).addEventListener("click",function(e){
      var cat=e.target.closest("[data-dd-cat]");
      if(cat){ selectCat(w,cat); return; /* panel stays open on rail click */ }
      var cell=e.target.closest(".dd-item");
      if(cell) setCell(panel(w),cell);
      if(e.target.closest("a")) close(w);
    });
    /* Middle cells: hover par active setting, aik waqt mein sirf aik —
       nayi cell active ho to pichli ka active khud hat jata hai. */
    panel(w).addEventListener("pointerover",function(e){
      if(e.pointerType==="touch") return;
      var cell=e.target.closest(".dd-item");
      if(cell&&!cell.classList.contains("is-active")) setCell(panel(w),cell);
    });
  });
  document.addEventListener("click",function(e){
    if(openWrap&&!openWrap.contains(e.target)) close(openWrap);
  });
  document.addEventListener("keydown",function(e){
    if(e.key==="Escape"&&openWrap){var t=trigger(openWrap);close(openWrap);t.focus();}
  });
  window.addEventListener("resize",function(){
    if(window.innerWidth<=BP&&openWrap) close(openWrap);
    else if(openWrap) position(openWrap);
  });
})();

/* Sidebar accordion/search/active/dark sync 2026-12-27 (Sheikh Sab):
   aik accordion open to doosra band, search inner items + no-result,
   toggle click active nahi badalta, dark label/icon sync, page/link
   click par drawer band. */
(function(){
  "use strict";
  var drawer=document.querySelector(".drawer"); if(!drawer) return;
  var rows=drawer.querySelector(".dd-side-rows");
  var toggles=[].slice.call(drawer.querySelectorAll("[data-side-toggle]"));
  function subOf(btn){return document.getElementById(btn.getAttribute("aria-controls"));}
  function setOpen(btn,open){
    btn.setAttribute("aria-expanded",String(open));
    var s=subOf(btn); if(s) s.classList.toggle("dd-open",open);
  }
  toggles.forEach(function(btn){
    btn.addEventListener("click",function(){
      var willOpen=btn.getAttribute("aria-expanded")!=="true";
      toggles.forEach(function(o){ setOpen(o,o===btn&&willOpen); });
      if(rows){
        /* Switch par scroll default par wapas (baqi webs wala hisaab):
           pehla main button aur naya khula wala dono apni default
           jagah par nazar ayen, pehla screen se bahir na jaye. */
        var resetSideScroll=function(){rows.scrollTop=0;};
        resetSideScroll();
        requestAnimationFrame(resetSideScroll);
      }
    });
  });
  /* Active: sirf aik link; toggle/dark click active nahi badalta */
  if(rows) rows.addEventListener("click",function(e){
    var a=e.target.closest("a"); if(!a||!rows.contains(a)) return;
    rows.querySelectorAll("a.is-active").forEach(function(x){x.classList.remove("is-active");});
    a.classList.add("is-active");
  });
  /* Drawer band: koi bhi link (brand/CTA/sub) ya Install click */
  function closeDrawer(){
    drawer.classList.remove("open");
    var ov=document.querySelector(".drawer-overlay"); if(ov) ov.classList.remove("open");
    var mb=document.querySelector('[aria-controls="'+drawer.id+'"]');
    if(mb) mb.setAttribute("aria-expanded","false");
  }
  drawer.querySelectorAll("a").forEach(function(a){a.addEventListener("click",closeDrawer);});
  var inst=drawer.querySelector(".drawer-install");
  if(inst) inst.addEventListener("click",closeDrawer);
  /* Search: inner items bhi, parent toggle aria sync, no-result row */
  var search=drawer.querySelector(".dd-search input,.dd-side-search input");
  var noRes=drawer.querySelector(".dd-side-noresult");
  var snapshot=null;
  if(search&&rows) search.addEventListener("input",function(){
    var q=search.value.trim().toLowerCase();
    if(!q){
      [].slice.call(rows.children).forEach(function(el){
        el.style.display="";
        el.querySelectorAll("a,.dd-side-label").forEach(function(k){k.style.display="";});
      });
      if(noRes) noRes.hidden=true;
      if(snapshot) toggles.forEach(function(b,i){setOpen(b,snapshot[i]);});
      snapshot=null; rows.scrollTop=0;
      return;
    }
    if(!snapshot) snapshot=toggles.map(function(b){return b.getAttribute("aria-expanded")==="true";});
    var anyVisible=false;
    [].slice.call(rows.children).forEach(function(el){
      if(el===noRes) return;
      if(el.classList.contains("dd-side-sub")){
        var btn=toggles.filter(function(b){return subOf(b)===el;})[0];
        var parentHit=btn&&btn.textContent.toLowerCase().indexOf(q)>-1;
        var any=false;
        el.querySelectorAll("a").forEach(function(a){
          var hit=parentHit||a.textContent.toLowerCase().indexOf(q)>-1;
          a.style.display=hit?"":"none"; if(hit) any=true;
        });
        var kids=[].slice.call(el.children);
        kids.forEach(function(k,i){
          if(!k.classList.contains("dd-side-label")) return;
          var vis=false;
          for(var j=i+1;j<kids.length&&!kids[j].classList.contains("dd-side-label");j++)
            if(kids[j].style.display!=="none") vis=true;
          k.style.display=vis?"":"none";
        });
        el.style.display=any?"":"none";
        if(btn){ setOpen(btn,any); btn.style.display=any?"":"none"; }
        if(any) anyVisible=true;
      }else if(el.hasAttribute("data-side-toggle")){
        /* parent ka display us ke sub wale hisay mein set hota hai */
      }else{
        var hit=el.textContent.toLowerCase().indexOf(q)>-1;
        el.style.display=hit?"":"none"; if(hit) anyVisible=true;
      }
    });
    if(noRes) noRes.hidden=anyVisible;
    rows.scrollTop=0;
  });
  /* Dark row: header theme button + label/icon sync */
  var darkRow=drawer.querySelector("[data-side-dark]");
  if(darkRow){
    darkRow.addEventListener("click",function(){
      var t=document.getElementById("themeBtn"); if(t) t.click();
    });
    function sync(){
      var dark=document.documentElement.getAttribute("data-theme")==="dark";
      var ico=darkRow.querySelector("i");
      if(ico) ico.className=dark?"fa-solid fa-sun":"fa-solid fa-moon";
      var span=darkRow.querySelector("span");
      if(span) span.textContent=dark?"Light mode":"Dark mode";
    }
    sync();
    new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  }
})();

/* Header active/hover + pinned dropdown 2026-12-28 (Sheikh Sab):
   load par koi active nahi; direct option click par wahi active (aik waqt
   aik); scroll kar ke section par land honay par scrollspy active (initial
   load par nahi); dropdown trigger CLICK se pinned open/active — mouse
   side (mouseleave) se band nahi hota. Hover-open mouseleave par band.
   Pinned band: dobara click, doosra dropdown, direct click, bahir click,
   Esc. Sidebar bilkul untouched. */
(function(){
  "use strict";
  var nav=document.querySelector(".topnav"); if(!nav) return;
  var items=[].slice.call(nav.querySelectorAll(":scope > a, :scope > .dd-trigger, :scope > .dd-wrap > .dd-trigger"));
  if(!items.length) return;
  var triggers=items.filter(function(el){return el.classList.contains("dd-trigger");});
  function panelFor(t){return document.getElementById(t.getAttribute("aria-controls"));}
  function wrapFor(t){return t.closest ? t.closest(".dd-wrap") : null;}
  var pinned=null, clickLock=false, lockArmed=false, armTimer=null;
  function setActive(el){
    items.forEach(function(x){
      x.classList.toggle("active",x===el);
      x.classList.remove("is-active");
    });
  }
  function activeEl(){
    for(var i=0;i<items.length;i++) if(items[i].classList.contains("active")) return items[i];
    return null;
  }
  /* Load par default/hardcoded active khatam — koi active nahi */
  setActive(null);
  /* Section map: direct href + dropdown trigger ke section jahan hai */
  var map=[];
  items.forEach(function(el){
    var id=null;
    if(el.tagName==="A"){
      var h=el.getAttribute("href")||"";
      if(h.charAt(0)==="#") id=h.slice(1);
    }else{
      var t=el.textContent.trim().toLowerCase();
      if(t.indexOf("feature")>-1) id="features";
      else if(t.indexOf("how")>-1) id="how";
      else if(t.indexOf("faq")>-1) id="faq";
      else if(t.indexOf("custom")>-1) id="customise";
    }
    var sec=id&&document.getElementById(id);
    if(sec) map.push({el:el,sec:sec});
  });
  function itemForHash(hash){
    if(!hash||hash.charAt(0)!=="#") return null;
    var id=hash.slice(1);
    for(var i=0;i<map.length;i++) if(map[i].sec.id===id) return map[i].el;
    return null;
  }
  function spy(){
    if(!map.length) return;
    var y=window.scrollY||window.pageYOffset||0, probe=y+140, current=null;
    var sorted=map.slice().sort(function(a,b){
      return (a.sec.getBoundingClientRect().top+y)-(b.sec.getBoundingClientRect().top+y);
    });
    sorted.forEach(function(m){
      if(m.sec.getBoundingClientRect().top+y<=probe) current=m.el;
    });
    var doc=document.documentElement;
    if(y+window.innerHeight>=doc.scrollHeight-2) current=sorted[sorted.length-1].el;
    setActive(current);
  }
  function armLockLater(ms){
    clearTimeout(armTimer);
    armTimer=setTimeout(function(){lockArmed=true;},ms);
  }
  function lockForClick(){
    clickLock=true; lockArmed=false; armLockLater(900);
  }
  function clearPinnedActive(){
    if(pinned&&activeEl()===pinned) setActive(null);
    pinned=null;
  }
  document.addEventListener("click",function(e){
    var trigger=e.target.closest ? e.target.closest(".topnav .dd-trigger") : null;
    if(trigger&&triggers.indexOf(trigger)>-1){
      clickLock=false; lockArmed=false; clearTimeout(armTimer);
      if(pinned===trigger){
        /* Dobara click: pinned band (existing handler band karta hai) */
        pinned=null; setActive(null);
        return;
      }
      var wasOpen=trigger.getAttribute("aria-expanded")==="true";
      if(wasOpen){
        /* Hover-open ko click se pin karo. Wrap wali webs mein existing
           click toggle band kar deta, is liye wahan click roko; baghair
           wrap wali webs mein existing handler hover ko pinned banata hai. */
        var w=wrapFor(trigger);
        if(w){
          e.preventDefault(); e.stopPropagation();
          w.dispatchEvent(new PointerEvent("pointerenter",{bubbles:false,pointerType:"mouse"}));
        }else{
          trigger.dispatchEvent(new MouseEvent("mouseenter",{bubbles:false}));
        }
      }
      pinned=trigger; setActive(trigger);
      return;
    }
    var direct=e.target.closest ? e.target.closest(".topnav > a") : null;
    if(direct&&items.indexOf(direct)>-1){
      /* Direct click: wahi active, pinned dropdown band (existing) */
      pinned=null; setActive(direct); lockForClick();
      return;
    }
    var panelLink=e.target.closest ? e.target.closest(".dd-panel a") : null;
    if(panelLink){
      /* Panel item click: dropdown band, landing section wala option active */
      var mapped=itemForHash(panelLink.getAttribute("href")||"");
      pinned=null;
      if(mapped){ setActive(mapped); lockForClick(); }
      else { clickLock=false; if(activeEl()&&triggers.indexOf(activeEl())>-1) setActive(null); }
      return;
    }
    if(pinned){
      var panel=panelFor(pinned);
      if(panel&&panel.contains(e.target)) return; /* rail/category click: pinned khula rahe */
      /* Bahir click: pinned band (existing handler), active khatam */
      clearPinnedActive(); clickLock=false;
    }
  },true);
  function onEnter(e){
    if(!pinned) return;
    var panel=panelFor(pinned), wrap=wrapFor(pinned);
    if(e.target===pinned||e.target===panel||(wrap&&e.target===wrap)){
      /* Pinned par dobara hover: hover-open mein downgrade na ho */
      e.stopPropagation();
      return;
    }
    var other=e.target.closest ? e.target.closest(".topnav .dd-trigger") : null;
    var otherWrap=e.target.classList&&e.target.classList.contains("dd-wrap")?e.target:null;
    if((other&&other!==pinned)||(otherWrap&&otherWrap!==wrap)){
      /* Doosra dropdown hover: pinned band, naya sirf hover-open (active nahi) */
      clearPinnedActive();
    }
  }
  function onLeave(e){
    if(!pinned) return;
    var panel=panelFor(pinned), wrap=wrapFor(pinned);
    if(e.target===pinned||e.target===panel||(wrap&&e.target===wrap)){
      /* Pinned: mouse side honay se band nahi hota */
      e.stopPropagation();
    }
  }
  document.addEventListener("mouseenter",onEnter,true);
  document.addEventListener("pointerenter",onEnter,true);
  document.addEventListener("mouseleave",onLeave,true);
  document.addEventListener("pointerleave",onLeave,true);
  document.addEventListener("keydown",function(e){
    if(e.key==="Escape"&&pinned){ clearPinnedActive(); clickLock=false; }
  },true);
  window.addEventListener("scroll",function(){
    if(pinned) return; /* pinned active scroll par bhi wahi rahe */
    if(clickLock){
      if(!lockArmed){ armLockLater(250); return; }
      clickLock=false; lockArmed=false;
    }
    spy();
  },{passive:true});
  window.addEventListener("resize",function(){
    if(window.innerWidth<=900&&pinned) clearPinnedActive();
  });
})();
