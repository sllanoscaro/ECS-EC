/**005 calendar selection and race-safe private state, integrated with006 cleanup and background polling. */
'use client';
import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {createReport,reportStatus,type Report,type Selection} from '../../lib/api/reports';
import {Problem,subscribePrivateCleanup} from '../../lib/api/session';
import {ReportPreview} from './ReportPreview';
import {ReportStatus} from './ReportStatus';
import {consumptionApi} from '../../lib/api/consumption';
import {timezoneLabel} from '../fields/timezone';
import {availableDates} from '../consumption/periods';

/** Select a full calendar period and preserve inputs during errors, generation and session revalidation. */
export function ReportForm() {
 const edited=useRef(false);
 const [scale,setScale]=useState<Selection['scale']>('mensual');
 const [date,setDate]=useState('');const [year,setYear]=useState('');const [month,setMonth]=useState('');
 const [calendar,setCalendar]=useState<{timezone:string; firstYear:number; latestYear:number}|null>(null);
 const [report,setReport]=useState<Report|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const [refresh,setRefresh]=useState(0);const generation=useRef(0);const key=useRef<{body:string;value:string}|null>(null);
 useEffect(()=>{
  /** The first reading and the building calendar define the selectable years. */
  const controller=new AbortController();
  const unsubscribe=subscribePrivateCleanup(()=>{
   controller.abort();generation.current++;setReport(null);setCalendar(null);setError('');setBusy(false);key.current=null;
  });
  void consumptionApi.catalog(controller.signal).then(value=>{
   if(controller.signal.aborted)return;
   if(typeof value.timezone!=='string'||!value.timezone||typeof value.cutoff_at!=='string')throw new TypeError('Building calendar requires a timezone and cutoff timestamp.');
   const year=Number(new Intl.DateTimeFormat('en',{timeZone:value.timezone,year:'numeric'}).format(new Date(value.cutoff_at)));
   setCalendar({timezone:value.timezone,firstYear:Math.min(Number(availableDates(value).first.slice(0,4)),year),latestYear:Math.min(year,9998)});
  }).catch(failure=>{
   if(!controller.signal.aborted)setError(failure instanceof Problem?failure.message:'No se pudo cargar el calendario del edificio. Recargue la página.');
  });
  return ()=>{unsubscribe();controller.abort();};
 },[]);
 useEffect(()=>{
  /** A static query parameter selects a private server result without embedding it in the exported page. */
  const id=new URLSearchParams(window.location.search).get('reporte');
  if(!id||!/^[-a-f0-9]{36}$/i.test(id))return;
  const epoch=generation.current;const controller=new AbortController();
  void reportStatus(id,controller.signal).then(value=>{if(epoch===generation.current){setReport(value);if(!edited.current){setScale(value.scale);const parts=new Intl.DateTimeFormat('en-CA',{timeZone:value.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value.window.start));const part=(type:string)=>parts.find(p=>p.type===type)?.value??'';setYear(part('year'));setMonth(String(Number(part('month'))));setDate(`${part('year')}-${part('month')}-${part('day')}`);}}}).catch(failure=>{if(!controller.signal.aborted&&epoch===generation.current)setError(failure instanceof Problem?failure.message:'No se pudo consultar el documento.');});
  return ()=>controller.abort();
 },[]);
 useEffect(()=>{
  /** Only pending work polls; cleanup and request ordering prevent obsolete results from reappearing. */
  if(!report||!['pendiente','generando'].includes(report.state))return;
  const controller=new AbortController();const epoch=generation.current;
  const timer=setTimeout(()=>{void reportStatus(report.id,controller.signal).then(value=>{if(epoch===generation.current){setReport(value);setRefresh(n=>n+1);}}).catch(failure=>{if(!controller.signal.aborted&&epoch===generation.current)setError(failure instanceof Problem?failure.message:'No se pudo actualizar el estado. Use Actualizar estado.');});},1000);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[report,refresh]);
 async function submit(event:FormEvent<HTMLFormElement>) {
  /** Retain a key across uncertain HTTP failures; an explicit new generation after admission gets a new identity. */
  event.preventDefault();if(busy)return;
  const selection:Selection=scale==='diario'?{scale,date}:scale==='mensual'?{scale,year:Number(year),month:Number(month)}:{scale,year:Number(year)};
  const body=JSON.stringify(selection);if(!key.current||key.current.body!==body)key.current={body,value:crypto.randomUUID()};
  const epoch=++generation.current;setBusy(true);setError('');setReport(null);
  try {const value=await createReport(selection,key.current.value);if(epoch!==generation.current)return;key.current=null;setReport(value);const url=new URL(window.location.href);url.searchParams.set('reporte',value.id);window.history.replaceState(null,'',url);}
  catch(failure){if(epoch===generation.current)setError(failure instanceof Problem?(failure.code==='future_period'?'El período todavía no comienza. Seleccione otro día, mes o año.':failure.message):'No se pudo confirmar la solicitud. Reintente para recuperar la misma petición.');}
  finally{if(epoch===generation.current)setBusy(false);}
 }
 const pending=report&&['pendiente','generando'].includes(report.state);
 const latestYear=calendar?.latestYear??0;
 /** A restored report keeps its own year selectable even when it precedes the current history. */
 const firstYear=Math.min(calendar?.firstYear??1,Number(year)||9999);
 const yearOptions=useMemo(()=>Array.from({length:Math.max(0,latestYear-firstYear+1)},(_,index)=>{
  const option=latestYear-index;
  return <option key={option} value={option}>{option}</option>;
 }),[firstYear,latestYear]);
 return <>
  <p className="account-description">Elija un día, mes o año. El PDF reúne consumo, cobertura y costos en una página A4, con el corte de datos indicado.</p>
  <div className="report-workspace">
   <div>
    <section className="panel" aria-labelledby="report-period-title">
     <h2 id="report-period-title">Período del reporte</h2>
     {calendar&&<p className="report-help">Zona horaria del edificio: {timezoneLabel(calendar.timezone)}</p>}
     <form className="report-form" onSubmit={submit}>
      <label>Tipo de reporte<select value={scale} onChange={e=>{edited.current=true;setScale(e.target.value as Selection['scale']);}}><option value="diario">Diario</option><option value="mensual">Mensual</option><option value="anual">Anual</option></select></label>
      {scale==='diario'?<label>Fecha<input required type="date" value={date} onChange={e=>{edited.current=true;setDate(e.target.value);}}/></label>:<label>Año<select required disabled={!calendar} value={year} onChange={e=>{edited.current=true;setYear(e.target.value);}}><option value="">Seleccione un año</option>{yearOptions}</select></label>}
      {scale==='mensual'&&<label>Mes<select required value={month} onChange={e=>{edited.current=true;setMonth(e.target.value);}}><option value="">Seleccione un mes</option>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{new Intl.DateTimeFormat('es-CL',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2024,i,1)))}</option>)}</select></label>}
      <button type="submit" className="primary-button" disabled={busy||!!pending||(!calendar&&scale!=='diario')}>{busy?'Confirmando solicitud…':'Generar PDF'}</button>
     </form>
     {error&&<p role="alert" className="notice notice--error">{error}</p>}
    </section>
    {report&&<ReportStatus key={report.id} report={report} onRefresh={()=>setRefresh(n=>n+1)}/>}
   </div>
   <ReportPreview report={report} preparing={busy||!!pending}/>
  </div>
 </>;
}
