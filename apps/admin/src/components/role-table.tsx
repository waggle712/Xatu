import { type AdminRoute, STAFF_ROLES, staffMay } from '@xatu/shared';
import { Check, Minus } from 'lucide-react';
import { ROLE_NAMES } from '@/lib/client/labels';

/** Read from the same list the API enforces, so it can't say something else. */
const TASKS: [string, AdminRoute][] = [
  ['See orders and makers', 'GET /admin/orders'],
  ['See customers and their contact details', 'GET /admin/users'],
  ['Handle grievances and reports', 'POST /admin/grievances/:id/resolve'],
  ['Approve or send back KYC', 'POST /admin/kyc/:sellerId/decide'],
  ['Hold or remove products and reels', 'POST /admin/products/:id/moderate'],
  ['Decide disputes', 'POST /admin/disputes/:id/decide'],
  ['Refund within their limit', 'POST /admin/orders/:id/refunds'],
  ['Approve bigger refunds', 'POST /admin/refunds/:id/approve'],
  ['See settlements, reconciliation and commission', 'GET /admin/settlements'],
  ['Propose or approve a commission change', 'POST /admin/commission/proposals'],
  ['Suspend a shop or hold payouts', 'POST /admin/sellers/:id/suspend'],
  ['Turn kill switches off or on', 'POST /admin/flags/:key'],
  ['See staff and the audit log', 'GET /admin/audit'],
];

export function RoleTable() {
  return (
    <div className="role-table" tabIndex={0} role="region" aria-label="What each role may do">
      <table>
        <thead>
          <tr>
            <th scope="col">Task</th>
            {STAFF_ROLES.map((r) => (
              <th key={r} scope="col">
                {ROLE_NAMES[r]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {TASKS.map(([task, route]) => (
            <tr key={task}>
              <th scope="row">{task}</th>
              {STAFF_ROLES.map((r) => (
                <td key={r}>
                  {staffMay(r, route) ? (
                    <Check size={18} className="yes" aria-label="Yes" />
                  ) : (
                    <Minus size={18} className="no" aria-label="No" />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
