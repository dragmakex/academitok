type KofiButtonProps = {
  /** Ko-fi page the button opens. */
  readonly href: string
}

/**
 * Renders Ko-fi's own red "Buy me a coffee" button, at the 44pt control
 * height. The image is served from `public/`, so the CSP keeps images
 * same-origin. Ko-fi opens in a new tab that cannot reach the opener.
 *
 * @param props - Button props.
 * @param props.href - Ko-fi page the button opens.
 * @returns Ko-fi donation link.
 */
export function KofiButton({ href }: KofiButtonProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex self-center rounded-[0.6875rem] focus-visible:outline-[0.125rem] focus-visible:outline-offset-[0.125rem] focus-visible:outline-ink"
    >
      <img
        src="/kofi.png"
        alt="Buy me a coffee at ko-fi.com"
        width={580}
        height={146}
        className="h-touch w-auto"
      />
    </a>
  )
}
