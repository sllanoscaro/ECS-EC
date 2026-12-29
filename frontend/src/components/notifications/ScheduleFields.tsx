/**008 applicable-only calendar fields; changing recurrence constructs a closed variant, retaining the nominal anchor. */
"use client";
import type { Schedule } from '../../lib/api/notifications';
import { InstantField } from '../fields/InstantField';
import { monthName } from '../costs/presentation';

/**The start is entered in the rule's timezone; the local recurrence hour remains a separate control. */
export function ScheduleFields({value,timezone,onChange}:{value:Schedule;timezone:string;onChange:(value:Schedule)=>void}) {
 const local='local_time' in value?value.local_time:'06:00';
 /**Switch variants without leaving forbidden fields from the previous schedule in the request. */
 function kind(next:string) {
  const base={starts_at:value.starts_at};
  const result:Schedule=next==='intervalo'?{...base,kind:'intervalo',interval_value:1,interval_unit:'horas'}:next==='semanal'?{...base,kind:'semanal',local_time:local,weekday:1}:next==='mensual'?{...base,kind:'mensual',local_time:local,day_of_month:1}:next==='anual'?{...base,kind:'anual',local_time:local,day_of_month:1,month:1}:{...base,kind:'diaria',local_time:local};onChange(result);
 }
 return <fieldset><legend>Programación</legend><div className="notification-fields">
 <label>Recurrencia<select value={value.kind} onChange={e=>kind(e.target.value)}><option value="diaria">Diaria</option><option value="semanal">Semanal</option><option value="mensual">Mensual</option><option value="anual">Anual</option><option value="intervalo">Intervalo</option></select></label>
 <InstantField label="Desde cuándo" required timezone={timezone} value={value.starts_at} onChange={starts_at=>onChange({...value,starts_at})}/>
 {value.kind==='intervalo'?<><label>Cada<input required type="number" min="1" step="1" placeholder="Ej. 6" value={value.interval_value||''} onChange={e=>onChange({...value,interval_value:Number(e.target.value)})}/></label><label>Unidad del intervalo<select value={value.interval_unit} onChange={e=>onChange({...value,interval_unit:e.target.value as 'minutos'|'horas'})}><option value="minutos">Minutos</option><option value="horas">Horas</option></select></label></>:<label>Hora local<input required type="time" value={value.local_time} onChange={e=>onChange({...value,local_time:e.target.value})}/></label>}
 {value.kind==='semanal'&&<label>Día de la semana<select value={value.weekday} onChange={e=>onChange({...value,weekday:Number(e.target.value)})}>{['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'].map((day,index)=><option key={day} value={index+1}>{day}</option>)}</select></label>}
 {(value.kind==='mensual'||value.kind==='anual')&&<label>Día del mes<select value={value.day_of_month} onChange={e=>onChange({...value,day_of_month:Number(e.target.value)})}>{Array.from({length:31},(_,index)=><option key={index} value={index+1}>{index+1}</option>)}</select></label>}
 {value.kind==='anual'&&<label>Mes<select value={value.month} onChange={e=>onChange({...value,month:Number(e.target.value)})}>{Array.from({length:12},(_,index)=><option key={index} value={index+1}>{monthName(index+1)}</option>)}</select></label>}
 </div><p>El primer resumen cuenta desde esa fecha. Todas las horas usan la zona horaria de la regla.{(value.kind==='mensual'||value.kind==='anual')&&value.day_of_month>28&&' En los meses más cortos se usa el último día.'}</p></fieldset>;
}
