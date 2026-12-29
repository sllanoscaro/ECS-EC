/**008 show the exact server-resolved local slots and cuts; an urgent preview never predicts condition timing. */
import {Instant} from '../Instant';
import type { Preview } from '../../lib/api/notifications';
import { timezoneLabel } from '../fields/timezone';

const adjustments:Record<string,string>={ultimo_dia_valido:'se usa el último día del mes',primera_hora_repetida:'la hora se repite por el cambio de hora y se usa la primera',hora_inexistente:'esa hora no existe por el cambio de hora y se usa la siguiente'};

/**The selected rule's next three dates share their source with activation, including the explicit initial empty window. */
export function RulePreview({value}:{value:Preview}) {
 return <section className="notification-preview" aria-label="Vista previa"><h3>Próximas fechas</h3>{!value.next_occurrences.length?<p>Esta regla es urgente. La fecha depende de una detección válida.</p>:<ol>{value.next_occurrences.map(date=><li key={date.resolved_at}><strong><Instant value={date.resolved_at} timezone={date.timezone}/> · {timezoneLabel(date.timezone)}</strong><span>Período: <Instant value={date.window.start} timezone={date.timezone}/> a <Instant value={date.window.end} timezone={date.timezone}/></span>{date.calendar_adjustment!=='ninguno'&&<span>Ajuste: {adjustments[date.calendar_adjustment]??'fecha adaptada al calendario'}</span>}{date.initial_window_empty&&<span>Todavía no hay un período con datos.</span>}</li>)}</ol>}<p>Vista previa válida hasta <Instant value={value.expires_at}/>. Los cambios de configuración o destinatarios requieren otra vista previa.</p>{value.warnings.map(w=><p key={w}>{w}</p>)}</section>;
}
