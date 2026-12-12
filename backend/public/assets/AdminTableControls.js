import { G as jsxModule } from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';

const jsx = jsxModule();
export const rupees = value => value == null ? '—' : new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format(Number(value));

export function StatusBadge({ status }) {
  return jsx.jsx('span', { className: 'ix-status', 'data-status': status, children: status || 'Unknown' });
}

export function MetricCards({ items }) {
  return jsx.jsx('div', { className: 'ix-metrics', children: items.map(({ label, value, detail, tone, icon }) =>
    jsx.jsxs('article', { className: 'ix-metric', 'data-tone': tone, children: [
      jsx.jsx('span', { className: 'ix-metric-icon', 'aria-hidden': true, children: icon }),
      jsx.jsxs('div', { children: [
        jsx.jsx('span', { children: label }),
        jsx.jsx('strong', { children: value ?? '—' }),
        detail == null ? null : jsx.jsx('small', { children: detail }),
      ] }),
    ] }, label),
  ) });
}

export function Pagination({ page, lastPage, total, perPage, onChange, disabled }) {
  const start = total && page <= lastPage ? (page - 1) * perPage + 1 : 0;
  return jsx.jsxs('nav', { className: 'ix-table-pages', 'aria-label': 'Table pagination', children: [
    jsx.jsx('span', { children: `Showing ${start}–${Math.min(page * perPage, total)} of ${total.toLocaleString('en-IN')}` }),
    jsx.jsxs('div', { children: [
      jsx.jsx('select', {
        className: 'ix-control', 'aria-label': 'Rows per page', value: perPage,
        onChange: event => onChange(1, Number(event.target.value)),
        children: [10, 25, 50, 100].map(size => jsx.jsx('option', { value: size, children: `${size} per page` }, size)),
      }),
      jsx.jsx('button', { className: 'ix-button', disabled: disabled || page <= 1, onClick: () => onChange(page - 1, perPage), children: 'Previous' }),
      jsx.jsx('span', { children: `${page} / ${lastPage}` }),
      jsx.jsx('button', { className: 'ix-button', disabled: disabled || page >= lastPage, onClick: () => onChange(page + 1, perPage), children: 'Next' }),
    ] }),
  ] });
}

export function exportCsv(filename, headers, rows) {
  const cell = value => {
    let text = String(value ?? '');
    if (/^[\s\uFEFF]*[=+@-]|^[\r\n\t]/u.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const csv = [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
