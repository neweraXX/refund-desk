type Props = { balances: Record<string, string>; changed: string[] };

const rows = [
  ['Khách', 'customer'],
  ['Két đơn hàng', 'vault'],
  ['Tuấn', 'support'],
  ['Ví chung', 'sharedWallet'],
];

export function BalanceGrid({ balances, changed }: Props) {
  return (
    <section className="balances">
      <h2>Số dư token thử nghiệm</h2>
      <div className="balancegrid">
        {rows.map(([label, key]) => (
          <div
            key={key}
            className={changed.includes(key) ? 'balance-changed' : ''}
          >
            <small>{label}</small>
            <strong>{balances[key] ?? '—'}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
