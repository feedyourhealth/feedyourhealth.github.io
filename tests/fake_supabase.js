// Fake supabase-js for sync tests. Server state lives in window.__SERVER (injected per page).
(function(){
  function clone(x){ return x==null?x:JSON.parse(JSON.stringify(x)); }
  function Q(t){ this.t=t; this.op='select'; this.f={}; this.p=null; this.single=false; }
  ['in','order','gte','lte','gt','lt','range','limit','neq','not','is','or','like','ilike','filter','match','contains'].forEach(function(m){
    Q.prototype[m]=function(){ return this; };
  });
  Q.prototype.in=function(k,v){ this.inF={k:k,v:v}; return this; };
  Q.prototype.range=function(a,b){ this.rg=[a,b]; return this; };
  Q.prototype.select=function(){ return this; };
  Q.prototype.eq=function(k,v){ this.f[k]=v; return this; };
  Q.prototype.maybeSingle=function(){ this.single=true; return this; };
  Q.prototype.single=function(){ this.single=true; return this; };
  Q.prototype.update=function(p){ this.op='update'; this.p=p; return this; };
  Q.prototype.insert=function(p){ this.op='insert'; this.p=p; return this; };
  Q.prototype.upsert=function(p){ this.op='upsert'; this.p=p; return this; };
  Q.prototype.delete=function(){ this.op='delete'; return this; };
  Q.prototype.then=function(res,rej){
    var self=this;
    return new Promise(function(r){ setTimeout(function(){ r(self._exec()); }, (window.__SERVER&&((window.__SERVER.slowTables||{})[self.t]||window.__SERVER.latency))||30); }).then(res,rej);
  };
  Q.prototype._exec=function(){
    var S=window.__SERVER, self0=this;
    S.calls=S.calls||[]; S.calls.push(this.t+':'+this.op);
    // S.failTables[name] = πόσες αναγνώσεις θα αποτύχουν ακόμα (-1 = όλες)
    if(this.op==='select' && S.failTables && S.failTables[this.t]){ if(S.failTables[this.t]>0) S.failTables[this.t]--; return {data:null,error:{message:'canceling statement due to statement timeout'}}; }
    if(this.t==='shared_plans'){   // κρατά ό,τι δημοσιεύεται, για το get_shared_plan παρακάτω
      S.shared=S.shared||{};
      if(this.op==='upsert'&&this.p&&this.p.token) S.shared[this.p.token]=clone(this.p);
      if(this.op==='update'&&this.f.token&&S.shared[this.f.token]) Object.assign(S.shared[this.f.token],clone(this.p));
      if(this.op==='delete'&&this.f.token) delete S.shared[this.f.token];
    }
    if(this.t==='food_diary') return fdExec(this,S);
    if(this.t==='food_diary_photo' && this.op==='select'){
      return {data:(S.fdPhotos||[]).filter(function(r){ return fdMatch(self0,r); }).map(clone), error:null};
    }
    // 📣 Πίνακες που γράφει κι ο διαιτολόγος (announcements): insert/update/delete πάνω στο S.tables[name].
    if(S.tables && S.tables[this.t] && S.writable && S.writable.indexOf(this.t)>=0 && this.op!=='select'){
      var tb=S.tables[this.t];
      if(this.op==='insert'){ var ins=Object.assign({id:'id'+(tb.length+1)+'-'+Date.now(), created_at:new Date().toISOString()},clone(this.p)); tb.unshift(ins); return {data:[clone(ins)],error:null}; }
      var hits=tb.filter(function(r){ return fdMatch(self0,r); });
      if(this.op==='update'){ hits.forEach(function(r){ Object.assign(r,clone(self0.p)); }); return {data:hits.map(clone),error:null}; }
      if(this.op==='delete'){ S.tables[this.t]=tb.filter(function(r){ return hits.indexOf(r)<0; }); return {data:null,error:null}; }
    }
    // Πίνακες που διαβάζει μόνο ο διαιτολόγος (client_meal_log, client_supp_log, …): S.tables[name] = [rows].
    if(this.op==='select' && S.tables && S.tables[this.t]){
      var tr=S.tables[this.t].filter(function(r){ return fdMatch(self0,r); }).map(clone);
      if(this.rg) tr=tr.slice(this.rg[0],this.rg[1]+1);
      return {data:tr, error:null};
    }
    if(this.t==='shared_plans' && this.op==='select' && this.f.token){
      var sp=(S.shared||{})[this.f.token];
      return {data:sp?[{snapshot:clone(sp.snapshot)}]:[], error:null};
    }
    if(this.t!=='user_data') return {data:this.single?null:[], error:null};
    var uid=this.f.user_id || (this.p&&this.p.user_id);
    S.rows=S.rows||{};
    var row=S.rows[uid];
    if(this.op==='select'){
      if(S.failLoads>0){ S.failLoads--; return {data:null,error:{message:'canceling statement due to statement timeout'}}; }
      return {data: row?{data:clone(row.data),version:row.version}:null, error:null};
    }
    if(this.op==='update'){
      if(!row || row.version!==this.f.version) return {data:[],error:null};
      row.data=clone(this.p.data); row.version=this.p.version; S.writes=(S.writes||0)+1;
      return {data:[{version:row.version}],error:null};
    }
    if(this.op==='insert'){
      if(row) return {data:null,error:{code:'23505',message:'duplicate key value violates unique constraint'}};
      S.rows[uid]={data:clone(this.p.data),version:this.p.version}; S.writes=(S.writes||0)+1;
      return {data:null,error:null};
    }
    if(this.op==='upsert'){
      S.rows[uid]={data:clone(this.p.data),version:this.p.version}; S.writes=(S.writes||0)+1; S.upserts=(S.upserts||0)+1;
      return {data:null,error:null};
    }
    return {data:null,error:null};
  };
  // 📒 food_diary: table rows in S.diaries[token]; the two anon RPCs mirror sql/2026-10-19_food_diary.sql.
  function fdMatch(q,r){ return Object.keys(q.f).every(function(k){ return r[k]===q.f[k]; }) && (!q.inF || q.inF.v.indexOf(r[q.inF.k])>=0); }
  function fdExec(q,S){
    S.diaries=S.diaries||{};
    var rows=Object.keys(S.diaries).map(function(k){ return S.diaries[k]; });
    if(q.op==='insert'){ var r=Object.assign({id:'d'+Math.random().toString(16).slice(2,10)+'-0000-4000-8000-000000000000',entries:{},comments:{},notes:{},goals:[],goal_msg:'',photo_count:0,last_entry_at:null,sent_at:new Date().toISOString()},clone(q.p)); S.diaries[r.token]=r; return {data:null,error:null}; }
    if(q.op==='update'){ rows.filter(function(r){ return fdMatch(q,r); }).forEach(function(r){ Object.assign(r,clone(q.p)); }); return {data:null,error:null}; }
    var hit=rows.filter(function(r){ return fdMatch(q,r); }).map(clone);
    return {data:q.single?(hit[0]||null):hit, error:null};
  }
  function fdAdd(s,n){ var p=s.split('-'); return new Date(Date.UTC(+p[0],+p[1]-1,+p[2])+n*864e5).toISOString().slice(0,10); }
  function fdRpc(name,args,S){
    var r=(S.diaries||{})[args.p_token], today=S.today||new Date().toISOString().slice(0,10);
    if(!r) return name==='get_food_diary'?null:{ok:false,reason:'not_found'};
    var end=fdAdd(r.start_date,r.weeks*7-1);
    if(name==='get_food_diary') return {status:(r.status==='active'&&today>end)?'ended':r.status,pid:r.id,lang:r.lang,client_name:r.client_name,start_date:r.start_date,weeks:r.weeks,today:today,entries:clone(r.entries),comments:clone(r.comments),goals:clone(r.goals||[]),goal_msg:r.goal_msg||''};
    // 📷 mirrors sql/2026-12-11_food_diary_photos_goals.sql
    S.fdPhotos=S.fdPhotos||[];
    var recount=function(day,slot){
      var n=S.fdPhotos.filter(function(x){ return x.diary_id===r.id&&x.day===day&&x.slot===slot; }).length;
      var e=r.entries[day]||{}; e.ph=e.ph||{}; if(n) e.ph[slot]=n; else delete e.ph[slot];
      if(!Object.keys(e.ph).length) delete e.ph;
      if(Object.keys(e).filter(function(k){ return k!=='at'; }).length) r.entries[day]=e; else delete r.entries[day];
      r.photo_count=S.fdPhotos.filter(function(x){ return x.diary_id===r.id; }).length;
    };
    if(name==='get_food_diary_photos') return S.fdPhotos.filter(function(x){ return x.diary_id===r.id&&x.day===args.p_date; }).map(function(x){ return {id:x.id,slot:x.slot,thumb:x.thumb,at:x.created_at}; });
    if(r.status!=='active') return {ok:false,reason:r.status};
    if(today>end) return {ok:false,reason:'ended'};
    if(args.p_date<r.start_date||args.p_date>end||args.p_date>fdAdd(today,1)) return {ok:false,reason:'bad_date'};
    if(name==='add_food_diary_photo'){
      if(!(S.storage||{})[args.p_path] || args.p_path.indexOf(r.id+'/')!==0 || String(args.p_thumb).indexOf('data:image/')!==0) return {ok:false,reason:'bad_payload'};
      if(S.fdPhotos.filter(function(x){ return x.diary_id===r.id&&x.day===args.p_date&&x.slot===args.p_slot; }).length>=3) return {ok:false,reason:'too_many'};
      var pid='p'+(S.fdPhotos.length+1)+'-'+Date.now();
      S.fdPhotos.push({id:pid,diary_id:r.id,day:args.p_date,slot:args.p_slot,path:args.p_path,thumb:args.p_thumb,created_at:new Date().toISOString()});
      recount(args.p_date,args.p_slot); r.last_entry_at=new Date().toISOString();
      return {ok:true,id:pid};
    }
    if(name==='remove_food_diary_photo'){
      var hitp=S.fdPhotos.filter(function(x){ return x.id===args.p_id&&x.diary_id===r.id; })[0];
      if(hitp){ S.fdPhotos=S.fdPhotos.filter(function(x){ return x!==hitp; }); recount(hitp.day,hitp.slot); }
      return {ok:true};
    }
    var d=args.p_day||{}, m=d.meals||{};
    var oldPh=(r.entries[args.p_date]||{}).ph;
    var nd=clone(d); delete nd.ph; delete nd.at; if(oldPh&&Object.keys(oldPh).length) nd.ph=clone(oldPh);
    var empty=(nd.feel==null)&&!Object.keys(m).some(function(k){ return String(m[k]||'').trim(); })&&!nd.ph&&!(nd.g&&Object.keys(nd.g).length);
    if(empty) delete r.entries[args.p_date]; else { r.entries[args.p_date]=Object.assign(nd,{at:new Date().toISOString()}); r.last_entry_at=new Date().toISOString(); }
    S.diarySaves=(S.diarySaves||0)+1;
    return {ok:true};
  }
  window.supabase={createClient:function(){
    return {
      from:function(t){ return new Q(t); },
      // 📷 Storage: S.storage[path] = {size, type} · download → a tiny PNG blob
      storage:{from:function(bucket){ return {
        upload:function(path,blob,opts){
          var S=window.__SERVER=window.__SERVER||{};
          return new Promise(function(r){ setTimeout(function(){
            if(S.storageFail) return r({data:null,error:{message:'new row violates row-level security policy'}});
            (S.storage=S.storage||{})[path]={size:blob&&blob.size||0,type:(opts&&opts.contentType)||'',bucket:bucket}; r({data:{path:path},error:null});
          },20); });
        },
        download:function(path){
          var S=window.__SERVER||{};
          if(!(S.storage||{})[path] && !(S.fdPhotos||[]).some(function(x){ return x.path===path; })) return Promise.resolve({data:null,error:{message:'Object not found'}});
          var b=atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), u=new Uint8Array(b.length);
          for(var i=0;i<b.length;i++) u[i]=b.charCodeAt(i);
          (S.downloads=S.downloads||[]).push(path);
          return Promise.resolve({data:new Blob([u],{type:'image/png'}),error:null});
        }
      }; }},
      rpc:function(name,args){
        if(['get_food_diary','save_food_diary_day','get_food_diary_photos','add_food_diary_photo','remove_food_diary_photo'].indexOf(name)>=0){
          var S0=window.__SERVER=window.__SERVER||{};
          if(S0.rpcFail){ return Promise.resolve({data:null,error:{message:'network'}}); }
          return new Promise(function(r){ setTimeout(function(){ r({data:fdRpc(name,args,S0),error:null}); },20); });
        }
        var S=window.__SERVER||{};
        // Γενικά RPC για tests: S.rpcCalls = [[name,args]] ό,τι κλήθηκε· S.rpcData[name] = τι επιστρέφει.
        (S.rpcCalls=S.rpcCalls||[]).push([name,clone(args)]);
        if(S.rpcData && (name in S.rpcData)){
          var pd=Promise.resolve({data:clone(S.rpcData[name]),error:null}); pd.single=function(){ return pd; }; return pd;
        }
        var row=(name==='get_shared_plan'&&S.shared&&args)?S.shared[args.p_token]:null;
        // όπως το sql/2026-12-11_shared_plan_expired.sql: ληγμένο → γραμμή χωρίς snapshot· άγνωστο token → PGRST116
        var live=row&&!(row.expires_at&&new Date(row.expires_at)<new Date());
        var p=Promise.resolve(row?{data:{snapshot:live?clone(row.snapshot):null,updated_at:row.updated_at,expires_at:row.expires_at},error:null}
          :(name==='get_shared_plan'&&S.shared&&args)?{data:null,error:{code:'PGRST116',message:'Cannot coerce the result to a single JSON object'}}:{data:null,error:null});
        p.single=function(){ return p; };
        return p;
      },
      auth:{
        onAuthStateChange:function(){ return {data:{subscription:{unsubscribe:function(){}}}}; },
        getSession:function(){ return Promise.resolve({data:{session:{user:{id:window.__UID,email:'test@example.test'}}}}); },
        signOut:function(){ return Promise.resolve({error:null}); }
      }
    };
  }};
})();
