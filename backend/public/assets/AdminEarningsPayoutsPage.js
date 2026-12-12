import { FemaleEarningsPage } from './FemaleEarningsPage-bank-status20261129.js?v=combined-20261210';
import { AdminWithdrawalsPage } from './AdminWithdrawalsPage-u0M_D8Gr-wallet-v220261123-resume20261125-adminrefresh20261129.js?v=combined-20261210';
import {
  $ as loadModule,
  G as jsxModule,
  X as useSearchParams,
  Z as reactModule,
} from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();

/**
 * Combined admin finance workspace: women earnings/settlements + withdrawal requests.
 * Served from both /admin/female-earnings and /admin/withdrawals.
 */
export function AdminEarningsPayoutsPage() {
  const [params, setParams] = useSearchParams();
  const pathDefault = String(window.location.pathname || '').includes('/withdrawals')
    ? 'withdrawals'
    : 'earnings';
  const requested = params.get('tab');
  const tab = requested === 'withdrawals' || requested === 'earnings' ? requested : pathDefault;

  const openTab = (next) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set('tab', next);
    // Keep status filters from withdrawals deep-links when switching back.
    setParams(nextParams, { replace: true });
  };

  return jsx.jsxs('div', {
    className: 'page page-wide admin-page ac-page admin-earnings-payouts',
    children: [
      jsx.jsxs('header', {
        className: 'admin-earnings-payouts-header',
        children: [
          jsx.jsxs('div', {
            className: 'admin-earnings-payouts-copy',
            children: [
              jsx.jsx('h1', { className: 'h2', style: { margin: 0 }, children: 'Earnings & payouts' }),
              jsx.jsx('p', {
                className: 'muted',
                style: { margin: '6px 0 0' },
                children: 'Women balances, settlement plan, and withdrawal requests in one place.',
              }),
            ],
          }),
          jsx.jsxs('div', {
            className: 'admin-earnings-payouts-tabs',
            role: 'tablist',
            'aria-label': 'Earnings and payouts sections',
            children: [
              jsx.jsx('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': tab === 'earnings',
                className: 'btn ' + (tab === 'earnings' ? 'btn-primary' : 'btn-soft'),
                onClick: () => openTab('earnings'),
                children: 'Women & settlements',
              }),
              jsx.jsx('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': tab === 'withdrawals',
                className: 'btn ' + (tab === 'withdrawals' ? 'btn-primary' : 'btn-soft'),
                onClick: () => openTab('withdrawals'),
                children: 'Withdrawal requests',
              }),
            ],
          }),
        ],
      }),
      jsx.jsx('div', {
        role: 'tabpanel',
        hidden: tab !== 'earnings',
        children: tab === 'earnings' ? jsx.jsx(FemaleEarningsPage, {}) : null,
      }),
      jsx.jsx('div', {
        role: 'tabpanel',
        hidden: tab !== 'withdrawals',
        children: tab === 'withdrawals' ? jsx.jsx(AdminWithdrawalsPage, {}) : null,
      }),
    ],
  });
}

export { AdminEarningsPayoutsPage as FemaleEarningsPage, AdminEarningsPayoutsPage as AdminWithdrawalsPage };
