"use strict";
// TrackMyCourse integration for SOAA. See THIRD_PARTY.md.
(() => {
  const store=browser.storage.local;
  let session, revision=0, writes=Promise.resolve();
  const player=()=>document.querySelector("#movie_player video.html5-main-video, ytd-player video");
  const root=()=>document.getElementById("soaa-study-panel-root")?.shadowRoot;
  const fmt=s=>[Math.floor(s/3600),Math.floor(s%3600/60),Math.floor(s%60)]
    .slice(s>=3600?0:1).map(n=>String(n).padStart(2,"0")).join(":");
  const q=name=>root()?.querySelector("[data-tmc-"+name+"]");
  function playlistCounter(container){
    const selectors=[".index-message","#playlist-count","#publisher-container #stats","#byline","#publisher-container"];
    for(const selector of selectors){
      for(const el of container?.querySelectorAll(selector) || []){
        const match=String(el.textContent).trim().match(/^(\d+)\s*\/\s*([\d.,]+)$/);
        if(match)return match;
      }
    }
    return null;
  }
  function position(s){
    if(!s.list)return "";
    const container=document.querySelector("ytd-playlist-panel-renderer");
    const count=playlistCounter(container);
    const selected=container?.querySelector("ytd-playlist-panel-video-renderer[selected]");
    const rowId=selected?.querySelector('a[href*="watch"]')?.href;
    const matches=!rowId || new URL(rowId,location.href).searchParams.get("v")===s.id;
    const domIndex=matches && (Number(selected?.querySelector("#index")?.textContent)||Number(count?.[1]));
    const saved=s.course?.videos.findIndex(v=>v.id===s.id)??-1;
    const index=s.index || domIndex || saved+1;
    const total=Number(count?.[2].replace(/[.,]/g,"")) || s.course?.videos.length;
    return index>0 ? "Aula "+index+(total>=index?" de "+total:"") : "Playlist";
  }
  function paint(s){
    if(s!==session || !q("video"))return;
    const video=player();
    const time=Math.max(0,Math.floor(video?.currentTime||0));
    const duration=Number.isFinite(video?.duration)?Math.floor(video.duration):0;
    q("video").textContent=fmt(time)+(duration?" / "+fmt(duration)+" · "+TrackCourse.percent(time,duration)+"%":" · duração indisponível");
    q("position").textContent=position(s);
    const bar=root().querySelector("[data-soaa-progress-bar]");
    if(bar)bar.style.width=TrackCourse.percent(time,duration)+"%";
    const list=s.course;
    q("done").hidden=!list?.videos.some(v=>v.id===s.id)||s.demo;
    q("course").textContent="";
    if(list){
      const watched=list.totals?.watched ?? list.videos.filter(v=>v.watched).length;
      q("done").checked=!!list.videos.find(v=>v.id===s.id)?.watched;
      const weighted=TrackCourse.durationPercent(list);
      q("course").textContent=watched+" de "+list.videos.length+" concluídas · "+TrackCourse.percent(watched,list.videos.length)+"%"+
        (weighted===null?"":" · "+weighted+"% da duração");
    }
    q("matches").textContent=s.matches?.length ? "Também em "+s.matches.join(" · ") : "";
    q("resume").hidden=!s.resume||s.demo||!!root().querySelector("[data-soaa-resume]:not([hidden])");
    q("resume").textContent="Retomar "+fmt(s.resume||0);
  }
  function mount(){
    const target=root()?.querySelector(".context");
    if(!target||q("video"))return;
    const block=document.createElement("div");
    block.innerHTML='<style>[data-soaa-progress]{display:none}.tmc{display:grid;gap:6px;font:12px system-ui;color:#c7d5ef}.tmc strong{color:#77e1df}.tmc label:has(input[hidden]){display:none}.tmc button[hidden]{display:none}</style><div class="tmc"><strong data-tmc-position></strong><span data-tmc-video></span><span data-tmc-course></span><small data-tmc-matches></small><label><input type="checkbox" data-tmc-done> Aula concluída nesta playlist</label><button class="action" data-tmc-resume hidden></button><button class="action" data-tmc-focus aria-pressed="false">Ocultar sugestões e comentários</button><small data-tmc-status role="status"></small></div>';
    target.append(block);
    const launcher=root().querySelector(".launcher");
    if(!launcher.dataset.tmcBound){
      launcher.dataset.tmcBound="1";
      launcher.addEventListener("click",()=>{if(session)paint(session);});
    }
    const focus=q("focus");
    focus.onclick=()=>{
      const existing=document.getElementById("soaa-track-focus");
      if(existing)existing.remove();
      else {
        const style=document.createElement("style");
        style.id="soaa-track-focus";
        style.textContent="ytd-watch-flexy #related,ytd-watch-flexy #comments{display:none!important}";
        document.head.append(style);
      }
      focus.setAttribute("aria-pressed",String(!existing));
      focus.textContent=existing?"Ocultar sugestões e comentários":"Restaurar sugestões e comentários";
    };
    q("resume").onclick=()=>{
      const video=player();
      if(session?.resume && video && !session.demo)video.currentTime=Math.min(session.resume,video.duration||session.resume);
    };
    q("done").onchange=async event=>{
      const s=session;
      const checkbox=event.target;
      const checked=checkbox.checked;
      checkbox.disabled=true;
      try{
        const {playlists=[],extensionDemoEnabled}=await store.get(["playlists","extensionDemoEnabled"]);
        const list=playlists.find(l=>l.id===s.list);
        const item=list?.videos.find(v=>v.id===s.id);
        if(!item || extensionDemoEnabled || session!==s)throw Error("Reabra a aula.");
        item.watched=checked;
        if(!item.durationSeconds && Number.isFinite(player()?.duration))item.durationSeconds=Math.round(player().duration);
        if(!list.videos.every(v=>v.durationSeconds>0))delete list.trackWatched;
        list.updatedAt=new Date().toISOString();
        list.lastWatchedVideoId=s.id;
        TrackCourse.summarize(list);
        await store.set({playlists});
        s.course=list;
        if(session===s)q("status").textContent="Biblioteca atualizada.";
      }catch(e){if(session===s && q("status"))q("status").textContent=e.message;}
      finally{checkbox.disabled=false;paint(s);}
    };
  }
  async function route(){
    const token=++revision;
    session=null;
    const url=new URL(location.href);
    const id=url.searchParams.get("v");
    if(!id || url.pathname!=="/watch"){
      document.getElementById("soaa-track-focus")?.remove();
      q("video")?.parentElement.parentElement.remove();
      return;
    }
    const list=url.searchParams.get("list");
    const key="tmc-point:"+JSON.stringify([list,id]);
    mount();
    if(!q("video"))return;
    const s=session={list,id,key,index:Number(url.searchParams.get("index")),last:0};
    q("status").textContent="";
    paint(s);
    try{
      const state=await store.get(["playlists","extensionDemoEnabled",key]);
      if(token!==revision)return;
      s.demo=state.extensionDemoEnabled;
      if(!s.demo){
        s.course=state.playlists?.find(l=>l.id===list);
        s.matches=state.playlists?.filter(l=>l.id!==list && l.videos.some(v=>v.id===id)).map(l=>l.title);
        s.resume=state[key]?.seconds;
      }
      paint(s);
    }catch{if(s===session)q("status").textContent="Histórico local indisponível.";}
  }
  function update(event){
    const s=session;
    const video=event.target;
    if(!s || !q("video") || video!==player() || document.querySelector("#movie_player.ad-showing"))return;
    const url=new URL(location.href);
    if(url.searchParams.get("v")!==s.id||url.searchParams.get("list")!==s.list)return;
    const seconds=Math.floor(video.currentTime);
    if(seconds!==s.shown || event.type!=="timeupdate"){
      s.shown=seconds;
      if(!root()?.querySelector("[data-soaa-panel]")?.hidden)paint(s);
    }
    if(s.demo || !Number.isFinite(video.duration)|| !Number.isFinite(seconds) || seconds<=0)return;
    const now=Date.now();
    if(event.type==="timeupdate" && now-s.last<10000)return;
    s.last=now;
    const point={seconds,duration:Math.floor(video.duration),at:now};
    writes=writes.then(async()=>{
      const {extensionDemoEnabled}=await store.get("extensionDemoEnabled");
      if(!extensionDemoEnabled)await store.set({[s.key]:point});
    }).catch(()=>{if(session===s)q("status").textContent="Falha ao salvar a posição local.";});
  }
  for(const event of ["timeupdate","pause","seeked"])document.addEventListener(event,update,true);
  document.addEventListener("yt-navigate-finish",route);
  window.addEventListener("pagehide",()=>{session=null;revision++;document.getElementById("soaa-track-focus")?.remove();});
  window.addEventListener("pageshow",event=>{if(event.persisted)void route();});
  void route();
})();
