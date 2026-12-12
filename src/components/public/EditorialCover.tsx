/**
 * The cover a card shows when the row has no photograph.
 *
 * Before this, an imageless article or collection rendered an empty ivory
 * rectangle — a hole in the grid that read as a loading failure. A cover made
 * of type is the honest alternative: the label we do have, the card's place in
 * the edit, and a hairline. No invented imagery, no placeholder stock.
 */
export default function EditorialCover({
  label,
  index,
  tone = 'warm',
}: {
  label?: string;
  index?: number;
  tone?: 'warm' | 'plum' | 'sage';
}) {
  const tint = tone === 'plum' ? 'text-plum/25' : tone === 'sage' ? 'text-sage/30' : 'text-warm/30';
  return (
    <div aria-hidden="true" className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-ivory p-5">
      <span className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-warm/80">
        {label || 'Alaya Insider'}
      </span>
      <div className="flex items-end justify-between gap-4">
        <span className={`font-display text-[clamp(2.75rem,6vw,3.75rem)] leading-[0.8] tracking-[-0.04em] ${tint}`}>
          {typeof index === 'number' ? String(index).padStart(2, '0') : 'AI'}
        </span>
        <span className="mb-1.5 h-px flex-1 bg-line-strong" />
      </div>
    </div>
  );
}
