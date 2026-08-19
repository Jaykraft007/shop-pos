import { useQuery } from '@tanstack/react-query';
import { Pipette } from 'lucide-react';
import { api } from '../../lib/api';
import { Label, cx } from '../../components/ui';

/**
 * The colours cloth actually comes in.
 *
 * Chosen for a Nigerian fabric counter rather than a design system: the names
 * are the ones a seller says out loud, and the list is short enough to pick
 * from at a glance. "Multicolour" is first-class because most Ankara prints
 * are several colours at once and forcing one would be a lie.
 */
export const MULTI = 'multi';

export interface Swatch {
  name: string;
  hex: string;
}

export const FABRIC_COLORS: Swatch[] = [
  { name: 'Multicolour', hex: MULTI },
  { name: 'Red', hex: '#DC2626' },
  { name: 'Wine', hex: '#7F1D1D' },
  { name: 'Pink', hex: '#EC4899' },
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Yellow', hex: '#FACC15' },
  { name: 'Gold', hex: '#C79A2E' },
  { name: 'Cream', hex: '#F0E3CC' },
  { name: 'Beige', hex: '#CDBB99' },
  { name: 'Brown', hex: '#78350F' },
  { name: 'Green', hex: '#16A34A' },
  { name: 'Emerald', hex: '#047857' },
  { name: 'Teal', hex: '#0D9488' },
  { name: 'Sky', hex: '#0EA5E9' },
  { name: 'Blue', hex: '#2563EB' },
  { name: 'Navy', hex: '#1E3A8A' },
  { name: 'Purple', hex: '#7C3AED' },
  { name: 'Lilac', hex: '#C4B5FD' },
  { name: 'Grey', hex: '#6B7280' },
  { name: 'Black', hex: '#111827' },
  { name: 'White', hex: '#FFFFFF' },
];

/** A print of many colours can't be shown as one, so it gets the wheel. */
const MULTI_BACKGROUND =
  'conic-gradient(#DC2626, #EA580C, #FACC15, #16A34A, #0EA5E9, #2563EB, #7C3AED, #EC4899, #DC2626)';

export function swatchStyle(hex: string): React.CSSProperties {
  return hex === MULTI ? { background: MULTI_BACKGROUND } : { background: hex };
}

const sizes = {
  sm: 'size-3',
  md: 'size-5',
  lg: 'size-7',
} as const;

/** The colour itself, wherever a cloth is shown. */
export function ColorSwatch({
  hex,
  size = 'md',
  className,
  title,
}: {
  hex: string;
  size?: keyof typeof sizes;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      aria-hidden={title ? undefined : 'true'}
      style={swatchStyle(hex)}
      // A ring rather than a border, so white cloth is still visible on a
      // white card without the outline changing the colour that shows.
      className={cx('inline-block shrink-0 rounded-full ring-1 ring-inset ring-ink-950/15', sizes[size], className)}
    />
  );
}

/**
 * The colours this shop has already stocked, commonest first.
 *
 * A fabric shop's real palette is far wider than any list we could ship, so
 * it builds its own: pick a colour once and it is waiting there next time,
 * spelled and shaded exactly the same.
 */
function useUsedColours(): Swatch[] {
  const { data } = useQuery({
    queryKey: ['fabric-colours'],
    queryFn: async () => (await api.get<{ name: string; hex: string }[]>('/fabric/colours')).data,
    staleTime: 60_000,
  });
  return data ?? [];
}

function SwatchButton({ swatch, active, onPick }: { swatch: Swatch; active: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      title={swatch.name}
      aria-label={swatch.name}
      aria-pressed={active}
      className={cx(
        'flex size-7 items-center justify-center rounded-full transition-transform',
        active ? 'ring-2 ring-jade-600 ring-offset-2 ring-offset-surface' : 'hover:scale-110',
      )}
    >
      <ColorSwatch hex={swatch.hex} size="lg" />
    </button>
  );
}

/** Pick one colour. Used when adding a cloth and when adding another colour. */
export function ColorPalette({
  value,
  onPick,
}: {
  value: string;
  onPick: (swatch: Swatch) => void;
}) {
  const used = useUsedColours();
  // The shop's own colours win: a shade they have already named should not sit
  // beside a near-identical built-in one under a different name.
  const usedHexes = new Set(used.map((s) => s.hex.toLowerCase()));
  const common = FABRIC_COLORS.filter((s) => !usedHexes.has(s.hex.toLowerCase()));

  return (
    // gap-2 rather than tighter: the selected swatch draws a ring two pixels
    // outside itself, and anything closer would have it touching its neighbour.
    <div className="flex flex-col gap-3">
      {used.length > 0 && (
        <div>
          <Label>Yours</Label>
          <div className="flex flex-wrap gap-2">
            {used.map((swatch) => (
              <SwatchButton
                key={`${swatch.name}-${swatch.hex}`}
                swatch={swatch}
                active={swatch.hex === value}
                onPick={() => onPick(swatch)}
              />
            ))}
          </div>
        </div>
      )}

      <div>
        {used.length > 0 && <Label>Common</Label>}
        <div className="flex flex-wrap items-center gap-2">
          {common.map((swatch) => (
            <SwatchButton
              key={swatch.name}
              swatch={swatch}
              active={swatch.hex === value}
              onPick={() => onPick(swatch)}
            />
          ))}

          {/* The shop can use any shade; its name is entered beside the
              palette because only the person holding the cloth knows it. */}
          <label
            title="Choose a custom shade and name it for your shop"
            className="relative flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-line-300 px-2 text-[11px] font-bold text-muted-600 transition-colors hover:border-jade-600 hover:text-jade-700"
          >
            <Pipette size={13} />
            <span>Custom shade</span>
            <input
              type="color"
              value={value === MULTI ? '#000000' : value}
              onChange={(e) => onPick({ name: '', hex: e.target.value })}
              aria-label="Choose a custom shade"
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
