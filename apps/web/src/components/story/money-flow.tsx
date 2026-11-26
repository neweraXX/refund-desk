'use client';

import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import { useEffect, useState } from 'react';
import './money-flow.css';
import { moneyFlowDemoStory } from './money-flow-data';
import type {
  MoneyFlowReason,
  MoneyFlowSceneData,
  MoneyFlowStoryData,
  MoneyFlowTxLink,
} from './money-flow-data';

export { moneyFlowDemoStory } from './money-flow-data';
export type {
  MoneyFlowBalances,
  MoneyFlowQuota,
  MoneyFlowReason,
  MoneyFlowSceneData,
  MoneyFlowStoryData,
  MoneyFlowTxLink,
} from './money-flow-data';

export type MoneyFlowProps = {
  data?: MoneyFlowStoryData;
  sceneDurationMs?: number;
  programTestCount?: number;
  programUrl?: string;
  source?: 'demo' | 'devnet';
};

type SceneKey = Exclude<keyof MoneyFlowStoryData, 'source'>;

type SceneDefinition = {
  id: SceneKey;
  label: string;
  title: string;
  eyebrow: string;
};

const STORY_SCENES: SceneDefinition[] = [
  {
    id: 'problem',
    label: 'Vấn đề',
    title: 'Một ca hoàn tiền lúc 02:00',
    eyebrow: '01 — Vấn đề',
  },
  {
    id: 'oldWay',
    label: 'Cách cũ',
    title: 'Một chiếc ví dùng chung',
    eyebrow: '02 — Rủi ro',
  },
  {
    id: 'refundDesk',
    label: 'RefundDesk',
    title: 'Cùng thao tác. Khác luật.',
    eyebrow: '03 — Bảo vệ',
  },
  {
    id: 'rules',
    label: 'Quy tắc',
    title: 'Quyền hạn có giới hạn',
    eyebrow: '04 — Quy tắc',
  },
  {
    id: 'proof',
    label: 'Bằng chứng',
    title: 'Kiểm chứng được trên chuỗi',
    eyebrow: '05 — Bằng chứng',
  },
];

const formatAmount = (amount: number) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(
    Object.is(amount, -0) ? 0 : amount,
  );

function safeHref(value: string) {
  if (value.startsWith('/') && !value.startsWith('//')) return value;

  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function getReason(
  reason: MoneyFlowReason | undefined,
  key: 'wallet' | 'quota' | 'revoked',
  fallback: string,
) {
  if (typeof reason === 'string') return reason;
  return reason?.[key] ?? fallback;
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
      <rect x="5" y="10" width="14" height="11" rx="2.5" />
      <path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3" />
    </svg>
  );
}

function BrandMark() {
  return (
    <span className="mf-brand-mark" aria-hidden="true">
      <LockIcon />
    </span>
  );
}

function SceneFacts({
  data,
  links = data.txLinks,
}: {
  data: MoneyFlowSceneData;
  links?: MoneyFlowTxLink[];
}) {
  return (
    <div className="mf-scene-facts" role="group" aria-label="Dữ liệu của cảnh">
      <div className="mf-fact">
        <span>Két đơn hàng</span>
        <strong>
          {formatAmount(data.balances.vault)} <i>USDC</i>
        </strong>
      </div>
      <div className="mf-fact">
        <span>Đã dùng hôm nay</span>
        <strong>
          {formatAmount(data.quota.used)}{' '}
          <i>/ {formatAmount(data.quota.limit)} USDC</i>
        </strong>
      </div>
      {links?.map((link, index) => {
        const href = safeHref(link.url);
        return href ? (
          <a
            className="mf-fact-link"
            href={href}
            key={`${link.url}-${index}`}
            target="_blank"
            rel="noreferrer"
          >
            <span aria-hidden="true">↗</span>
            {link.label}
          </a>
        ) : null;
      })}
    </div>
  );
}

function SceneIntro({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <header className="mf-scene-intro">
      <p className="mf-eyebrow">{eyebrow}</p>
      <h1 className="mf-scene-title">{title}</h1>
      <p className="mf-scene-description">{description}</p>
    </header>
  );
}

function AnimatedAmount({
  from,
  to,
  reducedMotion,
  delay = 0,
  duration = 1.05,
}: {
  from: number;
  to: number;
  reducedMotion: boolean;
  delay?: number;
  duration?: number;
}) {
  const value = useMotionValue(from);
  const formatted = useTransform(value, (latest) => formatAmount(latest));

  useEffect(() => {
    value.set(reducedMotion ? to : from);
    if (reducedMotion || from === to) return;

    const controls = animate(value, to, { duration, delay, ease: 'easeOut' });
    return () => controls.stop();
  }, [delay, duration, from, reducedMotion, to, value]);

  return <motion.span>{formatted}</motion.span>;
}

function AnimatedSvgAmount({
  from,
  to,
  reducedMotion,
  delay = 0,
}: {
  from: number;
  to: number;
  reducedMotion: boolean;
  delay?: number;
}) {
  const value = useMotionValue(from);
  const formatted = useTransform(value, (latest) => formatAmount(latest));

  useEffect(() => {
    value.set(reducedMotion ? to : from);
    if (reducedMotion || from === to) return;

    const controls = animate(value, to, {
      duration: 1.05,
      delay,
      ease: 'easeOut',
    });
    return () => controls.stop();
  }, [delay, from, reducedMotion, to, value]);

  return <motion.tspan>{formatted}</motion.tspan>;
}

function CurveToken({
  index,
  count,
  mode,
  reducedMotion,
}: {
  index: number;
  count: number;
  mode: 'flow' | 'blocked';
  reducedMotion: boolean;
}) {
  const progress = useMotionValue(0);
  const cx = useTransform(progress, (amount) => 188 + (412 - 188) * amount);
  const cy = useTransform(progress, (amount) => {
    const inverse = 1 - amount;
    return (
      inverse * inverse * 216 +
      2 * inverse * amount * 64 +
      amount * amount * 216
    );
  });
  const delay = index * 0.035;

  useEffect(() => {
    progress.set(
      reducedMotion
        ? mode === 'blocked'
          ? 0.42
          : index / Math.max(count - 1, 1)
        : 0,
    );
    if (reducedMotion) return;

    const controls = animate(progress, mode === 'blocked' ? [0, 0.52, 0] : 1, {
      duration: mode === 'blocked' ? 2 : 1.8,
      delay,
      times: mode === 'blocked' ? [0, 0.46, 1] : undefined,
      ease: 'easeInOut',
    });
    return () => controls.stop();
  }, [count, delay, index, mode, progress, reducedMotion]);

  return (
    <motion.circle
      cx={cx}
      cy={cy}
      r={2.5 + (index % 3) * 0.55}
      fill={mode === 'blocked' ? '#ff8276' : '#9cf1d2'}
      initial={
        reducedMotion
          ? { opacity: 0.76, scale: 1 }
          : { opacity: 0, scale: 0.55 }
      }
      animate={
        reducedMotion
          ? { opacity: 0.76, scale: 1 }
          : { opacity: [0, 1, 1, 0], scale: [0.55, 1, 1, 0.45] }
      }
      transition={
        reducedMotion
          ? { duration: 0 }
          : { duration: mode === 'blocked' ? 2 : 1.8, delay, ease: 'easeInOut' }
      }
    />
  );
}

function TransferGraphic({
  mode,
  fromLabel,
  toLabel,
  fromStart,
  fromEnd,
  toStart,
  toEnd,
  amount,
  reducedMotion,
}: {
  mode: 'old-way' | 'blocked' | 'refund';
  fromLabel: string;
  toLabel: string;
  fromStart: number;
  fromEnd: number;
  toStart: number;
  toEnd: number;
  amount: number;
  reducedMotion: boolean;
}) {
  const blocked = mode === 'blocked';
  const tokenMode = blocked ? 'blocked' : 'flow';

  return (
    <div className={`mf-transfer mf-transfer--${mode}`}>
      <svg
        className="mf-transfer-svg"
        viewBox="0 0 600 300"
        role="img"
        aria-label={`${formatAmount(amount)} USDC từ ${fromLabel} đến ${toLabel}${blocked ? ', bị chặn và trả về két' : ''}`}
      >
        <path
          className={`mf-svg-route${blocked ? ' mf-svg-route--blocked' : ''}`}
          d="M188 216 Q300 64 412 216"
        />
        <rect
          className="mf-svg-amount-chip"
          x="247"
          y="20"
          width="106"
          height="30"
          rx="15"
        />
        <text className="mf-svg-amount-text" x="300" y="40" textAnchor="middle">
          {formatAmount(amount)} USDC
        </text>

        <rect
          className={`mf-svg-node${mode === 'old-way' ? ' mf-svg-node--danger' : ' mf-svg-node--vault'}`}
          x="28"
          y="178"
          width="160"
          height="76"
          rx="15"
        />
        <circle className="mf-svg-node-icon" cx="53" cy="202" r="10" />
        <path
          className="mf-svg-lock"
          d="M49 202v-3a4 4 0 0 1 8 0v3m-9 0h10v8H48z"
        />
        <text className="mf-svg-node-label" x="69" y="207">
          {fromLabel}
        </text>
        <text
          className={`mf-svg-node-value${mode === 'old-way' ? ' mf-svg-node-value--danger' : ''}`}
          x="44"
          y="238"
        >
          <AnimatedSvgAmount
            from={fromStart}
            to={fromEnd}
            reducedMotion={reducedMotion}
            delay={0.35}
          />
          <tspan className="mf-svg-unit" dx="4">
            {' '}
            USDC
          </tspan>
        </text>

        <rect
          className={`mf-svg-node${mode === 'old-way' ? ' mf-svg-node--agent' : ' mf-svg-node--customer'}`}
          x="412"
          y="178"
          width="160"
          height="76"
          rx="15"
        />
        <circle className="mf-svg-node-icon" cx="437" cy="202" r="10" />
        <path
          className="mf-svg-wallet"
          d="M432 199h10a2 2 0 0 1 2 2v5h-11a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h9m-1 6h3"
        />
        <text className="mf-svg-node-label" x="453" y="207">
          {toLabel}
        </text>
        <text className="mf-svg-node-value" x="428" y="238">
          <AnimatedSvgAmount
            from={toStart}
            to={toEnd}
            reducedMotion={reducedMotion}
            delay={0.35}
          />
          <tspan className="mf-svg-unit" dx="4">
            {' '}
            USDC
          </tspan>
        </text>

        {blocked && (
          <motion.g
            className="mf-svg-shield"
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
            initial={reducedMotion ? { scale: 1 } : { scale: 0.85, opacity: 0 }}
            animate={
              reducedMotion
                ? { scale: 1, opacity: 1 }
                : { scale: [1, 1.12, 1], opacity: 1 }
            }
            transition={{
              duration: reducedMotion ? 0 : 0.75,
              delay: reducedMotion ? 0 : 0.72,
              repeat: reducedMotion ? 0 : 2,
            }}
          >
            <circle cx="300" cy="140" r="26" />
            <path d="M300 122 313 127v10c0 9-5 15-13 18-8-3-13-9-13-18v-10l13-5Z" />
            <path d="m294 138 4 4 8-9" />
          </motion.g>
        )}

        <g aria-hidden="true">
          {Array.from({ length: 18 }, (_, index) => (
            <CurveToken
              key={index}
              index={index}
              count={18}
              mode={tokenMode}
              reducedMotion={reducedMotion}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}

function SceneProblem({
  data,
  reducedMotion,
}: {
  data: MoneyFlowSceneData;
  reducedMotion: boolean;
}) {
  const lines = [
    'Mai bán khoá học, nhận USDC.',
    '2 giờ sáng, khách xin hoàn 20.',
    'Tuấn trực ca đêm — nhưng không có khoá ví.',
  ];

  return (
    <section className="mf-scene mf-scene--problem" aria-label="Cảnh 1: Vấn đề">
      <div className="mf-problem-copy">
        <p className="mf-eyebrow">01 — Một tin nhắn lúc nửa đêm</p>
        <h1 className="mf-scene-title">Ca hỗ trợ không nên giữ chìa khoá.</h1>
        <div className="mf-story-lines">
          {lines.map((line, index) => (
            <motion.p
              className="mf-story-line"
              key={line}
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: reducedMotion ? 0 : 0.52,
                delay: reducedMotion ? 0 : index * 0.42,
              }}
            >
              {line}
            </motion.p>
          ))}
        </div>
        <SceneFacts data={data} />
      </div>

      <div className="mf-problem-visual">
        <div className="mf-clock-card" aria-label="02 giờ 00">
          <span className="mf-clock-label">THỨC GIẤC VÌ MỘT YÊU CẦU</span>
          <div className="mf-clock-content">
            <svg
              className="mf-clock-face"
              viewBox="0 0 64 64"
              aria-hidden="true"
            >
              <circle cx="32" cy="32" r="27" />
              <path d="M32 15v18l12 7" />
              <circle className="mf-clock-center" cx="32" cy="32" r="2.5" />
            </svg>
            <span>02:00</span>
          </div>
          <span className="mf-clock-caption">Khách cần hoàn 20 USDC</span>
        </div>
        <div className="mf-people-card">
          <Avatar name="Mai" role="Chủ cửa hàng" tone="owner" />
          <span className="mf-people-divider" aria-hidden="true">
            <span />
          </span>
          <Avatar name="Tuấn" role="Trực ca đêm" tone="agent" />
        </div>
        <div className="mf-message-card">
          <span className="mf-message-dot" aria-hidden="true" />
          <span>Yêu cầu hoàn tiền mới</span>
          <strong>20 USDC</strong>
        </div>
      </div>
    </section>
  );
}

function Avatar({
  name,
  role,
  tone,
  revoked = false,
}: {
  name: string;
  role: string;
  tone: 'owner' | 'agent';
  revoked?: boolean;
}) {
  return (
    <div
      className={`mf-person${revoked ? ' mf-person--revoked' : ''}`}
      aria-label={`${name}, ${role}${revoked ? ', quyền đã bị thu hồi' : ''}`}
    >
      <span className={`mf-avatar mf-avatar--${tone}`} aria-hidden="true">
        {name.slice(0, 1)}
      </span>
      <span className="mf-person-copy">
        <strong>{name}</strong>
        <small>{role}</small>
      </span>
    </div>
  );
}

function SceneOldWay({
  data,
  reducedMotion,
}: {
  data: MoneyFlowSceneData;
  reducedMotion: boolean;
}) {
  const amount = 100;
  return (
    <section className="mf-scene mf-scene--flow" aria-label="Cảnh 2: Cách cũ">
      <SceneIntro
        eyebrow="02 — Ví dùng chung"
        title="Một chiếc ví dùng chung"
        description="Quyền hỗ trợ biến thành quyền giữ tiền. Không có giới hạn, không có nút dừng."
      />
      <TransferGraphic
        mode="old-way"
        fromLabel="Ví shop chung"
        toLabel="Tuấn"
        fromStart={data.balances.vault + amount}
        fromEnd={data.balances.vault}
        toStart={Math.max(0, data.balances.support - amount)}
        toEnd={data.balances.support}
        amount={amount}
        reducedMotion={reducedMotion}
      />
      <motion.p
        className="mf-scene-caption mf-scene-caption--danger"
        initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: reducedMotion ? 0 : 0.4,
          delay: reducedMotion ? 0 : 1.05,
        }}
      >
        Cách cũ: Tuấn lấy được 100 — không gì ngăn
      </motion.p>
      <SceneFacts data={data} />
    </section>
  );
}

function SceneRefundDesk({
  data,
  reducedMotion,
}: {
  data: MoneyFlowSceneData;
  reducedMotion: boolean;
}) {
  return (
    <section
      className="mf-scene mf-scene--flow"
      aria-label="Cảnh 3: RefundDesk bảo vệ két"
    >
      <SceneIntro
        eyebrow="03 — Từ chối đúng nơi"
        title="Cùng thao tác. Khác luật."
        description="Tuấn thử hoàn tiền về ví của mình. Quy tắc on-chain chặn lệnh và giữ nguyên số dư trong két."
      />
      <TransferGraphic
        mode="blocked"
        fromLabel="Két đơn hàng"
        toLabel="Tuấn"
        fromStart={data.balances.vault}
        fromEnd={data.balances.vault}
        toStart={data.balances.support}
        toEnd={data.balances.support}
        amount={100}
        reducedMotion={reducedMotion}
      />
      <div className="mf-blocked-badge" role="status">
        <span className="mf-blocked-icon" aria-hidden="true">
          ×
        </span>
        {getReason(data.reason, 'wallet', 'Chỉ được hoàn về ví đã thanh toán')}
      </div>
      <SceneFacts data={data} />
    </section>
  );
}

function QuotaGauge({
  data,
  reducedMotion,
}: {
  data: MoneyFlowSceneData;
  reducedMotion: boolean;
}) {
  const limit = Math.max(0, data.quota.limit);
  const remaining = Math.max(0, limit - data.quota.used);
  const fill = limit > 0 ? remaining / limit : 0;

  return (
    <div className="mf-quota-card">
      <div className="mf-quota-heading">
        <span className="mf-quota-kicker">HẠN MỨC CÒN LẠI</span>
        <strong>
          <AnimatedAmount
            from={limit}
            to={remaining}
            reducedMotion={reducedMotion}
            delay={1.35}
            duration={0.8}
          />{' '}
          <i>USDC</i>
        </strong>
      </div>
      <div
        className="mf-quota-track"
        role="progressbar"
        aria-label="Hạn mức hoàn tiền còn lại"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={remaining}
      >
        <motion.span
          className="mf-quota-fill"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: fill }}
          transition={{
            duration: reducedMotion ? 0 : 1,
            delay: reducedMotion ? 0 : 1.35,
            ease: 'easeOut',
          }}
          style={{ transformOrigin: 'left' }}
        />
        <span className="mf-quota-tick" aria-hidden="true" />
      </div>
      <div className="mf-quota-labels">
        <span>0</span>
        <span>Trần {formatAmount(limit)} USDC</span>
      </div>
    </div>
  );
}

function SceneRules({
  data,
  reducedMotion,
}: {
  data: MoneyFlowSceneData;
  reducedMotion: boolean;
}) {
  const [phase, setPhase] = useState(reducedMotion ? 4 : 0);
  const reasonQuota = getReason(data.reason, 'quota', 'Vượt hạn mức hôm nay');
  const reasonRevoked = getReason(
    data.reason,
    'revoked',
    'Quyền đã bị thu hồi',
  );
  const refundAmount = 20;

  useEffect(() => {
    if (reducedMotion) {
      setPhase(4);
      return;
    }

    setPhase(0);
    const timers = [
      window.setTimeout(() => setPhase(1), 1250),
      window.setTimeout(() => setPhase(2), 3250),
      window.setTimeout(() => setPhase(3), 5000),
      window.setTimeout(() => setPhase(4), 6400),
    ];
    return () => timers.forEach(window.clearTimeout);
  }, [reducedMotion]);

  return (
    <section
      className="mf-scene mf-scene--rules"
      aria-label="Cảnh 4: Hạn mức và thu hồi"
    >
      <SceneIntro
        eyebrow="04 — Quyền hạn có giới hạn"
        title="Hoàn đúng người. Dừng đúng lúc."
        description="Mỗi giao dịch đi qua hạn mức trong ngày; quyền của nhân viên luôn có thể thu hồi."
      />
      <div className="mf-rules-layout">
        <div className="mf-rules-flow-column">
          <TransferGraphic
            mode="refund"
            fromLabel="Két đơn hàng"
            toLabel="Khách"
            fromStart={data.balances.vault + refundAmount}
            fromEnd={data.balances.vault}
            toStart={Math.max(0, data.balances.customer - refundAmount)}
            toEnd={data.balances.customer}
            amount={refundAmount}
            reducedMotion={reducedMotion}
          />
          <div
            className={`mf-refund-result${phase >= 1 ? ' mf-refund-result--active' : ''}`}
            role="status"
          >
            <span className="mf-result-check" aria-hidden="true">
              ✓
            </span>
            <span>20 USDC đã về ví khách hàng</span>
          </div>
        </div>

        <div className="mf-rules-control-column">
          <QuotaGauge data={data} reducedMotion={reducedMotion} />
          <motion.div
            className={`mf-attempt-card${phase >= 2 ? ' mf-attempt-card--blocked' : ''}`}
            initial={
              reducedMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: 20 }
            }
            animate={
              phase >= 2
                ? { opacity: 1, x: reducedMotion ? 0 : [20, -8, 0] }
                : { opacity: 0, x: 20 }
            }
            transition={{ duration: reducedMotion ? 0 : 0.7, ease: 'easeOut' }}
            role="status"
            aria-live={phase >= 2 ? 'polite' : 'off'}
            aria-atomic="true"
            aria-label={`Yêu cầu thêm 15 USDC. ${reasonQuota}`}
          >
            <span className="mf-attempt-amount">
              15 <i>USDC</i>
            </span>
            <span className="mf-attempt-reason">{reasonQuota}</span>
          </motion.div>

          <motion.div
            className={`mf-revoke-event${phase >= 3 ? ' mf-revoke-event--active' : ''}`}
            initial={
              reducedMotion ? { opacity: 1 } : { opacity: 0.62, scale: 0.985 }
            }
            animate={
              phase >= 3
                ? { opacity: 1, scale: reducedMotion ? 1 : [1, 0.975, 1] }
                : { opacity: reducedMotion ? 1 : 0.62, scale: 1 }
            }
            transition={{ duration: reducedMotion ? 0 : 0.42, ease: 'easeOut' }}
            aria-live={phase >= 3 ? 'polite' : 'off'}
            aria-atomic="true"
          >
            <Avatar name="Mai" role="Chủ cửa hàng" tone="owner" />
            <span className="mf-revoke-arrow" aria-hidden="true">
              →
            </span>
            <motion.span
              className="mf-revoke-action"
              animate={
                phase >= 3 && !reducedMotion
                  ? { scale: [1, 0.9, 1] }
                  : { scale: 1 }
              }
              transition={{ duration: 0.42, ease: 'easeOut' }}
            >
              <LockIcon /> Thu hồi
            </motion.span>
          </motion.div>

          <div
            className={`mf-agent-state${phase >= 3 ? ' mf-agent-state--revoked' : ''}`}
          >
            <Avatar
              name="Tuấn"
              role={phase >= 3 ? 'Đã thu hồi quyền' : 'Nhân viên hỗ trợ'}
              tone="agent"
              revoked={phase >= 3}
            />
            {phase >= 4 && (
              <motion.span
                className="mf-retry-badge"
                initial={
                  reducedMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: 8 }
                }
                animate={
                  reducedMotion
                    ? { opacity: 1, x: 0 }
                    : { opacity: [0, 1, 1], x: [8, -8, 0] }
                }
                transition={{
                  duration: reducedMotion ? 0 : 0.56,
                  ease: 'easeOut',
                }}
                role="status"
              >
                {reasonRevoked}
              </motion.span>
            )}
          </div>
        </div>
      </div>
      <SceneFacts data={data} />
    </section>
  );
}

function SceneProof({
  data,
  reducedMotion,
  programTestCount,
  programUrl,
}: {
  data: MoneyFlowSceneData;
  reducedMotion: boolean;
  programTestCount: number;
  programUrl?: string;
}) {
  const txLink = data.txLinks?.find(
    (link) => /\/tx\//.test(link.url) && safeHref(link.url),
  );
  const explorerHref = txLink ? safeHref(txLink.url) : undefined;
  const safeProgramUrl = programUrl ? safeHref(programUrl) : undefined;
  const cards = [
    {
      number: '01',
      title: 'Giao dịch thật trên Solana devnet',
      detail: 'Lần theo chữ ký giao dịch trên explorer.',
      icon: '↗',
    },
    {
      number: '02',
      title: `${programTestCount} test tấn công`,
      detail: 'Sai ví, vượt hạn mức, quyền đã thu hồi.',
      icon: String(programTestCount),
    },
    {
      number: '03',
      title: 'Bytecode trên chain khớp bản build đã kiểm (sha256)',
      detail: 'Đối chiếu hash bytecode trên Solana devnet.',
      icon: '✓',
    },
  ];

  return (
    <section
      className="mf-scene mf-scene--proof"
      aria-label="Cảnh 5: Bằng chứng"
    >
      <SceneIntro
        eyebrow="05 — Bằng chứng"
        title="Niềm tin cần bằng chứng."
        description="Mỗi quy tắc quan trọng đều có thể kiểm tra — từ giao dịch devnet đến mã đã triển khai."
      />
      <div className="mf-proof-grid">
        {cards.map((card, index) => (
          <motion.article
            className="mf-proof-card"
            key={card.number}
            initial={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 0, rotateY: -78, y: 12 }
            }
            animate={{ opacity: 1, rotateY: 0, y: 0 }}
            transition={{
              duration: reducedMotion ? 0 : 0.68,
              delay: reducedMotion ? 0 : index * 0.32,
              ease: 'easeOut',
            }}
            style={{
              transformPerspective: 900,
              transformOrigin: 'left center',
            }}
          >
            <span className="mf-proof-index">{card.number}</span>
            <span className="mf-proof-icon" aria-hidden="true">
              {card.icon}
            </span>
            <h2>{card.title}</h2>
            <p>{card.detail}</p>
            {index === 0 && explorerHref && (
              <a
                className="mf-proof-link"
                href={explorerHref}
                target="_blank"
                rel="noreferrer"
              >
                {txLink?.label ?? 'Mở giao dịch trên Explorer · devnet'}{' '}
                <span aria-hidden="true">↗</span>
              </a>
            )}
            {index === 2 && safeProgramUrl && (
              <a
                className="mf-proof-link"
                href={safeProgramUrl}
                target="_blank"
                rel="noreferrer"
              >
                Mở program trên Explorer <span aria-hidden="true">↗</span>
              </a>
            )}
          </motion.article>
        ))}
      </div>
      <p className="mf-proof-final">
        Hoàn tiền, <span>không trao ví.</span>
      </p>
      <SceneFacts
        data={data}
        links={data.txLinks?.filter(
          (link) => safeHref(link.url) !== explorerHref,
        )}
      />
    </section>
  );
}

function SceneContent({
  scene,
  data,
  reducedMotion,
  programTestCount,
  programUrl,
}: {
  scene: SceneKey;
  data: MoneyFlowSceneData;
  reducedMotion: boolean;
  programTestCount: number;
  programUrl?: string;
}) {
  switch (scene) {
    case 'problem':
      return <SceneProblem data={data} reducedMotion={reducedMotion} />;
    case 'oldWay':
      return <SceneOldWay data={data} reducedMotion={reducedMotion} />;
    case 'refundDesk':
      return <SceneRefundDesk data={data} reducedMotion={reducedMotion} />;
    case 'rules':
      return <SceneRules data={data} reducedMotion={reducedMotion} />;
    case 'proof':
      return (
        <SceneProof
          data={data}
          reducedMotion={reducedMotion}
          programTestCount={programTestCount}
          programUrl={programUrl}
        />
      );
  }
}

export function MoneyFlow({
  data = moneyFlowDemoStory,
  sceneDurationMs = 8000,
  programTestCount = 9,
  programUrl,
  source = data.source,
}: MoneyFlowProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const prefersReducedMotion = useReducedMotion();
  const reducedMotion = Boolean(prefersReducedMotion);
  const lastIndex = STORY_SCENES.length - 1;
  const duration = Number.isFinite(sceneDurationMs)
    ? Math.min(10000, Math.max(6000, sceneDurationMs))
    : 8000;
  const activeScene = STORY_SCENES[activeIndex];

  useEffect(() => {
    if (source === 'devnet') setActiveIndex(0);
  }, [source]);

  useEffect(() => {
    if (reducedMotion || activeIndex === lastIndex) return;
    const timer = window.setTimeout(
      () => setActiveIndex((current) => Math.min(current + 1, lastIndex)),
      duration,
    );
    return () => window.clearTimeout(timer);
  }, [activeIndex, duration, lastIndex, reducedMotion]);

  const moveTo = (index: number) =>
    setActiveIndex(Math.max(0, Math.min(lastIndex, index)));

  return (
    <section className="mf-story" aria-label="RefundDesk Story mode">
      <header className="mf-topbar">
        <a
          className="mf-brand"
          href="#story"
          aria-label="RefundDesk Story mode"
        >
          <BrandMark />
          <span>RefundDesk</span>
        </a>
        <div className="mf-mode-label">
          <span className="mf-live-dot" /> STORY MODE
        </div>
        <span className="mf-token-label">
          USDC <i>TEST TOKEN</i>
        </span>
      </header>
      <p
        className={`mf-source-label${source === 'demo' ? ' mf-source-label--demo' : ''}`}
      >
        {source === 'demo'
          ? 'Minh hoạ — bấm Chạy cả câu chuyện để xem giao dịch thật'
          : 'Dữ liệu thật · Solana devnet'}
      </p>

      <div id="story" className="mf-scene-frame">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            className="mf-scene-wrap"
            key={activeScene.id}
            initial={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 0, y: 14, filter: 'blur(5px)' }
            }
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 0, y: -8, filter: 'blur(3px)' }
            }
            transition={{ duration: reducedMotion ? 0 : 0.42, ease: 'easeOut' }}
          >
            <SceneContent
              scene={activeScene.id}
              data={data[activeScene.id]}
              reducedMotion={reducedMotion}
              programTestCount={programTestCount}
              programUrl={programUrl}
            />
          </motion.div>
        </AnimatePresence>
      </div>

      <footer className="mf-story-controls">
        <div className="mf-progress-row">
          <div
            className="mf-progress-track"
            role="group"
            aria-label="Chọn cảnh trong câu chuyện"
          >
            {STORY_SCENES.map((scene, index) => (
              <button
                className={`mf-progress-segment${index === activeIndex ? ' mf-progress-segment--active' : ''}${index <= activeIndex ? ' mf-progress-segment--complete' : ''}`}
                key={scene.id}
                type="button"
                aria-label={`Cảnh ${index + 1}: ${scene.label}`}
                aria-current={index === activeIndex ? 'step' : undefined}
                onClick={() => moveTo(index)}
              >
                <span className="mf-progress-name">{scene.label}</span>
                <span className="mf-progress-rail" aria-hidden="true">
                  <motion.span
                    className="mf-progress-fill"
                    initial={{ scaleX: index <= activeIndex ? 1 : 0 }}
                    animate={{ scaleX: index <= activeIndex ? 1 : 0 }}
                    transition={{
                      duration:
                        index === activeIndex && !reducedMotion
                          ? duration / 1000
                          : 0,
                      ease: 'linear',
                    }}
                    style={{ transformOrigin: 'left' }}
                  />
                </span>
              </button>
            ))}
          </div>
          <span className="mf-progress-count">
            {String(activeIndex + 1).padStart(2, '0')} <i>/ 05</i>
          </span>
        </div>

        <div className="mf-control-row">
          <span className="mf-autoplay-note">
            {reducedMotion
              ? 'Tự chuyển cảnh đã tắt theo cài đặt giảm chuyển động'
              : activeIndex === lastIndex
                ? 'Câu chuyện đã hoàn tất'
                : 'Tự chuyển cảnh sau 8 giây'}
          </span>
          <div className="mf-nav-buttons">
            <button
              className="mf-nav-button mf-nav-button--back"
              type="button"
              onClick={() => moveTo(activeIndex - 1)}
              disabled={activeIndex === 0}
            >
              <span aria-hidden="true">←</span> Trước
            </button>
            <button
              className="mf-nav-button mf-nav-button--next"
              type="button"
              onClick={() =>
                moveTo(activeIndex === lastIndex ? 0 : activeIndex + 1)
              }
            >
              {activeIndex === lastIndex ? 'Xem lại' : 'Tiếp'}{' '}
              <span aria-hidden="true">
                {activeIndex === lastIndex ? '↺' : '→'}
              </span>
            </button>
          </div>
        </div>
        <p
          className="mf-sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          Cảnh {activeIndex + 1} trên 5: {activeScene.title}
        </p>
      </footer>
    </section>
  );
}
