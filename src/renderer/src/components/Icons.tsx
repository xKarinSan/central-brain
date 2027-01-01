interface IconProps {
  className?: string
}

const base = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.3,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true
}

/** The app logo (docs/designs/v3/logo/icon.svg): an indigo tile, a Caslon-style C and its node. */
export const AppLogo = ({
  className,
  size = 28
}: IconProps & { size?: number }): React.JSX.Element => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
    <rect width="64" height="64" rx="14" style={{ fill: 'var(--color-logo-tile)' }} />
    <path
      d="M43.5 19.82A21 21 0 1 0 43.5 44.18V40.12A10.5 10.5 0 1 1 43.5 23.88Z"
      style={{ fill: 'var(--color-logo-mark)' }}
    />
    <circle cx="48.5" cy="32" r="4.6" style={{ fill: 'var(--color-logo-mark)' }} />
  </svg>
)

export const SunIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <circle cx="8" cy="8" r="2.8" />
    <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
  </svg>
)

export const MoonIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M13.2 9.6A5.5 5.5 0 0 1 6.4 2.8a5.5 5.5 0 1 0 6.8 6.8z" />
  </svg>
)

export const StarIcon = ({
  className,
  filled
}: IconProps & { filled?: boolean }): React.JSX.Element => (
  <svg {...base} aria-hidden="true" fill={filled ? 'currentColor' : 'none'} className={className}>
    <path d="M8 1.8 9.9 5.7l4.2.6-3.1 3 .7 4.2L8 11.5l-3.7 2 .7-4.2-3.1-3 4.2-.6z" />
  </svg>
)

export const CommentIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M2.5 3h11v8h-6l-3.500 2.500V11h-1.500z" />
  </svg>
)

export const SearchIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3 3" />
  </svg>
)

export const GlobeIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <circle cx="8" cy="8" r="6" />
    <path d="M2 8h12M8 2c2 1.8 3 3.8 3 6s-1 4.2-3 6c-2-1.8-3-3.8-3-6s1-4.2 3-6Z" />
  </svg>
)

export const HomeIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M2.5 7.5 8 2.5l5.5 5M4 6.5v7h8v-7" />
  </svg>
)

export const FileIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M4 2h5l3 3v9H4z" />
    <path d="M9 2v3h3" />
  </svg>
)

export const DiagramIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <rect x="2" y="2.5" width="5" height="4" rx="0.8" />
    <rect x="9" y="9.5" width="5" height="4" rx="0.8" />
    <path d="M7 4.5h2.5v5" />
  </svg>
)

export const FolderIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M2 4.5a1 1 0 0 1 1-1h3l1.500 1.500H13a1 1 0 0 1 1 1V11.500a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />
  </svg>
)

export const FolderPlusIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M2 4.500a1 1 0 0 1 1-1h3l1.500 1.500H13a1 1 0 0 1 1 1V11.500a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1zM8 7.200v3.600M6.200 9h3.600" />
  </svg>
)

export const MoreIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <circle cx="3.500" cy="8" r="1" fill="currentColor" />
    <circle cx="8" cy="8" r="1" fill="currentColor" />
    <circle cx="12.500" cy="8" r="1" fill="currentColor" />
  </svg>
)

export const LinkIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M6.500 9.500l3-3" />
    <path d="M7.500 4.500l1.2-1.2a2.8 2.8 0 0 1 4 4L11.500 8.500" />
    <path d="M8.500 11.500l-1.2 1.2a2.8 2.8 0 0 1-4-4L4.500 7.500" />
  </svg>
)

export const CopyIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <rect x="5.500" y="5.500" width="8" height="8" rx="1.200" />
    <path d="M10.500 3.500v-.3a.7.7 0 0 0-.7-.7H3.700a.7.7 0 0 0-.7.7v6.100a.7.7 0 0 0 .7.7h.3" />
  </svg>
)

export const SidebarIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <rect x="2" y="2.500" width="12" height="11" rx="1.500" />
    <path d="M6 2.500v11" />
  </svg>
)

export const TrashIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5" />
  </svg>
)

export const PlusIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M8 3.5v9M3.5 8h9" />
  </svg>
)

export const CloseIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
)

export const ChevronIcon = ({
  className,
  open
}: IconProps & { open: boolean }): React.JSX.Element => (
  <svg {...base} aria-hidden="true" width={12} height={12} className={className}>
    <path d={open ? 'm3 5 3 3 3-3' : 'm5 3 3 3-3 3'} transform="translate(0.5 1)" />
  </svg>
)

export const RestoreIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M3 8a5 5 0 1 0 1.6-3.7M3 2.5v2.8h2.8" />
  </svg>
)

export const DownloadIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M8 2.5v7M5 6.8l3 3 3-3M3 12.5h10" />
  </svg>
)

export const UploadIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="M8 9.5v-7M5 5.2l3-2.700 3 2.700M3 12.500h10" />
  </svg>
)

export const CheckIcon = ({ className }: IconProps): React.JSX.Element => (
  <svg {...base} aria-hidden="true" className={className}>
    <path d="m3.5 8.5 3 3 6-7" />
  </svg>
)
