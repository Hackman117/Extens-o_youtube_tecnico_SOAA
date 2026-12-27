"use strict";
// GPL-3.0-only. Adapted for SOAA from TrackMyCourse src/shared/utils.js
// by AlokYadavCodes and contributors, ffa44e1. See THIRD_PARTY.md.
(() => {
  const valid = id => typeof id === "string" && /^[\w-]{1,256}$/.test(id) &&
    !["__proto__","constructor","prototype","focusMode"].includes(id);
  const seconds = d => ["hours","minutes","seconds"].reduce((n,k,i)=>{
    const part = d?.[k];
    return n + (Number.isSafeInteger(part) && part >= 0 ? part * [3600,60,1][i] : 0);
  },0);
  function secondsToDuration(seconds) {
    return {hours:Math.floor(seconds/3600),minutes:Math.floor((seconds%3600)/60),seconds:seconds%60};
  }
  const percent = (value,total) => total > 0 ? Math.max(0,Math.min(100,Math.round(value/total*100))) : 0;
  const watchUrl = (id,list) => "https://www.youtube.com/watch?v="+encodeURIComponent(id)+"&list="+encodeURIComponent(list);
  function summarize(list) {
    const watched = list.videos.filter(v=>v.watched);
    const sum = rows=>rows.reduce((n,v)=>n+Number(v.durationSeconds),0);
    const known = list.videos.every(v=>v.durationSeconds>0);
    const duration = known ? sum(list.videos) : list.trackDuration || 0;
    list.totals = {...list.totals,videos:list.videos.length,watched:watched.length,
      minutes:Math.round(duration/60),percent:percent(watched.length,list.videos.length)};
    if (known) list.trackWatched = sum(watched);
    return list;
  }
  // TrackMyCourse uses elapsed durations, not the number of checked items.
  function durationPercent(list) {
    const known=list.videos.length && list.videos.every(v=>v.durationSeconds>0);
    const total=known ? list.videos.reduce((n,v)=>n+Number(v.durationSeconds),0) : list.trackDuration;
    const watched=known ? list.videos.reduce((n,v)=>n+(v.watched?Number(v.durationSeconds):0),0) : list.trackWatched;
    if (!total || !Number.isFinite(watched)) return null;
    return percent(watched,total);
  }
  function parse(raw) {
    const input = JSON.parse(raw);
    if(input?.version!==1 || !input.data || typeof input.data!=="object" || Array.isArray(input.data))
      throw Error("Selecione um backup TrackMyCourse v1.");
    const entries=Object.entries(input.data).filter(([id])=>id!=="focusMode");
    if(!entries.length) throw Error("O backup não contém cursos.");
    return entries.map(([id,c])=>{
      const flags=c?.videoWatchStatus;
      if(!valid(id) || !flags || typeof flags!=="object" || Array.isArray(flags) ||
        !Object.keys(flags).length || Object.entries(flags).some(([v,flag])=>!valid(v)||typeof flag!=="boolean"))
        throw Error("Curso inválido. Nenhuma playlist foi alterada.");
      const videos=Object.entries(flags).map(([key,watched],position)=>({
        id:key,title:"Aula "+(position+1)+" · "+key,position,watched,url:watchUrl(key,id)
      }));
      return summarize({id,source:"TrackMyCourse",platform:"youtube",url:"https://www.youtube.com/playlist?list="+id,
        title:typeof c.courseName==="string" && c.courseName.trim() ? c.courseName.trim().slice(0,500) : id,
        trackDuration:seconds(c.totalDuration),trackWatched:seconds(c.watchedDuration),
        investedTime:seconds(c.investedTime),lastWatchedVideoId:valid(c.lastWatchedVideoId) &&
          Object.hasOwn(flags,c.lastWatchedVideoId) ? c.lastWatchedVideoId : null,
        updatedAt:new Date().toISOString(),videos});
    });
  }
  function merge(existing, incoming) {
    const items=new Map(existing.map(x=>[x.id,x]));
    for(const list of incoming){
      const old=items.get(list.id);
      if(!old){items.set(list.id,list);continue;}
      const byId=new Map(old.videos.map(v=>[v.id,v]));
      for(const v of list.videos){
        const match=byId.get(v.id);
        if(!match){old.videos.push({...v,position:old.videos.length});byId.set(v.id,v);}
        else if(v.watched)match.watched=true;
      }
      old.lastWatchedVideoId ||= list.lastWatchedVideoId;
      old.trackDuration ||= list.trackDuration;
      old.trackWatched = Math.max(old.trackWatched||0,list.trackWatched);
      old.investedTime = Math.max(old.investedTime||0,list.investedTime);
      summarize(old);
    }
    return [...items.values()];
  }
  function backup(lists){
    const data=Object.create(null);
    for(const list of lists){
      if(!valid(list.id)||!list.videos.length||list.videos.some(v=>!valid(v.id)))continue;
      const total=list.videos.every(v=>v.durationSeconds>0)
        ? list.videos.reduce((n,v)=>n+v.durationSeconds,0) : list.trackDuration||0;
      const watched=list.videos.filter(v=>v.watched).reduce((n,v)=>n+(v.durationSeconds||0),0);
      data[list.id]={courseName:list.title,videoWatchStatus:Object.fromEntries(list.videos.map(v=>[v.id,!!v.watched])),
        totalDuration:secondsToDuration(total),watchedDuration:secondsToDuration(list.videos.every(v=>v.durationSeconds>0)?watched:list.trackWatched??watched),
        investedTime:secondsToDuration(list.investedTime||0),lastWatchedVideoId:list.lastWatchedVideoId||null,
        lastInteractedAt:Date.parse(list.updatedAt)||null,courseImgSrc:""};
    }
    if(!Object.keys(data).length) throw Error("Nenhuma playlist com IDs válidos para exportar.");
    return {version:1,exportedAt:new Date().toISOString(),data};
  }
  globalThis.TrackCourse={parse,merge,backup,watchUrl,percent,summarize,durationPercent};
})();
