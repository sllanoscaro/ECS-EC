/** Spanish names for audited values; the recorded code stays visible beside each one as evidence. */
const actions: Record<string, string> = {
  'identity.bootstrap': 'Cuenta inicial creada', 'identity.recovery': 'Acceso recuperado', 'identity.account.created': 'Cuenta creada',
  'identity.account.updated': 'Cuenta modificada', 'identity.account.reset': 'Contraseña restablecida', 'identity.password.changed': 'Contraseña cambiada',
  'consumption.configuration.changed': 'Fuentes de consumo modificadas', 'costs.supply.changed': 'Suministro modificado',
  'costs.profile.created': 'Perfil tarifario guardado', 'costs.calculation.created': 'Cálculo registrado', 'costs.bill.created': 'Boleta registrada',
  'costs.comparison.created': 'Contraste registrado', 'notifications.rule.created': 'Regla creada', 'notifications.rule.revised': 'Regla modificada',
  'notifications.rule.activated': 'Regla activada', 'notifications.rule.paused': 'Regla pausada', 'notifications.delivery.resent': 'Reenvío autorizado',
};
export const resultLabels: Record<string, string> = { allowed: 'Permitido', denied: 'Denegado', rejected: 'Rechazado' };

/** Name a known action; an unlisted one returns nothing so that only its recorded code is shown. */
export function actionLabel(action: string): string | undefined { return actions[action]; }
