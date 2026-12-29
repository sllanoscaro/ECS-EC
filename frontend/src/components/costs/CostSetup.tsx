/** Guided costs setup: five ordered steps that save the same documents as the detailed editors, one at a time. */
'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { consumptionApi, type Configuration } from '../../lib/api/consumption';
import { costsApi, financialApi, type CalculationDetail, type CycleDetail, type DemandPeriodDetail, type ProfilePage, type SupplyDetail } from '../../lib/api/costs';
import { Problem } from '../../lib/api/session';
import { Icon } from '../identity/Icon';
import { calculatedReadings, dateInstant, lastClosedMonth, needsDemand, previousReadings, readingMonths, registeredReadings, tariffDraft, emptyTariff, peakDraft } from './setup';
import { SetupSupply } from './SetupSupply';
import { SetupPeak, SetupTariff } from './SetupTariff';
import { SetupReadings } from './SetupReadings';
import { SetupReview } from './SetupReview';

const steps = ['Suministro', 'Cargos', 'Horas punta', 'Lecturas', 'Cálculo'] as const;
type Loaded = { configuration: Configuration | null; profiles: ProfilePage; periods: readonly DemandPeriodDetail[] };

/** Only a missing resource means "not configured yet"; every other failure stays an error. */
function absent<T>(value: T) {
  return (failure: unknown) => { if (failure instanceof Problem && failure.status === 404) return value; throw failure; };
}

/** Load the saved state before choosing a step; opening the guide never saves anything. */
export function CostSetup({ supply, onSupply, onProfile, onPeriods, onCalculated }: { supply: SupplyDetail | null; onSupply: (value: SupplyDetail) => void;
  onProfile: () => void; onPeriods: () => void; onCalculated: (value: CalculationDetail) => void }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const configured = supply !== null;
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(false);
    void Promise.all([consumptionApi.configuration(controller.signal).catch(absent(null)), financialApi.profiles(controller.signal),
      configured ? financialApi.demandPeriods(controller.signal).catch(absent([])) : []])
      .then(([configuration, profiles, periods]) => { if (!controller.signal.aborted) setData({ configuration, profiles, periods }); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
    // Saving the supply inside the guide must not reload it: only an explicit retry does.
  }, [attempt]);
  if (error) return <p className="notice notice--error" role="alert">No se pudo cargar la configuración de costos.<button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p>;
  if (!data) return <p className="panel loading-state admin-loading" role="status">Cargando la configuración…</p>;
  return <Guide data={data} supply={supply} reload={() => setAttempt(value => value + 1)} onSupply={onSupply} onProfile={onProfile} onPeriods={onPeriods} onCalculated={onCalculated} />;
}

/** Keep every draft while moving between steps; a step opens once the ones it depends on are saved. */
function Guide({ data, supply, reload, onSupply, onProfile, onPeriods, onCalculated }: { data: Loaded; supply: SupplyDetail | null; reload: () => void;
  onSupply: (value: SupplyDetail) => void; onProfile: () => void; onPeriods: () => void; onCalculated: (value: CalculationDetail) => void }) {
  const [profiles, setProfiles] = useState(() => ({ latest: data.profiles.latest_version, published: data.profiles.selected_published_version }));
  const [periods, setPeriods] = useState(data.periods);
  const timezone = data.configuration?.timezone ?? 'America/Santiago';
  const meter = data.configuration?.categories.find(item => item.category_id === 'CAT-01' && item.has_meter && item.source_id);
  const { latest, published } = profiles;
  const guided = useMemo(() => latest ? tariffDraft(latest) : emptyTariff(), [latest]);
  const [tariff, setTariff] = useState(() => guided ?? emptyTariff());
  const [peak, setPeak] = useState(() => peakDraft(latest));
  const [cycle, setCycle] = useState(() => lastClosedMonth(new Date(), timezone));
  const [tieMonth, setTieMonth] = useState('');
  const [cycles, setCycles] = useState<{ key: string; items: readonly CycleDetail[] } | null>(null);
  const [cyclesError, setCyclesError] = useState(false);
  const [cyclesAttempt, setCyclesAttempt] = useState(0);
  const [result, setResult] = useState<CalculationDetail | null>(null);

  const start = dateInstant(cycle.start, timezone), end = dateInstant(cycle.end, timezone);
  const months = readingMonths(cycle.start, cycle.end);
  const month = months.length === 1 ? months[0] : months.includes(tieMonth) ? tieMonth : null;
  const key = month && start && end ? `${start}/${end}/${month}` : '';
  useEffect(() => {
    /** Earlier closed calculations also prove a month, so they are read with the cycle being prepared. */
    if (!key || !supply) return;
    const controller = new AbortController();
    setCyclesError(false);
    const from = previousReadings(cycle.start, month!).at(-1)!.start;
    void costsApi.cycles({ from: dateInstant(from, timezone), to: end, limit: '100' }, controller.signal)
      .then(page => { if (!controller.signal.aborted) setCycles({ key, items: page.items }); })
      .catch(() => { if (!controller.signal.aborted) setCyclesError(true); });
    return () => controller.abort();
  }, [key, supply?.id, cyclesAttempt]);
  const known = cycles?.key === key ? cycles.items : null;

  const demand = published !== null && needsDemand(published);
  const registered = registeredReadings(periods.filter(period => period.source_id === supply?.general_source_id), start);
  const calculated = calculatedReadings(known ?? [], supply?.general_source_id ?? '', start);
  const readings = month && start ? previousReadings(cycle.start, month) : [];
  const pending = demand ? readings.filter(row => !registered.has(row.month) && !calculated.has(row.month)) : [];
  const existing = known?.find(item => Date.parse(item.start_at) === Date.parse(start) && Date.parse(item.end_at) === Date.parse(end))?.calculation ?? null;

  const supplyReady = supply !== null && meter?.source_id === supply.general_source_id;
  const readingsReady = Boolean(key) && known !== null && pending.length === 0;
  const done = [supplyReady, latest !== null, published !== null && latest?.publication_state === 'published', published !== null && readingsReady, result !== null || existing !== null];
  // A draft in progress does not close the later steps: calculations keep using the published tariff.
  const reachable = [true, supplyReady, supplyReady && latest !== null, supplyReady && published !== null, supplyReady && published !== null && readingsReady];
  const [step, setStep] = useState(() => !supplyReady ? 0 : !latest ? 1 : latest.publication_state === 'draft' || !published ? 2 : 3);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) heading.current?.focus(); }, [step]);
  function go(value: number) { moved.current = true; setStep(value); }

  return <div className="cost-guide">
    <nav aria-label="Pasos de la configuración de costos"><ol className="cost-steps">{steps.map((label, index) => <li key={label}>
      <button type="button" id={`cost-step-${index + 1}`} aria-current={step === index ? 'step' : undefined} data-done={done[index] || undefined} disabled={!reachable[index] && step !== index} onClick={() => go(index)}>
        <span className="cost-step-mark" aria-hidden="true">{done[index] ? <Icon name="check" size={14} /> : index + 1}</span>
        <span>{label}{done[index] && <span className="sr-only"> · Listo</span>}</span>
      </button></li>)}</ol></nav>
    <section className="panel admin-cost-panel cost-guide-step" aria-labelledby="cost-guide-title">
      <p className="admin-meta">Paso {step + 1} de {steps.length}</p>
      <h2 id="cost-guide-title" ref={heading} tabIndex={-1}>{['Suministro general', 'Cargos de la tarifa BT4.3', 'Horas punta', 'Período de la boleta y lecturas anteriores', 'Revisar y calcular'][step]}</h2>
      {step === 0 && <SetupSupply supply={supply} meter={meter ? { id: meter.source_id!, label: meter.source_label ?? 'Medidor general' } : null} reload={reload}
        onSaved={value => { onSupply(value); go(1); }} next={() => go(1)} />}
      {step === 1 && supply && <SetupTariff supply={supply} timezone={timezone} latest={latest} published={published} guided={guided !== null} draft={tariff} setDraft={setTariff} peak={peak} reload={reload}
        back={() => go(0)} next={() => go(2)} onSaved={value => { setProfiles(old => ({ ...old, latest: value })); onProfile(); go(2); }} />}
      {step === 2 && supply && <SetupPeak supply={supply} timezone={timezone} latest={latest} published={published} guided={guided} draft={peak} setDraft={setPeak} reload={reload}
        back={() => go(1)} next={() => go(3)} onSaved={value => { setProfiles({ latest: value, published: value }); onProfile(); go(3); }} />}
      {step === 3 && supply && <SetupReadings supply={supply} timezone={timezone} cycle={cycle} setCycle={value => { setCycle(value); setResult(null); }} months={months} month={month} setMonth={setTieMonth} demand={demand}
        readings={readings} registered={registered} calculated={calculated} pending={pending} known={known !== null} failed={cyclesError} retry={() => setCyclesAttempt(value => value + 1)}
        calendar={published?.segments.at(-1)?.peak_calendar.version ?? null}
        onSaved={values => { setPeriods(old => [...old.filter(item => !values.some(value => value.month === item.month)), ...values]); onPeriods(); }} back={() => go(2)} next={() => go(4)} />}
      {step === 4 && supply && published && month && <SetupReview supply={supply} meter={meter?.source_label ?? null} profile={published} draftPending={latest?.publication_state === 'draft'} timezone={timezone}
        cycle={{ ...cycle, startAt: start, endAt: end }} month={month} tie={months.length === 2} demand={demand} existing={existing} result={result} go={go}
        onCalculated={value => { setResult(value); setCyclesAttempt(old => old + 1); onCalculated(value); }} />}
    </section>
  </div>;
}
