/* ===== My Crochet: extras.css (tabs fit, photos, Album, pop-ups, glossary, big counter) ===== */
.tab{flex:1 0 auto;padding:8px 10px}
/* Photos and Album */
.photogrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:10px}
.photogrid.small-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.ph{position:relative;padding:0;border:0;border-radius:12px;overflow:hidden;background:var(--card);aspect-ratio:1/1;cursor:pointer}
.ph img{width:100%;height:100%;object-fit:cover;display:block}
.phcap{position:absolute;left:0;right:0;bottom:0;padding:6px 8px;background:linear-gradient(transparent,rgba(0,0,0,.7));color:#fff;font-size:13px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.photoview{position:fixed;inset:0;z-index:30;background:#000;display:flex;flex-direction:column}
.photoview img{flex:1;min-height:0;width:100%;object-fit:contain}
.pvtop{display:flex;align-items:center;gap:8px;padding:10px 12px;color:#fff}
.pvtop .icon{color:#fff}
.pvcap{flex:1;min-width:0}.pvcap a{color:#fff;font-weight:600}
/* Pop-up sheets */
.sheetbg{position:fixed;inset:0;z-index:25;background:rgba(0,0,0,.5);display:flex;align-items:flex-end;justify-content:center}
.sheet{width:100%;max-width:560px;max-height:85vh;overflow:auto;background:var(--bg);color:var(--text);border-radius:18px 18px 0 0;padding:18px 16px calc(16px + env(safe-area-inset-bottom))}
.sheetlist{display:flex;flex-direction:column;gap:6px;margin:12px 0}
.sheetitem{text-align:left;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--text);font-size:15px}
.glrow{display:flex;gap:12px;padding:8px 2px;border-bottom:1px solid var(--line);font-size:15px}
.glrow b{min-width:72px;color:var(--pri)}
/* Glossary words, notes, big counter */
.ab{background:none;border:0;padding:0;font:inherit;color:inherit;text-decoration:underline dotted var(--pri);text-underline-offset:3px;cursor:help}
.snote{font-size:14px;color:var(--muted);font-style:italic;margin:-2px 0 6px;white-space:pre-wrap}
.ctrlinks{display:flex;flex-wrap:wrap;gap:4px 16px}
.bigc{position:fixed;inset:0;z-index:30;background:var(--bg);display:flex;flex-direction:column}
.bigtop{display:flex;align-items:flex-start;gap:8px;padding:12px}
.bigstep{flex:1;font-size:16px;max-height:30vh;overflow:auto}
.bigplus{flex:1;margin:0 12px;border:0;border-radius:24px;background:var(--pri);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}
.bignum{font-size:120px;font-weight:800;line-height:1}
.bigbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 12px calc(12px + env(safe-area-inset-bottom))}
.rs{background:rgba(255,214,0,.3);border-radius:4px;padding:0 3px;font-weight:700}
.sizeplan{padding-left:18px;margin:8px 0}
.sizeplan li{margin:4px 0}
