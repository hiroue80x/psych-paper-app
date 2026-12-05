// ===== ブラウザ版シム：元アプリの Python サーバー（/api/...）を JavaScript で置き換える =====
(function(){
const APP_VERSION = "1.3.0-browser";
const UPDATE_URL = "https://raw.githubusercontent.com/hiroue80x/psych-paper-app/main/latest.json";
const realFetch = window.fetch.bind(window);
function jsonRes(obj){ return new Response(JSON.stringify(obj), {status:200, headers:{"Content-Type":"application/json; charset=utf-8"}}); }

// ---- helpers（app.py と同じ） ----
const asList = x => x==null ? [] : (Array.isArray(x) ? x : [x]);
const first = x => { x = asList(x); return x.length ? x[0] : ""; };
function unesc(s){ const t=document.createElement("textarea"); t.innerHTML=s; return t.value; }
const clean = s => unesc(String(s||"").trim()).replace(/\s+/g," ");
function num(v){ v=String(v==null?"":v).trim(); return ["n/a","n.a.","na","-","null","none",""].includes(v.toLowerCase()) ? "" : v; }
const extractYear = s => { const m=String(s||"").match(/(\d{4})/); return m?m[1]:""; };
const isJa = s => /[぀-ヿ㐀-鿿一-龥]/.test(s||"");
function parseJpAuthor(s){
  s=String(s||"").trim();
  if(s.includes(",")){ const i=s.indexOf(","); return {family:s.slice(0,i).trim(), given:s.slice(i+1).trim(), raw:s}; }
  if(isJa(s) && /[ 　]/.test(s)){ const p=s.split(/\s+/); return {family:p[0], given:p.slice(1).join(""), raw:s}; }
  return {family:s, given:"", raw:s};
}

// ---- 文献検索 ----
async function getJSON(url){ const r=await realFetch(url); if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); }
async function fetchCinii(q,count){
  const data=await getJSON("https://cir.nii.ac.jp/opensearch/all?"+new URLSearchParams({q,count,format:"json"}));
  return (data.items||[]).map(it=>{
    let creators=it["dc:creator"]||[]; if(typeof creators==="string") creators=[creators];
    let doi=""; asList(it["dc:identifier"]).forEach(id=>{ if(id&&typeof id==="object"&&id["@type"]==="cir:DOI") doi=id["@value"]||""; });
    const link=it.link||{};
    return {source:"CiNii", authors:creators.map(parseJpAuthor), title:clean(it.title), journal:clean(it["prism:publicationName"]),
      publisher:clean(it["dc:publisher"]), year:extractYear(it["prism:publicationDate"]||it["dc:date"]||""),
      volume:num(it["prism:volume"]), number:num(it["prism:number"]), spage:num(it["prism:startingPage"]), epage:num(it["prism:endingPage"]),
      doi, type:it["dc:type"]||"", url:(typeof link==="object"&&link["@id"])||""};
  });
}
async function fetchCrossref(q,count){
  const data=await getJSON("https://api.crossref.org/works?"+new URLSearchParams({query:q,rows:count,select:"title,author,container-title,issued,volume,issue,page,DOI,type,publisher"}));
  return ((data.message||{}).items||[]).map(it=>{
    const authors=(it.author||[]).map(a=>({family:a.family||"", given:a.given||"", raw:((a.family||"")+" "+(a.given||"")).trim()}));
    const dp=((it.issued||{})["date-parts"]||[[null]]); const year=(dp[0]&&dp[0][0])?String(dp[0][0]):"";
    const page=num(it.page); let sp=page, ep=""; if(page.includes("-")){ [sp,ep]=[page.slice(0,page.indexOf("-")), page.slice(page.indexOf("-")+1)]; }
    return {source:"CrossRef", authors, title:clean(first(it.title)), journal:clean(first(it["container-title"])), publisher:clean(it.publisher),
      year, volume:num(it.volume), number:num(it.issue), spage:sp.trim(), epage:ep.trim(), doi:it.DOI||"", type:it.type||"", url:it.DOI?"https://doi.org/"+it.DOI:""};
  });
}
async function fetchOpenalex(q,count){
  const data=await getJSON("https://api.openalex.org/works?"+new URLSearchParams({search:q,per_page:count}));
  return (data.results||[]).map(it=>{
    const authors=(it.authorships||[]).map(a=>{ const name=((a.author||{}).display_name||"").trim(); const p=name.split(/\s+/);
      return p.length>=2 ? {family:p[p.length-1], given:p.slice(0,-1).join(" "), raw:name} : {family:name, given:"", raw:name}; });
    const loc=((it.primary_location||{}).source)||{}; const b=it.biblio||{}; let doi=it.doi||""; if(doi.startsWith("http")) doi=doi.split("doi.org/").pop();
    return {source:"OpenAlex", authors, title:clean(it.title||it.display_name), journal:clean(loc.display_name), publisher:"",
      year:String(it.publication_year||""), volume:num(b.volume), number:num(b.issue), spage:num(b.first_page), epage:num(b.last_page),
      doi, type:it.type||"", url:it.doi||it.id||""};
  });
}

// ---- 表（CSV / XLSX） ----
function parseCSV(text, delim){
  text=text.replace(/^﻿/,""); const rows=[]; let row=[], f="", q=false;
  for(let i=0;i<text.length;i++){ const c=text[i];
    if(q){ if(c==='"'){ if(text[i+1]==='"'){ f+='"'; i++; } else q=false; } else f+=c; }
    else if(c==='"') q=true; else if(c===delim){ row.push(f); f=""; }
    else if(c==="\n"||c==="\r"){ if(c==="\r"&&text[i+1]==="\n") i++; row.push(f); rows.push(row); row=[]; f=""; }
    else f+=c; }
  if(f!==""||row.length){ row.push(f); rows.push(row); }
  return rows;
}
function colIndex(ref){ const m=String(ref||"").match(/^([A-Za-z]+)/); if(!m) return null; let i=0; for(const ch of m[1].toUpperCase()) i=i*26+(ch.charCodeAt(0)-64); return i-1; }
function parseRef(a1){ const m=String(a1||"").match(/^([A-Za-z]+)(\d+)/); return m?[parseInt(m[2],10)-1, colIndex(m[1])]:null; }
async function parseXLSX(buf){
  if(!window.JSZip) throw new Error("Excel 読み込み用ライブラリを読み込めませんでした（ネット接続を確認）");
  const z=await JSZip.loadAsync(buf), P=new DOMParser(), NS="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const shared=[]; const ss=z.file("xl/sharedStrings.xml");
  if(ss){ const d=P.parseFromString(await ss.async("string"),"application/xml");
    Array.from(d.getElementsByTagNameNS(NS,"si")).forEach(si=>shared.push(Array.from(si.getElementsByTagNameNS(NS,"t")).map(t=>t.textContent).join(""))); }
  let sheet="xl/worksheets/sheet1.xml";
  if(!z.file(sheet)){ const ws=Object.keys(z.files).filter(n=>n.startsWith("xl/worksheets/")&&n.endsWith(".xml")).sort(); if(!ws.length) return {rows:[],merges:[]}; sheet=ws[0]; }
  const d=P.parseFromString(await z.file(sheet).async("string"),"application/xml");
  let rows=[];
  Array.from(d.getElementsByTagNameNS(NS,"row")).forEach(row=>{
    const cells={}; let auto=0, mx=-1;
    Array.from(row.children).filter(c=>c.localName==="c").forEach(c=>{
      let ci=colIndex(c.getAttribute("r")); if(ci==null) ci=auto; auto=ci+1;
      const t=c.getAttribute("t"); const v=Array.from(c.children).find(x=>x.localName==="v"); let val="";
      if(t==="s"&&v){ val=shared[parseInt(v.textContent,10)]||""; }
      else if(t==="inlineStr"){ val=Array.from(c.getElementsByTagNameNS(NS,"t")).map(x=>x.textContent).join(""); }
      else if(v){ val=v.textContent||""; }
      cells[ci]=val; mx=Math.max(mx,ci); });
    const r=[]; for(let i=0;i<=mx;i++) r.push(cells[i]!=null?cells[i]:""); rows.push(r); });
  const w=rows.reduce((m,r)=>Math.max(m,r.length),0); rows=rows.map(r=>r.concat(Array(w-r.length).fill("")));
  while(rows.length&&rows[rows.length-1].every(x=>x==="")) rows.pop();
  const merges=[]; Array.from(d.getElementsByTagNameNS(NS,"mergeCell")).forEach(m=>{ const ref=m.getAttribute("ref")||"";
    if(ref.includes(":")){ const [a,b]=ref.split(":"); const pa=parseRef(a), pb=parseRef(b); if(pa&&pb) merges.push({r1:pa[0],c1:pa[1],r2:pb[0],c2:pb[1]}); } });
  return {rows, merges};
}

// ---- Word (.docx) 生成：app.py の build_docx をそのまま移植 ----
const xesc = s => String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const FONT_RPR='<w:rFonts w:ascii="Yu Gothic" w:eastAsia="Yu Gothic" w:hAnsi="Yu Gothic" w:cs="Yu Gothic"/>';
function imgSize(u8){
  try{
    if(u8[0]===0x89&&u8[1]===0x50){ const dv=new DataView(u8.buffer,u8.byteOffset); return [dv.getUint32(16), dv.getUint32(20)]; }
    if(u8[0]===0xFF&&u8[1]===0xD8){ let i=2; while(i<u8.length-9){ if(u8[i]!==0xFF){ i++; continue; } const mk=u8[i+1];
      if(mk>=0xC0&&mk<=0xC3) return [(u8[i+7]<<8)|u8[i+8], (u8[i+5]<<8)|u8[i+6]]; i+=2+((u8[i+2]<<8)|u8[i+3]); } }
  }catch(e){}
  return [800,600];
}
async function buildDocx(model){
  if(!window.JSZip) throw new Error("Word 作成用ライブラリを読み込めませんでした（ネット接続を確認）");
  const blocks=model.blocks||[], media=[], rels=[], body=[]; let counter=0;
  const run=(text,bold,sz,italic)=>{ sz=sz||21; let rpr=FONT_RPR+(bold?"<w:b/>":"")+(italic?"<w:i/>":"")+`<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
    return `<w:r><w:rPr>${rpr}</w:rPr><w:t xml:space="preserve">${xesc(text)}</w:t></w:r>`; };
  const para=(text,o)=>{ o=o||{}; let ppr=`<w:spacing w:before="${o.before||0}" w:after="${o.after==null?60:o.after}"/>`; if(o.align) ppr+=`<w:jc w:val="${o.align}"/>`;
    return `<w:p><w:pPr>${ppr}</w:pPr>${run(text,o.bold,o.sz)}</w:p>`; };
  const refpara=runs=>`<w:p><w:pPr><w:spacing w:before="0" w:after="60"/><w:ind w:left="480" w:hanging="480"/></w:pPr>${(runs||[]).map(r=>run(r.t||"",r.b,21,r.i)).join("")}</w:p>`;
  const paraMulti=text=>String(text||"").split("\n").map(p=>para(p)).join("");
  function addImage(dataurl){
    if(!dataurl||!dataurl.includes("base64,")) return para("（画像を読み込めませんでした）");
    const [head,b64]=dataurl.split("base64,"); let raw; try{ raw=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)); }catch(e){ return para("（画像を読み込めませんでした）"); }
    const ext=head.includes("image/png")?"png":"jpg"; const [w,h]=imgSize(raw); counter++; const n=counter, rid="rIdImg"+n, fname=`image${n}.${ext}`;
    media.push([fname,raw]); rels.push([rid,"media/"+fname]);
    const cx=Math.min(5400000, Math.floor(w*9525)), cy=w?Math.floor(cx*h/w):Math.floor(h*9525);
    return '<w:p><w:pPr><w:spacing w:before="80" w:after="40"/><w:jc w:val="center"/></w:pPr>'
      +`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>`
      +`<wp:docPr id="${n}" name="image${n}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      +'<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
      +`<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}"/><pic:cNvPicPr/></pic:nvPicPr>`
      +`<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`
      +'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
  }
  function addTable(blk){
    const rows=blk.rows||[], merges=blk.merges||[]; let hr=parseInt(blk.headerRows==null?1:blk.headerRows,10); if(isNaN(hr)) hr=1;
    const ncols=rows.reduce((m,r)=>Math.max(m,r.length),0); if(!ncols) return "";
    const total=9026, colw=Math.max(1,Math.floor(total/ncols)); const grid=Array(ncols).fill(`<w:gridCol w:w="${colw}"/>`).join("");
    const omit=new Set(), info={};
    merges.forEach(m=>{ if(m.c1>=ncols||m.r1>=rows.length) return; const c2=Math.min(m.c2,ncols-1), r2=Math.min(m.r2,rows.length-1), span=c2-m.c1+1;
      info[m.r1+","+m.c1]={span, v:(r2>m.r1?"restart":null)}; for(let c=m.c1+1;c<=c2;c++) omit.add(m.r1+","+c);
      for(let r=m.r1+1;r<=r2;r++){ info[r+","+m.c1]={span,v:"continue"}; for(let c=m.c1+1;c<=c2;c++) omit.add(r+","+c); } });
    const trs=rows.map((row,ri)=>{ let tcs="";
      for(let ci=0;ci<ncols;ci++){ if(omit.has(ri+","+ci)) continue; const meta=info[ri+","+ci], span=meta?meta.span:1;
        let tcpr=`<w:tcW w:w="${colw*span}" w:type="dxa"/>`; if(span>1) tcpr+=`<w:gridSpan w:val="${span}"/>`;
        if(meta&&meta.v==="restart") tcpr+='<w:vMerge w:val="restart"/>'; if(meta&&meta.v==="continue") tcpr+="<w:vMerge/>";
        const isH=ri<hr; if(isH) tcpr+='<w:shd w:val="clear" w:color="auto" w:fill="DCE9F7"/>';
        const val=(meta&&meta.v==="continue")?"":(ci<row.length?row[ci]:"");
        tcs+=`<w:tc><w:tcPr>${tcpr}</w:tcPr><w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${run(val,isH,20)}</w:p></w:tc>`; }
      return `<w:tr>${tcs}</w:tr>`; }).join("");
    const borders="<w:tblBorders>"+["top","left","bottom","right","insideH","insideV"].map(s=>`<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join("")+"</w:tblBorders>";
    return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/>${borders}</w:tblPr><w:tblGrid>${grid}</w:tblGrid>${trs}</w:tbl>`;
  }
  blocks.forEach(blk=>{ const t=blk.type;
    if(t==="title") body.push(para(blk.text||"（無題）",{bold:true,sz:32,align:"center",after:200}));
    else if(t==="heading") body.push(para(blk.text||"",{bold:true,sz:(blk.level||1)===1?28:24,before:240,after:80}));
    else if(t==="para") body.push(paraMulti(blk.text));
    else if(t==="refpara") body.push(refpara(blk.runs));
    else if(t==="table"){ const cap=(blk.label||"")+(blk.caption?"　"+blk.caption:""); body.push(para(cap,{bold:true,sz:20,before:140,after:40})); body.push(addTable(blk)); body.push(para("",{after:60})); }
    else if(t==="image"){ body.push(addImage(blk.img)); const cap=(blk.label||"")+(blk.caption?"　"+blk.caption:""); body.push(para(cap,{bold:true,sz:20,align:"center",after:140})); }
  });
  const sect='<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>';
  const doc='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>'+body.join("")+sect+"</w:body></w:document>";
  const z=new JSZip(); const add=(n,c)=>z.file(n,c,{createFolders:false});
  add("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  add("_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  add("word/document.xml",doc);
  if(rels.length) add("word/_rels/document.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rels.map(([r,t])=>`<Relationship Id="${r}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${t}"/>`).join("")+"</Relationships>");
  media.forEach(([f,raw])=>add("word/media/"+f,raw));
  return z.generateAsync({type:"blob",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",compression:"DEFLATE"});
}

// ---- fetch の差し替え ----
window.fetch = async function(input, init){
  const url = typeof input==="string" ? input : (input&&input.url)||"";
  if(!url.startsWith("/api/")) return realFetch(input, init);
  const u = new URL(url, "http://local");
  try{
    if(u.pathname==="/api/update-check"){
      const res={current:APP_VERSION, latest:null, note:"", download:""};
      try{ const d=await getJSON(UPDATE_URL); res.latest=String(d.version||""); res.note=d.note||""; res.download=d.download||""; }catch(e){ res.error=String(e); }
      return jsonRes(res);
    }
    if(u.pathname==="/api/search"){
      const q=(u.searchParams.get("q")||"").trim(), src=u.searchParams.get("source")||"cinii";
      const count=Math.max(1,Math.min(50,parseInt(u.searchParams.get("count")||"20",10)||20));
      if(!q) return jsonRes({items:[]});
      try{
        const items = src==="crossref" ? await fetchCrossref(q,count) : src==="openalex" ? await fetchOpenalex(q,count) : await fetchCinii(q,count);
        return jsonRes({items});
      }catch(e){
        const hint = src==="cinii" ? "CiNii がブラウザからの検索を受け付けない場合があります。OpenAlex（国際）や CrossRef でお試しください。" : "ネット接続を確認してください。";
        return jsonRes({error:"検索に失敗しました（"+e.message+"）。"+hint+(window.__isArtifact?"（claude.ai 上では外部検索が使えません。HTMLファイル版で開いてください）":"")});
      }
    }
    if(u.pathname==="/api/table"){
      const name=(u.searchParams.get("name")||"").toLowerCase(); const buf=init&&init.body;
      if(!buf||buf.byteLength<=0||buf.byteLength>16*1024*1024) return jsonRes({error:"ファイルサイズが不正です（16MBまで）。"});
      let rows, merges=[];
      if(name.endsWith(".csv")||name.endsWith(".tsv")){
        let text; try{ text=new TextDecoder("utf-8",{fatal:true}).decode(buf); }catch(e){ text=new TextDecoder("shift_jis").decode(buf); }
        rows=parseCSV(text, name.endsWith(".tsv")?"\t":",");
      }else if(name.endsWith(".xlsx")||name.endsWith(".xlsm")){ ({rows,merges}=await parseXLSX(buf)); }
      else return jsonRes({error:"対応形式は .xlsx / .csv です。"});
      rows=rows.slice(0,100).map(r=>r.slice(0,26));
      merges=merges.filter(m=>m.r1<100&&m.c1<26).map(m=>({r1:m.r1,c1:m.c1,r2:Math.min(m.r2,99),c2:Math.min(m.c2,25)}));
      return jsonRes({rows,merges});
    }
    if(u.pathname==="/api/docx"){
      const blob=await buildDocx(JSON.parse(init.body||"{}"));
      return new Response(blob,{status:200,headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}});
    }
  }catch(e){ return jsonRes({error:String(e&&e.message||e)}); }
  return new Response(JSON.stringify({error:"not found"}),{status:404,headers:{"Content-Type":"application/json"}});
};

// ---- 保存（ダウンロード）：claude.ai 上では downloads 機能、ファイル版では通常のダウンロード ----
Object.defineProperty(window,"__isArtifact",{get:()=>!!(window.claude&&window.claude.use)||/claude\.ai|claudeusercontent/.test(location.hostname)});
window.saveFile = async function(name, blob){
  if(window.claude && window.claude.use){
    try{ const dl=await window.claude.use("downloads"); if(dl){ await dl.save({filename:name, data:blob}); return true; } }
    catch(e){ if(e&&e.code==="declined") return false; }
  }
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click();
  setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000); return true;
};
})();
