/**008 explicit history filtering; administrative scope controls appear only with current management permission. */
"use client";
import {useState,type FormEvent} from 'react';
import {deliveryStates} from './DeliveryDetail';
import {InstantField} from '../fields/InstantField';
export type HistorySelection=Record<string,string|undefined>;
export type HistoryChoices={rules:ReadonlyArray<{id:string;name:string}>;recipients:ReadonlyArray<{id:string;name:string}>};
/**Submit a deliberate filter change rather than re-querying private data on every keystroke; dates use building time. */
export function HistoryFilters({admin,timezone,choices,onApply}:{admin:boolean;timezone:string;choices:HistoryChoices;onApply:(filters:HistorySelection)=>void}){
 const [state,setState]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState(''),[rule,setRule]=useState(''),[recipient,setRecipient]=useState(''),[error,setError]=useState('');
 function submit(event:FormEvent){
  event.preventDefault();
  if(start&&end&&Date.parse(start)>=Date.parse(end)){setError('La fecha Desde debe ser anterior a Hasta.');return;}
  setError('');onApply({state:state||undefined,from:start||undefined,to:end||undefined,...(admin?{rule_id:rule||undefined,recipient_id:recipient||undefined}:{})});
 }
 return <form onSubmit={submit} className="notification-history-filters">
  <div className="notification-filter-primary"><label>Estado<select value={state} onChange={e=>setState(e.target.value)}><option value="">Todos los estados</option>{Object.entries(deliveryStates).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><button type="submit">Aplicar filtros</button></div>
  <details><summary>{admin?'Filtrar por período, regla o destinatario':'Filtrar por período'}</summary><div className="notification-fields">
   <InstantField label="Desde" timezone={timezone} value={start} onChange={setStart}/>
   <InstantField label="Hasta" timezone={timezone} value={end} onChange={setEnd}/>
   {admin&&<><label>Regla<select value={rule} onChange={e=>setRule(e.target.value)}><option value="">Todas las reglas</option>{choices.rules.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
   <label>Destinatario<select value={recipient} onChange={e=>setRecipient(e.target.value)}><option value="">Todos los destinatarios</option>{choices.recipients.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label></>}
  </div><p>Las fechas usan la hora del edificio.</p></details>
  {error&&<p role="alert">{error}</p>}
 </form>;
}
