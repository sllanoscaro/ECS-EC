/** Capture the existing UI with browser-only synthetic API responses; never contact a business backend.
 * Run against Next dev: node scripts/review-views.mjs [output-directory].
 * UI_REVIEW_THEME=dark reviews the dark scheme; UI_REVIEW_CHANNEL=msedge uses an installed browser.
 * Writes PNGs and JSON diagnostics. Exits nonzero for browser errors or unhandled fixture requests.
 * This is a visual review aid, not evidence of backend integration or authorization enforcement.
 */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const baseURL = process.env.UI_REVIEW_URL ?? 'http://127.0.0.1:3000';
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname)) throw new Error('Use a local preview server.');
const theme = process.env.UI_REVIEW_THEME === 'dark' ? 'dark' : 'light';
const palette = theme === 'dark'
  ? { ink: 'rgb(236, 239, 237)', muted: 'rgb(155, 163, 160)' } : { ink: 'rgb(22, 25, 24)', muted: 'rgb(92, 99, 97)' };
const output = resolve(process.argv[2] ?? 'test-results/ui-review');
await mkdir(output, { recursive: true });
const now = '2026-01-02T12:00:00Z';
const source = '10000000-0000-0000-0000-000000000001';
const period = { start: '2026-01-01T00:00:00-03:00', end: '2026-01-01T04:00:00-03:00', timezone: 'America/Santiago' };
const names = ['Energía eléctrica total', 'HVAC y agua caliente sanitaria', 'Iluminación exterior', 'Iluminación interior', 'Circuitos de enchufes', 'Sistema sanitario', 'Ascensores'];
const categories = names.map((name, i) => ({ id: `CAT-0${i + 1}`, name, scope: 'Edificio sintético de revisión', has_meter: i < 5, source_mode: i < 5 ? 'measured' : 'unavailable', base_categories: [], category_revision: 1 }));
const catalog = { building_id: source, timezone: period.timezone, cutoff_at: now, default_period: period, categories };
const configuration = { id: source, building_id: source, revision: 1, effective_from: period.start, recorded_at: now, timezone: period.timezone, categories: categories.map(c => ({ category_id: c.id, has_meter: c.has_meter, category_revision: 1, source_id: c.has_meter ? source.slice(0, -1) + c.id.at(-1) : null, source_label: c.has_meter ? `Medidor de prueba ${c.id}` : null })) };
const supply = { id: source, revision: 1, general_board_ref: 'Tablero de revisión sintético', category_id: 'CAT-01', general_source_id: source, distributor: null, location: 'Edificio de prueba', connection_conditions: null, document_refs: ['Documento sintético, sin validez tarifaria'], measurement_point_differences: [] };
const calculation = { id: 'synthetic-calculation', cycle_id: 'synthetic-cycle', revision: 1, temporal_state: 'cerrado', sufficiency: 'parcial', execution_state: 'completado', currency: 'CLP', available_subtotal: '100000', complete_total: null, reason_codes: ['billing_month_unresolved'], monthly_maxima: [], engine_version: 'synthetic-preview', input_hash: 'synthetic-preview', retain_until: '2027-01-02T12:00:00Z', components: [{ code: 'energy', kind: 'energia', basis_value: '1000', unit: 'kWh', rule_id: 'exact_intervals', unit_price: '100', tax_basis: 'neto', presented_amount: '100000', state: 'available', limitation_codes: [], applied_prices: [] }], snapshot: { cutoff_at: now, request: period, supply, supply_revision: 1, profile_revision: null, billing_month_ref: null, general_reason: null } };
const bill = { id: 'synthetic-bill', bill_revision_id: 'synthetic-bill-revision', revision: 1, supply_id: source, external_identifier: 'BOLETA-SINTETICA', issued_at: now, start: period.start, end: period.end, timezone: period.timezone, declared_start: null, declared_end: null, boundary_criterion: 'Período sintético de revisión', boundary_limited: false, document_reference: 'Documento de prueba', currency: 'CLP', energy_read: '1000', demand_read: null, demand_billed: null, declared_tax: null, total_payable: '100000', lines: [{ code: 'energy', description: 'Energía de prueba', quantity: '1000', unit: 'kWh', amount: '100000', tax_basis: 'neto', tax_amount: null, cycle_relation: 'current_cycle', document_reference: 'Documento de prueba' }] };
const comparison = { id: 'synthetic-comparison', revision: 1, calculation_id: calculation.id, bill_revision_id: bill.bill_revision_id, currency: 'CLP', comparable_calculated: '100000', comparable_billed: '100000', total_payable: '100000', delta_amount: '0', delta_percent: '0', pairs: [{ code: 'energy', tax_basis: 'neto', unit: 'kWh', calculated_amount: '100000', billed_amount: '100000', delta_amount: '0' }], excluded_lines: [], limitation_codes: [] };
const cycle = { id: calculation.cycle_id, start_at: period.start, end_at: period.end, timezone: period.timezone, calculation, comparison, comparison_status: 'available', historical_comparisons: [], delta_amount: '0', delta_percent: '0' };
const distribution = { calculation_id: calculation.id, cutoff_at: now, state: 'available', reason_code: null, energy_amount: '100000', other_amount: null, unassigned_amount: '8000', unassigned_percent: '8',
  categories: categories.slice(1).map((c, i) => ({ id: c.id, name: c.name, state: c.has_meter ? 'available' : 'no_meter', energy_kwh: c.has_meter ? '100' : null, percent: [40, 12, 16, 24][i]?.toString() ?? null, estimated_amount: [40000, 12000, 16000, 24000][i]?.toString() ?? null })) };
const windowOf = { start: '2026-01-01T03:00:00Z', end: '2026-01-02T03:00:00Z' };
const rule = { id: source, status: 'activa', revision: 2, current_version_id: source, version_number: 2, effective_content_types: ['recepcion', 'calidad'], next_due_at: '2026-01-03T09:00:00Z', created_at: now, updated_at: now,
  config: { name: 'Resumen diario de recepción', timezone: period.timezone, recipient_ids: [source], mode: 'periodica', content_types: ['recepcion', 'calidad'], schedule: { kind: 'diaria', starts_at: now, local_time: '06:00' } } };
const delivery = { id: source, rule_id: source, rule_name: rule.config.name, rule_version: 2, state: 'fallida', created_at: now, transport_kind: 'local_prueba', parent_delivery_id: null, recovery_delivery_id: null };
const deliveryDetail = { delivery, cancellation_reason: null, attempts: [{ id: source, number: 1, effective_email: 'admin-ui@example.test', authorized_at: now, started_at: now, finished_at: now, outcome: 'no_aceptada_definitiva', functional_reason_code: 'servicio_rechazo_entrega', transport_kind: 'local_prueba' }],
  content: { building_name: 'Edificio sintético', type: 'resumen_periodico', priority: 'normal', rule_id: source, rule_version: 2, headline: 'Resumen diario de recepción', timezone: period.timezone, window: windowOf, recovered_periods: [], cutoff_at: now, is_late: false, data_status: 'disponible', evidence: [], protected_paths: ['/consumption/'],
    summary_items: [{ kind: 'recepcion', count: 96, coverage: 'completa', source_refs: [], covered_periods: [windowOf], known_gaps: [], limitation_code: null }, { kind: 'calidad', count: null, coverage: 'desconocida', source_refs: [], covered_periods: [], known_gaps: [], limitation_code: 'fuente_no_consultable' }] } };
const pageOf = items => ({ items, next_cursor: null, cutoff_at: now });
const account = { id: source, email: 'admin-ui@example.test', role: 'administrador_tecnico', status: 'active', must_change_password: false, revision: 1, created_at: now, updated_at: now };
const readPermissions = ['consumption.read', 'costs.read', 'reports.generate'];
const permissions = [...readPermissions, 'consumption.configuration.manage', 'costs.configuration.read', 'costs.configuration.manage', 'costs.calculations.create', 'costs.bills.manage', 'costs.comparisons.create', 'identity.accounts.read', 'administration.history.read', 'notifications.deliveries.read', 'notifications.rules.manage'];

/** Return deterministic intervals, including a real measured zero; no fixture pretends to be installation data. */
function detail(url, scenario) {
  const category = categories.find(c => url.pathname.includes(c.id)) ?? categories[0];
  const rows = ['25', '0', '32', '18'].map((energy, i) => ({ record_id: `synthetic-${i}`, revision: 1, start: `2026-01-01T0${i}:00:00-03:00`, end: `2026-01-01T0${i + 1}:00:00-03:00`, energy_kwh: energy, first_incorporated_at: now, configuration_revision: 1, category_revision: 1, origin: { kind: 'measured', source_id: source, original_value: energy, original_unit: 'kWh' } }));
  if (scenario === 'days') rows.forEach((row, i) => {
    row.start = new Date(Date.parse('2026-01-01T23:30:00-03:00') + i * 900000).toISOString();
    row.end = new Date(Date.parse(row.start) + 900000).toISOString();
  });
  if (scenario === 'large') rows.forEach((row, i) => { row.energy_kwh = ['1234567.89', '0', '9432001.57', '1800000.12'][i]; });
  const state = !category.has_meter ? 'no_meter' : scenario === 'empty' ? 'no_data' : scenario === 'incomplete' ? 'incomplete' : 'available';
  const result = { request_ref: 'synthetic-preview', building_id: source, category, period, cutoff_at: now, state, source_mode: category.source_mode, configuration_segments: [{ ...period, configuration_revision: 1, category_revision: 1, source_mode: category.source_mode, base_categories: [], source_id: category.has_meter ? source : null, basis_sources: [] }], rows: ['no_meter', 'no_data'].includes(state) ? [] : rows, diagnostics: [], warnings: scenario === 'incomplete' ? [{ code: 'observed_gaps', count: 1, message: 'Falta un intervalo en esta muestra sintética.' }] : [] };
  if (scenario === 'incomplete') result.rows = rows.filter((_, i) => i !== 2);
  if (url.pathname.endsWith('/aggregates')) {
    const granularity = url.searchParams.get('granularity');
    return { ...result, granularity, blocks: granularity === 'hour' ? result.rows.map((r, i) => ({ ...r, timezone: period.timezone, aggregate_id: `synthetic-block-${i}`, duration_us: '3600000000', covered_duration_us: '3600000000', coverage_percent: '100', coverage_state: 'complete', temporal_state: 'finished', contribution_count: 1, source_mode: 'measured', provenance_segments: [], created_at: now, last_new_data_at: now, retain_until: '2027-01-02T12:00:00Z', warnings: [] })) : [] };
  }
  return result;
}

/** Fulfill every API request in the browser; unknown endpoints fail visibly instead of reaching real infrastructure. */
async function fixtures(context, role, scenario, unknown) {
  await context.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    const reply = (json, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
    if (route.request().method() !== 'GET') return reply({ code: 'preview_read_only', detail: 'Esta revisión visual no guarda cambios.' }, 503);
    if (path === '/auth/session') {
      if (role === 'anonymous') return reply({ code: 'session_required', detail: 'Debe iniciar sesión.' }, 401);
      return reply({ account: { ...account, role: role === 'operator' ? 'operador' : account.role }, session_state: scenario === 'renewal' ? 'password_change_required' : 'normal', must_change_password: scenario === 'renewal', absolute_expires_at: '2099-01-01T00:00:00Z', idle_expires_at: '2099-01-01T00:00:00Z', csrf_token: 'synthetic-preview', permissions: role === 'operator' ? readPermissions : permissions });
    }
    if (scenario === 'error') return reply({ code: 'preview_unavailable', detail: 'Fallo sintético de revisión visual.' }, 503);
    if (path === '/consumption/dashboard') {
      const start = '2026-11-02T00:00:00-03:00';
      const series = Array.from({length: 58}, (_, i) => ({ start: new Date(Date.parse(start) + i * 900000).toISOString(), end: new Date(Date.parse(start) + (i + 1) * 900000).toISOString(), energy_kwh: scenario === 'empty' ? null : String(i < 24 ? 2 : 10 + i % 4), coverage_percent: scenario === 'empty' ? '0' : '100' }));
      const energy = series.reduce((sum, r) => sum + Number(r.energy_kwh ?? 0), 0);
      return reply({timezone: period.timezone, cutoff_at: '2026-11-02T14:32:08-03:00', period: {start, end: '2026-11-03T00:00:00-03:00', timezone: period.timezone}, chart_excluded_count: 0, series, categories: categories.map((c, i) => ({...c, series: series.map(point => ({...point, energy_kwh: !c.has_meter || point.energy_kwh === null ? null : String(Number(point.energy_kwh) * (i === 0 ? 1 : 1 / (i + 1)))})), chart_excluded_count: 0, state: scenario === 'empty' ? 'no_data' : c.has_meter ? 'available' : 'no_meter', energy_kwh: scenario === 'empty' || !c.has_meter ? null : String(i === 0 ? energy : [0, 160, 45, 84, 132][i]), coverage_percent:'99.75', covered_duration_us:'52200000000', elapsed_duration_us:'52328000000', last_reading_at:'2026-11-02T14:30:00-03:00'}))});
    }
    if (path === '/consumption/catalog') return reply(scenario === 'days' ? {...catalog, default_period: {...period, end: '2026-01-03T00:00:00-03:00'}} : catalog);
    if (path === '/consumption/configuration') return reply(configuration);
    if (/\/consumption\/categories\//.test(path)) return reply(detail(url, scenario));
    if (path === '/consumption/configuration/sources') return reply([{ source_id: source, source_label: 'Medidor de prueba CAT-01' }]);
    if (path === '/notifications/catalog') return reply({ periodic_content_types: ['recepcion', 'calidad', 'cambios_administrativos'], urgent_event_types: ['recepcion_rechazada', 'calculo_fallido', 'pdf_fallido'], categories: categories.map(c => c.id), required_permissions: [] });
    if (path === '/notifications/recipients') return reply(pageOf([{ id: source, display_name: 'Administración', current_email: account.email, role: account.role, eligible: true, reason_code: null }]));
    if (path === '/notifications/rules') return reply(pageOf(scenario === 'empty' ? [] : [rule]));
    if (path.startsWith('/notifications/rules/')) return reply(rule);
    if (path === '/notifications/deliveries') return reply(pageOf(scenario === 'empty' ? [] : [delivery]));
    if (path.startsWith('/notifications/deliveries/')) return reply(deliveryDetail);
    if (path.endsWith('/distribution')) return reply(distribution);
    if (path === '/costs/demand-periods') return reply([]);
    if (path === '/costs/supply') return reply(supply);
    if (path === '/costs/readiness') return reply({physical_general:false,supply_configured:false,profile_published:false});
    if (path === '/costs/profiles') return reply({ ...pageOf([]), latest_version_id: null, selected_published_version_id: null, latest_version: null, selected_published_version: null });
    if (['/costs/cycles', '/costs/history'].includes(path)) return reply(pageOf(scenario === 'empty' ? [] : [cycle]));
    if (path.startsWith('/costs/calculations/')) return reply(calculation);
    if (path === '/costs/bills') return reply(pageOf(scenario === 'empty' ? [] : [bill]));
    if (path.startsWith('/costs/comparisons/')) return reply(comparison);
    if (path === '/identity/accounts') return reply(pageOf(scenario === 'empty' ? [] : [account, { ...account, id: source.slice(0, -1) + '2', email: 'operador-ui@example.test', role: 'operador' }]));
    if (path === '/identity/administration-history') return reply(pageOf(scenario === 'empty' ? [] : [{ id: source, occurred_at: now, actor: { kind: 'account', account_id: source, process_code: null }, action: 'identity.account.created', target: { module: 'identity', entity_type: 'account', id: source, revision: 1 }, result: 'allowed', reason_code: 'created', operation_ref: 'synthetic-preview' }]));
    unknown.push(path);
    return reply({ code: 'unhandled_preview', detail: `Sin fixture: ${path}` }, 501);
  });
}

const routes = ['/', '/ingreso/', '/cuenta/', '/consumption/', '/costos/', '/administracion/consumo/', '/administracion/costos/', '/administracion/usuarios/', '/administracion/historial/', '/reportes/', '/notificaciones/', '/notificaciones/reglas/'];
const results = [];
const browser = await chromium.launch({ headless: true, channel: process.env.UI_REVIEW_CHANNEL });
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    for (const path of routes) {
      const role = path === '/ingreso/' ? 'anonymous' : 'admin';
      await capture(path, viewport, role, 'populated');
    }
  }
  for (const [path, role, scenario] of [
    ['/consumption/', 'admin', 'days'], ['/consumption/', 'admin', 'large'], ['/consumption/', 'admin', 'hour'], ['/consumption/', 'admin', 'empty'], ['/consumption/', 'admin', 'incomplete'], ['/consumption/', 'admin', 'no-meter'], ['/consumption/', 'admin', 'error'],
    ['/costos/', 'admin', 'empty'], ['/costos/', 'admin', 'error'], ['/administracion/consumo/', 'admin', 'error'], ['/administracion/usuarios/', 'admin', 'empty'], ['/administracion/historial/', 'admin', 'empty'],
    ['/cuenta/', 'admin', 'renewal'], ['/administracion/costos/', 'admin', 'segment'], ['/administracion/costos/', 'admin', 'bill-edit'], ['/administracion/usuarios/', 'admin', 'edit'], ['/administracion/usuarios/', 'admin', 'reset'],
    ['/costos/', 'admin', 'evidence'], ['/notificaciones/', 'admin', 'delivery'], ['/notificaciones/reglas/', 'admin', 'rule'], ['/consumption/', 'operator', 'populated'], ['/administracion/usuarios/', 'operator', 'denied'], ['/cuenta/', 'anonymous', 'anonymous'],
  ]) await capture(path, { width: 1440, height: 1000 }, role, scenario);
} finally {
  await browser.close();
  await writeFile(resolve(output, 'results.json'), JSON.stringify({ baseURL, data: 'browser-only synthetic fixtures; no backend integration tested', results }, null, 2));
}

/** List visible texts under 4.5:1 against their nearest opaque background, except the approved active link. */
function measureContrast() {
  const parse = value => value.match(/[\d.]+/g).map(Number);
  const luminance = rgb => rgb.slice(0, 3).map(c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
  const found = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg, [aria-current="page"], .sr-only, .skip-link, option') || !el.checkVisibility({ visibilityProperty: true }) || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    let parent = el, background;
    while (parent && ((background = parse(getComputedStyle(parent).backgroundColor)).length === 4 && background[3] === 0)) parent = parent.parentElement;
    if (!parent) background = parse(getComputedStyle(document.documentElement).backgroundColor);
    const [a, b] = [luminance(parse(getComputedStyle(el).color)), luminance(background)].sort((x, y) => y - x);
    const ratio = (a + .05) / (b + .05);
    if (ratio < 4.5) found.add(`${el.textContent.trim().slice(0, 30)} ${ratio.toFixed(2)}`);
  }
  return [...found];
}

/** Render a route, apply only local disclosure/filter interactions, capture the full page and measure overflow. */
async function capture(path, viewport, role, scenario) {
  const slug = `${path === '/' ? 'inicio' : path.replaceAll('/', '-').replace(/^-|-$/g, '')}-${viewport.width}-${role}-${scenario}`;
  if (process.env.UI_REVIEW_FILTER && !new RegExp(process.env.UI_REVIEW_FILTER).test(slug)) return;
  const errors = [], unknown = [], sockets = [], consoleErrors = [];
  const context = await browser.newContext({ viewport, colorScheme: theme, reducedMotion: 'reduce' });
  await fixtures(context, role, scenario, unknown);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('websocket', socket => sockets.push(new URL(socket.url()).pathname));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  try {
    const response = await page.goto(`${baseURL}${path}`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1 }).waitFor();
    if (['/', '/consumption/'].includes(path) && role === 'admin' && scenario === 'populated') {
      await page.emulateMedia({reducedMotion:'no-preference'});
      const sidebar = page.locator('.app-frame aside');
      /** Flush the changed style, then await only the sidebar's own finite CSS transitions. */
      async function finishSidebar() {
        await sidebar.evaluate(async el => {
          getComputedStyle(el).transform;
          await Promise.all(el.getAnimations().map(animation => animation.finished.catch(() => {})));
        });
      }
      /** Record the transition event so a busy browser cannot miss a completed short animation. */
      async function recordSidebarMotion(property) {
        await sidebar.evaluate((el, property) => {
          el.dataset.motionSeen = '';
          el.addEventListener('transitionrun', event => { if (event.target === el && event.propertyName === property) el.dataset.motionSeen = 'yes'; });
        }, property);
      }
      if (viewport.width >= 901) {
        await recordSidebarMotion('clip-path');
        await page.getByRole('button', {name:'Plegar panel lateral'}).click();
        await page.waitForFunction(() => document.querySelector('.app-frame aside').dataset.motionSeen === 'yes');
        await finishSidebar();
        const visibleWidth = await sidebar.evaluate(el => el.getBoundingClientRect().width - parseFloat(getComputedStyle(el).clipPath.split(' ')[1] ?? '0'));
        if (Math.abs(visibleWidth - 84) > 1) throw new Error('Collapsed rail width mismatch.');
        await page.locator('nav [aria-current="page"]').click();
        await finishSidebar();
        const alignment = await page.locator('.app-frame').evaluate(el => {
          const aside=el.querySelector('aside');
          return Math.abs(parseFloat(getComputedStyle(el).paddingLeft) - (aside.getBoundingClientRect().width-parseFloat(getComputedStyle(aside).clipPath.split(' ')[1] ?? '0')));
        });
        if (alignment > 1) throw new Error('Content and sidebar no longer align.');
      } else {
        await page.getByRole('button', {name:'Abrir menú'}).click();
        await finishSidebar();
        await page.locator('nav [aria-current="page"]').waitFor({state:'visible'});
        await page.screenshot({path:resolve(output, `${slug}-menu-open.png`),fullPage:true});
        await recordSidebarMotion('transform');
        await page.keyboard.press('Escape');
        if (!await sidebar.evaluate(el => el.inert)) throw new Error('Closing menu must be inert.');
        await page.waitForFunction(() => document.querySelector('.app-frame aside').dataset.motionSeen === 'yes');
        await finishSidebar();
        if (await sidebar.evaluate(el => getComputedStyle(el).visibility) !== 'hidden') throw new Error('Mobile menu remains visible after closing.');
        await page.getByRole('button', {name:'Abrir menú'}).waitFor();
        if (!await page.getByRole('button',{name:'Abrir menú'}).evaluate(el => el === document.activeElement)) throw new Error('Menu focus was not restored.');
        // Reverse an in-flight transition; the newest toggle must always win.
        await page.getByRole('button',{name:'Abrir menú'}).click();
        await page.locator('.mobile-header button').click();
        await finishSidebar();
        if (!await sidebar.evaluate(el => el.inert)) throw new Error('Interrupted toggle left the menu active.');
      }
      await page.emulateMedia({reducedMotion:'reduce'});
      if (await sidebar.evaluate(el => getComputedStyle(el).transitionDuration) !== '0s') throw new Error('Reduced motion still moves the panel.');
      const activeStyle = await page.locator('nav [aria-current="page"]').evaluate(el => ({background:getComputedStyle(el).backgroundColor, color:getComputedStyle(el).color}));
      if (activeStyle.background !== 'rgb(79, 154, 23)' || activeStyle.color !== 'rgb(255, 255, 255)') throw new Error('El enlace activo no conserva los colores aprobados.');
    }
    if (path === '/' && scenario === 'populated') {
      const totalPaths = await page.locator('[data-series="smooth"]').evaluateAll(paths => paths.map(p => p.getAttribute('d')));
      const category = page.getByRole('button', { name: /Iluminación exterior/ });
      await category.focus();
      await page.keyboard.press('Enter');
      if (await category.getAttribute('aria-pressed') !== 'true') throw new Error('Category selection missing.');
      if (await page.locator('[data-series="smooth"]').first().getAttribute('stroke') !== 'var(--cat-03)') throw new Error('Incorrect category color.');
      const reset = page.getByRole('button', { name: 'Ver consumo total' });
      if (await page.locator('.dashboard-series').evaluate(el => getComputedStyle(el).animationName) !== 'dashboard-series-fade') throw new Error('Reduced motion alternative missing.');
      const amount = category.locator('.category-energy');
      const amountStyle = await amount.evaluate(el => ({ color: getComputedStyle(el).color, weight: getComputedStyle(el).fontWeight, text: el.textContent }));
      if (amountStyle.color !== palette.ink || amountStyle.weight !== '500' || !/ kWh · [\d.]+,\d %$/.test(amountStyle.text)) throw new Error('Category energy must use the text color, medium weight and include kWh and share.');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await reset.click();
      if (await page.locator('.dashboard-series').evaluate(el => getComputedStyle(el).animationName) !== 'dashboard-series-reveal') throw new Error('Total transition missing.');
      await category.click();
      if (await page.locator('.dashboard-series').evaluate(el => getComputedStyle(el).animationName) !== 'dashboard-series-reveal') throw new Error('Category transition missing.');
      await page.locator('.dashboard-series').evaluate(async el => { await Promise.all(el.getAnimations().map(animation => animation.finished)); });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      if (await reset.evaluate(el => getComputedStyle(el).color) !== palette.muted) throw new Error('Reset button must be gray.');
      if (viewport.width >= 900) {
        const legendTop = await page.locator('.chart-legend>span').evaluateAll(spans => spans.map(el => el.getBoundingClientRect().top));
        if (Math.max(...legendTop) - Math.min(...legendTop) > 2) throw new Error('Refresh note is not aligned with the legend.');
      }
      const point = page.locator('.chart-panel [role="graphics-symbol"][data-kind="bar"]').last();
      await point.focus();
      const tooltip = page.getByRole('tooltip');
      if (!/^\d+(?:\.\d{3})*,\d kWh · \d{2}:\d{2}:\d{2}$/.test(await tooltip.textContent())) throw new Error('Dashboard tooltip format is incorrect.');
      if (await page.locator('p.chart-tooltip').count()) throw new Error('Measurement still appears below the chart.');
      if (viewport.width >= 900) {
        const chartBox = await page.locator('.chart-panel').boundingBox();
        const categoryBox = await page.locator('.category-panel').boundingBox();
        const hvacLines = await page.getByRole('button', { name: /HVAC y agua caliente sanitaria/ }).locator('.category-label>span').evaluate(el => {
          const range = document.createRange(); range.selectNodeContents(el); return range.getClientRects().length;
        });
        if (hvacLines !== 1) throw new Error('HVAC category name must occupy one line on desktop.');
        if (chartBox.width <= categoryBox.width) throw new Error('Chart must remain wider than category panel.');
        if (await page.locator('.dashboard-grid').evaluate(el => getComputedStyle(el).alignItems) !== 'start') throw new Error('Chart panel still stretches to category panel height.');
      }
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: resolve(output, `${slug}-selected.png`), fullPage: true });
      await page.getByRole('button', { name: /Iluminación interior/ }).click();
      if (await category.getAttribute('aria-pressed') !== 'false') throw new Error('Old category stays selected.');
      if (await page.locator('[data-series="smooth"]').first().getAttribute('stroke') !== 'var(--cat-04)') throw new Error('Second category color missing.');
      await page.getByRole('button', { name: /Ascensores/ }).click();
      if (await page.locator('[data-series="smooth"]').count()) throw new Error('Missing meter must have no curve.');
      await reset.click();
      const restoredPaths = await page.locator('[data-series="smooth"]').evaluateAll(paths => paths.map(p => p.getAttribute('d')));
      if (JSON.stringify(totalPaths) !== JSON.stringify(restoredPaths) || await reset.count()) throw new Error('Original total was not restored.');
    }
    if (path === '/consumption/' && ['populated', 'days', 'large'].includes(scenario)) {
      // 'days' keeps the initial week by hour; the others review one day by quarter hour.
      const grouped = scenario === 'days';
      if (!await page.getByRole('radio', {name:'Semana', exact:true}).isChecked()) throw new Error('Initial period is not the week.');
      if (!grouped) {
        await page.getByRole('radio', {name:'Día', exact:true}).check();
        await page.getByLabel('Fecha', {exact:true}).fill('2026-01-01');
        await page.getByRole('button', {name:'Consultar', exact:true}).click();
        await page.waitForLoadState('networkidle');
        for (const label of ['Hora de inicio','Hora de término']) {
          if (!/^\d{2}:\d{2}$/.test(await page.getByRole('combobox', {name:label, exact:true}).inputValue())) throw new Error('Hour filter format mismatch.');
        }
      }
      const filter = page.getByRole('combobox', {name:'Categoría', exact:true});
      const before = await page.locator('.chart-panel .section-description').textContent();
      let requests = 0;
      /** Count only energy captures while testing deferred draft filters. */
      const countRequest = request => { if (/categories\/CAT-\d+\/(detail|aggregates)/.test(new URL(request.url()).pathname)) requests++; };
      page.on('request', countRequest);
      await filter.selectOption('CAT-03');
      if ((await page.locator('.chart-panel .section-description').textContent()) !== before || requests !== 0) throw new Error('Category draft applied before Consultar.');
      await page.getByRole('button',{name:'Consultar',exact:true}).click();
      await page.waitForLoadState('networkidle');
      if (requests !== 1 || !(await page.locator('.chart-panel .section-description').textContent()).includes('Iluminación exterior')) throw new Error('Submitted category did not apply atomically.');
      await filter.selectOption('CAT-01');
      await page.getByRole('button',{name:'Consultar',exact:true}).click();
      await page.waitForLoadState('networkidle');
      page.off('request', countRequest);
      if (await page.locator('.values-panel .section-description').textContent().then(text => text.includes('Corte:'))) throw new Error('Cutoff text remains.');
      const metricLabels = await page.locator('.period-metrics dt').evaluateAll(items => items.map(item => item.firstChild.textContent));
      if (JSON.stringify(metricLabels) !== JSON.stringify(['Consumo máximo','Consumo mínimo',`Media por ${grouped ? 'hora' : 'intervalo'}`,'Consumo acumulado',`${grouped ? 'Horas' : 'Intervalos'} con datos`])) throw new Error('Period metric order mismatch.');
      if (await page.locator('.period-metrics>p').count()) throw new Error('Metric explanatory text remains.');
      await page.getByRole('heading',{name:'Consumo energético',exact:true}).waitFor();
      await page.getByRole('heading',{name:'Consumo energético en el intervalo solicitado',exact:true}).waitFor();
      if (await page.locator('.chart-panel .dashboard-series').evaluate(el => getComputedStyle(el).animationName) !== 'dashboard-series-fade') throw new Error('Consumption update animation missing.');
      const refresh = page.getByRole('button', {name: 'Actualizar', exact: true});
      if (!await refresh.locator('svg').count()) throw new Error('Refresh icon missing.');
      const options = await page.getByLabel('Categoría', {exact:true}).locator('option').allTextContents();
      if (options.some(text => /Con medidor|Total calculado|Sin medidor|Sin base/.test(text))) throw new Error('Category suffix remains.');
      await page.locator('.chart-panel [role="graphics-symbol"]').first().focus();
      if (!(grouped ? /^.+ kWh · .+, \d{2}:\d{2}–\d{2}:\d{2}$/ : /^.+ kWh · \d{2}:\d{2}:\d{2}$/).test(await page.getByRole('tooltip').textContent())) throw new Error('Consumption tooltip format mismatch.');
      if (await page.locator('p.chart-tooltip').count()) throw new Error('Tooltip still takes space below the plot.');
      const clipped = await page.locator('.chart-panel svg text[text-anchor="end"]').evaluateAll(labels => labels.some(label => label.getBBox().x < 0));
      if (clipped) throw new Error('Axis label clipped.');
      if (scenario === 'days' && await page.locator('.consumption-day-divider').count() !== 2) throw new Error('Local day separators missing.');
      const times = await page.locator('.consumption-table tbody tr:not(.consumption-day-divider)').evaluateAll((rows, columns) => rows.flatMap(row => [...row.children].slice(0, columns).map(cell => cell.textContent)), grouped ? 1 : 2);
      if (!times.every(text => (grouped ? /^\d{2}:\d{2}–\d{2}:\d{2}$/ : /^\d{2}:\d{2}$/).test(text))) throw new Error('Table time cells still include dates.');
      await page.locator('.consumption-table summary').first().click();
      const originText = await page.locator('.row-evidence').first().innerText();
      if (/America\/|[+-]\d{2}:\d{2}|\d{4}-\d{2}-\d{2}T/.test(originText)) throw new Error('Origin dates still show raw timezone syntax.');
      await page.evaluate(() => scrollTo(0, 0));
    }
    if (role === 'admin' && path === '/administracion/costos/' && scenario !== 'error') await page.locator('#cost-guide-title').waitFor();
    if (scenario === 'no-meter') { await page.getByLabel('Categoría').selectOption('CAT-07'); await page.getByRole('button',{name:'Consultar',exact:true}).click(); }
    if (scenario === 'segment') { await page.locator('#nav-avanzada').click(); await page.locator('#nav-perfil-tarifario').click(); await page.getByRole('button', { name: 'Añadir segmento', exact: true }).click(); await page.getByRole('button', { name: 'Añadir cargo al segmento 1' }).click(); }
    if (scenario === 'evidence') await page.getByText('Revisar bases de reproducción', { exact: true }).click();
    if (scenario === 'bill-edit') { await page.locator('#nav-ciclos').click(); await page.getByRole('button', { name: 'Corregir boleta revisión 1' }).click(); }
    if (scenario === 'delivery') { await page.getByRole('button', { name: /Resumen diario/ }).click(); await page.getByRole('article').waitFor(); }
    if (scenario === 'rule') { await page.getByRole('button', { name: /Resumen diario/ }).click(); await page.getByRole('region', { name: 'Estado de la regla' }).waitFor(); }
    if (scenario === 'edit') await page.getByRole('button', { name: 'Editar', exact: true }).first().click();
    if (scenario === 'reset') await page.getByRole('button', { name: /Restablecer/ }).first().click();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: resolve(output, `${slug}.png`), fullPage: true });
    const lowContrast = await page.evaluate(measureContrast);
    const metrics = await page.evaluate(() => ({ title: document.querySelector('h1')?.textContent, width: innerWidth, scrollWidth: document.documentElement.scrollWidth, headings: [...document.querySelectorAll('h2,h3')].map(el => el.textContent), alerts: [...document.querySelectorAll('[role="alert"]')].map(el => el.textContent) }));
    results.push({ path, role, scenario, viewport, status: response.status(), screenshot: `${slug}.png`, ...metrics, lowContrast, hmrConnected: sockets.some(path => path.includes('hmr')), consoleErrors, errors, unknown });
    console.log(`${slug}: HTTP ${response.status()}, overflow ${metrics.scrollWidth - metrics.width}px, errors ${errors.length}, low contrast ${lowContrast.length ? JSON.stringify(lowContrast) : 0}`);
  } catch (error) {
    results.push({ path, role, scenario, viewport, errors: [...errors, error.message], unknown });
    console.error(`${slug}: ${error.message}`);
    console.error(JSON.stringify({errors, consoleErrors, body: await page.locator('body').innerText()}));
  } finally { await context.close(); }
}

if (results.some(r => r.errors.length || r.unknown.length || r.status !== 200)) process.exitCode = 1;
