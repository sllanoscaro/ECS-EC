/** Shared form controls translate everyday choices into the exact values the server expects. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { LinesField } from '../../src/components/fields/Choices';
import { InstantField } from '../../src/components/fields/InstantField';
import { SelectOrOther } from '../../src/components/fields/SelectOrOther';
import { timezoneLabel, timezoneOptions } from '../../src/components/fields/timezone';

afterEach(cleanup);
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Hold the value the way a real form does and report each change. */
function Instant({ initial = '', report }: { initial?: string; report: (value: string) => void }) {
  const [value, setValue] = useState(initial);
  return <InstantField label="Desde" timezone="America/Santiago" value={value} onChange={next => { setValue(next); report(next); }} />;
}

it('converts a local date and shows a received one in local time', () => {
  const report = vi.fn();
  render(<Instant initial="2026-01-01T03:00:00Z" report={report} />);
  expect((screen.getByLabelText('Desde') as HTMLInputElement).value).toBe('2026-01-01T00:00');
  change('Desde', '2026-07-01T08:30');
  expect(report).toHaveBeenLastCalledWith('2026-07-01T08:30:00-04:00');
});

it('asks which hour applies when the clock change repeats it', () => {
  const report = vi.fn();
  render(<Instant report={report} />);
  change('Desde', '2026-04-04T23:30');
  expect(report).toHaveBeenLastCalledWith('');
  change('Desde: esta hora ocurre dos veces', '2026-04-04T23:30:00-04:00');
  expect(report).toHaveBeenLastCalledWith('2026-04-04T23:30:00-04:00');
  expect((screen.getByLabelText('Desde') as HTMLInputElement).value).toBe('2026-04-04T23:30');
});

it('rejects an hour skipped by the clock change and clears the warning afterwards', () => {
  const report = vi.fn();
  render(<Instant report={report} />);
  const input = screen.getByLabelText('Desde') as HTMLInputElement;
  change('Desde', '2026-09-06T00:30');
  expect(report).toHaveBeenLastCalledWith('');
  expect(input.validationMessage).toContain('no existe');
  change('Desde', '2026-09-06T01:30');
  expect(input.validationMessage).toBe('');
});

it('keeps a list closed until another value is requested', () => {
  function Company() {
    const [value, setValue] = useState('');
    return <><SelectOrOther label="Empresa" value={value} onChange={setValue} options={[{ value: 'Enel', label: 'Enel' }]} otherLabel="Nombre" placeholder="Ej. Cooperativa" /><output>{value}</output></>;
  }
  render(<Company />);
  expect(screen.queryByLabelText('Nombre')).toBeNull();
  change('Empresa', '__other');
  change('Nombre', 'Enel');
  expect(screen.getByLabelText('Nombre')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe('Enel');
  change('Empresa', 'Enel');
  expect(screen.queryByLabelText('Nombre')).toBeNull();
});

it('lets a new line start before it has content', () => {
  const report = vi.fn();
  function Lines() {
    const [value, setValue] = useState<string[]>([]);
    return <LinesField label="Documentos" placeholder="Ej. Boleta" value={value} onChange={next => { setValue(next); report(next); }} />;
  }
  render(<Lines />);
  change('Documentos', 'Boleta 1\n');
  expect((screen.getByLabelText('Documentos') as HTMLTextAreaElement).value).toBe('Boleta 1\n');
  change('Documentos', 'Boleta 1\nBoleta 2');
  expect(report).toHaveBeenLastCalledWith(['Boleta 1', 'Boleta 2']);
});

it('names timezones by place and lists the Chilean ones first', () => {
  expect(timezoneLabel('America/Santiago')).toBe('Chile continental');
  expect(timezoneLabel('America/Argentina/Buenos_Aires')).toBe('Buenos Aires (América)');
  expect(timezoneOptions().chile[0]).toBe('America/Santiago');
});
