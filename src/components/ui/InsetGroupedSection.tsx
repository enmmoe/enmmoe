import React from 'react';

export interface InsetGroupedSectionProps {
  title?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  /** 'icon' indents hairline past 28px icon + gaps (52px); 'text' indents 16px; 'none' is full-bleed. */
  insetDivider?: 'icon' | 'text' | 'none';
  /** 'insetGrouped' renders floating rounded cards; 'plain' renders full-width flat rows on pure canvas. */
  variant?: 'insetGrouped' | 'plain';
  className?: string;
  cardClassName?: string;
}

/**
 * Native iOS section container:
 * - 'insetGrouped': Uppercase 13px header + rounded-[14px] floating card
 * - 'plain': Pure single-color full-width list with 12px uppercase header & crisp 0.5px hairlines
 */
export const InsetGroupedSection: React.FC<InsetGroupedSectionProps> = ({
  title,
  footer,
  children,
  insetDivider = 'icon',
  variant = 'insetGrouped',
  className = '',
  cardClassName = '',
}) => {
  const items = React.Children.toArray(children).filter(Boolean);
  if (items.length === 0) return null;

  const isPlain = variant === 'plain';
  const indentClass =
    insetDivider === 'icon'
      ? 'ms-[60px]'
      : insetDivider === 'text'
      ? 'ms-4'
      : '';

  if (isPlain) {
    return (
      <section className={`w-full ${className}`}>
        {title && (
          <h2 className="text-[12px] font-medium uppercase tracking-wide text-[#636366] dark:text-[#98989D] px-4 mb-1 text-start">
            {title}
          </h2>
        )}

        <div className={`w-full border-y-[0.5px] border-black/[0.06] dark:border-white/[0.08] ${cardClassName}`}>
          {items.map((child, idx) => (
            <React.Fragment key={(child as React.ReactElement)?.key ?? idx}>
              {idx > 0 && (
                <div
                  aria-hidden="true"
                  className={`h-[0.5px] bg-black/[0.06] dark:bg-white/[0.08] ${indentClass}`}
                />
              )}
              {child}
            </React.Fragment>
          ))}
        </div>

        {footer && (
          <div className="text-[12px] leading-snug text-[#636366] dark:text-[#98989D] px-4 mt-1.5 text-start">
            {footer}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className={`w-full ${className}`}>
      {title && (
        <h2 className="text-[13px] font-medium uppercase tracking-wide text-[#6E6E73] dark:text-[#98989D] px-8 sm:px-4 mx-0 mb-1.5 text-start">
          {title}
        </h2>
      )}

      <div
        className={`mx-4 rounded-[14px] overflow-hidden ${
          /\bbg-/.test(cardClassName)
            ? cardClassName
            : `bg-white dark:bg-[#1C1C1E] ${cardClassName}`
        }`}
      >
        {items.map((child, idx) => (
          <React.Fragment key={(child as React.ReactElement)?.key ?? idx}>
            {idx > 0 && (
              <div
                aria-hidden="true"
                className={`h-[0.5px] bg-black/[0.08] dark:bg-white/[0.12] ${indentClass}`}
              />
            )}
            {child}
          </React.Fragment>
        ))}
      </div>

      {footer && (
        <div className="text-[13px] leading-snug text-[#6E6E73] dark:text-[#98989D] px-8 sm:px-4 mt-1.5 text-start">
          {footer}
        </div>
      )}
    </section>
  );
};
