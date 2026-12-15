import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import type { MasteryTier } from '../types/leap';
import { getTierLabel } from '../core/srs';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'chip' | 'tab' | 'arcadeChoice' | 'arcadeHud' | 'stageCard';
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  active = false,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  let resolvedClass = `ui-btn ui-btn-${variant} ui-btn-${size}`;
  if (variant === 'chip') {
    resolvedClass = `ui-chip ${active ? 'is-active' : ''}`;
  } else if (variant === 'tab') {
    resolvedClass = `mobile-tab-btn ${active ? 'is-active' : ''}`;
  } else if (variant === 'arcadeChoice') {
    resolvedClass = 'choice-btn';
  } else if (variant === 'arcadeHud') {
    resolvedClass = 'arcade-hud-btn';
  } else if (variant === 'stageCard') {
    resolvedClass = `stage-card ${active ? 'is-current' : ''}`;
  }

  return (
    // ai-design-check-ignore-next-line use-shared-components -- primitive Button definition
    <button
      type={rest.type ?? 'button'}
      className={`${resolvedClass} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Input({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    // ai-design-check-ignore-next-line use-shared-components -- primitive Input definition
    <input className={`ui-input ${className}`.trim()} {...rest} />
  );
}

export function Card({
  children,
  padded = true,
  className = '',
}: {
  children: ReactNode;
  padded?: boolean;
  className?: string;
}) {
  return (
    <div className={`ui-card ${padded ? 'ui-card-pad' : ''} ${className}`.trim()}>
      {children}
    </div>
  );
}

export function TierBadge({ tier }: { tier: MasteryTier }) {
  return <span className={`ui-badge badge-${tier}`}>{getTierLabel(tier)}</span>;
}

export function BrandBadge({ children }: { children: ReactNode }) {
  return <span className="ui-badge badge-brand">{children}</span>;
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; icon?: ReactNode }>;
  ariaLabel: string;
}) {
  return (
    <div className="ui-segmented" role="tablist" aria-label={ariaLabel}>
      {options.map((opt) => (
        // ai-design-check-ignore-next-line use-shared-components -- segmented tab primitive
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={value === opt.value}
          className={`ui-seg-item ${value === opt.value ? 'is-active' : ''}`}
          onClick={() => onChange(opt.value)}
        >
          {opt.icon}
          <span>{opt.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <div className="ui-toggle-row">
      <div>
        <div style={{ fontWeight: 600, fontSize: 14 }}>{label}</div>
        {description && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{description}</div>
        )}
      </div>
      {/* ai-design-check-ignore-next-line use-shared-components -- toggle switch primitive */}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`ui-switch ${checked ? 'is-on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="ui-switch-thumb" />
      </button>
    </div>
  );
}

export function TierProgressBar({
  mastered,
  almost,
  vague,
  weak,
  total,
}: {
  mastered: number;
  almost: number;
  vague: number;
  weak: number;
  total: number;
}) {
  const safeTotal = Math.max(1, total);
  const pct = (n: number) => `${Math.round((n / safeTotal) * 1000) / 10}%`;
  return (
    <div className="tier-bar" aria-label="習熟度バー">
      {mastered > 0 && <div className="tier-seg-mastered" style={{ width: pct(mastered) }} />}
      {almost > 0 && <div className="tier-seg-almost" style={{ width: pct(almost) }} />}
      {vague > 0 && <div className="tier-seg-vague" style={{ width: pct(vague) }} />}
      {weak > 0 && <div className="tier-seg-weak" style={{ width: pct(weak) }} />}
    </div>
  );
}
