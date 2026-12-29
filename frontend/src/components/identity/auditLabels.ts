/** Spanish names for audited values; the recorded codes stay available in each entry's details. */
const actions: Record<string, string> = {
  'identity.bootstrap': 'Cuenta inicial creada', 'identity.recovery': 'Acceso recuperado', 'identity.account.created': 'Cuenta creada',
  'identity.account.updated': 'Cuenta modificada', 'identity.account.reset': 'Contraseña restablecida', 'identity.password.changed': 'Contraseña cambiada',
  'consumption.configuration.changed': 'Fuentes de consumo modificadas', 'costs.supply.changed': 'Suministro modificado',
  'costs.profile.created': 'Perfil tarifario guardado', 'costs.calculation.created': 'Cálculo registrado', 'costs.bill.created': 'Boleta registrada',
  'costs.comparison.created': 'Contraste registrado', 'notifications.rule.created': 'Regla creada', 'notifications.rule.revised': 'Regla modificada',
  'notifications.rule.activated': 'Regla activada', 'notifications.rule.paused': 'Regla pausada', 'notifications.delivery.resent': 'Reenvío autorizado',
  // Attempts that were denied or rejected are recorded with the permission they needed.
  'identity.accounts.read': 'Consulta de cuentas', 'identity.accounts.manage': 'Administración de cuentas', 'administration.history.read': 'Consulta del historial',
  'consumption.configuration.read': 'Consulta de fuentes de consumo', 'consumption.configuration.manage': 'Cambio de fuentes de consumo',
  'costs.configuration.read': 'Consulta de la configuración de costos', 'costs.configuration.manage': 'Cambio de la configuración de costos', 'costs.bills.manage': 'Registro de boletas',
  'costs.calculations.create': 'Creación de cálculos', 'costs.comparisons.create': 'Creación de contrastes', 'notifications.rules.manage': 'Administración de reglas',
  'notifications.deliveries.resend': 'Reenvío de entregas',
};
/** Known actions in alphabetical order, to filter by name instead of typing a code. */
export const actionOptions = Object.entries(actions).map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'es'));

const reasons: Record<string, string> = {
  changed: 'Cambio confirmado', recorded: 'Registrado', operational_recovery: 'Recuperación de acceso', forbidden: 'Sin permiso', session_required: 'Sesión no válida',
  password_change_required: 'Debía renovar la contraseña', revision_conflict: 'Los datos habían cambiado', email_conflict: 'El correo ya estaba registrado', email_invalid: 'Correo no válido',
  last_active_administrator: 'Era el último administrador activo', not_found: 'No existe el registro', invalid_input: 'Datos no válidos',
  use_own_password_change: 'Debía cambiarla desde Mi cuenta', recovery_not_allowed: 'Recuperación no permitida', bootstrap_not_empty: 'Ya existían cuentas', engine_failed: 'El cálculo no se completó',
};
/** Explain a recorded reason; an unlisted one stays only in the entry's codes. */
export function reasonText(code: string): string | undefined { return reasons[code]; }

const targets: Record<string, string> = {
  account: 'Cuenta', consumption_configuration: 'Fuentes de consumo', 'costs.resource': 'Registro de costos', notification_rule: 'Regla de notificación', notification_resend_decision: 'Reenvío de una entrega',
};
export function targetLabel(type: string): string { return targets[type] ?? 'Otro registro'; }

const processes: Record<string, string> = { bootstrap: 'Instalación inicial', recovery: 'Recuperación de acceso', acquisition: 'Recepción de datos', notifications: 'Notificaciones' };
export function processLabel(code: string | null): string { return `Sistema: ${processes[code ?? ''] ?? 'proceso interno'}`; }
export const resultLabels: Record<string, string> = { allowed: 'Permitido', denied: 'Denegado', rejected: 'Rechazado' };

/** Name a known action; the recorded code of an unlisted one stays in the entry's codes. */
export function actionLabel(action: string): string { return actions[action] ?? 'Otra acción'; }
