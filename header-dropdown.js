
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
  /* Sidebar: expand groups, search filter, dark proxy */
  document.querySelectorAll("[data-side-toggle]").forEach(function(btn){
    btn.addEventListener("click",function(){
      var sub=document.getElementById(btn.getAttribute("aria-controls"));
      var now=btn.getAttribute("aria-expanded")==="true";
      btn.setAttribute("aria-expanded",String(!now));
      if(sub) sub.classList.toggle("dd-open",!now);
    });
  });
  var search=document.querySelector(".dd-side-search input");
  if(search){
    search.addEventListener("input",function(){
      var q=search.value.trim().toLowerCase();
      document.querySelectorAll(".dd-side-rows > *").forEach(function(el){
        if(el.classList.contains("dd-side-sub")){
          var any=false;
          el.querySelectorAll("a").forEach(function(a){
            var hit=!q||a.textContent.toLowerCase().indexOf(q)>-1;
            a.style.display=hit?"":"none"; if(hit) any=true;
          });
          el.style.display=any?"":"none";
          if(q&&any) el.classList.add("dd-open");
          el.setAttribute("data-search-hit",any?"1":"");
          var kids=[].slice.call(el.children);
          kids.forEach(function(k,i){
            if(!k.classList.contains("dd-side-label")) return;
            var vis=false;
            for(var j=i+1;j<kids.length&&!kids[j].classList.contains("dd-side-label");j++)
              if(kids[j].style.display!=="none") vis=true;
            k.style.display=vis?"":"none";
          });
        }else{
          var hit=!q||el.textContent.toLowerCase().indexOf(q)>-1;
          el.style.display=hit?"":"none";
          el.setAttribute("data-search-hit",hit?"1":"");
        }
      });
      /* show group parent when a child matches */
      document.querySelectorAll("[data-side-toggle]").forEach(function(btn){
        var sub=document.getElementById(btn.getAttribute("aria-controls"));
        if(q&&sub&&sub.getAttribute("data-search-hit")==="1") btn.style.display="";
      });
    });
  }
  var sideRows=document.querySelector(".dd-side-rows");
  if(sideRows) sideRows.addEventListener("click",function(e){
    var row=e.target.closest(".dd-side-row,.dd-side-sub a");
    if(!row||row.hasAttribute("data-side-dark")) return;
    sideRows.querySelectorAll(".is-active").forEach(function(el){
      if(el!==row) el.classList.remove("is-active");
    });
    row.classList.add("is-active");
  });
  var sideDark=document.querySelector("[data-side-dark]");
  if(sideDark) sideDark.addEventListener("click",function(){
    var t=document.getElementById("themeBtn"); if(t) t.click();
  });
})();
