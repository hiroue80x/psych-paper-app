// ===== ブラウザ版の追加機能：スタートメニュー／途中保存／続きから開く =====
(function(){
const META_KEY = "psychPaperApp.meta";
const FORMAT = "psych-paper-app";
let dirty = false;           // 最後にファイル保存してから変更があるか
let lastFileSave = null;     // 最後にファイル保存した時刻
let savedSig = null;         // 最後にファイル保存（または読み込み）した内容の指紋
function sig(st){ const s=JSON.stringify([st.texts,st.refs,st.figures,st.style]); let h=0; for(let i=0;i<s.length;i++){ h=(h*31+s.charCodeAt(i))|0; } return s.length+":"+h; }
try{ const m=JSON.parse(localStorage.getItem(META_KEY)||"{}"); if(m.lastFileSave) lastFileSave=new Date(m.lastFileSave); if(m.sig) savedSig=m.sig; }catch(e){}
function isBlank(st){ return !countDone(st) && !(st.refs||[]).length && !(st.figures||[]).length; }

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,"0");
const hm = d => pad(d.getHours())+":"+pad(d.getMinutes());
const ymdhm = d => d.getFullYear()+"/"+pad(d.getMonth()+1)+"/"+pad(d.getDate())+" "+hm(d);
function storeMeta(){ try{ const m=JSON.parse(localStorage.getItem(META_KEY)||"{}"); m.lastFileSave=lastFileSave&&lastFileSave.toISOString(); m.sig=savedSig; localStorage.setItem(META_KEY, JSON.stringify(m)); }catch(e){} }
function countDone(st){ return ALL.filter(s=>((st.texts||{})[s.id]||"").trim()).length; }

// ---- 状態表示 ----
function renderSaveState(){
  const b=$("savestate"); if(!b) return;
  if(dirty){ b.textContent = lastFileSave ? "● 未保存の変更あり（最後のファイル保存 "+hm(lastFileSave)+"）" : "● まだファイルに保存していません"; b.className="savestate warn"; }
  else if(lastFileSave){ b.textContent = "✓ ファイル保存済み "+hm(lastFileSave); b.className="savestate ok"; }
  else { b.textContent=""; b.className="savestate"; }
}
// 元の save() を包んで「未保存」を記録
const origSave = window.save;
function refreshDirty(){ dirty = isBlank(state) ? false : (sig(state)!==savedSig); }
function markClean(){ savedSig=sig(state); dirty=false; }
window.save = save = function(){ origSave(); const before=dirty; refreshDirty();
  if(dirty){ try{ const m=JSON.parse(localStorage.getItem(META_KEY)||"{}"); m.lastEdit=new Date().toISOString(); localStorage.setItem(META_KEY, JSON.stringify(m)); }catch(e){} }
  renderSaveState(); };
refreshDirty();

// ---- 途中保存（ファイルへ） ----
function fileName(){
  const t=((state.texts||{}).title||"").replace(/[\\/:*?"<>|\s　]+/g,"").slice(0,16) || "卒論";
  const d=new Date(); return "論文_"+t+"_"+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+"-"+pad(d.getHours())+pad(d.getMinutes())+".json";
}
async function saveToFile(){
  const data={app:FORMAT, format:1, version:"1.3.0", savedAt:new Date().toISOString(), state};
  const blob=new Blob([JSON.stringify(data,null,1)],{type:"application/json"});
  const name=fileName();
  const ok=await window.saveFile(name, blob);
  if(ok){ markClean(); lastFileSave=new Date(); storeMeta(); renderSaveState(); toastTop("💾 「"+name+"」に保存しました。次回は「続きから開く」でこのファイルを選んでください。"); }
}
// ---- 続きから開く ----
function applyState(st){
  st.texts=st.texts||{}; st.refs=st.refs||[]; st.figures=st.figures||[]; st.style=st.style||"jpa";
  state=st; origSave();
  renderSections(); renderProgress(); renderRefs(); renderFigures();
  showTab(state.activeTab||"title");
  const s1=$("styleSel"); if(s1) s1.value=state.style;
}
async function openFile(file){
  try{
    const obj=JSON.parse(await file.text());
    const st = (obj && obj.app===FORMAT && obj.state) ? obj.state : (obj && obj.texts ? obj : null);
    if(!st) throw new Error("このアプリの保存ファイルではないようです");
    const go=()=>{ applyState(st); markClean(); lastFileSave=obj.savedAt?new Date(obj.savedAt):new Date(); storeMeta(); renderSaveState(); closeMenu();
      toastTop("📂 「"+file.name+"」を開きました（"+countDone(st)+" / "+ALL.length+" セクション記入済み"+(obj.savedAt?"、"+ymdhm(new Date(obj.savedAt))+" 保存":"")+"）。"); };
    if(dirty && countDone(state)>0){
      ask("今の画面の内容は、まだファイルに保存されていません。開くと置き換わります。",
        [["先に今の内容を保存する", async()=>{ await saveToFile(); go(); }],["保存せずに開く", go],["やめる", null]]);
    } else go();
  }catch(e){ toastTop("⚠ 開けませんでした："+e.message); }
}
function pickFile(){ $("stateFile").click(); }

// ---- 画面内の確認ダイアログ（confirm の代わり） ----
function ask(msg, buttons){
  const ov=$("askov"); $("askmsg").textContent=msg; const row=$("askbtns"); row.innerHTML="";
  buttons.forEach(([label,fn],i)=>{ const b=document.createElement("button"); b.textContent=label; if(i>0) b.className="ghost";
    b.onclick=async()=>{ ov.hidden=true; if(fn) await fn(); }; row.appendChild(b); });
  ov.hidden=false; row.firstChild && row.firstChild.focus();
}
window.askInPage = ask;
function toastTop(m){ const t=$("toptoast"); t.textContent=m; t.hidden=false; clearTimeout(t._h); t._h=setTimeout(()=>t.hidden=true, 6000); try{ toast(m); }catch(e){} }

// ---- スタートメニュー ----
function renderMenu(){
  const done=countDone(state), has=!isBlank(state);
  const cont=$("mContinue");
  cont.hidden=!has;
  if(has){
    let when=""; try{ const m=JSON.parse(localStorage.getItem(META_KEY)||"{}"); if(m.lastEdit) when=ymdhm(new Date(m.lastEdit)); }catch(e){}
    const title=((state.texts||{}).title||"").trim();
    $("mContinueSub").textContent=(title?"「"+title.slice(0,28)+(title.length>28?"…":"")+"」 ":"")+done+" / "+ALL.length+" セクション記入済み"+(when?"・最終編集 "+when:"");
    $("mDirty").hidden=!dirty;
  }
}
function openMenu(){ renderMenu(); $("menuov").hidden=false; }
function closeMenu(){ $("menuov").hidden=true; }
function startNew(){
  const go=()=>{ applyState({texts:{},refs:[],figures:[],style:state.style||"jpa",activeTab:"title"}); markClean(); lastFileSave=null; storeMeta(); renderSaveState(); closeMenu(); toastTop("✏️ 新しい論文を始めました。まず「表題」から。こまめに「💾 途中保存」を押しましょう。"); };
  if(countDone(state)>0 && dirty){
    ask("このブラウザに書きかけの論文があり、まだファイルに保存されていません。新しく始めると消えます。",
      [["先に保存してから始める", async()=>{ await saveToFile(); go(); }],["保存せずに始める", go],["やめる", null]]);
  } else if(countDone(state)>0){
    ask("このブラウザの書きかけ（保存ファイルには残っています）を消して、新しく始めますか？",[["新しく始める", go],["やめる", null]]);
  } else go();
}

// ---- 配線 ----
$("mNew").onclick=startNew;
$("mOpen").onclick=pickFile;
$("mContinue").onclick=()=>{ closeMenu(); toastTop("↩︎ 前回の続きから再開します。"); };
$("mHelpBtn").onclick=()=>{ const h=$("mHelp"); h.hidden=!h.hidden; };
$("menuBtn").onclick=openMenu;
$("saveFileBtn").onclick=saveToFile;
$("openFileBtn").onclick=pickFile;
$("menuClose").onclick=closeMenu;
$("stateFile").addEventListener("change",e=>{ const f=e.target.files[0]; if(f) openFile(f); e.target.value=""; });
document.addEventListener("keydown",e=>{
  if((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="s"){ e.preventDefault(); saveToFile(); }
  if(e.key==="Escape" && !$("askov").hidden){ $("askov").hidden=true; }
});
// 保存ファイルを画面にドロップしても開ける
document.addEventListener("dragover",e=>{ if(e.dataTransfer && Array.from(e.dataTransfer.items||[]).some(i=>i.kind==="file")){ e.preventDefault(); document.body.classList.add("dropping"); } });
document.addEventListener("dragleave",e=>{ if(e.target===document.documentElement||e.clientX<=0||e.clientY<=0) document.body.classList.remove("dropping"); });
document.addEventListener("drop",e=>{ document.body.classList.remove("dropping"); const f=e.dataTransfer&&e.dataTransfer.files[0];
  if(f && /\.json$/i.test(f.name)){ e.preventDefault(); openFile(f); } });
// ファイル版：保存していない変更があるときは閉じる前に確認
window.addEventListener("beforeunload",e=>{ if(dirty && !window.__isArtifact){ e.preventDefault(); e.returnValue=""; } });

// すべて消去：confirm の代わりに画面内ダイアログ
$("clearAll").onclick=()=>ask("入力・文献・図表をすべて消去します。よろしいですか？（保存ファイルは消えません）",
  [["消去する", ()=>{ applyState({texts:{},refs:[],figures:[],style:state.style}); markClean(); storeMeta(); renderSaveState(); }],["やめる", null]]);

renderSaveState();
openMenu();
})();
