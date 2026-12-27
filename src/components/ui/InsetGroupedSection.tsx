import React from 'react';

export interface InsetGroupedSectionProps {
  title?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  /** 'icon' indents hairline past 28px icon + gaps (52px); 'text' indents 16px; 'none' is full-bleed. */
  insetDivider?: 'icon' | 'text' | 'none';
  className?: string;
  cardClassName?: string;
}

/**
 * Native iOS UITableViewStyle.insetGrouped section container:
 * - Uppercase 13px header in accessible secondary label gray
 * - Rounded-[14px] elevated card with crisp 0.5px indented hairlines between non-null children
 * - Optional caption footer
 */
export const InsetGroupedSection: React.FC<InsetGroupedSectionProps> = ({
  title,
  footer,
  children,
  insetDivider = 'icon',
  className = '',
  cardClassName = '',
}) => {
  const items = React.Children.toArray(children).filter(Boolean);
  if (items.length === 0) return null;

  const indentClass =
    insetDivider === 'icon'
      ? 'ms-[54px]'
      : insetDivider === 'text'
      ? 'ms-4'
      : '';

  return (
    <section className={`w-full ${className}`}>
      {title && (
        <h2 className="text-[13px] font-medium uppercase tracking-wide text-[#6E6E73] dark:text-[#98989D] px-8 sm:px-4 mx-0 mb-1.5 text-start">
          {title}
        </h2>
      )}

      <div
        className={`mx-4 rounded-[14px] bg-white dark:bg-[#1C1C1E] overflow-hidden ${cardClassName}`}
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
