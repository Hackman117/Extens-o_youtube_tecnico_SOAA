const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const fs=require("node:fs"),path=require("node:path");
const root=process.env.SOAA_EXTENSION_ROOT || path.resolve(__dirname,"..");
const read=file=>fs.readFileSync(path.join(root,file),"utf8");
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const course={courseName:"Eletrônica",videoWatchStatus:{AAA:false,BBB:true},
 totalDuration:{minutes:20},watchedDuration:{minutes:10},lastWatchedVideoId:"BBB"};
function load(t,html,url,state){
 const dom=new JSDOM(html,{url,runScripts:"outside-only"});
 const w=dom.window;
 w.runScript=file=>require("node:vm").runInContext(read(file),dom.getInternalVMContext(),{filename:path.join(root,file)});
 t.after(()=>w.close());
 w.browser={storage:{local:{get:async()=>structuredClone(state),set:async p=>Object.assign(state,structuredClone(p))}},
  runtime:{sendMessage:async()=>({ok:true})}};
 w.runScript("lib/track-course.js");
 return w;
}

test("TrackMyCourse v1 · prévia, importação conservadora e exportação",async t=>{
 const state={playlists:[{id:"P",title:"Original",videos:[{id:"AAA",title:"A",watched:true},{id:"BBB",title:"B",watched:false}],totals:{videos:2}}]};
 const w=load(t,read("library.html"),"https://example.test/",state);
 let file;
 w.SOAA={download:async p=>{file=p;}};
 w.render=async()=>{};
 w.runScript("track-library.js");
 const el=id=>w.document.getElementById("tmc-"+id);
 const choose=async data=>{
   Object.defineProperty(el("file"),"files",{configurable:true,value:[{text:async()=>JSON.stringify(data)}]});
   el("file").dispatchEvent(new w.Event("change"));await flush();
 };
 await choose({version:1,data:{focusMode:true,P:course,Q:course}});
 assert.equal(state.playlists.length,1);
 assert.match(el("status").textContent,/2 playlists/);
 el("confirm").click();await flush();
 assert.equal(state.playlists.length,2);
 assert.equal(state.playlists[0].title,"Original");
 assert.ok(state.playlists[0].videos.every(v=>v.watched));
 assert.equal(state.playlists[1].videos[0].id,"AAA");
 assert.equal(state.playlists[1].videos[1].watched,true);
 assert.equal(state.focusMode,undefined);
 el("export").click();await flush();
 assert.equal(file.version,1);
 assert.equal(file.data.Q.videoWatchStatus.BBB,true);
 assert.equal(file.data.Q.totalDuration.minutes,20);
 assert.equal(file.data.Q.lastWatchedVideoId,"BBB");
 await choose({version:1,data:{P:{...course,videoWatchStatus:{x:"bad"}}}});
 assert.equal(el("confirm").disabled,true);
 assert.equal(state.playlists.length,2);
});

test("mostra aula 1 de 2, 50% do vídeo, retoma, marca e troca de vídeo sem herdar o ponto anterior",async t=>{
 const state={playlists:[{id:"P",title:"Curso",videos:[{id:"AAA"},{id:"BBB"}],totals:{videos:2}}]};
 const w=load(t,'<div id="movie_player"><video class="html5-main-video"></video></div>',
  "https://www.youtube.com/watch?v=AAA&list=P&index=1",state);
 const doc=w.document,video=doc.querySelector("video");
 Object.defineProperties(video,{duration:{value:600},currentTime:{value:300,writable:true}});
 w.runScript("content-youtube-panel.js");
 w.runScript("track-watch.js");await flush();
 const root=doc.getElementById("soaa-study-panel-root").shadowRoot;
 const q=id=>root.querySelector("[data-tmc-"+id+"]");
 root.querySelector(".launcher").click();await flush();
 assert.match(q("position").textContent,/Aula 1 de 2/);
 assert.match(q("video").textContent,/05:00.*10:00.*50%/);
 video.dispatchEvent(new w.Event("pause"));await flush();
 video.currentTime=0;
 doc.dispatchEvent(new w.Event("yt-navigate-finish"));await flush();
 assert.equal(video.currentTime,0);
 q("resume").click();assert.equal(video.currentTime,300);
 q("done").click();await flush();
 assert.equal(state.playlists[0].videos[0].watched,true);
 assert.match(q("course").textContent,/1 de 2/);
 w.history.pushState({},"","/watch?v=BBB&list=P&index=2");
 video.currentTime=0;
 doc.dispatchEvent(new w.Event("yt-navigate-finish"));await flush();
 assert.match(q("position").textContent,/Aula 2 de 2/);
 assert.equal(q("resume").hidden,true);
 assert.equal(root.querySelectorAll("[data-tmc-position]").length,1);
});

test("contador do YouTube sem cadastro, duração desconhecida e foco reversível",async t=>{
 const state={};
 const w=load(t,'<div id="movie_player"><video class="html5-main-video"></video></div><ytd-playlist-panel-renderer><span id="byline">1 / 2</span></ytd-playlist-panel-renderer>',
 "https://www.youtube.com/watch?v=A&list=P",state);
 w.runScript("content-youtube-panel.js");
 w.runScript("track-watch.js");await flush();
 const doc=w.document,root=doc.getElementById("soaa-study-panel-root").shadowRoot;
 const q=id=>root.querySelector("[data-tmc-"+id+"]");
 assert.equal(q("position").textContent,"Aula 1 de 2");
 assert.match(q("video").textContent,/indisponível/);
 assert.equal(q("done").hidden,true);
 q("focus").click();
 assert.equal(q("focus").getAttribute("aria-pressed"),"true");
 assert.ok(doc.getElementById("soaa-track-focus"));
 w.history.pushState({},"","/feed");
 doc.dispatchEvent(new w.Event("yt-navigate-finish"));
 assert.equal(doc.getElementById("soaa-track-focus"),null);
});

test("progresso por tempo é independente da quantidade de vídeos concluídos",t=>{
 const w=load(t,"","https://example.test/",{});
 const list=w.TrackCourse.summarize({videos:[{id:"A",watched:true,durationSeconds:60},{id:"B",watched:false,durationSeconds:180}]});
 assert.equal(list.totals.percent,50);
 assert.equal(w.TrackCourse.durationPercent(list),25);
 assert.equal(w.TrackCourse.durationPercent({videos:[]}),null);
});

test("cancelamento, demo e limites do backup",async t=>{
 const state={extensionDemoEnabled:true};
 const w=load(t,read("library.html"),"https://example.test/",state);
 w.runScript("track-library.js");
 const el=id=>w.document.getElementById("tmc-"+id);
 const select=file=>el("file").onchange({target:{files:[file]}});
 const valid={text:async()=>JSON.stringify({version:1,data:{P:course}})};
 await select(valid);
 el("cancel").click();
 assert.equal(el("confirm").disabled,true);
 await select({size:17*1024*1024});
 assert.match(el("status").textContent,/16 MB/);
 await select(valid);
 await el("confirm").onclick();
 assert.match(el("status").textContent,/demo/);
 await el("export").onclick();
 assert.match(el("status").textContent,/demo/);
 assert.equal(state.playlists,undefined);
 for(const json of ["null",'{"version":1,"data":{}}','{"version":2}'])
   assert.throws(()=>w.TrackCourse.parse(json));
 assert.throws(()=>w.TrackCourse.backup([]));
 const list={id:"P",videos:[{id:"A",watched:true,durationSeconds:90}]};
 assert.equal(w.TrackCourse.backup([list]).data.P.totalDuration.minutes,1);
});

test("outras playlists, falha ao salvar e restauração da página",async t=>{
 const state={playlists:[{id:"P",videos:[{id:"A",watched:true}]},{id:"Q",title:"Outro",videos:[{id:"A"}]}]};
 const w=load(t,'<div id="movie_player"><video class="html5-main-video"></video></div>',
   "https://www.youtube.com/watch?v=A&list=P",state);
 w.runScript("content-youtube-panel.js");
 w.runScript("track-watch.js");await flush();
 const doc=w.document,root=doc.getElementById("soaa-study-panel-root").shadowRoot;
 const q=id=>root.querySelector("[data-tmc-"+id+"]");
 assert.match(q("matches").textContent,/Outro/);
 const video=doc.querySelector("video");
 Object.defineProperties(video,{duration:{value:10},currentTime:{value:4}});
 w.browser.storage.local.set=async()=>{throw Error("quota");};
 video.dispatchEvent(new w.Event("seeked"));await flush();
 assert.match(q("status").textContent,/Falha/);
 q("done").click();await flush();
 assert.equal(q("done").checked,true);
 w.dispatchEvent(new w.Event("pagehide"));
 w.dispatchEvent(new w.PageTransitionEvent("pageshow",{persisted:true}));await flush();
 assert.equal(q("position").textContent,"Aula 1 de 1");
});

test("backup incompleto, união com novas aulas e cancelamento durante leitura",async t=>{
 const state={};
 const w=load(t,read("library.html"),"https://example.test/",state);
 const api=w.TrackCourse;
 const lists=api.parse(JSON.stringify({version:1,data:{P:{videoWatchStatus:{A:false}}}}));
 assert.equal(lists[0].title,"P");
 assert.equal(api.summarize({videos:[]}).totals.minutes,0);
 const old={id:"P",videos:[{id:"B",watched:true}]};
 assert.equal(api.merge([old],lists)[0].videos.length,2);
 delete old.trackDuration;
 delete old.trackWatched;
 assert.equal(api.backup([{id:"?",videos:[]},old]).data.P.videoWatchStatus.B,true);
 w.runScript("track-library.js");
 const el=id=>w.document.getElementById("tmc-"+id);
 const select=file=>el("file").onchange({target:{files:[file]}});
 await select(null);
 await el("confirm").onclick();
 const file={text:async()=>JSON.stringify({version:1,data:{P:course}})};
 const loading=select(file);
 el("cancel").click();
 await loading;
 assert.equal(el("confirm").disabled,true);
 await select(file);
 const saving=el("confirm").onclick();
 el("cancel").click();
 await saving;
 assert.equal(state.playlists,undefined);
});

test("seleção no DOM, anúncios, demo, navegação e leitura indisponível",async t=>{
 const state={playlists:[{id:"P",videos:[{id:"A",durationSeconds:7200}]}],
   'tmc-point:["P","A"]':{seconds:3600}};
 const w=load(t,'<div id="movie_player"><video class="html5-main-video"></video></div><ytd-playlist-panel-renderer><ytd-playlist-panel-video-renderer selected><a href="/watch?v=A"><span id="index">3</span></a></ytd-playlist-panel-video-renderer></ytd-playlist-panel-renderer>',
   "https://www.youtube.com/watch?v=A&list=P",state);
 const doc=w.document,video=doc.querySelector("video");
 const nav=path=>{w.history.pushState({},"",path);doc.dispatchEvent(new w.Event("yt-navigate-finish"));};
 const fire=type=>video.dispatchEvent(new w.Event(type));
 w.runScript("content-youtube-panel.js");
 w.runScript("track-watch.js");await flush();
 const q=id=>doc.getElementById("soaa-study-panel-root").shadowRoot.querySelector("[data-tmc-"+id+"]");
 assert.equal(q("position").textContent,"Aula 3");
 assert.match(q("course").textContent,/0% da duração/);
 q("resume").click();assert.equal(video.currentTime,3600);
 q("focus").click();q("focus").click();
 assert.equal(doc.getElementById("soaa-track-focus"),null);
 fire("pause");
 Object.defineProperty(video,"duration",{value:7200});
 video.parentElement.className="ad-showing";fire("pause");
 video.parentElement.className="";
 fire("timeupdate");fire("timeupdate");fire("pause");await flush();
 q("focus").click();
 w.dispatchEvent(new w.Event("pagehide"));
 nav("/watch?v=A&list=P");await flush();
 q("done").click();
 nav("/live/A");await flush();
 assert.equal(q("video"),null);
 nav("/watch?v=A&list=P");await flush();
 state.extensionDemoEnabled=true;
 q("done").click();await flush();
 assert.match(q("status").textContent,/Reabra/);
 w.history.pushState({},"","/watch?v=B");fire("pause");
 nav("/watch?v=B");nav("/watch?v=C");await flush();
 assert.equal(q("position").textContent,"");
 w.browser.storage.local.get=async()=>{throw Error("offline");};
 nav("/watch?v=D");await flush();
 assert.match(q("status").textContent,/indisponível/);
 nav("/feed");nav("/feed");fire("pause");
 w.dispatchEvent(new w.Event("pagehide"));
});

test("lê o total da playlist sem concatenar a cópia oculta do contador",async t=>{
 const state={};
 const markup='<div id="movie_player"><video class="html5-main-video"></video></div><ytd-playlist-panel-renderer><div id="publisher-container"><yt-formatted-string class="byline-title">Mecatrônica &amp; Robótica</yt-formatted-string><span class="index-message" hidden="">22 / 629</span><yt-formatted-string class="index-message">22 / 629</yt-formatted-string></div><ytd-playlist-panel-video-renderer selected><a href="/watch?v=A"><span id="index">▶</span></a></ytd-playlist-panel-video-renderer></ytd-playlist-panel-renderer>';
 const w=load(t,markup,"https://www.youtube.com/watch?v=A&list=P",state);
 w.runScript("content-youtube-panel.js");
 w.runScript("track-watch.js");await flush();
 const q=id=>w.document.getElementById("soaa-study-panel-root").shadowRoot.querySelector("[data-tmc-"+id+"]");
 assert.equal(q("position").textContent,"Aula 22 de 629");
});

test("usa o tamanho da playlist salva quando o contador não está na página",async t=>{
 const state={playlists:[{id:"P",videos:[{id:"A"},{id:"B"}]}]};
 const w=load(t,'<div id="movie_player"><video class="html5-main-video"></video></div><ytd-playlist-panel-renderer><div id="publisher-container"><yt-formatted-string>Sem contador</yt-formatted-string></div></ytd-playlist-panel-renderer>',
   "https://www.youtube.com/watch?v=A&list=P",state);
 w.runScript("content-youtube-panel.js");
 w.runScript("track-watch.js");await flush();
 const q=id=>w.document.getElementById("soaa-study-panel-root").shadowRoot.querySelector("[data-tmc-"+id+"]");
 assert.equal(q("position").textContent,"Aula 1 de 2");
 const empty=load(t,'<div id="movie_player"><video class="html5-main-video"></video></div>',
   "https://www.youtube.com/watch?v=A&list=Q",{});
 empty.runScript("content-youtube-panel.js");
 empty.runScript("track-watch.js");await flush();
 const other=id=>empty.document.getElementById("soaa-study-panel-root").shadowRoot.querySelector("[data-tmc-"+id+"]");
 assert.equal(other("position").textContent,"Playlist");
});
