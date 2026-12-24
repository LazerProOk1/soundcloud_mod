/** The one big line a page of the library opens with. */
export function PageTitle({ children }: { children: string }) {
  return (
    <h1 className="line-clamp-2 pb-[0.08em] text-[clamp(44px,6.4vw,88px)] font-bold leading-[1.02] tracking-[-0.05em] text-balance text-white">
      {children}
    </h1>
  );
}
