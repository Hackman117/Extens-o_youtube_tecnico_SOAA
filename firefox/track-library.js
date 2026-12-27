"use strict";
(() => {
  const el=id=>document.getElementById("tmc-"+id);
  const status=text=>{el("status").textContent=text;};
  const store=browser.storage.local;
  let pending, request=0;
  const reset=()=>{
    pending=null;
    el("confirm").disabled=true;
    el("preview").replaceChildren();
  };
  el("file").onchange=async event=>{
    reset();
    const token=++request;
    const file=event.target.files[0];
    event.target.value="";
    if(!file)return;
    try{
      if(file.size>16*1024*1024)throw Error("O limite é 16 MB.");
      const lists=TrackCourse.parse(await file.text());
      if(token!==request)return;
      for(const list of lists){
        const li=document.createElement("li");
        li.textContent=list.title+" · "+list.totals.watched+" de "+list.totals.videos+" concluídas";
        el("preview").append(li);
      }
      pending=lists;
      el("confirm").disabled=false;
      status(lists.length+" playlists. Títulos e marcações locais serão preservados.");
    }catch(e){if(token===request)status(e.message);}
  };
  el("cancel").onclick=()=>{request++;reset();status("Importação cancelada.");};
  el("confirm").onclick=async()=>{
    if(!pending)return;
    const lists=pending;
    el("confirm").disabled=true;
    try{
      const {playlists=[],extensionDemoEnabled}=await store.get(["playlists","extensionDemoEnabled"]);
      if(extensionDemoEnabled)throw Error("Saia do modo demo para importar.");
      if(lists!==pending)return;
      await store.set({playlists:TrackCourse.merge(playlists,lists)});
      reset();
      await render();
      status("Cursos importados nesta biblioteca.");
    }catch(e){status(e.message);el("confirm").disabled=!pending;}
  };
  el("export").onclick=async()=>{
    try{
      const {playlists=[],extensionDemoEnabled}=await store.get(["playlists","extensionDemoEnabled"]);
      if(extensionDemoEnabled)throw Error("Saia do modo demo para exportar.");
      const data=TrackCourse.backup(playlists);
      await SOAA.download(data,"trackmycourse-backup.json");
      status(Object.keys(data.data).length+" de "+playlists.length+" playlists exportadas com IDs válidos.");
    }catch(e){status(e.message);}
  };
})();
