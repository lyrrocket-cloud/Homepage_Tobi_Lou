import Link from 'next/link';
import { sizedImageUrl } from '@/lib/image-url';

export interface OverviewCardProps {
  href: string;
  title: string;
  cover: string;
  yearMonth: string;
  place?: string;
  tall?: boolean;
  index?: number;
}

const GRADIENT =
  'bg-[linear-gradient(to_top,rgba(8,8,12,0.97)_0%,rgba(8,8,12,0.84)_34%,rgba(8,8,12,0.3)_66%,rgba(8,8,12,0)_92%)]';

export function OverviewCard({
  href,
  title,
  cover,
  yearMonth,
  place,
  tall = false,
  index = 0,
}: OverviewCardProps) {
  const ratio = tall ? 'aspect-[4/5] md:aspect-square' : 'aspect-square md:aspect-[3/2]';

  return (
    <Link
      href={href}
      className="photo-card group relative block overflow-hidden"
      style={{ ['--pc-delay' as string]: `${index * 40}ms` }}
    >
      <div className={`relative w-full ${ratio} overflow-hidden bg-black/20`}>
        <picture>
          <source media="(min-width: 768px)" srcSet={sizedImageUrl(cover, 900)} />
          <img
            src={sizedImageUrl(cover, 400)}
            alt={title}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
          />
        </picture>
      </div>
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 p-3 md:p-5 ${GRADIENT}`}>
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-[1.25] text-white transition-colors duration-500 group-hover:text-[#CEA472] md:text-[21px]">
          {title}
        </h3>
        <p className="mt-1.5 flex items-baseline gap-1.5 text-[10.5px] leading-none md:mt-2 md:text-[12px]">
          <span className="shrink-0 font-medium tracking-[0.08em] text-[#CEA472]">{yearMonth}</span>
          {place ? (
            <span className="min-w-0 truncate tracking-[0.06em] text-white/55">{place}</span>
          ) : null}
        </p>
      </div>
    </Link>
  );
}
