type Props = { balances: Record<string, string> };

const rows = [
  ['Khách', 'customer'],
  ['Két đơn hàng', 'vault'],
  ['Tuấn', 'support'],
  ['Ví chung', 'sharedWallet'],
];

export function BalanceGrid({ balances }: Props) {
  return (
    <section className="balances">
      <h2>Số dư DemoUSD</h2>
      <div className="balancegrid">
        {rows.map(([label, key]) => (
          <div key={key}>
            <small>{label}</small>
            <strong>{balances[key] ?? '—'} DemoUSD</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
