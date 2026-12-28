// SPDX-License-Identifier: GPL-3.0-or-later
import "./style.css";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";
import type { Activity } from "@vencord/discord-types";
import { ApplicationAssetUtils, FluxDispatcher, React, UserStore } from "@webpack/common";

const fields = ["name","id","details","state","large","largeText","small","smallText","label1","url1","label2","url2"] as const;
type Field = typeof fields[number];
type Profile = Record<Field,string> & { key:string; type:0|2|3|5; timer:boolean; };
type Data = { cards:Profile[]; active:string[]; };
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
    if (!/^\d{17,20}$/.test(p.id)) throw Error("Нужен Application ID из 17–20 цифр");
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
    if(!https(key)){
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
    const [asset]=await ApplicationAssetUtils.fetchAssetIds(id,[key]);
    if(!asset)throw Error("Нет изображения");
    return asset;
}
async function build(p:Profile,start:number) {
    const missing:string[]=[];
    const a:Activity={application_id:p.id,name:p.name,type:p.type,flags:1};
    if(p.details)a.details=p.details;
    if(p.state)a.state=p.state;
    if(p.timer)a.timestamps={start};
    const buttons=[[p.label1,p.url1],[p.label2,p.url2]].filter(([text])=>text);
    if(buttons.length){a.buttons=buttons.map(b=>b[0]);a.metadata={button_urls:buttons.map(b=>b[1])};}
    for(const size of ["large","small"] as const){
        if(!p[size])continue;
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
const jobs=new Map<string,{start:number;status:string}>();
const listeners=new Set<()=>void>();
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
async function publish(p:Profile){
    const job={start:jobs.get(p.key)?.start??Date.now(),status:"Загрузка…"};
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
        reset();owner=uid;
        const saved=settings.store.accounts?.[uid];
        data=saved?JSON.parse(JSON.stringify(saved)):defaults();
    }
    if(uid)for(const p of data.cards)if(data.active.includes(p.key))void publish(p);
    refresh();
}
function save(next:Data){
    if(!enabled||!owner||owner!==UserStore.getCurrentUser()?.id)throw Error("Включи плагин и открой его настройки заново");
    const ids=new Set<string>();
    for(const p of next.cards)if(next.active.includes(p.key)){
        validate(p);
        if(ids.has(p.id))throw Error("Для каждой активной карточки нужен отдельный Application ID");
        ids.add(p.id);
    }
    settings.store.accounts={...settings.plain.accounts,[owner]:JSON.parse(JSON.stringify(next))};
    data=next;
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
    function select(c:Profile){setDraft(c);note("");ask(false);}
    function edit(changes:Partial<Profile>){setDraft({...p,...changes});note("Изменения не сохранены");ask(false);}
    function attempt(fn:()=>void){try{fn();}catch(e){note(e instanceof Error?e.message:String(e));}}
    function apply(mode:"save"|"on"|"all"){
        attempt(()=>{
            const c={...clean(p),key:p.key};
            const cards=data.cards.map(x=>x.key===c.key?c:x);
            const keys=mode==="all"?cards.filter(x=>x.id).map(x=>x.key):mode==="on"?[...new Set([...data.active,c.key])]:data.active;
            if(mode==="all"&&!keys.length)throw Error("Сначала введи ID");
            save({cards,active:keys});select(c);
            for(const v of cards)if(keys.includes(v.key)&&(mode==="all"||v.key===c.key))void publish(v);
            note("Сохранено");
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
        <div className="mg-row">{input("name","Название")}<label>Тип<select value={p.type} onChange={e=>edit({type:Number(e.target.value) as Profile["type"]})}>
            <option value="0">Играет</option><option value="2">Слушает</option><option value="3">Смотрит</option><option value="5">Соревнуется</option></select></label></div>
        {input("id","Application ID · отдельный для каждой карточки")}
        {input("details","Первая строка")}{input("state","Вторая строка")}
        <label><input type="checkbox" checked={p.timer} onChange={e=>edit({timer:e.target.checked})}/> Время с запуска</label>
        <details><summary>Картинки · ключ, ID или HTTPS</summary>
            <div className="mg-row">{input("large","Большая")}{input("largeText","Подсказка")}</div>
            <div className="mg-row">{input("small","Малая")}{input("smallText","Подсказка")}</div>
        </details>
        <details><summary>Кнопки</summary>
            <div className="mg-row">{input("label1","Кнопка 1")}{input("url1","HTTPS")}</div>
            <div className="mg-row">{input("label2","Кнопка 2")}{input("url2","HTTPS")}</div>
        </details>
        <div className="mg-preview"><b>{p.name}</b><div>{p.details}</div><div>{p.state}</div><small>{[p.label1,p.label2].filter(Boolean).join(" · ")}</small></div>
        <div className="mg-list">
            <button type="button" onClick={()=>apply("save")}>Сохранить</button>
            <button type="button" className="mg-on" onClick={()=>active?attempt(()=>{save({...data,active:data.active.filter(k=>k!==p.key)});note("Остановлено");}):apply("on")}>{active?"Остановить":"Запустить"}</button>
            <button type="button" onClick={()=>apply("all")}>Запустить все с ID</button>
            <button type="button" onClick={()=>attempt(()=>{save({...data,active:[]});note("Все остановлены");})}>Стоп все</button>
        </div>
        <div role="status">{msg} · {jobs.get(p.key)?.status??"Остановлено"}</div>
        <p>Запущенные карточки восстановятся при входе. Видимость у друзей определяет Discord. Сохраняй правки до переключения карточки.</p>
        <details><summary>Перенос профилей и удаление</summary>
            <label>Добавить из profiles.json<input type="file" accept=".json" onChange={async e=>{
                const file=e.target.files?.[0];e.target.value="";if(!file)return;
                try{
                    if(file.size>150000)throw Error("Слишком большой файл");
                    const arr=JSON.parse(await file.text());
                    if(!Array.isArray(arr)||!arr.length||arr.length>12)throw Error("Нужен массив из 1–12 карточек");
                    const incoming=arr.map(clean);
                    const old=data.cards.filter(c=>c.id||data.active.includes(c.key)||!defaults().cards.some(d=>fields.every(k=>d[k]===c[k])&&d.type===c.type&&d.timer===c.timer));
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
    description:"Несколько карточек Rich Presence, таймеры, изображения и кнопки внутри Discord.",
    authors:[{name:"Meowgen",id:0n}],
    settings,
    start(){enabled=true;restore();},
    stop(){enabled=false;reset();owner="";data={cards:[],active:[]};refresh();},
    flux:{
        START_SESSION(){FluxDispatcher.wait(restore);},
        LOGOUT(){FluxDispatcher.wait(()=>{reset();owner="";data={cards:[],active:[]};refresh();});}
    }
});
