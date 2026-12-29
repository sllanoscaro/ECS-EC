/**008 accessible configuration editor with explicit persisted/draft states and no free-address/HTML input. */
"use client";
import {useRef,useState,type FormEvent} from 'react';
import {notificationsApi,type Catalog,type Rule,type RuleInput,type Preview,type Recipient} from '../../lib/api/notifications';
import type {CategoryStatus} from '../../lib/api/consumption-types';
import {Problem} from '../../lib/api/session';
import {ScheduleFields} from './ScheduleFields';
import {ConditionFields} from './ConditionFields';
import {RulePreview} from './RulePreview';
import {RuleActions} from './RuleActions';
import {FormStatus} from './FormStatus';
import {TimezoneSelect} from '../fields/TimezoneSelect';

const labels:Record<string,string>={recepcion:'Recepción de datos',calidad:'Calidad de datos',cambios_administrativos:'Cambios administrativos'};
/**Preserve invalid/server-rejected inputs until the user changes or explicitly reloads them. */
export function RuleEditor({current,catalog,recipients,categories,timezone,onSaved,onReload}:{current?:Rule;catalog:Catalog;recipients:ReadonlyArray<Recipient>;categories:ReadonlyArray<CategoryStatus>;timezone:string;onSaved:(value:Rule)=>void;onReload:()=>void}) {
 const [draft,setDraft]=useState<RuleInput>(()=>current?.config??{name:'',timezone,recipient_ids:[],mode:'periodica',content_types:['recepcion'],schedule:{kind:'diaria',starts_at:new Date().toISOString(),local_time:'06:00'}});
 const [preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
 const [fields,setFields]=useState<Record<string,string>>({});
 const key=useRef<{body:string;value:string}|null>(null);
 const dirty=!current||JSON.stringify(draft)!==JSON.stringify(current.config);
 /**Any edit invalidates preview locally; the server independently checks configuration and account revisions. */
 function change(value:RuleInput){setDraft(value);setPreview(null);setError('');setSuccess('');}
 /**Validate before submission, preserving Decimal text and explicit mandatory recipients. */
 function valid(){const next:Record<string,string>={};if(!draft.name.trim())next.name='Ingrese un nombre.';if(!draft.recipient_ids.length)next.recipients='Seleccione al menos una cuenta registrada.';if(draft.mode==='periodica'&&!draft.content_types.length)next.contents='Seleccione al menos un contenido.';if(draft.mode==='urgente'&&draft.condition.kind==='consumo'&&!/^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(draft.condition.threshold_kwh))next.threshold='Escriba el umbral en kWh, con punto decimal y sin separar los miles. Por ejemplo, 1250.5.';setFields(next);return Object.keys(next).length===0;}
 /**Create a disabled rule/revision; activation is a separate explicit operation. */
 async function save(event:FormEvent){event.preventDefault();if(!valid())return;setBusy(true);setError('');setSuccess('');const body=JSON.stringify(draft);if(key.current?.body!==body)key.current={body,value:crypto.randomUUID()};try{const value=await notificationsApi.save(draft,key.current!.value,current);onSaved(value);setPreview(null);setSuccess(current?'Revisión guardada y pausada.':'Regla guardada y desactivada.');}catch(failure){setError(failure instanceof Problem&&[409,412,428].includes(failure.status)?'La versión cambió. Recargue la regla vigente; sus entradas se conservan hasta entonces.':failure instanceof Problem?failure.message:'No se pudo confirmar el guardado. Reintente sin modificar los campos.');}finally{setBusy(false);}}
 /**Preview the draft without generating delivery work or silently saving it. */
 async function showPreview(){if(!valid())return;setBusy(true);setError('');try{setPreview(await notificationsApi.preview(draft));}catch(failure){setError(failure instanceof Problem?failure.message:'No se pudieron calcular las próximas fechas.');}finally{setBusy(false);}}
 /**Changing modality removes the other modality's fields rather than submitting a mixed body. */
 function mode(value:string){const base={name:draft.name,timezone:draft.timezone,recipient_ids:draft.recipient_ids};change(value==='periodica'?{...base,mode:'periodica',content_types:['recepcion'],schedule:{kind:'diaria',starts_at:new Date().toISOString(),local_time:'06:00'}}:{...base,mode:'urgente',condition:{kind:'consumo',category_id:'CAT-01',unit:'kWh',window:{kind:'hora'},comparison:'gt',threshold_kwh:'100'}});}
 const containsAudit=draft.mode==='periodica'&&draft.content_types.includes('cambios_administrativos');
 return <section className="notification-editor" aria-label={current?'Editar regla':'Nueva regla'}><header><h2>{current?current.config.name:'Nueva regla'}</h2><p>{current?'Guardar una revisión pausa la regla y cancela lo pendiente.':'Las reglas se guardan desactivadas; la activación es explícita.'}</p></header>
 <form onSubmit={e=>void save(e)}><div className="notification-fields"><label>Nombre de la regla<input required maxLength={120} placeholder="Ej. Resumen diario de consumo" value={draft.name} aria-invalid={!!fields.name} onChange={e=>change({...draft,name:e.target.value})}/>{fields.name&&<span>{fields.name}</span>}</label><TimezoneSelect label="Zona horaria" value={draft.timezone} onChange={value=>change({...draft,timezone:value})}/><label>Modalidad<select value={draft.mode} onChange={e=>mode(e.target.value)}><option value="periodica">Periódica</option><option value="urgente">Urgente</option></select></label></div>
 {draft.mode==='periodica'?<><fieldset><legend>Contenido del resumen</legend>{catalog.periodic_content_types.map(content=><label className="notification-choice" key={content}><input type="checkbox" checked={draft.content_types.includes(content)} onChange={e=>change({...draft,content_types:e.target.checked?[...draft.content_types,content]:draft.content_types.filter(c=>c!==content)})}/>{labels[content]}</label>)}{fields.contents&&<p role="alert">{fields.contents}</p>}</fieldset><ScheduleFields value={draft.schedule} timezone={draft.timezone} onChange={value=>change({...draft,schedule:value})}/></>:<ConditionFields value={draft.condition} onChange={value=>change({...draft,condition:value})} categories={categories}/>}
 {fields.threshold&&<p role="alert">{fields.threshold}</p>}<fieldset aria-invalid={!!fields.recipients}><legend>Destinatarios registrados</legend>{containsAudit&&<p>El contenido administrativo requiere Administrador técnico en todas las cuentas destinatarias.</p>}{recipients.length?recipients.map(recipient=>{const eligible=recipient.eligible&&(!containsAudit||recipient.role==='administrador_tecnico');return <label className="notification-choice" key={recipient.id}><input type="checkbox" disabled={!eligible&&!draft.recipient_ids.includes(recipient.id)} checked={draft.recipient_ids.includes(recipient.id)} onChange={e=>change({...draft,recipient_ids:e.target.checked?[...draft.recipient_ids,recipient.id]:draft.recipient_ids.filter(id=>id!==recipient.id)})}/><span>{recipient.current_email} · {recipient.role==='operador'?'Operador':'Administrador técnico'}{!eligible?' · sin permiso para este contenido':''}</span></label>;}):<p>No hay cuentas activas disponibles.</p>}{fields.recipients&&<p role="alert">{fields.recipients}</p>}</fieldset>
 <div className="notification-actions"><button className="notification-primary" disabled={busy} type="submit">{current?'Guardar revisión':'Guardar regla'}</button><button disabled={busy} type="button" onClick={()=>void showPreview()}>Previsualizar fechas</button>{current&&<button disabled={busy} type="button" onClick={onReload}>Recargar versión vigente</button>}</div><FormStatus busy={busy} error={error} success={success}/></form>
 {preview&&<RulePreview value={preview}/>} {current&&<RuleActions current={current} preview={preview} dirty={dirty} onSaved={onSaved}/>}</section>;
}
