import re, sys, pathlib
here = pathlib.Path(__file__).parent
src = (here.parent.parent / "app.py").read_text(encoding="utf-8")
html = re.search(r'^HTML = r"""(.*?)^"""', src, re.S | re.M).group(1)
shim = (here / "shim.js").read_text(encoding="utf-8")
feat = (here / "features.js").read_text(encoding="utf-8")

def rep(old, new, count=1):
    global html
    if html.count(old) < 1:
        sys.exit("NOT FOUND: " + old[:80])
    html = html.replace(old, new, count)

rep("<title>心理学 論文執筆アプリ（全体版）</title>", "<title>心理学 論文執筆アプリ</title>")

CSS = """
/* ---- ブラウザ版の追加 ---- */
[hidden]{display:none!important}
.wrap{grid-template-columns:minmax(0,1fr) 380px}
@media(max-width:980px){.wrap{grid-template-columns:minmax(0,1fr)}}
main,aside,.card{min-width:0}
.frame{max-width:100%;white-space:normal}
body{overflow-x:clip}
@media(max-width:600px){.wrap{padding:0 12px}}
.hbtns{display:flex;gap:6px;margin-left:auto;align-items:center;flex-wrap:wrap}
.hbtns button{background:#fff;color:var(--blue-d);border-radius:16px;padding:5px 12px;font-size:12.5px;font-weight:700}
.hbtns button:hover{background:#e8f0f9}
.hbtns button.lite{background:rgba(255,255,255,.18);color:#fff;font-weight:600}
.hbtns button.lite:hover{background:rgba(255,255,255,.32)}
.savestate{font-size:11.5px;color:#dce9f7;margin-left:4px}
.savestate.warn{color:#ffe08a}.savestate.ok{color:#c9f2d6}
.ov{position:fixed;inset:0;background:rgba(16,32,52,.55);z-index:100;display:flex;align-items:flex-start;justify-content:center;padding:6vh 16px;overflow:auto}
.ov[hidden]{display:none}
.menu{background:#fff;border-radius:16px;max-width:620px;width:100%;padding:28px 28px 22px;box-shadow:0 18px 50px rgba(0,0,0,.3);position:relative}
.menu h2{margin:0;font-size:24px;color:var(--blue-d);line-height:1.3}
.menu .lead{color:var(--gray);font-size:13.5px;margin:6px 0 20px}
.mbtn{display:flex;gap:14px;align-items:center;width:100%;text-align:left;background:#fff;color:#1d2733;border:1.5px solid var(--line);border-radius:12px;padding:14px 16px;margin-bottom:10px;min-height:64px}
.mbtn:hover{background:var(--frame);border-color:#b9d2ee}
.mbtn:focus-visible{outline:3px solid rgba(46,109,164,.35)}
.mbtn .ic{font-size:26px;width:34px;text-align:center;flex:none}
.mbtn b{display:block;font-size:15.5px;color:var(--blue-d)}
.mbtn small{display:block;font-size:12.5px;color:var(--gray);margin-top:2px}
.mbtn.primary{background:var(--blue);border-color:var(--blue)}
.mbtn.primary b,.mbtn.primary small{color:#fff}
.mbtn.primary:hover{background:var(--blue-d)}
.mdirty{display:inline-block;font-size:11px;color:var(--warn);font-weight:700;margin-left:6px}
.mhelp{background:var(--bg);border-radius:10px;padding:12px 16px;font-size:13px;margin-top:4px}
.mhelp ol{margin:6px 0 4px;padding-left:20px}
.mhelp li{margin:3px 0}
.mclose{position:absolute;top:10px;right:12px;background:none;color:var(--gray);font-size:20px;padding:4px 10px}
.mclose:hover{background:var(--frame)}
.mfoot{font-size:11.5px;color:var(--gray);margin-top:12px}
.askbox{background:#fff;border-radius:12px;max-width:460px;width:100%;padding:20px 22px;box-shadow:0 18px 50px rgba(0,0,0,.3);margin-top:12vh}
.askbox p{margin:0 0 14px;font-size:14.5px}
.askbtns{display:flex;gap:8px;flex-wrap:wrap}
#toptoast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#1d2733;color:#fff;padding:10px 18px;border-radius:10px;font-size:13.5px;z-index:120;max-width:min(680px,92vw);box-shadow:0 8px 24px rgba(0,0,0,.25)}
body.dropping::after{content:"ここに保存ファイル（.json）を落とすと続きを開きます";position:fixed;inset:12px;border:3px dashed var(--blue);border-radius:16px;background:rgba(238,243,250,.9);display:flex;align-items:center;justify-content:center;font-size:18px;color:var(--blue-d);font-weight:700;z-index:150}
@media(max-width:600px){.menu{padding:22px 16px 16px}.menu h2{font-size:20px}.hbtns{margin-left:0}}
"""
rep("</style>", CSS + "</style>")
rep("</head>", '<script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>\n<script>\n' + shim + "\n</script>\n</head>")

rep('<h1>心理学 論文執筆アプリ（全体版）</h1>', '<h1>心理学 論文執筆アプリ <span style="font-weight:400;font-size:12px;opacity:.85">ブラウザ版</span></h1>')
rep('<div class="nav" id="nav"></div>', '''<div class="hbtns" style="margin-top:8px">
    <button class="lite" id="menuBtn" title="スタートメニューを開く">🏠 メニュー</button>
    <button id="saveFileBtn" title="今の内容をファイルに保存（⌘S / Ctrl+S）">💾 途中保存</button>
    <button class="lite" id="openFileBtn" title="保存ファイルを開いて続きから書く">📂 続きから開く</button>
    <span class="savestate" id="savestate"></span>
  </div>
  <div class="nav" id="nav"></div>''')

MENU = '''
<input type="file" id="stateFile" accept=".json,application/json" style="display:none">
<div class="ov" id="menuov" hidden>
  <div class="menu" role="dialog" aria-labelledby="mTitle">
    <button class="mclose" id="menuClose" title="閉じる">×</button>
    <h2 id="mTitle">心理学 論文執筆アプリ</h2>
    <p class="lead">卒業論文を「表題 → 要約 → 問題と目的 → 方法 → 結果 → 考察」の順に、言い回しのヒントを使いながら書くアプリです。</p>
    <button class="mbtn primary" id="mContinue" hidden><span class="ic">↩︎</span><span><b>前回の続きから書く<span class="mdirty" id="mDirty" hidden>未保存の変更あり</span></b><small id="mContinueSub"></small></span></button>
    <button class="mbtn" id="mOpen"><span class="ic">📂</span><span><b>保存ファイルから続きを開く</b><small>「💾 途中保存」で作った .json ファイルを選ぶ（画面にドラッグしても開けます）。別のパソコンでも続きが書けます。</small></span></button>
    <button class="mbtn" id="mNew"><span class="ic">✏️</span><span><b>新しく書き始める</b><small>白紙の状態から始めます。</small></span></button>
    <button class="mbtn" id="mHelpBtn"><span class="ic">❓</span><span><b>使い方</b><small>はじめての人はここを読んでください。</small></span></button>
    <div class="mhelp" id="mHelp" hidden>
      <ol>
        <li>上のタブでページ（表題・要約・問題と目的…）を切り替えて書きます。<b>言い回しチップ</b>を押すと下書きの文が入るので、〇〇を自分の言葉に置き換えます。</li>
        <li>右側の「文献をさがして取り込む」で論文を検索し、「＋文献に追加」。本文には「＋本文に引用を挿入」で（著者, 年）が入ります。</li>
        <li>表は Excel/CSV、図は画像で取り込みます。本文に「表1」「図1」と書いた位置に、Word 出力で差し込まれます。</li>
        <li><b>💾 途中保存</b>（⌘S / Ctrl+S）で、作業内容を1つのファイルに保存できます。次回は <b>📂 続きから開く</b> でそのファイルを選べば、そこから再開できます。</li>
        <li>書けたら右下の「📄 Wordで保存」で原稿を作ります。</li>
      </ol>
      入力はこのブラウザにも自動で残りますが、ブラウザの履歴を消したり別のパソコンを使ったりすると消えます。<b>終わるときは必ず「途中保存」</b>をしましょう。
    </div>
    <div class="mfoot">保存ファイル（.json）には本文・文献・図表がすべて入ります。先生に送れば、同じ画面で読んでもらえます。</div>
  </div>
</div>
<div class="ov" id="askov" hidden><div class="askbox" role="alertdialog"><p id="askmsg"></p><div class="askbtns" id="askbtns"></div></div></div>
<div id="toptoast" hidden></div>
'''
rep("<footer>", MENU + "<footer>")

# --- ブラウザ・claude.ai で動かない呼び出しを置き換え ---
rep('const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="心理学論文_原稿.docx"; a.click(); URL.revokeObjectURL(a.href);\n    toast(',
    'if(!(await saveFile("心理学論文_原稿.docx", blob))){ toast("保存を取りやめました。"); return; }\n    toast(')
rep('const blob=new Blob([text],{type:"text/plain;charset=utf-8"});\n  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; a.click(); URL.revokeObjectURL(a.href);',
    'saveFile(name, new Blob([text],{type:"text/plain;charset=utf-8"}));')
rep('catch(e){ prompt("コピーしてください:",text); }', 'catch(e){ toast("コピーできませんでした。Markdown/テキストで保存してください。"); }')
html = html.replace('alert("挿入先の欄を一度クリックしてから押してください。")', 'toast("挿入先の欄を一度クリックしてから押してください。")')
rep('window.open("https://scholar.google.com/scholar?q="+encodeURIComponent(q), "_blank", "noopener");',
    'const _a=document.createElement("a"); _a.href="https://scholar.google.com/scholar?q="+encodeURIComponent(q); _a.target="_blank"; _a.rel="noopener"; document.body.appendChild(_a); _a.click(); _a.remove();')
rep("</script>\n</body>", "</script>\n<script>\n" + feat + "\n</script>\n</body>")

out = here.parent.parent / "app" / "index.html"
out.write_text(html, encoding="utf-8")
print("wrote", out, len(html))
