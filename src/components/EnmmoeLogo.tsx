import React from 'react';

export const ENMMOE_LOGO_VIEWBOX = '0 0 835 235';
export const ENMMOE_WORDMARK_PATH = 'M790.0,56.0L793.0,59.0L794.0,65.0L822.0,137.0L741.0,158.0L740.0,162.0L745.0,173.0L763.0,182.0L764.0,180.0L806.0,156.0L826.0,186.0L812.0,193.0L786.0,210.0L780.0,212.0L764.0,223.0L758.0,225.0L712.0,202.0L709.0,197.0L708.0,191.0L701.0,177.0L701.0,173.0L711.0,147.0L716.0,128.0L703.0,107.0L720.0,71.0Z M217.0,64.0L218.0,64.0L219.0,64.0L246.0,92.0L247.0,92.0L248.0,92.0L259.0,103.0L249.0,219.0L248.0,221.0L243.0,221.0L207.0,214.0L218.0,126.0L218.0,123.0L207.0,112.0L181.0,129.0L186.0,209.0L144.0,214.0L143.0,201.0L159.0,192.0L160.0,189.0L141.0,162.0L140.0,150.0L155.0,146.0L155.0,143.0L138.0,99.0L137.0,84.0L148.0,74.0L178.0,68.0L180.0,91.0Z M328.0,64.0L332.0,64.0L332.0,65.0L332.0,66.0L353.0,88.0L381.0,69.0L390.0,65.0L411.0,90.0L411.0,91.0L411.0,92.0L416.0,96.0L416.0,97.0L416.0,98.0L421.0,102.0L409.0,223.0L367.0,216.0L382.0,127.0L382.0,120.0L375.0,111.0L358.0,123.0L353.0,197.0L319.0,194.0L324.0,118.0L317.0,111.0L314.0,111.0L299.0,123.0L305.0,209.0L264.0,215.0L262.0,199.0L262.0,173.0L269.0,99.0L254.0,85.0L254.0,75.0L295.0,66.0L296.0,87.0L297.0,87.0L298.0,87.0L317.0,72.0L326.0,67.0Z M490.0,64.0L493.0,64.0L515.0,88.0L549.0,65.0L552.0,65.0L583.0,102.0L571.0,223.0L529.0,216.0L544.0,125.0L544.0,121.0L537.0,111.0L536.0,111.0L535.0,111.0L532.0,115.0L520.0,123.0L515.0,197.0L481.0,194.0L486.0,118.0L477.0,110.0L474.0,114.0L473.0,114.0L472.0,114.0L460.0,124.0L467.0,209.0L425.0,215.0L423.0,179.0L432.0,101.0L417.0,84.0L416.0,75.0L457.0,66.0L458.0,87.0L459.0,87.0L460.0,87.0L476.0,74.0L488.0,67.0Z M70.0,67.0L73.0,67.0L75.0,72.0L85.0,82.0L96.0,88.0L111.0,91.0L125.0,89.0L127.0,98.0L143.0,139.0L60.0,161.0L65.0,175.0L80.0,182.0L81.0,184.0L84.0,184.0L127.0,158.0L147.0,187.0L119.0,205.0L115.0,206.0L114.0,208.0L110.0,209.0L109.0,211.0L105.0,212.0L104.0,214.0L83.0,225.0L82.0,227.0L78.0,227.0L75.0,224.0L32.0,203.0L8.0,147.0L11.0,137.0L35.0,87.0L39.0,75.0L42.0,73.0Z M659.0,71.0L669.0,71.0L671.0,73.0L691.0,108.0L705.0,128.0L705.0,133.0L680.0,207.0L628.0,217.0L615.0,218.0L585.0,180.0L594.0,101.0L593.0,99.0L599.0,91.0L607.0,75.0Z M765.0,97.0L746.0,101.0L735.0,130.0L778.0,121.0L778.0,117.0L770.0,97.0Z M86.0,99.0L67.0,103.0L56.0,133.0L99.0,123.0L91.0,99.0Z M631.0,111.0L628.0,113.0L626.0,121.0L614.0,147.0L630.0,177.0L653.0,174.0L665.0,135.0L651.0,111.0Z';
export const ENMMOE_DOT_GEOMETRY = { cx: 112.05, cy: 43.7, r: 37.3 } as const;
export const ENMMOE_BRAND_BLUE = '#0D83FE';

export interface EnmmoeLogoProps {
  /** 'auto' adapts to Light (#000000) and Dark (#FFFFFF) via currentColor / dark:* classes */
  theme?: 'auto' | 'light' | 'dark';
  /** Height in px (width scales automatically from exact 835:235 aspect ratio) */
  height?: number;
  className?: string;
  /** Enables the signature entrance reveal + bouncing blue circle animation */
  animated?: boolean;
  /** Accessible label; falls back to 'enmmoe' */
  ariaLabel?: string;
  decorative?: boolean;
}

export const EnmmoeLogo: React.FC<EnmmoeLogoProps> = ({
  theme = 'auto',
  height = 28,
  className = '',
  animated = false,
  ariaLabel = 'enmmoe',
  decorative = false,
}) => {
  const colorClass =
    theme === 'light'
      ? 'text-[#000000]'
      : theme === 'dark'
        ? 'text-[#FFFFFF]'
        : 'text-[#000000] dark:text-[#FFFFFF]';

  // Exact aspect ratio from original logo artwork (835 / 235)
  const width = Math.round((height * 835) / 235);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={ENMMOE_LOGO_VIEWBOX}
      width={width}
      height={height}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : ariaLabel}
      aria-hidden={decorative ? true : undefined}
      className={`inline-block shrink-0 select-none overflow-visible ${colorClass} ${className}`}
      style={{ aspectRatio: '835 / 235' }}
    >
      <g className={animated ? 'enmmoe-anim-wordmark' : undefined}>
        <path
          fill="currentColor"
          fillRule="evenodd"
          d={ENMMOE_WORDMARK_PATH}
        />
      </g>
      <g className={animated ? 'enmmoe-anim-dot' : undefined}>
        <circle
          fill={ENMMOE_BRAND_BLUE}
          cx={ENMMOE_DOT_GEOMETRY.cx}
          cy={ENMMOE_DOT_GEOMETRY.cy}
          r={ENMMOE_DOT_GEOMETRY.r}
        />
      </g>
    </svg>
  );
};

const WORDMARK_SUBPATHS = ENMMOE_WORDMARK_PATH.split(' M');
export const ENMMOE_MARK_PATH =
  WORDMARK_SUBPATHS.length >= 8
    ? `M${WORDMARK_SUBPATHS[4]} M${WORDMARK_SUBPATHS[7]}`
    : ENMMOE_WORDMARK_PATH;

export const EnmmoeAppIcon: React.FC<{
  className?: string;
  ariaLabel?: string;
}> = ({ className = 'w-9 h-9', ariaLabel = 'enmmoe' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="-30 -12 215 258"
    role="img"
    aria-label={ariaLabel}
    className={`shrink-0 select-none text-[#000000] dark:text-[#FFFFFF] ${className}`}
  >
    <path fill="currentColor" fillRule="evenodd" d={ENMMOE_MARK_PATH} />
    <circle
      fill={ENMMOE_BRAND_BLUE}
      cx={ENMMOE_DOT_GEOMETRY.cx}
      cy={ENMMOE_DOT_GEOMETRY.cy}
      r={ENMMOE_DOT_GEOMETRY.r}
    />
  </svg>
);

export const EnmmoeInlineLoader: React.FC<{
  label?: string;
  className?: string;
}> = ({ label = 'Loading...', className = '' }) => (
  <div
    className={`flex flex-col items-center justify-center gap-3 text-black dark:text-white ${className}`}
    role="status"
    aria-live="polite"
  >
    <EnmmoeLogo height={30} />
    <div className="flex items-center gap-2 text-[14px] font-medium text-[#636366] dark:text-[#98989D]">
      <span
        aria-hidden="true"
        className="w-4 h-4 rounded-full border-2 border-[#0D83FE] border-t-transparent animate-spin"
      />
      <span>{label}</span>
    </div>
  </div>
);
