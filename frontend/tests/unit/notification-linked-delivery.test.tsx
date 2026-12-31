/**008 an e-mail link to a delivery of another account never hides the reader's own history. */
import React from 'react';
import '@testing-library/jest-dom/vitest';
import {render,screen,cleanup} from '@testing-library/react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {DeliveryList} from '../../src/components/notifications/DeliveryList';
import {notificationsApi} from '../../src/lib/api/notifications';
import {Problem} from '../../src/lib/api/session';
vi.mock('../../src/components/identity/SessionProvider',()=>({SessionGuard:({children}:{children:React.ReactNode})=>children,useSession:()=>({session:{permissions:['notifications.deliveries.read']}})}));
vi.mock('../../src/components/buildingTime',()=>({useBuildingTimezone:()=>{},useInstallationTimezone:()=>'America/Santiago'}));
vi.mock('../../src/lib/api/notifications',()=>({notificationsApi:{deliveries:vi.fn(),delivery:vi.fn()}}));
const own={id:'own',rule_name:'Resumen propio',rule_version:1,state:'aceptada',transport_kind:'smtp_produccion',created_at:'2026-12-31T04:04:00Z'};
beforeEach(()=>{window.history.replaceState(null,'','/notificaciones/?entrega=00000000-0000-0000-0000-000000000008');vi.mocked(notificationsApi.deliveries).mockResolvedValue({items:[own],next_cursor:null} as never);});
afterEach(()=>{cleanup();vi.clearAllMocks();window.history.replaceState(null,'','/');});
test('a linked delivery without access explains it and keeps the own history',async()=>{
 /**Repeating the query cannot grant access, so no retry is offered. */
 vi.mocked(notificationsApi.delivery).mockRejectedValue(new Problem(404,'not_found','No encontrado'));
 render(<DeliveryList/>);
 expect(await screen.findByRole('button',{name:/Resumen propio/})).toBeInTheDocument();
 expect(screen.getByRole('alert')).toHaveTextContent('Esta cuenta no tiene acceso a la entrega del enlace');
 expect(screen.queryByRole('button',{name:'Reintentar consulta'})).toBeNull();
});
test('an unavailable service is still a retryable failure',async()=>{
 /**Only a definite404 is explained as lack of access. */
 vi.mocked(notificationsApi.delivery).mockRejectedValue(new Problem(503,'unavailable','No disponible'));
 render(<DeliveryList/>);
 expect(await screen.findByRole('button',{name:'Reintentar consulta'})).toBeInTheDocument();
 expect(screen.queryByText(/Esta cuenta no tiene acceso/)).toBeNull();
});
