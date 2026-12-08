/**
 * Sign-in, password and invitation pages, staff and client alike (design system: app frame on canvas).
 * The form sits on the left; on wide screens a lilac panel shows the product's own shapes, never a stock picture.
 */
export function AuthShell({ product = 'FreelanceOS', title, line, children, wide }: { product?: string; title?: string; line?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-3 sm:p-6">
      <div className={`grid w-full overflow-hidden rounded-frame bg-card shadow-card ${wide ? 'max-w-[1040px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : 'max-w-[480px]'}`}>
        <main className="flex flex-col px-6 py-8 sm:px-10 sm:py-10">
          <div className="mb-10 flex items-center gap-2.5">
            <span aria-hidden="true" className="btn-ink flex size-9 items-center justify-center rounded-full text-[15px] font-semibold">F</span>
            <span className="text-[17px] font-semibold tracking-[-0.02em]">{product}</span>
          </div>
          <div className="my-auto">{children}</div>
        </main>
        {wide && (
          <aside aria-hidden="true" className="glow-lilac relative m-3 hidden min-h-[520px] flex-col justify-between overflow-hidden rounded-card p-8 lg:flex">
            <div className="flex flex-wrap gap-2">
              <span className="tag-urgent inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium">Urgent</span>
              <span className="tag-due inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium">Due 14 Sep</span>
              <span className="inline-flex h-7 items-center rounded-full bg-mint-50 px-3 text-[12px] font-medium text-mint-ink">Paid</span>
            </div>
            <div className="mx-auto grid grid-cols-7 gap-2">
              {Array.from({ length: 21 }, (_, i) => (
                <span key={i} className={`flex size-9 items-center justify-center rounded-full text-[12px] font-medium ${i === 4 ? 'bg-rose-300 text-ink' : i === 11 ? 'btn-ink' : i === 16 ? 'bg-amber-300 text-ink' : 'bg-card/70 text-ink-2'}`}>{i + 1}</span>
              ))}
            </div>
            <div>
              <div className="fig text-[44px] font-semibold leading-none tracking-[-0.03em]">20:10</div>
              {title && <p className="mt-4 max-w-[320px] text-[20px] font-semibold leading-[26px] tracking-[-0.02em]">{title}</p>}
              {line && <p className="mt-2 max-w-[340px] text-[14px] text-ink-2">{line}</p>}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
