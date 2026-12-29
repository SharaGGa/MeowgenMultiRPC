// SPDX-License-Identifier: GPL-3.0-or-later
import "./style.css";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";
import type { Activity } from "@vencord/discord-types";
import { ApplicationAssetUtils, FluxDispatcher, React, RunningGameStore, SelfPresenceStore, UserStore } from "@webpack/common";

const fields = ["name","id","details","state","large","largeText","small","smallText","label1","url1","label2","url2"] as const;
type Field = typeof fields[number];
type Profile = Record<Field,string> & { key:string; type:0|2|3|5; timer:boolean; backup?:boolean; native?:boolean; mode?:"manual"|"program"|"presence"; match?:string; };
type Data = { splitCode?:boolean; cards:Profile[]; active:string[]; };
const settings = definePluginSettings({
    panel: { type: OptionType.COMPONENT, component: Panel }
}).withPrivateSettings<{ accounts?: Record<string,Data> }>();

function clean(raw: Partial<Profile>): Profile {
    if (!raw || typeof raw !== "object") throw Error("Неверная карточка");
    const p = { key:crypto.randomUUID(),timer:raw.timer===true,type:Number(raw.type??0) } as Profile;
    if (![0,2,3,5].includes(p.type)) throw Error("Неизвестный тип");
    for (const k of fields) {
        const v = raw[k]??"";
        if (typeof v !== "string" || v.length>limit(k)) throw Error("Проверь поле "+k);
        p[k]=v.trim();
    }
    p.mode=raw.mode==="program"||raw.mode==="presence"?raw.mode:"manual";
    p.match=typeof raw.match==="string"?raw.match.trim().slice(0,128):"";
    p.native=raw.native===true&&p.mode==="presence";
    if(p.native)p.id="";
    p.backup=p.mode==="program"&&raw.backup===true;
    return p;
}
function limit(k:Field) {
    return k.startsWith("url")||k==="large"||k==="small"?512:k.startsWith("label")?32:k==="id"?20:128;
}
function defaults():Data {
    return {active:[],cards:[
        clean({name:"Meowgen",details:"Midnight coding",state:"Next.js · TypeScript",timer:true}),
        clean({name:"Sakura Dusk",details:"Meowgen · Lo-fi",type:2,timer:true}),
        clean({name:"Cherry Grove",details:"Закат у озера",type:3})
    ]};
}
function https(s:string) {
    try { const u=new URL(s); return u.protocol==="https:"&&!u.username&&!u.password; } catch {return false;}
}
function validate(p:Profile) {
    if (p.id&&!/^\d{17,20}$/.test(p.id)) throw Error("Нужен Application ID из 17–20 цифр");
    if (p.mode && p.mode!=="manual"&&!p.match?.trim())throw Error("Выбери программу или введи её название");
    if(p.native)return;
    if (p.name.length<2) throw Error("Введи название");
    for (const k of [p.details,p.state]) if(k.length===1) throw Error("Минимум два символа в строке");
    for(const [text,url] of [[p.label1,p.url1],[p.label2,p.url2]])
        if ((text||url)&&(!text||!https(url))) throw Error("Укажи текст кнопки и HTTPS-ссылку");
    for(const s of [p.large,p.small]) if(s&&!https(s)&&!/^[-a-z0-9_.]{1,128}$/i.test(s)) throw Error("Укажи ключ картинки или HTTPS-ссылку");
}
async function resolveImage(id:string, value:string):Promise<string> {
    if(/^\d{17,20}$/.test(value))return value;
    const cdn=value.match(/^https:\/\/cdn\.discordapp\.com\/app-assets\/(\d+)\/(\d+)\./i);
    if(cdn?.[1]===id)return cdn[2];
    const key=https(value)?value:value.toLowerCase();
    if(id&&!https(key)){
        try {
            const res=await fetch("https://discord.com/api/v10/oauth2/applications/"+id+"/assets",{
                credentials:"omit",signal:AbortSignal.timeout(4500)
            });
            if(res.ok){
                const items=await res.json() as Array<{name:string;id:string}>;
                const hit=items.find(it=>it.name===key);
                if(hit&&/^\d{17,20}$/.test(hit.id))return hit.id;
            }
        }catch{ /* Client lookup below also works offline with cached assets. */ }
    }
    const [asset]=await ApplicationAssetUtils.fetchAssetIds(id||"0",[key]);
    if(!asset)throw Error("Нет изображения");
    return asset;
}
async function build(p:Profile,start:number) {
    const missing:string[]=[];
    const a:Activity={application_id:p.id||"0",name:p.name,type:p.type,flags:1};
    if(p.details)a.details=p.details;
    if(p.state)a.state=p.state;
    if(p.timer)a.timestamps={start};
    const buttons=[[p.label1,p.url1],[p.label2,p.url2]].filter(([text])=>text);
    if(buttons.length){a.buttons=buttons.map(b=>b[0]);a.metadata={button_urls:buttons.map(b=>b[1])};}
    for(const size of ["large","small"] as const){
        if(!p[size])continue;
        if(!p.id&&!https(p[size])){missing.push(size==="large"?"большая":"малая");continue;}
        let asset:string;
        try{asset=await resolveImage(p.id,p[size]);}
        catch{missing.push(size==="large"?"большая":"малая");continue;}
        a.assets??={};
        if(size==="large"){a.assets.large_image=asset;a.assets.large_text=p.largeText||undefined;}
        else{a.assets.small_image=asset;a.assets.small_text=p.smallText||undefined;}
    }
    return {a,missing};
}

let enabled=false, owner="", data:Data={cards:[],active:[]};
const jobs=new Map<string,{start:number;status:string;signature:string}>();
const listeners=new Set<()=>void>();

// Opt-in, account scoped. Only change the type on the incoming editor activity.
// Do not change outbound network messages, application credentials or profile rendering.
let attached=false;
let codeMessage="";
function isCode(name?:string){
    return /^(?:visual studio code|vs ?code)(?: ?-? ?insiders)?$/i.test(name?.trim()||"");
}
type LocalEvent={type:string;socketId?:string|number;activity?:Activity|null};
function separateCode(event:LocalEvent){
    if(!enabled||!data.splitCode||!owner||event?.type!=="LOCAL_ACTIVITY_UPDATE")return;
    try{
        if(String(event.socketId??"").startsWith("MeowgenMultiRPC:")||UserStore.getCurrentUser()?.id!==owner)return;
        const a=event.activity;
        if(!a||Number(a.type)!==0||!isCode(a.name))return;
        event.activity={...a,type:3};
        codeMessage="Получено обновление VS Code. Проверь тип в списке ниже.";
    }catch{codeMessage="Клиент не разрешил изменить тип. Отключи переключатель.";}
}
function hook(){
    if(attached)return;
    try{
        if(typeof FluxDispatcher.addInterceptor!=="function")return;
        FluxDispatcher.addInterceptor(separateCode);
        attached=true;
    }catch{attached=false;}
}
function unhook(){
    const entries=FluxDispatcher._interceptors;
    if(Array.isArray(entries)){
        const i=entries.indexOf(separateCode);
        if(i!==-1){entries.splice(i,1);attached=false;}
    }else if(entries instanceof Set&&entries.delete(separateCode))attached=false;
    codeMessage="";
}
function refresh(){listeners.forEach(fn=>fn());}
function send(key:string,activity:Activity|null){
    FluxDispatcher.dispatch({ type:"LOCAL_ACTIVITY_UPDATE",socketId:"MeowgenMultiRPC:"+key,activity });
}
function clear(key:string){
    if(jobs.delete(key))send(key,null);
}
function reset(){
    for(const key of [...jobs.keys()])clear(key);
}

type Source={kind?:number;name:string;exe:string;appId?:string;details?:string;state?:string;};
function scan(){
    const programs:Source[]=[],presences:Source[]=[],current:Source[]=[];
    const r=RunningGameStore;
    const seen=new Set<string>();
    // Do not copy process paths, command-line arguments or hidden presences.
    for(const read of [()=>r?.getRunningGames?.(),()=>r?.getRunningNonGames?.(),()=>r?.getCandidateGames?.()]){
        try{
            for(const item of read()??[]){
                if(item.hidden)continue;
                const exe=(item.exePath||"").split(/[\\/]/).pop()||"";
                const name=item.name||exe;
                if(!name||seen.has(name+"|"+exe))continue;
                seen.add(name+"|"+exe);
                programs.push({name,exe,appId:item.id});
            }
        }catch{/* Store may not be ready on startup. */}
    }
    let readable=false;
    try{
        const list=SelfPresenceStore?.getActivities?.();
        readable=Array.isArray(list);
        const own=new Set(data.cards.filter(c=>jobs.has(c.key)).map(c=>c.id).filter(Boolean));
        const local=new Set(data.cards.filter(c=>!c.id&&jobs.has(c.key)).map(c=>normal(c.name)));
        for(const a of list??[]){
            if(a.name&&Number(a.type)!==4)current.push({name:a.name,exe:"",appId:a.application_id,kind:Number(a.type)});
            if(!a.name||Number(a.type)===4||a.application_id==="0"||(!a.application_id&&local.has(normal(a.name)))||own.has(a.application_id||""))continue;
            presences.push({kind:Number(a.type),name:a.name,exe:"",appId:a.application_id,details:a.details,state:a.state});
        }
    }catch{/* Optional integration. */}
    return {program:programs,presence:presences,current,readable};
}
const normal=(s?:string)=>(s??"").trim().toLowerCase();
function findSource(p:Profile,sources:ReturnType<typeof scan>){
    if(!p.mode||p.mode==="manual")return null;
    const key=normal(p.match);
    return key?sources[p.mode].find(v=>[v.name,v.exe,v.appId].some(x=>normal(x)===key)):undefined;
}
const typeName=(value?:number)=>["Играет","Стримит","Слушает","Смотрит","Статус","Соревнуется"][value??-1]??"Другое";
function hasOriginal(p:Profile,program:Source,s:ReturnType<typeof scan>){
    return s.current.some(a=>a.appId!=="0"&&
        !(a.appId&&p.id===a.appId)&&
        (normal(a.name)===normal(program.name)||normal(a.name)===normal(p.name)||Boolean(program.appId&&a.appId===program.appId))&&
        (a.kind!==p.type||Boolean(a.appId)||!jobs.has(p.key)));
}
function expand(p:Profile,source:Source|null){
    if(!source)return p;
    const render=(text:string)=>text.replace(/\{(app|details|state)\}/g,(_,k)=>k==="app"?source.name:k==="details"?source.details||"":source.state||"").trim().slice(0,128);
    return {...p,details:render(p.details),state:render(p.state)};
}
let loop:ReturnType<typeof setInterval>|undefined;
function sync(force=""){
    if(!enabled||!owner||owner!==UserStore.getCurrentUser()?.id)return;
    const sources=scan();
    for(const p of data.cards){
        if(!data.active.includes(p.key))continue;
        // Native activities already belong to Discord. Never republish or clear their socket.
        if(p.native){clear(p.key);continue;}
        const found=findSource(p,sources);
        if(found===undefined){clear(p.key);continue;}
        if(p.backup&&found&&(!sources.readable||hasOriginal(p,found,sources))){clear(p.key);continue;}
        const resolved=expand(p,found);
        const signature=JSON.stringify(resolved);
        if(force==="*"||force===p.key||jobs.get(p.key)?.signature!==signature)
            void publish(resolved,signature);
    }
    refresh();
}
function watch(){
    if(loop!==undefined){clearInterval(loop);loop=undefined;}
    if(enabled&&owner&&data.cards.some(p=>data.active.includes(p.key)&&p.mode&&p.mode!=="manual"))
        loop=setInterval(()=>sync(),3000);
}
async function publish(p:Profile,signature:string){
    const job={signature,start:jobs.get(p.key)?.start??Date.now(),status:"Загрузка…"};
    jobs.set(p.key,job);refresh();
    try{
        validate(p);
        const {a,missing}=await build(p,job.start);
        if(jobs.get(p.key)!==job||!enabled||owner!==UserStore.getCurrentUser()?.id)return;
        send(p.key,a);job.status="Передано клиенту"+(missing.length?" · Без картинки ("+missing.join(", ")+"). Проверь ID приложения и ключ или введи ID картинки.":"");
    }catch(e){
        if(jobs.get(p.key)!==job)return;
        send(p.key,null);job.status="Ошибка · "+String(e instanceof Error?e.message:e);
    }
    refresh();
}
function restore(){
    if(!enabled)return;
    const uid=UserStore.getCurrentUser()?.id??"";
    if(owner!==uid||!data.cards.length){
        reset();owner=uid;codeMessage="";
        const saved=settings.store.accounts?.[uid];
        data=saved?JSON.parse(JSON.stringify(saved)):defaults();
    }
    watch();sync("*");
    refresh();
}
function save(next:Data){
    if(!enabled||!owner||owner!==UserStore.getCurrentUser()?.id)throw Error("Включи плагин и открой его настройки заново");
    const ids=new Set<string>();
    for(const p of next.cards)if(next.active.includes(p.key)){
        validate(p);
        if(!p.id)continue;
        if(ids.has(p.id))throw Error("Для каждой активной карточки нужен отдельный Application ID");
        ids.add(p.id);
    }
    next.splitCode??=data.splitCode??false;
    settings.store.accounts={...settings.plain.accounts,[owner]:JSON.parse(JSON.stringify(next))};
    data=next;watch();
    for(const key of [...jobs.keys()])if(!next.active.includes(key))clear(key);
    refresh();
}
function Panel(){
    const [,render]=React.useReducer((i:number)=>i+1,0);
    React.useEffect(()=>{listeners.add(render);return ()=>{listeners.delete(render);};},[]);
    const [draft,setDraft]=React.useState<Profile|null>(null);
    const [msg,note]=React.useState("");
    const [removing,ask]=React.useState(false);
    if(!enabled||!owner||!data.cards.length)return <div className="mg-rpc">Включи MeowgenMultiRPC и снова открой настройки.</div>;
    const p=draft&&data.cards.some(c=>c.key===draft.key)?draft:data.cards[0];
    const active=data.active.includes(p.key);
    const stored=data.cards.find(c=>c.key===p.key)!;

    const mode=p.mode||"manual";
    const sources=scan();
    const source=findSource(p,sources);
    const seen=findSource(stored,sources);
    const status=active&&stored.backup&&seen?(!sources.readable?"Список активностей недоступен":hasOriginal(stored,seen,sources)?"Есть родная активность · резерв выключен":jobs.get(p.key)?.status??"Проверка…"):active&&stored.native?(findSource(stored,sources)?"Источник есть в списке Discord":"Ожидание · "+stored.match):(jobs.get(p.key)?.status??(active?"Ожидание · "+stored.match:"Остановлено"));
    const preview=p.native?{details:source?.details,state:source?.state}:expand(p,source??null);
    const code=sources.current.find(a=>isCode(a.name));
    const zone=sources.current.find(a=>/stalzone|stalcraft/i.test(a.name));
    const zoneApp=sources.program.find(a=>/stalzone|stalcraft/i.test(a.name+" "+a.exe));
    const integrations=sources.presence;
    const apps=sources.program;
    const options=mode==="manual"?[]:sources[mode];
    const suggested=mode==="program"?["Code.exe","javaw.exe","Spotify.exe","Photoshop.exe","obs64.exe"]:["Spotify","Visual Studio Code","YouTube","Minecraft"];
    const choices=Array.from(new Set(options.map(x=>x.exe||x.name))).sort();
    function select(c:Profile){setDraft(c);note("");ask(false);}
    function edit(changes:Partial<Profile>){setDraft({...p,...changes});note("Изменения не сохранены");ask(false);}
    function attempt(fn:()=>void){try{fn();}catch(e){note(e instanceof Error?e.message:String(e));}}
    function apply(mode:"save"|"on"|"all"){
        attempt(()=>{
            const c={...clean(p),key:p.key};
            const cards=data.cards.map(x=>x.key===c.key?c:x);
            const keys=mode==="all"?cards.filter(x=>x.id||x.match||data.active.includes(x.key)||x.key===c.key).map(x=>x.key):mode==="on"?[...new Set([...data.active,c.key])]:data.active;
            if(mode==="all"&&!keys.length)throw Error("Выбери карточку");
            save({cards,active:keys});select(c);
            sync(mode==="all"?"*":c.key);
            note("Сохранено");
        });
    }
    function prepareBackup(item:Source){
        const name=item.name.replace(/\.exe$/i,"")||item.name;
        const playing=!!data.splitCode&&/stalzone|stalcraft/i.test(name+" "+item.exe);
        const choice=clean({name,mode:"program",match:item.exe||item.name,type:playing?0:3,backup:true,timer:true,details:"В игре"});
        const current=data.cards.find(c=>c.backup&&normal(c.match)===normal(choice.match));
        if(current){select(current);note("Резерв уже создан");return;}
        if(data.cards.length>=12)throw Error("Лимит — 12 карточек");
        save({...data,cards:[...data.cards,choice]});select(choice);
        note("Проверь название и тип. Нажми «Запустить»");
    }
    function addSource(value:string){
        if(!value)return;
        attempt(()=>{
            const [kind,index]=value.split(":");
            const native=kind==="rpc";
            const item=(native?integrations:apps)[Number(index)];
            if(!item)throw Error("Обнови список");
            const match=native?item.name:item.exe||item.name;
            const existing=data.cards.find(c=>normal(c.match)===normal(match)&&(native?c.native:c.mode==="program"&&!c.id));
            if(existing){select(existing);note("Уже добавлено");return;}
            if(data.cards.length>=12)throw Error("Лимит — 12 карточек");
            const c=clean({name:item.name,mode:native?"presence":"program",native,match,timer:!native});
            save({...data,cards:[...data.cards,c]});select(c);
            note(native?"Включи наблюдение за интеграцией":"Нажми «Запустить» для включения правила");
        });
    }
    function input(k:Field,title:string){
        return <label>{title}<input value={p[k]} maxLength={limit(k)} onChange={e=>edit({[k]:e.target.value})}/></label>;
    }
    return <div className="mg-rpc">
        <strong>♥ Meowgen · MultiRPC</strong>
        <div className="mg-list">{data.cards.map(c=><button type="button" key={c.key} aria-pressed={c.key===p.key} onClick={()=>select(c)}>
            {data.active.includes(c.key)?"● ":""}{c.name||"Без имени"}</button>)}
            <button type="button" disabled={data.cards.length>=12} onClick={()=>attempt(()=>{const c=clean({name:"Новая активность",timer:true});save({...data,cards:[...data.cards,c]});select(c);})}>＋</button>
        </div>
        <div className="mg-auto">
            <b>Meowgen + VS Code + STALZONE</b>
            <label><input type="checkbox" checked={!!data.splitCode} disabled={!attached} onChange={e=>{
                const on=e.target.checked;
                attempt(()=>{
                    save({...data,splitCode:on});
                    codeMessage=on?"Жду следующего обновления VS Code.":"";
                    note("Изменение сохранено. Перезапусти VS Code.");
                });
            }}/> VS Code — «Смотрит», игра — «Играет»</label>
            <p>{!attached?"Изменение типа недоступно в этой сборке.":data.splitCode?(code?.kind===3?"VS Code виден как «Смотрит».":codeMessage||"Перезапусти VS Code и нажми «Проверить сейчас»."):"Переключатель меняет тип следующей активности VS Code. Для отмены выключи его и перезапусти VS Code."}</p>
            <p>{zone?"Игра в списке · "+zone.name+" · "+typeName(zone.kind):zoneApp?"Игра открыта, но в активностях её нет.":"STALZONE не обнаружена. Проверь зарегистрированные игры и показ активности."}</p>
            {zoneApp&&!zone&&<button type="button" onClick={()=>attempt(()=>prepareBackup(zoneApp))}>Настроить резерв STALZONE</button>}
            <p>Оставь Meowgen в режиме «Соревнуется». Если используешь резерв игры, выбери для него «Играет». Сначала проверь без резерва.</p>
            <b>Диагностика · {sources.readable?sources.current.length:"?"} в списке Discord</b>
            <p>{sources.readable?(sources.current.map(a=>typeName(a.kind)+" · "+a.name).join(" / ")||"Нет текущих активностей"):"Список недоступен"}</p>
            <p>Локальные данные. Видимость у друзей проверяется отдельно.</p>
            <button type="button" onClick={()=>{sync();render();}}>Проверить сейчас</button>
            <label>Резерв по программе · без ID<select aria-label="Резерв по программе" value="" onChange={e=>{
                const i=e.target.value;if(i!==""&&apps[Number(i)])attempt(()=>prepareBackup(apps[Number(i)]));
            }}>
                <option value="">Выбери игру или приложение…</option>
                {apps.map((x,i)=><option key={i} value={i}>{x.name} · {x.exe}</option>)}
            </select></label>
            <p>Если программа открыта, а исходной активности нет в списке, резерв отправит текстовую карточку. Если VS Code использует «Смотрит», выбери для игры «Играет». </p>
        </div>
        <div className="mg-auto">
            <label>＋ Из Discord · без своего ID<select aria-label="Из Discord" value="" onChange={e=>addSource(e.target.value)}>
                <option value="">Добавить источник…</option>
                <optgroup label="Родные активности Discord">{integrations.map((v,i)=><option key={i} value={"rpc:"+i}>{v.name}</option>)}</optgroup>
                <optgroup label="Программы · текстовая карточка">{apps.map((v,i)=><option key={i} value={"app:"+i}>{v.name}{v.exe?" · "+v.exe:""}</option>)}</optgroup>
            </select></label>
            <button type="button" onClick={()=>render()}>Обновить источники</button>
            <p>Сохрани правки перед добавлением. Родные активности публикует сам Discord. Для программы можно создать текстовую карточку.</p>
        </div>
        {!p.native&&<><div className="mg-row">{input("name","Название")}<label>Тип<select value={p.type} onChange={e=>edit({type:Number(e.target.value) as Profile["type"]})}>
            <option value="0">Играет</option><option value="2">Слушает</option><option value="3">Смотрит</option><option value="5">Соревнуется</option></select></label></div>
        {input("id","Application ID · необязательно для текста")}
        {!p.id&&<p>Без ID доступен текстовый режим. Для ключей изображений нужен собственный ID. Кнопки и картинки могут не отображаться.</p>}</>}
        <div className="mg-auto">
            <label>Когда показывать<select value={p.native?"native":mode} onChange={e=>{const v=e.target.value;edit({mode:v==="native"?"presence":v as Profile["mode"],native:v==="native",match:mode==="presence"&&(v==="native"||v==="presence")?p.match:""});}}>
                <option value="native">Родная активность Discord</option>
                <option value="manual">Вручную</option>
                <option value="program">Пока открыта программа</option>
                <option value="presence">Пока есть активность Discord</option>
            </select></label>
            {mode!=="manual"&&<>
                <div className="mg-row"><label>Выбрать источник<select value="" onChange={e=>{if(e.target.value)edit({match:e.target.value,...(p.native?{name:e.target.value}:{})});}}>
                    <option value="">Выбери из списка…</option>
                    <optgroup label="Сейчас в Discord">{choices.map(x=><option key={x} value={x}>{x}</option>)}</optgroup>
                    <optgroup label="Примеры">{suggested.map(x=><option key={x} value={x}>{x}</option>)}</optgroup>
                </select></label>
                <label>{mode==="program"?"Имя или .exe":"Имя или ID источника"}<input maxLength={128} value={p.match??""} onChange={e=>edit({match:e.target.value})}/></label></div>
                <div className="mg-list"><button type="button" onClick={()=>{sync();render();}}>Обновить список</button>
                <small>{source?"Найдено · "+source.name:"Источник сейчас не виден"}</small></div>
                <p>{p.native?"Сохраняет исходную интеграцию без копии. Управлять её публикацией можно в настройках Discord.":mode==="program"?"При запуске программы появится карточка. Для имени используй {app}.":"Можно вставить {app}, {details} и {state}. Эти поля источника станут видны в твоей карточке."}</p>
            </>}
        </div>
        {mode==="program"&&<label><input type="checkbox" checked={!!p.backup} onChange={e=>edit({backup:e.target.checked})}/> Только когда нет исходной активности</label>}
        {!p.native&&<>{input("details","Первая строка")}{input("state","Вторая строка")}
        <label><input type="checkbox" checked={p.timer} onChange={e=>edit({timer:e.target.checked})}/> Время с запуска</label>
        <details><summary>Картинки · ключ, ID или HTTPS</summary>
            <div className="mg-row">{input("large","Большая")}{input("largeText","Подсказка")}</div>
            <div className="mg-row">{input("small","Малая")}{input("smallText","Подсказка")}</div>
        </details>
        <details><summary>Кнопки</summary>
            <div className="mg-row">{input("label1","Кнопка 1")}{input("url1","HTTPS")}</div>
            <div className="mg-row">{input("label2","Кнопка 2")}{input("url2","HTTPS")}</div>
        </details>
        </>}
        <div className="mg-preview"><b>{p.native?source?.name||p.match||"Ожидание":p.name}</b><div>{preview.details}</div><div>{preview.state}</div>{!p.native&&<small>{[p.label1,p.label2].filter(Boolean).join(" · ")}</small>}</div>
        <div className="mg-list">
            <button type="button" onClick={()=>apply("save")}>Сохранить</button>
            <button type="button" className="mg-on" onClick={()=>active?attempt(()=>{save({...data,active:data.active.filter(k=>k!==p.key)});note("Остановлено");}):apply("on")}>{p.native?(active?"Не отслеживать":"Отслеживать"):(active?"Остановить":"Запустить")}</button>
            <button type="button" onClick={()=>apply("all")}>Запустить настроенные</button>
            <button type="button" onClick={()=>attempt(()=>{save({...data,active:[]});note("Все остановлены");})}>Стоп все</button>
        </div>
        <div role="status">{msg} · {status}</div>
        <p>Групповой запуск включает текущую карточку, привязки и карточки с ID. «Стоп все» не отключает интеграции самого Discord. Видимость у друзей определяет Discord. Сохраняй правки до переключения карточки.</p>
        <details><summary>Перенос профилей и удаление</summary>
            <label>Добавить из profiles.json<input type="file" accept=".json" onChange={async e=>{
                const file=e.target.files?.[0];e.target.value="";if(!file)return;
                try{
                    if(file.size>150000)throw Error("Слишком большой файл");
                    const arr=JSON.parse(await file.text());
                    if(!Array.isArray(arr)||!arr.length||arr.length>12)throw Error("Нужен массив из 1–12 карточек");
                    const incoming=arr.map(clean);
                    const old=data.cards.filter(c=>c.id||data.active.includes(c.key)||!defaults().cards.some(d=>(!c.mode||c.mode==="manual")&&fields.every(k=>d[k]===c[k])&&d.type===c.type&&d.timer===c.timer));
                    if(old.length+incoming.length>12)throw Error("Недостаточно места. Лимит — 12");
                    save({...data,cards:[...old,...incoming]});select(incoming[0]);note("Импортировано · "+incoming.length);
                }catch(e){note(String(e));}
            }}/></label>
            <button type="button" disabled={data.cards.length<2} onClick={()=>attempt(()=>{
                if(!removing)return ask(true);
                const cards=data.cards.filter(x=>x.key!==p.key);
                save({cards,active:data.active.filter(k=>k!==p.key)});select(cards[0]);
            })}>{removing?"Подтвердить удаление":"Удалить карточку"}</button>
        </details>
    </div>;
}

export default definePlugin({
    name:"MeowgenMultiRPC",
    description:"Автоматические карточки Rich Presence для программ, игр и музыки.",
    authors:[{name:"Meowgen",id:0n}],
    settings,
    start(){enabled=true;hook();restore();},
    stop(){enabled=false;unhook();watch();reset();owner="";data={cards:[],active:[]};refresh();},
    flux:{
        START_SESSION(){FluxDispatcher.wait(restore);},
        LOGOUT(){FluxDispatcher.wait(()=>{reset();owner="";watch();data={cards:[],active:[]};refresh();});}
    }
});
