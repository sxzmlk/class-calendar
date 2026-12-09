import type { CalendarBundle } from '../types/event';
import { formatUpdatedTime } from './dateUtils';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

/**
 * Generate a lightweight, completely self-contained offline HTML calendar file
 * that classmates can open directly from WeChat/QQ files with zero backend or server.
 */
export function buildStandaloneHtml(bundle: CalendarBundle): string {
  const safeTitle = escapeHtml(bundle.meta.title || '班级事务日历');
  const safeSub = escapeHtml(bundle.meta.subtitle || '');
  const updatedText = escapeHtml(formatUpdatedTime(bundle.meta.updatedAt));
  const embeddedData = safeJsonForScript(bundle);

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${safeTitle}</title>
<style>
  :root{--bg:#F7F6F3;--card:#FFFFFF;--subtle:#F2F0EB;--border:#E7E5E0;--ink:#1C1917;--ink2:#57534E;--muted:#78716C;--accent:#2563EB;--danger:#DC2626;--warn:#B45309;--ok:#15803D;}
  *{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent;}
  body{background:var(--bg);color:var(--ink);font-family:"Inter","PingFang SC","Hiragino Sans GB","Microsoft YaHei",-apple-system,sans-serif;line-height:1.5;font-size:14px;}
  .wrap{max-width:980px;margin:0 auto;padding:16px 14px 48px;}
  header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid var(--border);}
  h1{font-size:20px;font-weight:700;letter-spacing:-0.02em;color:var(--ink);}
  .sub{font-size:12.5px;color:var(--ink2);margin-top:3px;}
  .meta-pill{font-size:12px;color:var(--muted);background:var(--subtle);padding:4px 10px;border-radius:999px;white-space:nowrap;font-variant-numeric:tabular-nums;}
  .grid{display:grid;grid-template-columns:1fr;gap:16px;}
  @media(min-width:860px){.grid{grid-template-columns:320px 1fr;align-items:start;}}
  .panel{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;box-shadow:0 1px 2px rgba(28,25,23,.04);}
  .cal-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;}
  .cal-title{font-weight:600;font-size:15px;font-variant-numeric:tabular-nums;}
  .btn{border:1px solid var(--border);background:var(--card);color:var(--ink);border-radius:8px;padding:5px 10px;font-size:12.5px;cursor:pointer;font-weight:500;display:inline-flex;align-items:center;gap:5px;text-decoration:none;}
  .btn:hover{background:var(--subtle);}
  .btn-primary{background:var(--accent);border-color:var(--accent);color:#fff;}
  .btn-primary:hover{background:#1D4ED8;}
  .wk-row,.day-grid{display:grid;grid-template-columns:repeat(7,1fr);text-align:center;gap:3px;}
  .wk{font-size:11.5px;color:var(--muted);padding:4px 0;}
  .day{border:1px solid transparent;background:transparent;border-radius:9px;padding:6px 2px 5px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:13px;font-variant-numeric:tabular-nums;color:var(--ink);}
  .day.out{color:#C2BEB6;}
  .day.today .num{background:var(--danger);color:#fff;border-radius:999px;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-weight:600;}
  .day.sel{border-color:var(--accent);background:#EFF6FF;}
  .dots{display:flex;gap:2px;height:5px;align-items:center;}
  .dot{width:4.5px;height:4.5px;border-radius:999px;}
  .tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;align-items:center;}
  .tab{border:1px solid var(--border);background:var(--card);color:var(--ink2);border-radius:999px;padding:5px 12px;font-size:12.5px;cursor:pointer;font-weight:500;}
  .tab.active{background:var(--ink);color:#fff;border-color:var(--ink);}
  .list{display:flex;flex-direction:column;gap:10px;}
  .item{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:13px 14px;display:flex;gap:11px;align-items:flex-start;}
  .item.done{opacity:.62;}
  .item.done .title{text-decoration:line-through;color:var(--muted);}
  .chk{width:20px;height:20px;border-radius:999px;border:1.5px solid #C7C3BB;background:#fff;cursor:pointer;flex-shrink:0;margin-top:2px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;color:#fff;}
  .chk.checked{background:var(--ok);border-color:var(--ok);}
  .body{flex:1;min-width:0;}
  .top-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:4px;}
  .title{font-size:15px;font-weight:600;color:var(--ink);word-break:break-word;}
  .tag{font-size:11.5px;padding:1.5px 7px;border-radius:6px;font-weight:500;}
  .deadline{font-size:12.5px;color:var(--ink2);font-variant-numeric:tabular-nums;display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:8px;}
  .badge{font-size:11.5px;padding:1.5px 7px;border-radius:999px;font-weight:600;}
  .badge.overdue,.badge.today{background:#FEF2F2;color:var(--danger);}
  .badge.soon{background:#FFFBEB;color:var(--warn);}
  .badge.upcoming{background:#F3F4F6;color:var(--ink2);}
  .actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center;}
  .reqs{margin-top:8px;padding-top:8px;border-top:1px dashed var(--border);font-size:12.5px;color:var(--ink2);}
  .reqs li{margin-left:16px;margin-top:2px;}
  details{margin-top:8px;font-size:12px;color:var(--muted);}
  details pre{white-space:pre-wrap;font-family:inherit;background:var(--subtle);padding:8px 10px;border-radius:8px;margin-top:5px;color:var(--ink2);line-height:1.55;}
  .toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#1C1917;color:#fff;padding:8px 14px;border-radius:999px;font-size:12.5px;opacity:0;pointer-events:none;transition:opacity .18s;}
  .toast.show{opacity:1;}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>${safeTitle}</h1>
      ${safeSub ? `<div class="sub">${safeSub}</div>` : ''}
    </div>
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;">
      <span class="meta-pill">更新于 ${updatedText}</span>
      <button class="btn" id="exportIcsBtn" type="button">导出日历 (.ics)</button>
    </div>
  </header>
  <div class="grid">
    <section class="panel">
      <div class="cal-head">
        <button class="btn" id="prevM" type="button">上月</button>
        <div class="cal-title" id="calTitle"></div>
        <div style="display:flex;gap:4px;">
          <button class="btn" id="todayBtn" type="button">今天</button>
          <button class="btn" id="nextM" type="button">下月</button>
        </div>
      </div>
      <div class="wk-row"><div class="wk">一</div><div class="wk">二</div><div class="wk">三</div><div class="wk">四</div><div class="wk">五</div><div class="wk">六</div><div class="wk">日</div></div>
      <div class="day-grid" id="calGrid"></div>
    </section>
    <section>
      <div class="tabs" id="filterTabs">
        <button class="tab active" data-f="todo" type="button">待办</button>
        <button class="tab" data-f="all" type="button">全部</button>
        <button class="tab" data-f="done" type="button">我已完成</button>
        <span id="dateChip" style="display:none;" class="tab active"></span>
      </div>
      <div class="list" id="eventList"></div>
    </section>
  </div>
</div>
<div class="toast" id="toast"></div>
<script>
(function(){
  const BUNDLE = ${embeddedData};
  const CAT = {
    homework:{label:'作业实验',dot:'#2563EB',bg:'#EFF6FF',fg:'#1D4ED8'},
    exam:{label:'考试答辩',dot:'#DC2626',bg:'#FEF2F2',fg:'#B91C1C'},
    admin:{label:'班级事务',dot:'#D97706',bg:'#FFFBEB',fg:'#B45309'},
    activity:{label:'活动报名',dot:'#0D9488',bg:'#F0FDFA',fg:'#0F766E'},
    other:{label:'其他事项',dot:'#64748B',bg:'#F8FAFC',fg:'#475569'}
  };
  const DONE_KEY = 'class_calendar_done_ids_v1';
  let doneSet = new Set();
  try { doneSet = new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]')); } catch(e){}
  const now = new Date();
  let viewY = now.getFullYear(), viewM = now.getMonth(), selectedDate = null, filter = 'todo';
  const p2 = n => n < 10 ? '0'+n : ''+n;
  const fmtDate = d => d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
  const todayStr = fmtDate(now);
  const esc = s => String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function showToast(msg){ const el=document.getElementById('toast'); el.textContent=msg; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),1800); }
  function copyText(txt, label){ navigator.clipboard ? navigator.clipboard.writeText(txt).then(()=>showToast('已复制'+label)) : showToast(txt); }
  function parseDay(s){ const m=/^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(s||''); return m?new Date(+m[1],+m[2]-1,+m[3]):null; }
  function statusOf(ev){
    const d = parseDay(ev.deadlineDate);
    if(!d) return {label:'待确认时间',cls:'upcoming',key:9e15};
    if(ev.deadlineTime){ const p=ev.deadlineTime.split(':'); d.setHours(+p[0],+p[1],0,0); } else d.setHours(23,59,59,0);
    const diffMs = d - new Date();
    const t0 = new Date(now.getFullYear(),now.getMonth(),now.getDate());
    const d0 = parseDay(ev.deadlineDate);
    const days = Math.round((d0 - t0)/86400000);
    if(diffMs < 0) return {label: days<0?'已逾期 '+Math.abs(days)+' 天':'刚刚截止',cls:'overdue',key:d.getTime()};
    if(days === 0) return {label:'今天截止',cls:'today',key:d.getTime()};
    if(days === 1) return {label:'明天'+(ev.deadlineTime?' '+ev.deadlineTime:'截止'),cls:'soon',key:d.getTime()};
    if(days <= 3) return {label:'还有 '+days+' 天',cls:'soon',key:d.getTime()};
    return {label:'还有 '+days+' 天',cls:'upcoming',key:d.getTime()};
  }
  function renderCal(){
    document.getElementById('calTitle').textContent = viewY+'年'+(viewM+1)+'月';
    const first = new Date(viewY,viewM,1);
    const offset = (first.getDay()+6)%7;
    const dim = new Date(viewY,viewM+1,0).getDate();
    const cells = Math.ceil((offset+dim)/7)*7;
    const byDate = {};
    BUNDLE.events.forEach(ev => { if(ev.deadlineDate){ (byDate[ev.deadlineDate]=byDate[ev.deadlineDate]||[]).push(ev); }});
    let html = '';
    for(let i=0;i<cells;i++){
      const d = new Date(viewY,viewM,1-offset+i);
      const ds = fmtDate(d);
      const cls = ['day'];
      if(d.getMonth()!==viewM) cls.push('out');
      if(ds===todayStr) cls.push('today');
      if(ds===selectedDate) cls.push('sel');
      const dots = (byDate[ds]||[]).slice(0,3).map(e=>'<span class="dot" style="background:'+(CAT[e.category]||CAT.other).dot+'"></span>').join('');
      html += '<button type="button" class="'+cls.join(' ')+'" data-d="'+ds+'"><span class="num">'+d.getDate()+'</span><span class="dots">'+dots+'</span></button>';
    }
    const grid = document.getElementById('calGrid');
    grid.innerHTML = html;
    grid.querySelectorAll('.day').forEach(btn => btn.onclick = () => {
      const ds = btn.getAttribute('data-d');
      selectedDate = selectedDate === ds ? null : ds;
      render();
    });
  }
  function renderList(){
    const chip = document.getElementById('dateChip');
    if(selectedDate){ chip.style.display='inline-flex'; chip.textContent=selectedDate+' ×'; chip.onclick=()=>{selectedDate=null;render();}; }
    else chip.style.display='none';
    const list = BUNDLE.events.slice().sort((a,b)=>statusOf(a).key-statusOf(b).key).filter(ev=>{
      const isDone = doneSet.has(ev.id);
      if(selectedDate && ev.deadlineDate !== selectedDate) return false;
      if(filter==='todo') return !isDone;
      if(filter==='done') return isDone;
      return true;
    });
    const container = document.getElementById('eventList');
    if(!list.length){ container.innerHTML='<div class="panel" style="text-align:center;color:var(--muted);padding:32px;">当前筛选下暂无事务</div>'; return; }
    container.innerHTML = list.map(ev=>{
      const isDone = doneSet.has(ev.id);
      const c = CAT[ev.category]||CAT.other;
      const st = statusOf(ev);
      const reqHtml = (ev.requirements||[]).length ? '<ul class="reqs">'+ev.requirements.map(r=>'<li>'+esc(r)+'</li>').join('')+'</ul>' : '';
      const rawHtml = ev.rawNotice ? '<details><summary style="cursor:pointer;">查看老师原始通知</summary><pre>'+esc(ev.rawNotice)+'</pre></details>' : '';
      return '<article class="item'+(isDone?' done':'')+'">'
        +'<button type="button" class="chk'+(isDone?' checked':'')+'" data-toggle="'+esc(ev.id)+'" aria-label="标记已完成">'+(isDone?'✓':'')+'</button>'
        +'<div class="body">'
        +'<div class="top-row">'
        +'<span class="tag" style="background:'+c.bg+';color:'+c.fg+'">'+c.label+'</span>'
        +(ev.course?'<span class="tag" style="background:var(--subtle);color:var(--ink2)">'+esc(ev.course)+'</span>':'')
        +'<span class="title">'+esc(ev.title)+'</span>'
        +'</div>'
        +'<div class="deadline">'
        +'<span>截止：'+esc(ev.deadlineDate||'待定')+(ev.deadlineTime?' '+esc(ev.deadlineTime):'')+'</span>'
        +(isDone?'<span class="badge" style="background:#F0FDF4;color:#15803D;">我已完成</span>':'<span class="badge '+st.cls+'">'+esc(st.label)+'</span>')
        +'</div>'
        +'<div class="actions">'
        +'<span class="tag" style="background:var(--subtle);color:var(--ink);">'+esc(ev.submission.channel)+'</span>'
        +(ev.submission.url?'<a class="btn btn-primary" href="'+esc(ev.submission.url)+'" target="_blank" rel="noopener noreferrer">打开提交链接 ↗</a>':'')
        +(ev.submission.target?'<button type="button" class="btn" data-copy="'+esc(ev.submission.target)+'" data-label="提交目标">复制：'+esc(ev.submission.target)+'</button>':'')
        +(ev.namingFormat?'<button type="button" class="btn" data-copy="'+esc(ev.namingFormat)+'" data-label="命名格式">复制命名：'+esc(ev.namingFormat)+'</button>':'')
        +'</div>'+reqHtml+rawHtml+'</div></article>';
    }).join('');
    container.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>{
      const id = b.getAttribute('data-toggle');
      if(doneSet.has(id)) doneSet.delete(id); else doneSet.add(id);
      try{ localStorage.setItem(DONE_KEY, JSON.stringify([...doneSet])); }catch(e){}
      renderList();
    });
    container.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>copyText(b.getAttribute('data-copy'), b.getAttribute('data-label')));
  }
  function render(){ renderCal(); renderList(); }
  document.getElementById('prevM').onclick=()=>{ viewM--; if(viewM<0){viewM=11;viewY--;} renderCal(); };
  document.getElementById('nextM').onclick=()=>{ viewM++; if(viewM>11){viewM=0;viewY++;} renderCal(); };
  document.getElementById('todayBtn').onclick=()=>{ viewY=now.getFullYear(); viewM=now.getMonth(); selectedDate=todayStr; render(); };
  document.querySelectorAll('#filterTabs [data-f]').forEach(b=>b.onclick=()=>{
    filter = b.getAttribute('data-f');
    document.querySelectorAll('#filterTabs [data-f]').forEach(x=>x.classList.toggle('active', x===b));
    renderList();
  });
  document.getElementById('exportIcsBtn').onclick=()=>{
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ClassTaskCalendar//Offline//ZH','X-WR-CALNAME:'+BUNDLE.meta.title];
    BUNDLE.events.forEach(ev=>{
      if(!ev.deadlineDate) return;
      const ds=ev.deadlineDate.replace(/-/g,'');
      lines.push('BEGIN:VEVENT','UID:'+ev.id+'@ctc','SUMMARY:'+(ev.course?'['+ev.course+'] ':'')+ev.title);
      if(ev.deadlineTime){ const tm=ev.deadlineTime.replace(':','')+'00'; lines.push('DTSTART:'+ds+'T'+tm,'DTEND:'+ds+'T'+tm); }
      else { lines.push('DTSTART;VALUE=DATE:'+ds,'DTEND;VALUE=DATE:'+ds); }
      lines.push('DESCRIPTION:'+ev.submission.channel+(ev.submission.url?' '+ev.submission.url:''),'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([lines.join('\\r\\n')],{type:'text/calendar;charset=utf-8'}));
    a.download=(BUNDLE.meta.title||'班级事务日历')+'.ics'; a.click();
  };
  render();
})();
</script>
</body>
</html>`;
}
